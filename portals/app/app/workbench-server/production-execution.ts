import { randomUUID, createHash } from "node:crypto";
import { pendingCheckpoint } from "@vxture/ruyin-core";
import { parseChapter, EvidenceSession } from "@bidproposal/workbench/models";
import type { BidRuntime } from "./service";
import { relationshipJobIds } from "@bidproposal/workbench/tender";
import { samePrincipal, WorkbenchError, type Principal } from "./identity";
import { tenderTaskProgress } from "./tender-task-progress";
import { taskTraceKey } from "./execution-trace";
import { AsyncLocalStorage } from "node:async_hooks";
import { tenderProgress } from "../workbench/workflow/tender-progress.mjs";

export const PRODUCTION_EXECUTION = "bid_production_execution";
function retryableAnalysisIssue(view: any) {
  return view?.run?.issues?.find((issue: any) => issue.state === "open" &&
    issue.type === "timeout" && issue.choices?.includes("retry-job")) ||
    view?.run?.issues?.find((issue: any) => issue.state === "open" &&
      issue.type === "failure" && issue.choices?.includes("retry-job"));
}
const AUTH = "runtime_auth_production_execution", PRODUCT = "bidproposal";
type Run = { schemaVersion: number; id: string; owner: string; state: string; phase: string; authorization: { by: string; at: string; policy: string }; commands: string[]; approvals: string[]; started: Record<string, boolean>; intent?: { phase: string; action: string; requestId: string; findingId?: string }; message?: string; renderId?: string; revisionRounds: number; updatedAt?: string; watch?: { token: string; since: string }; stopPending?: boolean };
const words = { analysis: "\u62db\u6807\u89e3\u8bfb", planning: "\u7f16\u5199\u89c4\u5212", evidence: "\u8d44\u6599\u5339\u914d", writing: "\u6807\u4e66\u7f16\u5199", review: "\u5ba1\u6838\u4fee\u8ba2", output: "\u751f\u6210\u6210\u679c" };
export function productionIntent(message: string) {
  const match = /^(?:\u8bf7|\u5e2e\u6211)?(\u5f00\u59cb|\u6682\u505c|\u7ee7\u7eed|\u53d6\u6d88)(?:\u672c\u7248)?\u81ea\u52a8\u7f16\u5236\u5230\u6210\u679c[\u3002!\uff01]*$/.exec(message.trim());
  return match ? ({ "\u5f00\u59cb": "start", "\u6682\u505c": "pause", "\u7ee7\u7eed": "resume", "\u53d6\u6d88": "cancel" } as Record<string, string>)[match[1]!] : undefined;
}

/** Only stable task state and genuine model arrivals extend inactivity. */
export function productionActivityToken(progress: NonNullable<ReturnType<typeof tenderTaskProgress>>[]) {
  return JSON.stringify(progress.map(entry => {
    const current = entry.current;
    return [entry.completed, current?.taskInstanceId, current?.taskState, current?.driver,
      current?.updatedAt, current?.outputs, current?.trace?.stream?.chunks, current?.trace?.stream?.lastDataAt];
  }));
}

