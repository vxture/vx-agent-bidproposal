/** Bounded host review, finalized only through the public Harness checkpoint API. */
import { createHash } from "node:crypto";
import { pendingCheckpoint } from "@vxture/ruyin-core";
import type { AIGatewayPort, TaskInstanceRecord } from "@vxture/ruyin-core";
import type { BidRuntime } from "./service";
import { samePrincipal, type Principal } from "./identity";
import { versionConfiguration } from "./proposal-configuration";

const PRODUCT = "bidproposal", GOAL = "bid_tender_execution";
const allowed = ["analyze_tender_batch", "verify_tender_sources", "reconcile_tender_requirements", "review_tender_issues"];
type Job = NonNullable<ReturnType<BidRuntime["jobs"]["get"]>>;
type Request = Parameters<AIGatewayPort["turn"]>[0];
type Recovery = {
  taskId: string; checkpointId: string; binding: string; attempts: number;
  state: "running" | "passed" | "completed" | "blocked";
  code?: string; reason?: string; updatedAt: string;
};
const key = (id: string) => "runtime_auth_verification_" + id;
export const verificationRecoveryKey = key;
const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
function malformedReviewRule(task: TaskInstanceRecord) {
  const pending=task.verification.filter(v=>v.status!=="passed"),rule=pending[0];
  if (pending.length!==1 || rule?.kind==='human' || rule?.status!=='pending_human' ||
      !/^verification capability answered with "(?:content|tool_calls)", not a verdict$/.test(rule.note || '')) return;
  const complete=task.definition.verification.length===task.verification.length &&
    task.definition.verification.every(rule=>task.verification.filter(v=>v.id===rule.id && v.kind===rule.kind).length===1);
  if (complete) return rule;
}
function recoverableTask(task: TaskInstanceRecord, pid: string) {
  return allowed.includes(task.taskId) && task.state==='waiting_human' && task.workspace===pid &&
    task.checkpoints.filter(c=>!c.decision).length===1 && pendingCheckpoint(task)?.kind==='verification_review' &&
    task.definition.capabilities.every(c=>task.capabilityOutputs[c]?.trim()) && !task.inputs && !task.conversation;
}

