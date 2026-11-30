import { createHash } from "node:crypto";
import {
  TenderExecution,
  TENDER_EXECUTION,
} from "@bidproposal/workbench/tender";
import { protectStructuredMatrix } from "@bidproposal/workbench/tender-structure";
import { pendingCheckpoint } from "@vxture/ruyin-core";
import type { BidRuntime } from "./service";
import { versionConfiguration } from "./proposal-configuration";
import { WorkbenchError, samePrincipal, type Principal } from "./identity";
import { tenderTaskProgress } from "./tender-task-progress";
const PRODUCT = "bidproposal",
  AUTH = "runtime_auth_tender_execution";
type Command = {
  requestId: string;
  revision: number;
  action?: string;
  issueId?: string;
  choice?: string;
  note?: string;
  matrixRevision?: number;
  id?: string;
  patch?: unknown;
};
/** Existing BidRuntime composition. No independent inference service or browser scheduler. */
export class TenderWorkflows {
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private closed = false;
  readonly policy: string;
  constructor(
    private service: BidRuntime,
    contract: unknown,
  ) {
    this.policy = createHash("sha256")
      .update(JSON.stringify({ contract, parser: "reader-v1", schema: 1 }))
      .digest("hex");
  }
  private document(pid: string, key: string) {
    return this.service.documents.get(pid, PRODUCT, key);
  }
  private put(pid: string, key: string, markdown: string, revision: number) {
    if (Buffer.byteLength(markdown) > 1024 * 1024)
      throw new WorkbenchError(
        413,
        "TENDER_STATE_LIMIT",
        "Tender record exceeds the saved document budget",
      );
    const next = this.service.documents.put(
      pid,
      PRODUCT,
      key,
      markdown,
      revision,
    );
    if (!next)
      throw new WorkbenchError(
        409,
        "DOCUMENT_CONFLICT",
        "Tender state changed; refresh before continuing",
      );
    this.service.events.publish({ kind: "project", projectId: pid });
    return next;
  }
  private controller(pid: string, principal?: Principal) {
    const service = this.service;
    return new TenderExecution({
      policy: this.policy,
      load: async () => this.document(pid, TENDER_EXECUTION),
      save: async (markdown: string, revision: number) =>
        this.put(pid, TENDER_EXECUTION, markdown, revision),
      snapshot: async () => {
        const configuration = await versionConfiguration(service, pid);
        const files = service.sources.basis(pid);
        const selected = new Set(
          service.library
            .selections(pid, PRODUCT)
            .items.map((pin) => pin.fileId),
        );
        const scope =
          (configuration.value.scopeMode || "all") === "all"
            ? "All tender lots and common requirements"
            : configuration.value.lot;
        return {
          versionId: pid,
          revision: configuration.revision,
          scope,
          files: files.map((file) => ({
            ...file,
            role:
              file.role ||
              configuration.files.find((item) => item.id === file.id)?.role,
            reference: selected.has(file.id!),
          })),
        };
      },
      request: this.transport(pid, principal),
      transient: (error: { status?: number }) =>
        [429, 502, 503, 504].includes(error.status || 0),
      activity: async (job: Parameters<typeof tenderTaskProgress>[0]) => tenderTaskProgress(
        job, await service.runtime.listTaskInstances(pid), service.tasks,
      )?.current,
      checkpoint: async (
        issue: { taskId: string; jobId: string },
        approve: boolean,
        actor: Principal,
      ) => {
        const task = (await service.runtime.listTaskInstances(pid)).find(
          (task) => task.id === issue.taskId,
        );
        if (!task || !pendingCheckpoint(task))
          throw new WorkbenchError(
            409,
            "CHECKPOINT_CHANGED",
            "This checkpoint is no longer pending",
          );
        service.reauthorizeTask(pid, task.id, actor);
        const harness = await service.runtime.createHarness(pid),
          decided = await harness.decideCheckpoint(task.id, approve);
        service.tasks.start(pid, decided.id);
      },
    });
  }
  transport(
    pid: string,
    principal?: Principal,
    taskIds = [
      "analyze_tender_batch",
      "verify_tender_sources",
      "reconcile_tender_requirements",
    ],
  ) {
    const service = this.service;
    return async (
      method: string,
      path: string,
      body?: Record<string, unknown>,
    ) => {
      try {
        await service.checkProject(pid, method !== "GET");
        const parts = path.split("/").slice(1);
        let value: unknown;
        if (path === "/files")
          value = { items: service.storage.openHostStore(pid)!.listFiles() };
        else if (
          parts[0] === "documents" &&
          /^[A-Za-z0-9_-]{1,80}$/.test(parts[1] || "") &&
          !parts[1]!.startsWith("runtime_auth_")
        ) {
          if (method === "GET") value = this.document(pid, parts[1]!);
          else if (method === "PUT" && body) {
            const prior = this.document(pid, parts[1]!);
            if (
              body.revision === 0 &&
              prior &&
              prior.markdown === body.markdown
            )
              value = prior;
            else
              value = this.put(
                pid,
                parts[1]!,
                String(body.markdown),
                Number(body.revision),
              );
          }
        } else if (parts[0] === "readings") {
          if (method === "POST" && parts.length === 1)
            value = await service.readings.create(pid, PRODUCT, body as never);
          else if (method === "GET")
            value =
              parts.length === 1
                ? { items: service.readings.list(pid, PRODUCT) }
                : parts[2] === "units"
                  ? service.readings.unit(
                      pid,
                      PRODUCT,
                      parts[1]!,
                      Number(parts[3]),
                    )
                  : service.readings.get(pid, PRODUCT, parts[1]!);
        } else if (parts[0] === "jobs") {
          if (method === "GET")
            value =
              parts.length === 1
                ? { items: service.jobs.list(pid, PRODUCT) }
                : service.jobs.get(pid, PRODUCT, parts[1]!);
          else if (method === "POST" && parts.length === 1 && principal) {
            const steps = body?.steps as { taskId: string }[];
            if (
              !Array.isArray(steps) ||
              !steps.length ||
              steps.some((step) => !taskIds.includes(step.taskId))
            )
              throw new WorkbenchError(
                400,
                "TENDER_TASK_REQUIRED",
                "This goal cannot execute an unrelated task",
              );
            const job = await service.startJob(
              pid,
              body as { id: string },
              principal,
            );
            // The explicit goal grants use of this version's pinned evidence for these bounded tasks.
            // Reuse the existing exact-input consent; never decide human business verification here.
            value =
              !["completed", "error", "cancelled"].includes(job.state) &&
              !job.contextApproval
                ? await service.jobs.approveContext(
                    pid,
                    PRODUCT,
                    job.id,
                    job.requestHash,
                  )
                : job;
          } else if (method === "POST" && parts[2] === "control" && principal) {
            if (["retry", "resume"].includes(String(body?.action)))
              service.reauthorizeJob(pid, parts[1]!, principal);
            value = await service.jobs.control(
              pid,
              PRODUCT,
              parts[1]!,
              body?.action as never,
            );
          }
        }
        return value === undefined
          ? {
              ok: false,
              status: 404,
              error: { message: "Tender source unavailable" },
            }
          : { ok: true, status: 200, body: value };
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
  async view(pid: string) {
    await this.service.checkProject(pid);
    return this.withProgress(pid, await this.controller(pid).view());
  }
  private async withProgress(pid: string, value: Awaited<ReturnType<TenderExecution["view"]>>) {
    const jobs = this.service.jobs.list(pid, PRODUCT);
    const readings = this.service.readings.list(pid, PRODUCT);
    const tasks = await this.service.runtime.listTaskInstances(pid);
    const summarize = (job: (typeof jobs)[number] | undefined) => tenderTaskProgress(job, tasks, this.service.tasks);
    return {
      ...value,
      progress: {
        files: (value.run?.files || []).map((file: { id: string; readingId: string; analysisId: string; reviewId: string }) => {
          const reading = readings.find((item) => item.id === file.readingId);
          const analysis = jobs.filter((job) => job.sources.some((source) => source.id === "bid_analysis_manifest_" + file.analysisId))
            .sort((a, b) => a.createdAt.localeCompare(b.createdAt)).at(-1);
          return {
            fileId: file.id,
            reading: reading ? { state: reading.state, units: reading.units } : null,
            analysis: summarize(analysis),
            verification: summarize(jobs.find((job) => job.id === file.reviewId)),
          };
        }),
        relationships: summarize(jobs.find((job) => job.id === value.run?.relationship?.id)),
      },
    };
  }
  async command(
    pid: string,
    input: Command,
    principal: Principal,
    mode = "command",
  ) {
    await this.service.checkProject(pid, true);
    const old = this.document(pid, AUTH);
    if (old && !samePrincipal(JSON.parse(old.markdown) as Principal, principal))
      throw new WorkbenchError(
        403,
        "TENDER_OWNER_CHANGED",
        "Only the original member can continue this goal",
      );
    try {
      await this.service.sources.ensureLocal(pid);
      const controller = this.controller(pid, principal);
      const result =
        mode === "decision"
          ? await controller.decide(input, principal)
          : mode === "requirement"
            ? await controller.editRequirement(input, principal)
            : await controller.command(input, principal);
      this.put(pid, AUTH, JSON.stringify(principal), old?.revision || 0);
      this.schedule(pid, 100);
      return this.withProgress(pid, result);
    } catch (error) {
      const e = error as WorkbenchError;
      throw new WorkbenchError(
        e.status || 400,
        e.code || "TENDER_COMMAND",
        e.status === 409
          ? "\u5de5\u4f5c\u8fdb\u5ea6\u5df2\u66f4\u65b0\uff0c\u8bf7\u6838\u5bf9\u6700\u65b0\u72b6\u6001\u540e\u91cd\u65b0\u63d0\u4ea4"
          : /[\u3400-\u9fff]/.test(e.message || "") ? e.message
          : "\u672c\u6b21\u64cd\u4f5c\u672a\u5b8c\u6210\uff0c\u8bf7\u5237\u65b0\u5de5\u4f5c\u72b6\u6001\u540e\u91cd\u8bd5\uff1b\u5df2\u4fdd\u5b58\u5185\u5bb9\u4e0d\u53d8",
      );
    }
  }
  async guardMatrix(pid: string, incoming: string) {
    const before = this.document(pid, "bid_requirements");
    try {
      protectStructuredMatrix(before?.markdown, incoming);
    } catch (error) {
      throw new WorkbenchError(
        409,
        "STRUCTURE_REQUIRED",
        (error as Error).message,
      );
    }
    const execution = this.document(pid, TENDER_EXECUTION);
    if (execution && JSON.parse(execution.markdown).state === "running")
      throw new WorkbenchError(
        409,
        "TENDER_RUNNING",
        "Pause Xiaoyu before editing the requirement matrix",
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
        const raw = this.document(pid, AUTH),
          run = this.document(pid, TENDER_EXECUTION);
        if (
          !raw ||
          !run ||
          !this.shouldAdvance(JSON.parse(run.markdown))
        )
          return;
        const principal = JSON.parse(raw.markdown) as Principal;
        await this.service.executionScope(principal, () =>
          this.controller(pid, principal).tick(),
        );
      });
    } catch (error) {
      if ((error as WorkbenchError).code === "PROJECT_ARCHIVED") return;
      /* Durable state remains available for authorized continuation. */
    }
    const saved = !this.closed && this.document(pid, TENDER_EXECUTION);
    if (
      saved &&
      this.shouldAdvance(JSON.parse(saved.markdown))
    )
      this.schedule(
        pid,
        JSON.parse(saved.markdown).state === "completed" ? 15000 : 1800,
      );
  }
  private shouldAdvance(run: { state: string; issues?: { type: string; state: string; stopRequested?: boolean }[] }) {
    return !["cancelled", "failed"].includes(run.state) && (run.state !== "paused" ||
      !!run.issues?.some((issue) => issue.type === "timeout" && issue.state === "open" && !issue.stopRequested));
  }
  /** Honour durable timeout stops before the generic startup sweep can recover paid work. */
  async recoverStops() {
    for (const project of await this.service.runtime.listProjects()) {
      const raw = this.document(project.id, TENDER_EXECUTION);
      if (!raw) continue;
      const run = JSON.parse(raw.markdown) as { issues?: { type: string; state: string; jobId: string }[] };
      for (const issue of run.issues || []) {
        if (issue.type !== "timeout" || issue.state !== "open") continue;
        const job = this.service.jobs.get(project.id, PRODUCT, issue.jobId);
        if (!job || ["completed", "cancelled", "error"].includes(job.state)) continue;
        const tasks = await this.service.runtime.listTaskInstances(project.id);
        for (const step of job.steps) {
          const task = tasks.find((task) => task.id === step.taskInstanceId);
          if (step.state !== "done" && task && !["completed", "cancelled", "failed"].includes(task.state))
            await this.service.tasks.cancel(project.id, task.id);
        }
        if (!job.cancelRequested) await this.service.jobs.control(project.id, PRODUCT, job.id, "cancel");
      }
    }
  }
  async recover() {
    for (const project of await this.service.runtime.listProjects())
      if (this.document(project.id, TENDER_EXECUTION))
        this.schedule(project.id);
  }
  close() {
    this.closed = true;
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
  }
}