/** Coordinates existing durable workflows. It never executes model jobs itself. */
export class ProductionWorkflows {
  private context = new AsyncLocalStorage<string>();
  constructor(private service: BidRuntime) {}
  private doc(pid: string) { return this.service.documents.get(pid, PRODUCT, PRODUCTION_EXECUTION); }
  private run(pid: string): Run | undefined { const row = this.doc(pid); return row && JSON.parse(row.markdown); }
  private save(pid: string, run: Run) {
    const row = this.doc(pid), before = row && JSON.parse(row.markdown);
    if (before && JSON.stringify(before) === JSON.stringify(run)) return;
    run.updatedAt = new Date().toISOString();
    if (!this.service.documents.put(pid, PRODUCT, PRODUCTION_EXECUTION, JSON.stringify(run), row?.revision || 0))
      throw new WorkbenchError(409, "PRODUCTION_CHANGED", "\u4efb\u52a1\u5df2\u53d8\u5316\uff0c\u8bf7\u5237\u65b0\u540e\u64cd\u4f5c");
    this.service.events.publish({ kind: "project", projectId: pid });
  }
  active(pid: string) { return this.run(pid)?.state === "running"; }
  guardDocument(key: string) {
    if ([PRODUCTION_EXECUTION, AUTH].includes(key)) throw new WorkbenchError(409, "PRODUCTION_OWNED", "Use production controls");
  }
  guardChild(pid: string, action?: string) {
    if (!["start", "restart", "start-writing", "start-review", "pause", "resume", "retry", "cancel", "render"].includes(action || "")) return;
    const run = this.run(pid);
    if (run && !["cancelled", "completed"].includes(run.state) && this.context.getStore() !== pid) throw new WorkbenchError(409, "PRODUCTION_CONTROL", "\u8bf7\u4ece\u5168\u6d41\u7a0b\u76ee\u6807\u64cd\u4f5c\uff0c\u907f\u514d\u9636\u6bb5\u6307\u4ee4\u51b2\u7a81");
  }
  private jobs(pid: string, run: Run) {
    const keys = run.phase === "analysis" ? ["bid_tender_execution"] : run.phase === "planning" ? ["bid_planning_execution"] : run.phase === "evidence" ? ["bid_evidence_extraction", "bid_evidence_matching"] : ["bid_writing_request", "bid_review"];
    const ids = new Set<string>();
    for (const key of keys) {
      const doc = this.service.documents.get(pid, PRODUCT, key);
      if (!doc) continue;
      const value = JSON.parse(doc.markdown);
      if (value.spec?.id) ids.add(value.spec.id);
      if (key === "bid_tender_execution") {
        for (const file of value.files || []) for (const id of [file.analysisId, file.reviewId]) if (id) ids.add(id);
        for (const id of relationshipJobIds(value.relationship)) ids.add(id);
      }
    }
    return (run.phase === "analysis" ? this.service.tender.jobRecovery.list(pid) : this.service.jobs.list(pid, PRODUCT)).filter((job) => ids.has(job.id));
  }
  private async tasksWithProgress(pid: string) {
    return (await this.service.runtime.listTaskInstances(pid)).map(task => {
      const saved = this.service.documents.get(pid, PRODUCT, taskTraceKey(task.id));
      try { return saved ? { ...task, executionTrace: JSON.parse(saved.markdown) as unknown } : task; }
      catch { return task; } // Corrupt optional diagnostics cannot change execution.
    });
  }
  async view(pid: string) {
    await this.service.checkProject(pid);
    const run = this.run(pid);
    const child = run?.phase === "analysis" ? await this.service.tender.view(pid) : undefined;
    const recovery = run && !["completed", "cancelled"].includes(run.state) &&
      (child?.run?.state === "cancelled" || run.intent?.action === "restart")
      ? { action: "restart-analysis", requestId: run.intent?.action === "restart" ? run.intent.requestId : undefined,
          label: run.intent?.action === "restart" ? "\u7ee7\u7eed\u786e\u8ba4\u6062\u590d" : "\u91cd\u542f\u89e3\u8bfb\u5e76\u7ee7\u7eed",
          reason: run.intent?.action === "restart" ? "\u6062\u590d\u64cd\u4f5c\u5c1a\u672a\u786e\u8ba4\u5b8c\u6210\uff0c\u7ee7\u7eed\u539f\u64cd\u4f5c\u4e0d\u4f1a\u91cd\u590d\u521b\u5efa\u4efb\u52a1" : "\u62db\u6807\u89e3\u8bfb\u5df2\u53d6\u6d88\uff0c\u5f53\u524d\u6ca1\u6709\u5728\u6267\u884c\u3002\u660e\u786e\u91cd\u542f\u540e\u590d\u7528\u5df2\u6838\u9a8c\u7ed3\u679c" } : null;
    const phase = child ? tenderProgress(child) : undefined;
    const tasks = run ? await this.tasksWithProgress(pid) : [];
    return { revision: this.doc(pid)?.revision || 0, run: run ? { ...run, ...(recovery ? { state: "waiting", message: recovery.reason } : {}) } : null,
      recovery: recovery || (run && !["completed", "cancelled", "running"].includes(run.state) && retryableAnalysisIssue(child)
        ? { action: "retry", requestId: undefined, label: "\u91cd\u8bd5\u672a\u5b8c\u6210\u6279\u6b21", reason: "\u4ec5\u91cd\u8bd5\u672a\u5b8c\u6210\u6279\u6b21\uff0c\u53ef\u80fd\u4ea7\u751f\u6a21\u578b\u7528\u91cf\uff1b\u5df2\u4fdd\u5b58\u7ed3\u679c\u4fdd\u7559" } : null),
      phaseProgress: phase ? { ...phase.meter, current: phase.current } : null, title: words[run?.phase as keyof typeof words],
      progress: run ? this.jobs(pid, run).map((job) => tenderTaskProgress(job, tasks, this.service.tasks)) : [],
      files: run?.state === "completed" && run.renderId ? ["docx", "pdf"].map((format) => ({ format, requestPath: `/renders/${run.renderId}/downloads/${format}` })) : [] };
  }
  async command(pid: string, input: { requestId: string; revision: number; action: string }, principal: Principal) {
    await this.service.checkProject(pid, true);
    const auth = this.service.documents.get(pid, PRODUCT, AUTH);
    if (auth && !samePrincipal(JSON.parse(auth.markdown), principal)) throw new WorkbenchError(403, "PRODUCTION_OWNER", "\u8bf7\u7531\u539f\u6388\u6743\u6210\u5458\u7ee7\u7eed\u6b64\u76ee\u6807");
    let run = this.run(pid);
    if (run?.commands.includes(input.requestId)) return this.view(pid);
    const replayRestart = input.action === "restart-analysis" && run?.intent?.action === "restart" && run.intent.requestId === input.requestId;
    if (!/^[a-f0-9-]{36}$/i.test(input.requestId) || !replayRestart && input.revision !== (this.doc(pid)?.revision || 0)) throw new WorkbenchError(409, "PRODUCTION_CHANGED", "\u4efb\u52a1\u5df2\u53d8\u5316\uff0c\u8bf7\u5237\u65b0\u540e\u64cd\u4f5c");
    if (input.action === "start") {
      if (run) throw new WorkbenchError(409, "PRODUCTION_EXISTS", "\u672c\u7248\u5df2\u6709\u7f16\u5236\u76ee\u6807\uff0c\u8bf7\u7ee7\u7eed\u5df2\u6709\u4efb\u52a1");
      const tender = await this.service.tender.view(pid), plan = await this.service.planning.view(pid), manuscript = await this.service.manuscript.view(pid);
      if ([tender.run, plan.run, manuscript.run].some((item) => item && !["completed", "cancelled"].includes(item.state)))
        throw new WorkbenchError(409, "EXISTING_GOAL", "\u8bf7\u5148\u5904\u7406\u6216\u5b8c\u6210\u5df2\u6709\u76ee\u6807\uff0c\u4e0d\u4f1a\u81ea\u52a8\u6062\u590d\u5df2\u6682\u505c\u4efb\u52a1");
      run = { schemaVersion: 1, id: randomUUID(), owner: principal.sub, state: "running", phase: "analysis", commands: [], approvals: [], started: {}, revisionRounds: 0,
        authorization: { by: principal.sub, at: new Date().toISOString(), policy: "production-v1" } };
      if (tender.run?.state === "cancelled") run.state = "waiting";
    } else {
      if (!run) throw new WorkbenchError(409, "PRODUCTION_REQUIRED", "\u8bf7\u5148\u5f00\u59cb\u81ea\u52a8\u7f16\u5236");
      if (input.action === "restart-analysis" && run.phase === "analysis" && !["completed", "cancelled"].includes(run.state)) {
        const view = await this.service.tender.view(pid);
        if (view.run?.state !== "cancelled" && !replayRestart)
          throw new WorkbenchError(409, "TENDER_RECOVERY_REQUIRED", "\u5f53\u524d\u89e3\u8bfb\u4e0d\u9700\u8981\u91cd\u542f\uff0c\u8bf7\u6838\u5bf9\u6700\u65b0\u72b6\u6001");
        if (run.intent && !replayRestart) throw new WorkbenchError(409, "PRODUCTION_CHANGED", "\u4e0a\u4e00\u6b21\u6062\u590d\u64cd\u4f5c\u5c1a\u672a\u786e\u8ba4\uff0c\u8bf7\u7ee7\u7eed\u539f\u64cd\u4f5c");
        run.intent = { phase: "analysis", action: "restart", requestId: input.requestId };
        run.state = "waiting"; this.save(pid, run);
        await this.context.run(pid, () => this.service.tender.command(pid,
          { action: "restart", revision: view.revision, requestId: input.requestId }, principal));
        run.started.analysis = true; run.state = "running";
        delete run.intent; delete run.message; delete run.watch;
      } else if (["pause", "cancel"].includes(input.action)) {
        run.state = input.action === "pause" ? "paused" : "cancelled"; run.stopPending = true;
        this.save(pid, run); // Persist intent before child control.
        await this.context.run(pid, () => this.controlChild(pid, run!, input.action, principal));
        await this.stopJobs(pid, run);
        delete run.stopPending;
      } else if (["resume", "retry"].includes(input.action) && !["completed", "cancelled"].includes(run.state)) {
        const child = run.phase === "analysis" ? await this.service.tender.view(pid) : undefined;
        if(child?.run?.reviewRetry?.state==='running') throw new WorkbenchError(409,'TASK_STILL_SETTLING',
          '\u6240\u9009\u7591\u70b9\u4ecd\u5728\u590d\u6838\uff0c\u8bf7\u5f85\u5176\u5b8c\u6210\u540e\u7ee7\u7eed\u603b\u6d41\u7a0b');
        if (child?.run?.state === "cancelled" || run.intent?.action === "restart") run.state = "waiting";
        else {
          await this.context.run(pid, () => this.controlChild(pid, run!, input.action, principal));
          run.state = "running"; delete run.message; delete run.watch;
        }
      } else throw new WorkbenchError(400, "PRODUCTION_ACTION", "\u6b64\u64cd\u4f5c\u5728\u5f53\u524d\u72b6\u6001\u4e0b\u4e0d\u53ef\u7528");
    }
    run.commands = [...run.commands, input.requestId].slice(-200);
    this.service.documents.put(pid, PRODUCT, AUTH, JSON.stringify(principal), auth?.revision || 0);
    this.save(pid, run); this.service.tender.wake(pid);
    return this.view(pid);
  }
  private async controlChild(pid: string, run: Run, action: string, principal: Principal) {
    if (run.phase === "evidence") {
      const evidence = await this.evidence(pid, principal);
      for (const request of [evidence.extract, evidence.match]) if (request.job && !["completed", "cancelled"].includes(request.job.state)) await request.control(action === "resume" && request.job.state === "error" ? "retry" : action);
      return;
    }
    const host = run.phase === "analysis" ? this.service.tender : run.phase === "planning" ? this.service.planning : this.service.manuscript;
    const view = await host.view(pid);
    if (run.phase === "analysis") {
      const recovery = retryableAnalysisIssue(view);
      if (recovery && action === "resume")
        throw new WorkbenchError(409, "TENDER_RECOVERY_REQUIRED", "\u5f53\u524d\u89e3\u8bfb\u6279\u6b21\u5df2\u505c\u6b62\uff0c\u8bf7\u6838\u5bf9\u540e\u660e\u786e\u91cd\u8bd5\u672a\u5b8c\u6210\u6279\u6b21");
      if (recovery && action === "retry") {
        await this.service.tender.command(pid, { requestId: randomUUID(), revision: view.revision, issueId: recovery.id,
          choice: "retry-job", note: "Explicit production retry of unfinished analysis; preserve completed work" }, principal, "decision");
        return;
      }
    }
    if (run.phase === "output") {
      if (action === "retry") { delete run.started.output; delete run.renderId; }
      return;
    }
    const needsAnalysisResume = run.phase === 'analysis' && (view.run?.state === 'waiting' || view.run?.files?.some((file:{role:string;excluded?:boolean})=>file.role==='tender'&&file.excluded));
    const childAction = action === "resume" && view.run?.state !== "paused" && !needsAnalysisResume ? undefined : action;
    if (view.run && !["completed", "cancelled"].includes(view.run.state) && childAction) {
      const chapterId = "writing" in view ? view.writing.find((item: { state: string }) => item.state === "error")?.id : undefined;
      const effective = childAction === "retry" && "writing" in view && view.run.phase === "writing" && !chapterId ? "resume" : childAction;
      await host.command(pid, { requestId: randomUUID(), revision: view.revision, action: effective, ...{ chapterId } }, principal);
    }
  }
  private async evidence(pid: string, principal: Principal) {
    const request = this.service.tender.transport(pid, principal, ["extract_enterprise_facts", "match_enterprise_evidence"]);
    return new EvidenceSession({ evidenceAuthorization: { by: "xiaoyu:production-v1", authorizedBy: principal.sub }, request: async (method: string, path: string, body?: Record<string, unknown>) => path === "/library-selection" && method === "GET" ? { ok: true, status: 200, body: this.service.library.selections(pid, PRODUCT) } : request(method, path, body) }).load();
  }
  private async launch(pid: string, run: Run, action: string, principal: Principal) {
    const phase = run.phase;
    if (!run.intent) { run.intent = { phase, action, requestId: randomUUID() }; this.save(pid, run); }
    if (run.intent.phase !== phase || run.intent.action !== action) throw Error("Unsettled production transition");
    const host = phase === "analysis" ? this.service.tender : phase === "planning" ? this.service.planning : this.service.manuscript;
    const view = await host.view(pid);
    await host.command(pid, { action, revision: view.revision, requestId: run.intent.requestId, ...(run.intent.findingId ? { findingId: run.intent.findingId } : {}) }, principal);
    if (phase === "output") run.renderId = run.intent.requestId;
    run.started[phase] = true; delete run.intent; this.save(pid, run);
  }
  private wait(pid: string, run: Run, message: string, error = false) { run.state = error ? "error" : "waiting"; run.message = message; this.save(pid, run); }
  private next(pid: string, run: Run, phase: string) { run.phase = phase; run.state = "running"; delete run.message; delete run.watch; this.save(pid, run); }
  async approveTask(pid: string, taskId: string, expected: "plan_outline" | "write_chapter", principal: Principal) {
    const run = this.run(pid), auth = this.service.documents.get(pid, PRODUCT, AUTH);
    if (!run || !auth || run.state !== "running" || !samePrincipal(JSON.parse(auth.markdown), principal)) throw Error("Automatic production is not authorized");
    const task = (await this.service.runtime.listTaskInstances(pid)).find((task) => task.id === taskId), checkpoint = task && pendingCheckpoint(task);
    const allowedRule = expected === "plan_outline" ? "outline_review" : "chapter_draft_review";
    if (task && run.approvals.includes(taskId) && !checkpoint && ["completed", "finalizing"].includes(task.state) && task.verification.every((rule) => rule.status === "passed")) return;
    if (!task || task.taskId !== expected || checkpoint?.kind !== "verification_review" || !task.verification.length ||
        task.verification.some((rule) => rule.status !== "passed" && !(rule.id === allowedRule && rule.kind === "human" && rule.status === "pending_human")) ||
        (expected === "write_chapter" && !task.verification.some((rule) => rule.id === "chapter_source_consistency" && rule.status === "passed"))) throw Error("Automatic acceptance requires passed checks");
    const job = this.service.jobs.list(pid, PRODUCT).find((job) => job.steps.some((step) => step.taskInstanceId === taskId));
    const belongs = expected === "plan_outline" ? (await this.service.planning.view(pid)).run?.spec?.id === job?.id : (await this.service.manuscript.view(pid)).writing.some((item: { checkpoints: { taskId: string }[] }) => item.checkpoints.some((entry) => entry.taskId === taskId));
    if (!job || !belongs) throw Error("Checkpoint belongs to another goal");
    this.service.reauthorizeTask(pid, taskId, principal);
    if (!run.approvals.includes(taskId)) { run.approvals = [...run.approvals, taskId].slice(-2000); this.save(pid, run); }
    const harness = await this.service.runtime.createHarness(pid);
    const decided = await harness.decideCheckpoint(taskId, { choice: "approve", checkpointId: checkpoint.id, by: "xiaoyu:production-v1" });
    this.service.tasks.start(pid, decided.id);
  }
  private async acceptSection(pid: string, run: Run, principal: Principal) {
    const view = await this.service.manuscript.view(pid);
    const checkpoint = view.writing.flatMap((item: any) => item.checkpoints)[0];
    if (!checkpoint) return false;
    const job = this.jobs(pid, run).find((job) => job.steps.some((step) => step.taskInstanceId === checkpoint.taskId));
    const step = job?.steps.find((step) => step.taskInstanceId === checkpoint.taskId);
    const task = (await this.service.runtime.listTaskInstances(pid)).find((task) => task.id === checkpoint.taskId);
    if (!step?.context || !task) throw Error("Pinned section unavailable");
    const input = JSON.parse(step.context.markdown);
    const candidate = parseChapter(task.capabilityOutputs.proposal_generation, { ...input, title: input.chapter.title, requirementIds: input.chapter.requirementIds, enterpriseEvidence: input.enterpriseEvidence });
    if (candidate.materialGaps.length) { this.wait(pid, run, "\u8bf7\u8865\u9f50\u672c\u7ae0\u4f01\u4e1a\u8d44\u6599"); return true; }
    if (candidate.markdown.length < Math.max(40, (input.targetCharacters || 0) * 0.65)) { this.wait(pid, run, "\u672c\u8282\u6b63\u6587\u672a\u8fbe\u5230\u5df2\u89c4\u5212\u7684\u7bc7\u5e45\uff0c\u8bf7\u6838\u5bf9\u540e\u4fee\u8ba2"); return true; }
    this.save(pid, run); await this.approveTask(pid, checkpoint.taskId, "write_chapter", principal);
    return true;
  }
  private async checkActivity(pid: string, run: Run) {
    if (["analysis", "output"].includes(run.phase)) return false;
    const tasks = await this.tasksWithProgress(pid);
    const progress = this.jobs(pid, run).filter((job) => !["completed", "cancelled"].includes(job.state)).map((job) => tenderTaskProgress(job, tasks, this.service.tasks)!);
    const current = progress.find((entry) => entry.current)?.current;
    if (!current) { delete run.watch; return false; }
    if (current.taskState === "waiting_human") {
      delete run.watch;
      const task = tasks.find((task) => task.id === current.taskInstanceId);
      if (task && task.verification.some((rule) => rule.status !== "passed" && !(rule.kind === "human" && ["outline_review", "chapter_draft_review"].includes(rule.id) && rule.status === "pending_human"))) {
        this.wait(pid, run, "\u4efb\u52a1\u6821\u9a8c\u5c1a\u672a\u901a\u8fc7\uff0c\u8bf7\u67e5\u770b\u4efb\u52a1\u6838\u9a8c\u7ed3\u679c"); return true;
      }
      return false;
    }
    const token = productionActivityToken(progress);
    if (run.watch?.token !== token) { run.watch = { token, since: new Date().toISOString() }; this.save(pid, run); }
    const timeout = Date.now() - Date.parse(run.watch!.since) > (current.driver === "queued" ? 900000 : 600000);
    if (current.taskState !== "suspended" && !timeout) return false;
    run.state = "error"; run.stopPending = true; run.message = timeout ? "\u4efb\u52a1\u957f\u65f6\u95f4\u65e0\u8fdb\u5c55\uff0c\u5df2\u505c\u6b62\u5e76\u4fdd\u7559\u6210\u679c\uff1b\u8bf7\u6838\u5bf9\u540e\u91cd\u8bd5" : "\u4e0a\u6e38\u8c03\u7528\u5df2\u6302\u8d77\uff0c\u8bf7\u6838\u5bf9\u4efb\u52a1\u9519\u8bef\u540e\u91cd\u8bd5";
    this.save(pid, run); await this.stopJobs(pid, run); delete run.stopPending; this.save(pid, run); return true;
  }
  private async stopJobs(pid: string, run: Run) {
    const tasks = await this.service.runtime.listTaskInstances(pid);
    for (const job of this.jobs(pid, run)) {
      if (["completed", "cancelled"].includes(job.state)) continue;
      const effectiveId = run.phase === "analysis" ? this.service.tender.jobRecovery.effectiveId(pid, job.id) : job.id;
      if (job.state !== "cancelling") await this.service.jobs.control(pid, PRODUCT, effectiveId, "pause");
      for (const step of job.steps) {
        const task = tasks.find((item) => item.id === step.taskInstanceId);
        if (task && ["created", "selecting", "executing", "verifying", "finalizing", "suspended"].includes(task.state))
          await this.service.stopTask(pid, task.id, run.state === "error" ? "production_failure" : run.state === "paused" ? "production_pause" : "production_cancel");
      }
      await this.service.jobs.tick(pid, PRODUCT, effectiveId);
    }
  }
  async recoverStops() {
    for (const project of await this.service.runtime.listProjects()) {
      const run = this.run(project.id);
      if (run && (["paused", "cancelled", "error"].includes(run.state) || run.stopPending)) await this.stopJobs(project.id, run);
    }
  }
  async recover() { for (const project of await this.service.runtime.listProjects()) if (this.active(project.id)) this.service.tender.wake(project.id); }
  async advance(pid: string) {
    if (!this.active(pid)) return;
    await this.service.projectMutation(pid, async () => {
      const run = this.run(pid), auth = this.service.documents.get(pid, PRODUCT, AUTH);
      if (!run || !auth || !this.active(pid)) return;
      const principal = JSON.parse(auth.markdown) as Principal;
      await this.context.run(pid, () => this.service.executionScope(principal, async () => {
      try {
        await this.service.checkProject(pid, true);
        if (await this.checkActivity(pid, run)) return;
        run.state = "running";
        if (run.phase === "analysis") {
          const view = await this.service.tender.view(pid);
          if (view.run?.state === "cancelled") return this.wait(pid, run, "\u62db\u6807\u89e3\u8bfb\u5df2\u53d6\u6d88\uff0c\u8bf7\u660e\u786e\u91cd\u542f\u540e\u7ee7\u7eed");
          if (view.run?.state === "completed") return this.next(pid, run, "planning");
          if (!view.run || run.intent) await this.launch(pid, run, "start", principal);
          else if (["waiting", "paused", "failed", "error"].includes(view.run.state)) this.wait(pid, run, "\u8bf7\u5904\u7406\u62db\u6807\u89e3\u8bfb\u5f85\u529e\u540e\u7ee7\u7eed", view.run.state === "error" ||
            view.run.issues.some((issue: { state: string; type: string }) => issue.state === "open" && ["failure", "timeout"].includes(issue.type)));
        } else if (run.phase === "planning") {
          const view = await this.service.planning.view(pid);
          if (view.run?.state === "completed" && view.plan.approved) return this.next(pid, run, "evidence");
          if (!view.run || run.intent) {
            if (view.plan.outline.length) return this.wait(pid, run, "\u5df2\u6709\u76ee\u5f55\u9700\u8981\u4f60\u786e\u8ba4\uff0c\u4e0d\u4f1a\u81ea\u52a8\u8986\u76d6");
            await this.launch(pid, run, "start", principal);
          } else if (view.run.state === "waiting" && view.candidate?.report.valid && ![...view.candidate.removed, ...view.candidate.changes].some((item: { hasBody: boolean }) => item.hasBody)) {
            this.save(pid, run);
            await this.service.planning.acceptAutomatically(pid, principal);
          } else if (["error", "stale", "paused", "cancelled", "failed"].includes(view.run.state)) this.wait(pid, run, "\u76ee\u5f55\u89c4\u5212\u9700\u8981\u5904\u7406", true);
          else if (view.run.state === "waiting") this.wait(pid, run, "\u76ee\u5f55\u8986\u76d6\u6216\u6821\u9a8c\u5c1a\u672a\u901a\u8fc7");
        } else if (run.phase === "evidence") {
          const evidence = await this.evidence(pid, principal);
          if (evidence.errors.length || evidence.extractStale) return this.wait(pid, run, "\u4f01\u4e1a\u8d44\u6599\u6821\u9a8c\u9700\u8981\u5904\u7406");
          if (!evidence.complete) await evidence.startExtraction();
          else {
            if ([evidence.extract.job, evidence.match.job].some((job) => job && ["error", "cancelled"].includes(job.state))) return this.wait(pid, run, "\u8d44\u6599\u5339\u914d\u4efb\u52a1\u9700\u8981\u5904\u7406", true);
            const pending = evidence.facts.filter((fact) => !fact.decision);
            if (pending.some((fact) => fact.flags.length)) return this.wait(pid, run, "\u4f01\u4e1a\u4e8b\u5b9e\u5b58\u5728\u6709\u6548\u671f\u6216\u51b2\u7a81\u7591\u70b9\uff0c\u8bf7\u5148\u6838\u5bf9");
            if (pending.length) await evidence.decide(pending.map((fact) => fact.id), { ...{ action: "adopt" }, note: "Source-matched unflagged fact; authorized automatic policy production-v1" });
            if (!evidence.match.job || evidence.matchStale) await evidence.startMatching();
            else if (evidence.match.job.state === "completed") {
              if (evidence.recommendations.some((item: { status: string }) => !["available", "not_required"].includes(item.status))) return this.wait(pid, run, "\u8bf7\u8865\u9f50\u4f01\u4e1a\u8bc1\u660e\u6750\u6599\u6216\u6838\u5bf9\u5339\u914d\u5f85\u529e");
              return this.next(pid, run, "writing");
            }
          }
        } else if (run.phase === "writing") {
          const view = await this.service.manuscript.view(pid);
          if (view.run?.state === "completed" && view.run.phase === "writing") return this.next(pid, run, "review");
          if (!run.started.writing || run.intent) await this.launch(pid, run, "start-writing", principal);
          else {
            if (await this.acceptSection(pid, run, principal)) return;
            if (view.writing.some((item: any) => item.materialGaps.length)) this.wait(pid, run, "\u8bf7\u8865\u9f50\u4f01\u4e1a\u8d44\u6599\u540e\u66f4\u65b0\u7ae0\u8282");
            else if (["error", "stale", "paused", "cancelled", "failed"].includes(view.run?.state)) this.wait(pid, run, "\u6b63\u6587\u7f16\u5199\u9700\u8981\u5904\u7406", true);
          }
        } else if (run.phase === "review") {
          const view = await this.service.manuscript.view(pid);
          if (!run.started.review || run.intent) await this.launch(pid, run, run.intent?.action || "start-review", principal);
          else if (view.review.passed && view.run?.state === "completed") return this.next(pid, run, "output");
          else if (view.run?.phase === "writing") {
            if (await this.acceptSection(pid, run, principal)) return;
            if (["error", "paused", "stale"].includes(view.run.state)) this.wait(pid, run, "\u4fee\u8ba2\u9700\u8981\u5904\u7406", true);
          } else if (view.review.ready && !view.review.passed && view.run?.state === "completed") {
            const findings = view.review.findings;
            if (run.revisionRounds < 2 && findings.length && !view.review.uncovered.length && findings.every((finding: any) => ["quality", "omission"].includes(finding.category))) {
              run.intent = { phase: "review", action: "revise-finding", requestId: randomUUID(), findingId: findings[0].id };
              run.revisionRounds++; this.save(pid, run);
              await this.launch(pid, run, "revise-finding", principal);
            } else this.wait(pid, run, "\u5ba1\u6838\u53d1\u73b0\u5f85\u5904\u7406\u95ee\u9898\uff0c\u5df2\u4fdd\u7559\u6b63\u6587\u548c\u62a5\u544a");
          }
          else if (["error", "stale", "paused", "cancelled", "failed"].includes(view.run?.state)) this.wait(pid, run, "\u5ba1\u6838\u9700\u8981\u5904\u7406", true);
        } else if (run.phase === "output") {
          if (!run.started.output || run.intent) await this.launch(pid, run, "render", principal);
          else {
            const job = run.renderId && this.service.renders.get(pid, PRODUCT, run.renderId);
            const readiness = job && job.state === "completed" ? await this.service.manuscript.delivery(pid, run.renderId) : undefined;
            if (readiness?.ready && job && job.state === "completed") {
              for (const format of ["docx", "pdf"]) {
                const file = this.service.renders.file(pid, PRODUCT, run.renderId!, format), bytes = Buffer.from(file.base64, "base64");
                if (bytes.length !== file.size || createHash("sha256").update(bytes).digest("hex") !== file.sha256 || !bytes.subarray(0, format === "pdf" ? 5 : 2).equals(Buffer.from(format === "pdf" ? "%PDF-" : "PK"))) throw Error("Invalid retained output");
              }
              run.state = "completed"; run.message = "\u6807\u4e66\u5df2\u751f\u6210\uff0c\u53ef\u4e0b\u8f7d Word \u548c PDF \u9a8c\u6536"; this.save(pid, run);
            } else if (job && job.state === "failed") this.wait(pid, run, "\u6392\u7248\u5931\u8d25\uff0c\u6b63\u6587\u5df2\u4fdd\u7559", true);
            else if (job && job.state === "completed") {
              console.warn("[bid-delivery-not-ready]", JSON.stringify({ renderId: run.renderId, checks: readiness?.checks.filter(check => !check.ok).map(check => check.id) }));
              this.wait(pid, run, "\u6210\u679c\u68c0\u67e5\u672a\u901a\u8fc7\uff0c\u8bf7\u5904\u7406\u4ea4\u4ed8\u6761\u4ef6");
            }
          }
        }
      } catch { this.wait(pid, run, "\u7f16\u5236\u9047\u5230\u95ee\u9898\uff0c\u8bf7\u67e5\u770b\u672c\u9636\u6bb5\u4efb\u52a1\u8bb0\u5f55\u540e\u91cd\u8bd5", true); }
      finally {
        if (run.state === "error" && run.phase !== "output") {
          run.stopPending = true; this.save(pid, run);
          try { await this.stopJobs(pid, run); delete run.stopPending; this.save(pid, run); } catch { /* Recovery honors the durable stop before task recovery. */ }
        }
      }
      }));
    });
  }
}