export class VerificationRecovery {
  private active = new Map<string, Promise<void>>();
  private closed = false;
  constructor(private service: BidRuntime) {}
  private read(pid: string, id: string): Recovery | undefined {
    const raw = this.service.documents.get(pid, PRODUCT, key(id));
    return raw && JSON.parse(raw.markdown) as Recovery;
  }
  private save(pid: string, value: Recovery) {
    const prior = this.service.documents.get(pid, PRODUCT, key(value.taskId));
    value.updatedAt = new Date().toISOString();
    if (!this.service.documents.put(pid, PRODUCT, key(value.taskId), JSON.stringify(value), prior?.revision || 0))
      throw Error("Verification recovery changed");
    this.service.events.publish({kind:"project", projectId:pid});
  }
  private context(pid: string, task: TaskInstanceRecord, step: Job['steps'][number]) {
    if (!task.contextSet?.length || !step.context) return;
    const context: Request['context']=[];
    for (const meta of task.contextSet) {
      if (meta.documentRevision===undefined || meta.connector!=='project-document') return;
      const doc=this.service.documents.get(pid,PRODUCT,meta.ref);
      if (!doc || doc.revision!==meta.documentRevision) return;
      context.push({type:meta.type,name:meta.name,content:{kind:'text',text:doc.markdown},origin:{kind:'connector',connector:'project-document',source:'project'}});
    }
    if (context.some(c=>(c.content as {text:string}).text===step.context!.markdown)) return context;
  }
  private async input(pid: string, jobId: string, principal: Principal) {
    await this.service.checkProject(pid, true);
    const raw = this.service.documents.get(pid, PRODUCT, GOAL);
    const auth = this.service.documents.get(pid, PRODUCT, "runtime_auth_tender_execution");
    if (!raw || !auth || !samePrincipal(JSON.parse(auth.markdown), principal)) return;
    const goal = JSON.parse(raw.markdown);
    if (!["running", "waiting"].includes(goal.state) || goal.owner !== principal.sub) return;
    const owned = new Set([...(goal.files || []).flatMap((f: {analysisId?:string;reviewId?:string}) => [f.analysisId, f.reviewId]),
      goal.relationship?.id, ...(goal.relationship?.pages || []).map((p: {id:string}) => p.id),
      ...(goal.automaticReviews || []).map((p: {id:string}) => p.id)]);
    const job = this.service.tender.jobRecovery.get(pid, jobId);
    if (!owned.has(jobId) || !job || job.paused || job.cancelRequested || job.state !== "waiting" || !job.contextApproval) return;
    const step = job.steps.find(s => s.state !== "done");
    const task = (await this.service.runtime.listTaskInstances(pid)).find(t => t.id === step?.taskInstanceId);
    if (!step || !task || !recoverableTask(task,pid)) return;
    if (this.service.tasks.isRunning(task.id) || this.service.tasks.isQueued(task.id)) return;
    const rule=malformedReviewRule(task),checkpoint=pendingCheckpoint(task)!;
    const context=this.context(pid,task,step);
    if (!rule || !context) return;
    for (const source of job.sources) {
      const doc = this.service.documents.get(pid, PRODUCT, source.id);
      if (!doc || doc.revision !== source.revision) return;
    }
    const configuration = await versionConfiguration(this.service, pid);
    const request: Request = { product:PRODUCT, workspace:pid, taskId:task.id,
      capability:"verify:" + rule.id, objective:task.definition.objective,
      constraints:task.definition.constraints || [], context, tools:[],
      messages:task.definition.capabilities.map(c => ({role:"assistant" as const,content:task.capabilityOutputs[c]!})) };
    const binding = digest({request, checkpoint, verification:task.verification, job:{id:job.id,requestHash:job.requestHash,step,sources:job.sources},
      goal:{id:goal.id,basisDigest:goal.basisDigest,scope:goal.scope}, configuration,
      sources:this.service.sources.basis(pid).map(f => [f.id,f.hash,f.role,f.sourceRef]) });
    return {request, checkpointId:checkpoint.id, binding};
  }
  /** Called while holding the existing project mutation lock; paid work runs outside it. */
  async recover(pid: string, job: Job, principal: Principal) {
    const input = await this.input(pid, job.id, principal);
    if (!input || this.closed) return;
    const taskId = input.request.taskId, slot = pid + ":" + taskId;
    const saved = this.read(pid, taskId);
    if (this.active.has(slot)) return {state:"processing"};
    if (saved && saved.binding !== input.binding) return {state:"blocked",code:"REVIEW_INPUT_CHANGED"};
    // An ambiguous dispatched call is never replayed after a process restart.
    if (saved?.state === "running") {
      Object.assign(saved, {state:"blocked",code:"REVIEW_INTERRUPTED"}); this.save(pid, saved);
      return {state:"blocked",code:saved.code};
    }
    if (saved?.state === "blocked" || saved?.state === "completed") return {state:saved.state,code:saved.code};
    const record: Recovery = saved || { taskId, checkpointId:input.checkpointId, binding:input.binding,
      attempts:0,state:"running",updatedAt:new Date().toISOString() };
    if (record.state !== "passed") { record.state = "running"; this.save(pid, record); }
    const promise = Promise.resolve().then(() => this.run(pid, job.id, principal, record, input.request))
      .catch(() => { /* The durable attempt remains explicit and will not be silently replayed. */ })
      .finally(() => { this.active.delete(slot); this.service.tender.wake(pid); });
    this.active.set(slot, promise);
    return {state:"processing"};
  }
  private async run(pid: string, jobId: string, principal: Principal, record: Recovery, request: Request) {
    while (record.state !== "passed" && record.attempts < 2 && !this.closed) {
      record.attempts++; this.save(pid, record);
      this.service.reauthorizeTask(pid, record.taskId, principal);
      try {
        const reply = await this.service.gateway.turn(request);
        if (this.closed) return;
        if (reply.kind === "verdict") {
          record.state = reply.passed ? "passed" : "blocked";
          record.code = reply.passed ? undefined : "REVIEW_REJECTED";
          record.reason = reply.reason?.slice(0,1600);
          this.save(pid, record);
          break;
        }
        if (record.attempts >= 2) { record.state = "blocked"; record.code = "REVIEW_FORMAT_REQUIRED"; }
        this.save(pid, record);
      } catch {
        if (this.closed) return;
        record.state = "blocked"; record.code = "REVIEW_CALL_FAILED"; this.save(pid, record); break;
      }
    }
    if (record.state !== "passed" || this.closed) return;
    await this.service.projectMutation(pid, async () => {
      const current = await this.input(pid, jobId, principal);
      if (!current || current.binding !== record.binding) {
        record.state = "blocked"; record.code = "REVIEW_INPUT_CHANGED"; this.save(pid, record); return;
      }
      const harness = await this.service.runtime.createHarness(pid);
      const task = await harness.decideCheckpoint(record.taskId, {choice:"approve",checkpointId:record.checkpointId,by:"xiaoyu:verification-recovery-v1"});
      record.state = "completed"; this.save(pid, record);
      this.service.tasks.start(pid, task.id);
    });
  }
  async settled() { await Promise.all(this.active.values()); }
  isActive(pid: string, id: string) { return this.active.has(pid+":"+id); }
  close() { this.closed = true; }
}
