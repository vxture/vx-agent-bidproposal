import { createHash } from "node:crypto";
import {
  TenderExecution,
  TENDER_EXECUTION,
  relationshipJobIds,
} from "@bidproposal/workbench/tender";
import { protectStructuredMatrix } from "@bidproposal/workbench/tender-structure";
import { pendingCheckpoint } from "@vxture/ruyin-core";
import type { BidRuntime } from "./service";
import { taskFailureKey } from "./execution-failure";
import { taskTraceKey, taskStopKey, safeExecutionTrace, type TaskStopReason } from "./execution-trace";
import { versionConfiguration } from "./proposal-configuration";
import { WorkbenchError, samePrincipal, type Principal } from "./identity";
import { tenderTaskProgress } from "./tender-task-progress";
import { VerificationRecovery, verificationRecoveryKey } from "./verification-recovery";
import { TenderAutomaticReview } from "./tender-automatic-review";
import { TenderJobRecovery } from "./tender-job-recovery";
const PRODUCT = "bidproposal",
  AUTH = "runtime_auth_tender_execution";
type Command = {
  requestId: string;
  revision: number;
  action?: string;
  issueId?: string;
  issueIds?: string[];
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
  private readonly versionOnlyPolicy: string;
  readonly verificationRecovery: VerificationRecovery;
  readonly automaticReview: TenderAutomaticReview;
  readonly jobRecovery: TenderJobRecovery;
  constructor(
    private service: BidRuntime,
    contract: unknown,
  ) {
    this.verificationRecovery = new VerificationRecovery(service);
    this.automaticReview = new TenderAutomaticReview(service);
    this.jobRecovery = new TenderJobRecovery(service);
    this.policy = createHash("sha256")
      .update(JSON.stringify({ contract, parser: "reader-v1", schema: 1 }))
      .digest("hex");
    // Exactly the previous contract with only its product version changed. Semantic
    // changes cannot match this fingerprint and still invalidate the old goal.
    const previous = structuredClone(contract) as { product: { version: string } };
    previous.product.version = "1.17.2";
    this.versionOnlyPolicy = createHash("sha256")
      .update(JSON.stringify({ contract: previous, parser: "reader-v1", schema: 1 }))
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
    const saved = this.document(pid, TENDER_EXECUTION);
    const policy = saved && JSON.parse(saved.markdown).policy === this.versionOnlyPolicy
      ? this.versionOnlyPolicy : this.policy;
    return new TenderExecution({
      policy,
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
      stopJob: (jobId: string) => this.stopForRetry(pid, jobId, "inactivity_timeout"),
      assertRestart: async (ids: string[]) => {
        const run = saved && JSON.parse(saved.markdown);
        if (this.automaticReview.busy(pid) || (run?.automaticReviews || []).some((review: {operationId?:string}) =>
          review.operationId && this.automaticReview.read(pid, review.operationId)?.state === "processing"))
          throw new WorkbenchError(409, "TASK_STILL_SETTLING", "\u4e0a\u4e00\u6b21\u81ea\u52a8\u590d\u6838\u5c1a\u672a\u786e\u8ba4\u7ed3\u675f\uff0c\u8bf7\u5148\u6838\u5bf9\u6267\u884c\u8bb0\u5f55");
        await this.jobRecovery.assertSettled(pid, ids);
      },
      recoverVerification: principal ? (job: Parameters<VerificationRecovery["recover"]>[1]) => this.verificationRecovery.recover(pid, job, principal) : undefined,
      automaticReview: principal ? (plan: Parameters<TenderAutomaticReview["review"]>[1], objective: string, constraints: string[], id?: string) =>
        this.automaticReview.review(pid,plan,objective,constraints,principal,id) : undefined,
      assertReviewRetry: async () => {
        const tasks=await service.runtime.listTaskInstances(pid);
        const jobs=this.jobRecovery.list(pid);
        await this.jobRecovery.assertSettled(pid,jobs.map(job=>job.id));
        const busy=jobs.some(job=>['running','queued'].includes(tenderTaskProgress(job,tasks,service.tasks)?.current?.driver || '') ||
          !job.paused && !['completed','error','cancelled','failed'].includes(job.state) && job.steps.some(step=>step.state!=='done'));
        if(service.production.active(pid) || this.automaticReview.busy(pid) || busy)throw new WorkbenchError(409,'TASK_STILL_SETTLING',
          '\u5f53\u524d\u4ecd\u6709 AI \u4efb\u52a1\u5728\u6267\u884c\uff0c\u8bf7\u5f85\u5176\u7ed3\u675f\u540e\u91cd\u8bd5\u6240\u9009\u4e8b\u9879');
      },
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
                ? { items: this.jobRecovery.list(pid) }
                : this.jobRecovery.get(pid, parts[1]!);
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
            if (body?.action === "retry") {
              value = await this.retryJob(pid, parts[1]!, principal, taskIds);
              return { ok: true, status: 200, body: value };
            }
            if (["retry", "resume"].includes(String(body?.action)))
              service.reauthorizeJob(pid, this.jobRecovery.effectiveId(pid, parts[1]!), principal);
            await service.jobs.control(
              pid,
              PRODUCT,
              this.jobRecovery.effectiveId(pid, parts[1]!),
              body?.action as never,
            );
            value = this.jobRecovery.get(pid, parts[1]!);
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
  /** Pause dispatch, then stop only the owning task; keep the job retryable. */
  async stopOwnedJobs(pid: string, ids: string[], allowed: string[]) {
    const tasks = await this.service.runtime.listTaskInstances(pid);
    for (const id of new Set(ids)) {
      const job = this.jobRecovery.get(pid, id);
      if (!job || ["completed", "cancelled"].includes(job.state) || !job.steps.every((step) => allowed.includes(step.taskId))) continue;
      const current = job.steps.find((step) => step.state !== "done"), task = tasks.find((task) => task.id === current?.taskInstanceId);
      if (task && ["created", "selecting", "executing", "verifying", "finalizing", "suspended"].includes(task.state)) await this.stopForRetry(pid, id, "startup_paused");
      else if (!job.paused && job.state !== "error") await this.service.jobs.control(pid, PRODUCT, this.jobRecovery.effectiveId(pid, id), "pause");
    }
  }
  private async stopForRetry(pid: string, id: string, reason: TaskStopReason) {
    const effectiveId = this.jobRecovery.effectiveId(pid, id);
    let job = this.jobRecovery.get(pid, id);
    if (!job) throw new WorkbenchError(404, "JOB_NOT_FOUND", "Job unavailable");
    if (["completed", "cancelled"].includes(job.state)) return job;
    if (job.state !== "error" && !job.paused) await this.service.jobs.control(pid, PRODUCT, effectiveId, "pause");
    job = this.jobRecovery.get(pid, id)!;
    const step = job.steps.find((step) => step.state !== "done");
    if (step?.taskInstanceId) {
      const task = (await this.service.runtime.listTaskInstances(pid)).find((task) => task.id === step.taskInstanceId);
      if (task && !["completed", "failed", "cancelled"].includes(task.state))
        await this.service.stopTask(pid, task.id, reason);
    }
    // Public tick observes a cancelled task as job error; retry never accepts cancelled jobs.
    await this.service.jobs.tick(pid, PRODUCT, effectiveId);
    return this.jobRecovery.get(pid, id)!;
  }
  private async retryJob(pid: string, id: string, principal: Principal, allowed: string[]): Promise<NonNullable<ReturnType<TenderJobRecovery["get"]>>> {
    const job = this.jobRecovery.get(pid, id);
    if (!job || job.steps.some((step) => !allowed.includes(step.taskId)))
      throw new WorkbenchError(403, "TENDER_TASK_REQUIRED", "This goal cannot retry an unrelated job");
    if (job.state === "cancelled" || job.recoveryPending) {
      const recovered = await this.jobRecovery.recover(pid, id, principal);
      // An accepted residual may have been paused before the original response arrived.
      // Finish that same intent, then apply this explicit retry through ordinary controls.
      if (["error", "paused"].includes(recovered.state)) return this.retryJob(pid, id, principal, allowed);
      return recovered;
    }
    const effectiveId = this.jobRecovery.effectiveId(pid, id);
    this.service.reauthorizeJob(pid, effectiveId, principal);
    const step = job.steps.find((step) => step.state !== "done");
    const task = step?.taskInstanceId && (await this.service.runtime.listTaskInstances(pid)).find((task) => task.id === step.taskInstanceId);
    if (task && !this.service.tasks.isRunning(task.id) && !this.service.tasks.isQueued(task.id) &&
        !job.cancelRequested && job.paused && task.state === "waiting_human" &&
        pendingCheckpoint(task)?.kind === "context_confirm" && !Object.keys(task.capabilityOutputs).length &&
        job.contextApproval?.requestHash === job.requestHash && job.contextApproval.contractHash === job.contractHash) {
      // No model work has started. The runtime rechecks the exact approved context before continuing.
      await this.service.jobs.control(pid, PRODUCT, effectiveId, "resume");
      return this.jobRecovery.get(pid, id)!;
    }
    if (task && (this.service.tasks.isRunning(task.id) || this.service.tasks.isQueued(task.id) ||
        task.state !== "suspended" && !["completed", "failed", "cancelled"].includes(task.state)))
      throw new WorkbenchError(409, "TASK_STILL_SETTLING", "\u4e0a\u4e00\u6279\u4ecd\u5728\u505c\u6b62\u6216\u7b49\u5f85\u786e\u8ba4\uff0c\u8bf7\u5148\u67e5\u770b\u4efb\u52a1\u8bb0\u5f55");
    const settled = await this.stopForRetry(pid, id, "explicit_retry");
    if (settled.state === "completed") return settled;
    if (settled.state === "error") {
      await this.service.jobs.control(pid, PRODUCT, effectiveId, "retry");
      return this.jobRecovery.get(pid, id)!;
    }
    if (settled.state === "paused" && !settled.cancelRequested) {
      const pending = settled.steps.find((step) => step.state !== "done");
      if (!pending?.taskInstanceId) {
        await this.service.jobs.control(pid, PRODUCT, effectiveId, "resume");
        return this.jobRecovery.get(pid, id)!;
      }
    }
    throw new WorkbenchError(409, "TASK_STILL_SETTLING", "\u8be5\u4f5c\u4e1a\u6682\u65f6\u65e0\u6cd5\u91cd\u8bd5\uff0c\u8bf7\u6838\u5bf9\u5b9e\u9645\u505c\u6b62\u72b6\u6001");
  }
  async view(pid: string) {
    await this.service.checkProject(pid);
    return this.withProgress(pid, await this.controller(pid).view());
  }
  private async withProgress(pid: string, value: Awaited<ReturnType<TenderExecution["view"]>>) {
    const jobs = this.jobRecovery.list(pid);
    const readings = this.service.readings.list(pid, PRODUCT);
    const tasks = (await this.service.runtime.listTaskInstances(pid)).map((task) => {
      const saved = this.document(pid, taskFailureKey(task.id));
      const trace = this.document(pid, taskTraceKey(task.id));
      const stop = this.document(pid, taskStopKey(task.id));
      const recovery = this.document(pid, verificationRecoveryKey(task.id));
      return { ...task, ...(saved ? { executionFailure: JSON.parse(saved.markdown) } : {}),
        ...(trace ? { executionTrace: JSON.parse(trace.markdown) } : {}), ...(stop ? { executionStop: JSON.parse(stop.markdown) } : {}),
        ...(recovery ? { verificationRecovery: (() => { const r = JSON.parse(recovery.markdown); return {state:r.state==='running' && !this.verificationRecovery.isActive(pid,task.id) ? 'interrupted' : r.state,attempts:r.attempts,code:r.code,updatedAt:r.updatedAt}; })() } : {}) };
    });
    const summarize = (job: (typeof jobs)[number] | undefined) => tenderTaskProgress(job, tasks, this.service.tasks);
    const relationship = value.run?.relationship;
    const reviewPages = relationship?.pages as {id:string;start:number;count:number}[] | undefined;
    const pageIndex = relationship?.page || 0;
    const current = summarize(jobs.find(job => job.id === (reviewPages?.[pageIndex]?.id || relationship?.id)));
    const relationships = !reviewPages ? current : {
      ...current,
      state: current?.state === 'completed' && pageIndex < reviewPages.length - 1 ? 'running' : current?.state || 'pending',
      completed: reviewPages.reduce((sum,page) => sum + (jobs.find(job => job.id === page.id)?.steps.filter(step => step.state === 'done').length || 0),0),
      total: relationship.total,
      current: current?.current ? {...current.current,batch:reviewPages[pageIndex]!.start+current.current.batch} : null,
    };
    return {
      ...value,
      progress: {
        autoReviewEnabled: true,
        automatic: (value.run?.automaticReviews || []).filter((entry: {basisDigest:string})=>entry.basisDigest===value.run.basisDigest)
          .map((entry: {id:string;operationId?:string;state:string;issueIds:string[]})=>{
            const op = entry.operationId && this.automaticReview.read(pid,entry.operationId);
            const trace = entry.operationId && this.document(pid,taskTraceKey(entry.operationId));
            return {id:entry.id,operationId:entry.operationId,state:entry.state==='processing' && op ? op.state : entry.state,issues:entry.issueIds.length,
              phase:op && op.phase,active:!!entry.operationId && this.automaticReview.isActive(entry.operationId),
              trace:trace ? safeExecutionTrace(JSON.parse(trace.markdown)) : undefined};
          }),
        files: (value.run?.files || []).map((file: { id: string; readingId: string; analysisId: string; reviewId: string }) => {
          const reading = readings.find((item) => item.id === file.readingId);
          const analysis = jobs.filter((job) => job.steps.some((step) => step.taskId === "analyze_tender_batch") &&
            job.sources.some((source) => source.id === "bid_analysis_manifest_" + file.analysisId))
            .sort((a, b) => a.createdAt.localeCompare(b.createdAt)).at(-1);
          return {
            fileId: file.id,
            reading: reading ? { state: reading.state, units: reading.units } : null,
            analysis: summarize(analysis),
            verification: summarize(jobs.find((job) => job.id === file.reviewId)),
          };
        }),
        relationships,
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
    if (mode === "command") this.service.production.guardChild(pid, input.action);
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
        e.status === 409 && !["TENDER_RECOVERY_REQUIRED", "TASK_STILL_SETTLING", "MAIN_SOURCE_REQUIRED"].includes(e.code)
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
  wake(pid: string) { this.schedule(pid, 100); }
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
    if (!this.closed) await this.service.production.advance(pid);
    const saved = !this.closed && this.document(pid, TENDER_EXECUTION);
    if (
      (saved && this.shouldAdvance(JSON.parse(saved.markdown))) || (!this.closed && this.service.production.active(pid))
    )
      this.schedule(
        pid,
        saved && JSON.parse(saved.markdown).state === "completed" && !this.service.production.active(pid) ? 15000 : 1800,
      );
  }
  private shouldAdvance(run: { state: string; issues?: { type: string; state: string; stopRequested?: boolean }[] }) {
    const blocked = run.state === "waiting" && run.issues?.some(issue =>
      issue.type === "failure" && issue.state === "open" && !(issue as {jobId?: string}).jobId);
    return !blocked && !["cancelled", "failed"].includes(run.state) && (run.state !== "paused" ||
      !!run.issues?.some((issue) => issue.type === "timeout" && issue.state === "open" && !issue.stopRequested));
  }
  /** Honour durable timeout stops before the generic startup sweep can recover paid work. */
  async recoverStops() {
    for (const project of await this.service.runtime.listProjects()) {
      const raw = this.document(project.id, TENDER_EXECUTION);
      if (!raw) continue;
      const run = JSON.parse(raw.markdown) as { state: string; files?: { analysisId?: string; reviewId?: string }[]; relationship?: { id: string; pages?:{id:string}[] }; issues?: { type: string; state: string; jobId: string }[] };
      if (run.state === "paused") {
        const ids = new Set([...(run.files || []).flatMap((file) => [file.analysisId, file.reviewId]), ...relationshipJobIds(run.relationship)].filter((id): id is string => !!id));
        const tasks = await this.service.runtime.listTaskInstances(project.id);
        for (const id of ids) {
          const job = this.jobRecovery.get(project.id, id), step = job?.steps.find((step) => step.state !== "done");
          const task = tasks.find((task) => task.id === step?.taskInstanceId);
          if (task && ["created", "selecting", "executing", "verifying", "finalizing", "suspended"].includes(task.state))
            await this.stopForRetry(project.id, id, run.issues?.some((issue) => issue.type === "timeout" && issue.state === "open" && issue.jobId === id) ? "inactivity_timeout" : "startup_paused");
        }
      }
      for (const issue of run.issues || []) {
        if (issue.type !== "timeout" || issue.state !== "open") continue;
        const job = this.jobRecovery.get(project.id, issue.jobId);
        if (!job || ["completed", "cancelled"].includes(job.state)) continue;
        await this.stopForRetry(project.id, job.id, "inactivity_timeout");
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
    this.verificationRecovery.close();
    this.automaticReview.close();
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
  }
}
