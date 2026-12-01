import { createHash, randomUUID } from "node:crypto";
import type { BackgroundJob, JobInput } from "@vxture/ruyin-node-runtime";
import type { BidRuntime } from "./service";
import { samePrincipal, WorkbenchError, type Principal } from "./identity";

const PRODUCT = "bidproposal", prefix = "runtime_auth_tender_residual_";
type Recovery = { sourceId: string; spec: JobInput; steps: BackgroundJob["steps"]; previous: string[]; contractHash: string; results: Record<string, string>; ready: boolean };
const digest = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");

/** A logical view over immutable old results and an ordinary residual runtime job. */
export class TenderJobRecovery {
  constructor(private service: BidRuntime) {}
  private read(pid: string, id: string): Recovery | undefined {
    const doc = this.service.documents.get(pid, PRODUCT, prefix + id);
    return doc && JSON.parse(doc.markdown);
  }
  effectiveId(pid: string, id: string) { return this.read(pid, id)?.spec.id || id; }
  get(pid: string, id: string): (BackgroundJob & { recoveryPending?: boolean }) | undefined {
    const original = this.service.jobs.get(pid, PRODUCT, id), record = this.read(pid, id);
    if (!original || !record) return original;
    const residual = this.service.jobs.get(pid, PRODUCT, record.spec.id);
    if (!residual && record.ready && record.spec.steps.length)
      throw new WorkbenchError(409, "TENDER_RECOVERY_CHANGED", "\u5df2\u63a5\u53d7\u7684\u6062\u590d\u4efb\u52a1\u8bb0\u5f55\u7f3a\u5931\uff0c\u8bf7\u5148\u6838\u5bf9\uff0c\u4e0d\u4f1a\u81ea\u52a8\u91cd\u53d1");
    if (!residual && record.spec.steps.length) return { ...original, recoveryPending: true }; // Reads never dispatch.
    const steps = record.steps.map(step => step.state === "done" ? step : residual?.steps.find(next => next.id === step.id));
    if (steps.some(step => !step)) throw new WorkbenchError(409, "TENDER_RECOVERY_CHANGED", "\u6062\u590d\u8bb0\u5f55\u4e0d\u5b8c\u6574\uff0c\u8bf7\u6838\u5bf9\u540e\u91cd\u8bd5");
    return { ...original, ...residual, id, steps: steps as BackgroundJob["steps"], recoveryPending: !record.ready,
      ...(!record.spec.steps.length ? { state: "completed", paused: false, cancelRequested: false } : {}) };
  }
  list(pid: string) {
    const jobs = this.service.jobs.list(pid, PRODUCT), hidden = new Set<string>();
    for (const job of jobs) {
      const record = this.read(pid, job.id);
      if (record) { hidden.add(record.spec.id); for (const id of record.previous) hidden.add(id); }
    }
    return jobs.filter(job => !hidden.has(job.id)).map(job => this.get(pid, job.id)!);
  }
  async assertSettled(pid: string, ids: string[]) {
    const tasks = await this.service.runtime.listTaskInstances(pid);
    for (const id of ids) {
      const job = this.get(pid, id);
      if (!job) continue;
      if (job.state === "cancelling" || job.steps.some(s => s.state === "submitting" && !s.taskInstanceId))
        throw new WorkbenchError(409, "TASK_STILL_SETTLING", "\u4e0a\u4e00\u6b21\u8c03\u5ea6\u5c1a\u672a\u786e\u8ba4\u505c\u6b62\uff0c\u8bf7\u5148\u6838\u5bf9\u4efb\u52a1\u8bb0\u5f55");
      for (const step of job.steps) {
        const task = tasks.find(t => t.id === step.taskInstanceId);
        if (step.taskInstanceId && !task || task && (this.service.tasks.isRunning(task.id) || this.service.tasks.isQueued(task.id) ||
          !["completed", "failed", "cancelled", "rejected"].includes(task.state)))
          throw new WorkbenchError(409, "TASK_STILL_SETTLING", "\u4e0a\u4e00\u6b21\u6267\u884c\u5c1a\u672a\u505c\u6b62\uff0c\u8bf7\u5148\u6838\u5bf9\u4efb\u52a1\u8bb0\u5f55");
      }
    }
  }
  private async validate(pid: string, record: Recovery) {
    const project = await this.service.runtime.openProject(pid);
    if (digest(project.contract) !== record.contractHash)
      throw new WorkbenchError(409, "TENDER_RECOVERY_CHANGED", "\u4efb\u52a1\u89c4\u5219\u5df2\u53d8\u5316\uff0c\u8bf7\u6838\u5bf9\u540e\u91cd\u65b0\u7f16\u5236");
    for (const source of record.spec.sources)
      if (this.service.documents.get(pid, PRODUCT, source.id)?.revision !== source.revision)
        throw new WorkbenchError(409, "TENDER_RECOVERY_CHANGED", "\u4efb\u52a1\u4f9d\u636e\u5df2\u53d8\u5316\uff0c\u5df2\u5b8c\u6210\u7ed3\u679c\u4fdd\u7559");
    const tasks = await this.service.runtime.listTaskInstances(pid);
    const owners = new Map(this.service.jobs.list(pid, PRODUCT).flatMap(job =>
      job.steps.filter(step => step.taskInstanceId).map(step => [step.taskInstanceId, { job, step }] as const)));
    for (const step of record.steps.filter(s => s.state === "done")) {
      const task = tasks.find(t => t.id === step.taskInstanceId);
      const result = step.resultDocument && this.service.documents.get(pid, PRODUCT, step.resultDocument);
      const saved = result && JSON.parse(result.markdown);
      const owner = owners.get(step.taskInstanceId), job = owner?.job, bound = owner?.step;
      if (!task || task.workspace !== pid || task.taskId !== step.taskId || task.state !== "completed" ||
        !job || job.contractHash !== record.contractHash || JSON.stringify(job.sources) !== JSON.stringify(record.spec.sources) ||
        !bound || digest(bound) !== digest(step) || task.requestKey !== `job:${job.id}:${step.id}${step.attempt ? ":retry" + step.attempt : ""}` ||
        !task.contextConfirmed || task.contextSet?.length !== 1 || task.contextSet[0]?.ref !== step.context?.id ||
        task.definition.verification.length !== task.verification.length ||
        task.definition.verification.some(rule => task.verification.filter(v => v.id === rule.id && v.kind === rule.kind && v.status === "passed").length !== 1) ||
        !result || saved.verified !== true || saved.taskInstanceId !== task.id || saved.taskId !== task.taskId ||
        digest(saved.content) !== digest(task.result?.content ?? task.capabilityOutputs) ||
        record.results[step.resultDocument!] !== digest(result.markdown))
        throw new WorkbenchError(409, "TENDER_RESULT_UNVERIFIED", "\u65e7\u7ed3\u679c\u672a\u5b8c\u6210\u6838\u9a8c\uff0c\u4e0d\u80fd\u4f5c\u4e3a\u5df2\u5b8c\u6210\u6b65\u9aa4\u590d\u7528");
    }
  }
  /** Called only by an explicit, scoped retry; pending intent is persisted before dispatch. */
  async recover(pid: string, id: string, principal: Principal) {
    const auth = this.service.documents.get(pid, PRODUCT, "runtime_auth_tender_execution");
    const raw = this.service.documents.get(pid, PRODUCT, "bid_tender_execution"), goal = raw && JSON.parse(raw.markdown);
    const owned = new Set([...(goal?.files || []).flatMap((f: {analysisId?:string;reviewId?:string}) => [f.analysisId,f.reviewId]),
      goal?.relationship?.id, ...(goal?.relationship?.pages || []).map((p: {id:string}) => p.id)]);
    if (!auth || !samePrincipal(JSON.parse(auth.markdown), principal) || goal?.owner !== principal.sub ||
        !["running", "waiting"].includes(goal.state) || !owned.has(id))
      throw new WorkbenchError(403, "TENDER_OWNER_CHANGED", "\u53ea\u80fd\u6062\u590d\u672c\u4eba\u6388\u6743\u76ee\u6807\u4e2d\u7684\u4efb\u52a1");
    let record = this.read(pid, id);
    const current = this.get(pid, id);
    if (!current) throw new WorkbenchError(404, "JOB_NOT_FOUND", "\u539f\u4efb\u52a1\u4e0d\u53ef\u7528");
    const pending = record && !record.ready;
    if (!pending) await this.assertSettled(pid, [id]);
    if (!pending) {
      if (current.state !== "cancelled") return current;
      const unfinished = current.steps.filter(s => s.state !== "done");
      const previous = record ? [...record.previous, record.spec.id] : [];
      if (previous.length >= 30) throw new WorkbenchError(409, "TENDER_RECOVERY_LIMIT", "\u672c\u4efb\u52a1\u6062\u590d\u6b21\u6570\u8fc7\u591a\uff0c\u8bf7\u6838\u5bf9\u4efb\u52a1\u8bb0\u5f55");
      record = { sourceId: id, contractHash: current.contractHash, previous, ready: false,
        results: Object.fromEntries(current.steps.filter(s => s.state === "done").map(s =>
          [s.resultDocument!, digest(this.service.documents.get(pid, PRODUCT, s.resultDocument!)?.markdown)])),
        steps: structuredClone(current.steps), spec: { id: randomUUID(), label: current.label,
          sources: structuredClone(current.sources), steps: unfinished.map(s => ({ id: s.id, taskId: s.taskId, ...(s.context ? { context: structuredClone(s.context) } : {}) })) } };
      await this.validate(pid, record);
      const old = this.service.documents.get(pid, PRODUCT, prefix + id), markdown = JSON.stringify(record);
      if (Buffer.byteLength(markdown) > 1024 * 1024 || !this.service.documents.put(pid, PRODUCT, prefix + id, markdown, old?.revision || 0))
        throw new WorkbenchError(409, "TENDER_RECOVERY_CHANGED", "\u6062\u590d\u8bb0\u5f55\u5df2\u53d8\u5316\uff0c\u8bf7\u5237\u65b0\u540e\u91cd\u8bd5");
    }
    await this.validate(pid, record!);
    if (record!.spec.steps.length) {
      const job = await this.service.startJob(pid, record!.spec, principal);
      if (!job.contextApproval && !["completed", "cancelled", "error"].includes(job.state))
        await this.service.jobs.approveContext(pid, PRODUCT, job.id, job.requestHash);
    }
    record!.ready = true;
    const old = this.service.documents.get(pid, PRODUCT, prefix + id)!;
    if (!this.service.documents.put(pid, PRODUCT, prefix + id, JSON.stringify(record), old.revision))
      throw new WorkbenchError(409, "TENDER_RECOVERY_CHANGED", "\u6062\u590d\u8bb0\u5f55\u5df2\u53d8\u5316\uff0c\u8bf7\u6838\u5bf9\u540e\u91cd\u8bd5");
    return this.get(pid, id)!;
  }
}
