import { createHash } from "node:crypto";
import { PlanningExecution, PLANNING_EXECUTION } from "@bidproposal/workbench/planning";
import { pendingCheckpoint } from "@vxture/ruyin-core";
import { WorkbenchError, samePrincipal, type Principal } from "./identity";
import type { BidRuntime } from "./service";
const PRODUCT = "bidproposal",
  AUTH = "runtime_auth_planning_execution";
type Command = { requestId: string; revision: number; action?: string; [key: string]: unknown };
export class PlanningWorkflows {
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private closed = false;
  constructor(private service: BidRuntime) {}
  private document(pid: string, key: string) {
    return this.service.documents.get(pid, PRODUCT, key);
  }
  private put(pid: string, key: string, markdown: string, revision: number) {
    if (Buffer.byteLength(markdown) > 1024 * 1024)
      throw new WorkbenchError(413, "PLANNING_LIMIT", "Planning data exceeds the document budget");
    const row = this.service.documents.put(pid, PRODUCT, key, markdown, revision);
    if (!row)
      throw new WorkbenchError(
        409,
        "PLANNING_CONFLICT",
        "Planning changed; local edits are retained",
      );
    this.service.events.publish({ kind: "project", projectId: pid });
    return row;
  }
  private controller(pid: string, principal?: Principal, automatic = false) {
    const service = this.service;
    return new PlanningExecution({
      automatic,
      load: async () => this.document(pid, PLANNING_EXECUTION),
      save: async (markdown: string, revision: number) =>
        this.put(pid, PLANNING_EXECUTION, markdown, revision),
      request: service.tender.transport(pid, principal, ["plan_outline"]),
      history: async (revision: number, requestId: string) => {
        const key =
          "bid_plan_history_" + createHash("sha256").update(requestId).digest("hex").slice(0, 32);
        if (this.document(pid, key)) return;
        const plan = this.document(pid, "bid_plan");
        if (plan?.revision !== revision)
          throw new WorkbenchError(
            409,
            "PLANNING_CHANGED",
            "Original plan changed before history capture",
          );
        this.put(
          pid,
          key,
          JSON.stringify({
            revision,
            markdown: plan.markdown,
            at: new Date().toISOString(),
            by: principal?.sub,
          }),
          0,
        );
      },
      consent: async (job: {
        id: string;
        state: string;
        requestHash: string;
        contextApproval?: unknown;
      }) => {
        if (
          principal &&
          !job.contextApproval &&
          !["completed", "error", "cancelled"].includes(job.state)
        )
          await service.jobs.approveContext(pid, PRODUCT, job.id, job.requestHash);
      },
      checkpoint: async (decision: {
        jobId: string;
        taskId: string;
        approve: boolean;
        by: string;
        policy?: string;
      }) => {
        if (decision.policy === "production-v1" && principal && decision.approve) {
          await service.production.approveTask(pid, decision.taskId, "plan_outline", principal);
          return;
        }
        if (!principal || decision.by !== principal.sub)
          throw new WorkbenchError(
            403,
            "PLANNING_OWNER",
            "Only the real decision maker can confirm",
          );
        const job = service.jobs.get(pid, PRODUCT, decision.jobId);
        if (!job?.steps.some((step) => step.taskInstanceId === decision.taskId))
          throw new WorkbenchError(
            409,
            "PLANNING_CHECKPOINT",
            "This decision is not part of the planning job",
          );
        const task = (await service.runtime.listTaskInstances(pid)).find(
          (task) => task.id === decision.taskId,
        );
        if (!task)
          throw new WorkbenchError(409, "PLANNING_CHECKPOINT", "Planning checkpoint unavailable");
        if (!pendingCheckpoint(task)) return;
        service.reauthorizeTask(pid, task.id, principal);
        const harness = await service.runtime.createHarness(pid),
          decided = await harness.decideCheckpoint(task.id, decision.approve);
        service.tasks.start(pid, decided.id);
      },
    });
  }
  async view(pid: string) {
    await this.service.checkProject(pid);
    return this.controller(pid).view();
  }
  async acceptAutomatically(pid: string, principal: Principal) {
    const view = await this.view(pid);
    await this.controller(pid, principal, true).command({ requestId: "production-" + view.run.id, revision: view.revision, action: "accept" }, principal);
    this.schedule(pid, 100);
  }
  async command(pid: string, input: Command, principal: Principal) {
    await this.service.checkProject(pid, true);
    this.service.production.guardChild(pid, input.action);
    const auth = this.document(pid, AUTH);
    if (auth && !samePrincipal(JSON.parse(auth.markdown), principal))
      throw new WorkbenchError(
        403,
        "PLANNING_OWNER",
        "Only the original member can control this goal",
      );
    try {
      const result = await this.controller(pid, principal).command(input, principal);
      this.put(pid, AUTH, JSON.stringify(principal), auth?.revision || 0);
      this.schedule(pid, 100);
      return result;
    } catch (error) {
      const e = error as WorkbenchError;
      throw new WorkbenchError(e.status || 400, e.code || "PLANNING_COMMAND", e.message);
    }
  }
  guardDocument(pid: string, key: string) {
    const saved = this.document(pid, PLANNING_EXECUTION);
    if (
      key === PLANNING_EXECUTION ||
      key.startsWith("bid_plan_history_") ||
      (saved && ["bid_plan_request", "bid_plan_candidate"].includes(key)) ||
      (saved &&
        key === "bid_plan" &&
        ["running", "waiting"].includes(JSON.parse(saved.markdown).state))
    )
      throw new WorkbenchError(
        409,
        "PLANNING_OWNED",
        "Use the planning workflow to update its owned documents",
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
        const row = this.document(pid, PLANNING_EXECUTION),
          auth = this.document(pid, AUTH);
        if (!row || !auth || !["running", "waiting"].includes(JSON.parse(row.markdown).state))
          return;
        const principal = JSON.parse(auth.markdown) as Principal;
        await this.service.executionScope(principal, () => this.controller(pid, principal).tick());
      });
    } catch (error) {
      if (this.closed || (error as WorkbenchError).code === "PROJECT_ARCHIVED") return;
      const row = this.document(pid, PLANNING_EXECUTION);
      if (row) {
        const run = JSON.parse(row.markdown);
        if (["running", "waiting"].includes(run.state))
          this.put(
            pid,
            PLANNING_EXECUTION,
            JSON.stringify({
              ...run,
              state: "error",
              error: (error as Error).message,
              updatedAt: new Date().toISOString(),
            }),
            row.revision,
          );
      }
    }
    const row = !this.closed && this.document(pid, PLANNING_EXECUTION);
    if (row && ["running", "waiting"].includes(JSON.parse(row.markdown).state)) this.schedule(pid);
  }
  async recover() {
    for (const project of await this.service.runtime.listProjects())
      if (this.document(project.id, PLANNING_EXECUTION)) this.schedule(project.id);
  }
  async recoverStops() {
    for (const project of await this.service.runtime.listProjects()) {
      const row = this.document(project.id, PLANNING_EXECUTION), run = row && JSON.parse(row.markdown);
      if (run?.state === "paused" && run.spec?.id) await this.service.tender.stopOwnedJobs(project.id, [run.spec.id], ["plan_outline"]);
    }
  }
  close() {
    this.closed = true;
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
  }
}
