import {
  ManuscriptExecution,
  MANUSCRIPT_EXECUTION,
} from "@bidproposal/workbench/manuscript";
import {
  DeliverySession,
  deliveryReadiness,
} from "@bidproposal/workbench/models";
import { pendingCheckpoint } from "@vxture/ruyin-core";
import { WorkbenchError, samePrincipal, type Principal } from "./identity";
import type { BidRuntime } from "./service";
const PRODUCT = "bidproposal",
  AUTH = "runtime_auth_manuscript_execution";
type Command = {
  requestId: string;
  revision: number;
  action?: string;
  [key: string]: unknown;
};
export class ManuscriptWorkflows {
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private closed = false;
  constructor(private service: BidRuntime) {}
  private doc(pid: string, key: string) {
    return this.service.documents.get(pid, PRODUCT, key);
  }
  private put(pid: string, key: string, markdown: string, revision: number) {
    if (Buffer.byteLength(markdown) > 1024 * 1024)
      throw new WorkbenchError(
        413,
        "MANUSCRIPT_LIMIT",
        "Manuscript record exceeds the document budget",
      );
    const row = this.service.documents.put(
      pid,
      PRODUCT,
      key,
      markdown,
      revision,
    );
    if (!row)
      throw new WorkbenchError(
        409,
        "MANUSCRIPT_CONFLICT",
        "Manuscript changed; saved text and local edits are retained",
      );
    this.service.events.publish({ kind: "project", projectId: pid });
    return row;
  }
  private transport(pid: string, principal?: Principal) {
    const base = this.service.tender.transport(pid, principal, [
      "write_chapter",
      "review_chapter",
    ]);
    return async (
      method: string,
      path: string,
      body?: Record<string, unknown>,
    ) => {
      await this.service.checkProject(pid, method !== "GET");
      const parts = path.split("/").slice(1);
      try {
        let value: unknown;
        if (path === "/project" && method === "GET")
          value = (await this.service.checkProject(pid)).meta;
        else if (path === "/library-selection" && method === "GET")
          value = this.service.library.selections(pid, PRODUCT);
        else if (parts[0] === "renders") {
          if (method === "GET")
            value =
              parts.length === 1
                ? { items: this.service.renders.list(pid, PRODUCT) }
                : parts[2] === "files"
                  ? this.service.renders.file(
                      pid,
                      PRODUCT,
                      parts[1]!,
                      parts[3]!,
                    )
                  : this.service.renders.get(pid, PRODUCT, parts[1]!);
          else if (method === "POST" && parts.length === 1 && principal)
            value = await this.service.createRender(
              pid,
              body as { id: string },
              principal,
            );
        }
        if (value !== undefined) return { ok: true, status: 200, body: value };
        return base(method, path, body);
      } catch (error) {
        const e = error as WorkbenchError;
        return {
          ok: false,
          status: e.status || 500,
          error: { message: e.message, code: e.code },
        };
      }
    };
  }
  private controller(pid: string, principal?: Principal) {
    return new ManuscriptExecution({
      request: this.transport(pid, principal),
      load: async () => this.doc(pid, MANUSCRIPT_EXECUTION),
      save: async (markdown: string, revision: number) =>
        this.put(pid, MANUSCRIPT_EXECUTION, markdown, revision),
      pending: async (taskId: string) => {
        const task = (await this.service.runtime.listTaskInstances(pid)).find(
          (t) => t.id === taskId,
        );
        return (
          !!task && pendingCheckpoint(task)?.kind === "verification_review"
        );
      },
      checkpoint: async (decision: {
        jobId: string;
        taskId: string;
        approve: boolean;
        by: string;
      }) => {
        if (
          !principal ||
          decision.by !== principal.sub ||
          typeof decision.approve !== "boolean"
        )
          throw new WorkbenchError(
            403,
            "MANUSCRIPT_OWNER",
            "A real human decision is required",
          );
        const job = this.service.jobs.get(pid, PRODUCT, decision.jobId);
        if (!job?.steps.some((s) => s.taskInstanceId === decision.taskId))
          throw new WorkbenchError(
            409,
            "MANUSCRIPT_CHECKPOINT",
            "This decision belongs to a different job",
          );
        const task = (await this.service.runtime.listTaskInstances(pid)).find(
          (t) => t.id === decision.taskId,
        );
        if (!task)
          throw new WorkbenchError(
            409,
            "MANUSCRIPT_CHECKPOINT",
            "Chapter checkpoint unavailable",
          );
        const checkpoint = pendingCheckpoint(task);
        if (!checkpoint) return;
        if (checkpoint.kind !== "verification_review")
          throw new WorkbenchError(
            409,
            "MANUSCRIPT_CHECKPOINT",
            "This is not the chapter verification checkpoint",
          );
        this.service.reauthorizeTask(pid, task.id, principal);
        const harness = await this.service.runtime.createHarness(pid),
          decided = await harness.decideCheckpoint(task.id, decision.approve);
        this.service.tasks.start(pid, decided.id);
      },
    });
  }
  async view(pid: string) {
    await this.service.checkProject(pid);
    return this.controller(pid).view();
  }
  async delivery(pid: string, renderId?: string) {
    await this.service.checkProject(pid);
    const d = new DeliverySession({ request: this.transport(pid) });
    await d.load({ readOnly: true });
    if (renderId) {
      d.selected = renderId;
      await d.sync({ readOnly: true });
    }
    const readiness = await deliveryReadiness(d),
      row = d.selected
        ? this.doc(pid, "bid_delivery_confirmation_" + d.selected)
        : null;
    const confirmation = row ? JSON.parse(row.markdown) : null;
    return {
      ...readiness,
      confirmation,
      confirmationCurrent:
        !!confirmation &&
        readiness.ready &&
        JSON.stringify(confirmation.binding) ===
          JSON.stringify(readiness.binding),
    };
  }
  async command(pid: string, input: Command, principal: Principal) {
    this.service.production.guardChild(pid, input.action);
    if (
      ["start", "rewrite", "review", "render", "confirm-delivery"].includes(
        String(input.action),
      )
    )
      this.service.sources.assertReady(pid);
    await this.service.checkProject(pid, true);
    const old = this.doc(pid, AUTH);
    if (old && !samePrincipal(JSON.parse(old.markdown), principal))
      throw new WorkbenchError(
        403,
        "MANUSCRIPT_OWNER",
        "Only the original member can control this goal",
      );
    this.put(pid, AUTH, JSON.stringify(principal), old?.revision || 0);
    try {
      const result = await this.controller(pid, principal).command(
        input,
        principal,
      );
      this.schedule(pid, 100);
      return result;
    } catch (error) {
      const e = error as WorkbenchError;
      const saved = this.doc(pid, MANUSCRIPT_EXECUTION);
      if (saved) {
        const run = JSON.parse(saved.markdown);
        if (run.pendingCommand)
          this.put(
            pid,
            MANUSCRIPT_EXECUTION,
            JSON.stringify({
              ...run,
              state: "error",
              error: e.message,
              updatedAt: new Date().toISOString(),
            }),
            saved.revision,
          );
      }
      throw new WorkbenchError(
        e.status || 400,
        e.code || "MANUSCRIPT_COMMAND",
        e.message,
      );
    }
  }
  guardDocument(pid: string, key: string) {
    if (
      key === MANUSCRIPT_EXECUTION ||
      key.startsWith("bid_delivery_confirmation_") ||
      (!!this.doc(pid, key) &&
        [
          "bid_delivery_manifest_",
          "bid_delivery_source_",
          "bid_revision_",
          "bid_chapter_evidence_",
        ].some((prefix) => key.startsWith(prefix))) ||
      (this.doc(pid, MANUSCRIPT_EXECUTION) &&
        [
          "bid_writing",
          "bid_writing_request",
          "bid_draft",
          "bid_review",
          "bid_review_decisions",
        ].includes(key))
    )
      throw new WorkbenchError(
        409,
        "MANUSCRIPT_OWNED",
        "Use the manuscript workflow to update its owned documents",
      );
  }
  private schedule(pid: string, delay = 1800) {
    if (this.closed || this.timers.has(pid)) return;
    const timer = setTimeout(() => {
      this.timers.delete(pid);
      void this.advance(pid);
    }, delay);
    timer.unref?.();
    this.timers.set(pid, timer);
  }
  async advance(pid: string) {
    if (this.closed) return;
    try {
      await this.service.projectMutation(pid, async () => {
        if (this.closed) return;
        await this.service.checkProject(pid, true);
        const row = this.doc(pid, MANUSCRIPT_EXECUTION),
          auth = this.doc(pid, AUTH);
        if (!row || !auth) return;
        const run = JSON.parse(row.markdown),
          principal = JSON.parse(auth.markdown) as Principal;
        if (run.state === "error") return;
        if (!run.pendingCommand && !["running", "waiting"].includes(run.state))
          return;
        await this.service.executionScope(principal, () =>
          this.controller(pid, principal).tick(principal),
        );
      });
    } catch (error) {
      if (this.closed || (error as WorkbenchError).code === "PROJECT_ARCHIVED")
        return;
      const row = this.doc(pid, MANUSCRIPT_EXECUTION);
      if (row)
        this.put(
          pid,
          MANUSCRIPT_EXECUTION,
          JSON.stringify({
            ...JSON.parse(row.markdown),
            state: "error",
            error: (error as Error).message,
            updatedAt: new Date().toISOString(),
          }),
          row.revision,
        );
    }
    const row = !this.closed && this.doc(pid, MANUSCRIPT_EXECUTION);
    if (row && ["running", "waiting"].includes(JSON.parse(row.markdown).state))
      this.schedule(pid);
  }
  async recover() {
    for (const p of await this.service.runtime.listProjects())
      if (this.doc(p.id, MANUSCRIPT_EXECUTION)) this.schedule(p.id);
  }
  async recoverStops() {
    for (const project of await this.service.runtime.listProjects()) {
      const row = this.doc(project.id, MANUSCRIPT_EXECUTION), run = row && JSON.parse(row.markdown);
      if (run?.state !== "paused") continue;
      const ids = ["bid_writing_request", "bid_review"].flatMap((key) => {
        const doc = this.doc(project.id, key), value = doc && JSON.parse(doc.markdown);
        return value?.spec?.id ? [value.spec.id as string] : [];
      });
      await this.service.tender.stopOwnedJobs(project.id, ids, ["write_chapter", "review_chapter"]);
    }
  }
  close() {
    this.closed = true;
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
  }
}
