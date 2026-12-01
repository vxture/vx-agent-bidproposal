/** Durable source review operations using the existing authenticated AI gateway. */
import { randomUUID, createHash } from "node:crypto";
import type { AIGatewayPort } from "@vxture/ruyin-core";
import type { BidRuntime } from "./service";
import { samePrincipal, type Principal } from "./identity";
import { AUTO_REVIEW_POLICY } from "@bidproposal/workbench/tender";

const PRODUCT = "bidproposal", key = (id: string) => "runtime_auth_source_review_" + id;
type Plan = {policy?:string;inputDigest:string;goalId:string;basisDigest:string;scope:string;fileId:string;sourceHash:string;issues:unknown[]};
type Operation = {id:string;inputDigest:string;goalId:string;basisDigest:string;fileId:string;sourceHash:string;
  state:"processing"|"completed"|"blocked";phase:"generation"|"verification";attempts:number;
  content?:string;code?:string;createdAt:string;updatedAt:string;verified?:boolean};
type Request = Parameters<AIGatewayPort["turn"]>[0];

export class TenderAutomaticReview {
  private active = new Map<string,Promise<void>>();
  private projects = new Map<string,string>();
  private closed = false;
  constructor(private service: BidRuntime) {}
  read(pid: string, id: string): Operation | undefined {
    const raw = this.service.documents.get(pid,PRODUCT,key(id));
    return raw && JSON.parse(raw.markdown) as Operation;
  }
  private save(pid: string, value: Operation) {
    const prior = this.service.documents.get(pid,PRODUCT,key(value.id));
    value.updatedAt = new Date().toISOString();
    if (!this.service.documents.put(pid,PRODUCT,key(value.id),JSON.stringify(value),prior?.revision || 0)) throw Error('Source review operation changed');
    this.service.events.publish({kind:'project',projectId:pid});
  }
  private authorized(pid: string, plan: Plan, principal: Principal) {
    const raw = this.service.documents.get(pid,PRODUCT,'bid_tender_execution');
    const auth = this.service.documents.get(pid,PRODUCT,'runtime_auth_tender_execution');
    if (!raw || !auth || !samePrincipal(JSON.parse(auth.markdown),principal)) return false;
    const run = JSON.parse(raw.markdown);
    return run.owner===principal.sub && ['running','waiting'].includes(run.state) && run.id===plan.goalId &&
      run.basisDigest===plan.basisDigest && run.scope===plan.scope &&
      run.files.some((f: {id:string;hash:string;excluded?:boolean})=>f.id===plan.fileId && f.hash===plan.sourceHash && !f.excluded) &&
      this.service.sources.basis(pid).some(f=>f.id===plan.fileId && f.hash===plan.sourceHash);
  }
  async review(pid: string, plan: Plan, objective: string, constraints: string[], principal: Principal, operationId?: string) {
    await this.service.checkProject(pid,true);
    if (plan.policy!==AUTO_REVIEW_POLICY) return {state:'blocked',code:'REVIEW_POLICY_CHANGED'};
    const {inputDigest,...payload}=plan;
    if (Buffer.byteLength(JSON.stringify(plan))>32000 || createHash('sha256').update(JSON.stringify(payload)).digest('hex')!==inputDigest)
      return {state:'blocked',code:'REVIEW_INPUT_CHANGED'};
    if (!this.authorized(pid,plan,principal) || this.closed) return {state:'blocked',code:'REVIEW_SCOPE_CHANGED'};
    const id = operationId || 'ar_' + randomUUID().replaceAll('-','');
    let record = this.read(pid,id);
    if (record && record.inputDigest!==plan.inputDigest) return {id,state:'blocked',code:'REVIEW_INPUT_CHANGED'};
    if (record && !this.active.has(id)) {
      if (record.state==='processing') { record.state='blocked'; record.code='REVIEW_INTERRUPTED'; this.save(pid,record); }
      return {...record};
    }
    if (record) return {id,state:record.state};
    record = {id,inputDigest:plan.inputDigest,goalId:plan.goalId,basisDigest:plan.basisDigest,fileId:plan.fileId,sourceHash:plan.sourceHash,
      state:'processing',phase:'generation',attempts:0,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};
    this.save(pid,record);
    // The operation has its own correlation and pinned goal identity, never an invented kernel task.
    const authKey = 'runtime_auth_task_' + id;
    if (!this.service.documents.put(pid,PRODUCT,authKey,JSON.stringify(principal),0)) throw Error('Review identity already exists');
    const request: Request = {product:PRODUCT,workspace:pid,taskId:id,capability:'requirement_analysis',objective,constraints,
      context:[{type:'source_exception_review',name:'Pinned source doubts with neighboring evidence',content:{kind:'text',text:JSON.stringify(plan)},
        origin:{kind:'connector',connector:'project-document',source:'project'}}],messages:[],tools:[]};
    const value = record;
    const pending = Promise.resolve().then(()=>this.run(pid,plan,principal,value,request))
      .catch(()=>{ /* Durable ambiguous attempts are never replayed on restart. */ })
      .finally(()=>{this.active.delete(id);this.projects.delete(id);this.service.tender.wake(pid);});
    this.active.set(id,pending);
    this.projects.set(id,pid);
    return {id,state:record.state};
  }
  private async run(pid: string, plan: Plan, principal: Principal, record: Operation, request: Request) {
    try {
      record.attempts++; this.save(pid,record);
      const generated = await this.service.gateway.turn(request);
      if (this.closed) return;
      if (generated.kind!=='content' || Buffer.byteLength(generated.content)>100000) throw Error('REVIEW_RESULT_INVALID');
      record.content=generated.content; record.phase='verification'; record.attempts=0; this.save(pid,record);
      const review: Request = {...request,capability:'verify:tender_exception_check',messages:[{role:'assistant',content:generated.content}]};
      for (let attempt=0;attempt<2;attempt++) {
        if (this.closed || !this.authorized(pid,plan,principal)) throw Error('REVIEW_SCOPE_CHANGED');
        record.attempts++; this.save(pid,record);
        const reply = await this.service.gateway.turn(review);
        if (this.closed) return;
        if (reply.kind==='verdict') {
          if (!reply.passed) throw Error('REVIEW_REJECTED');
          record.verified=true; record.state='completed'; break;
        }
      }
      if (!record.verified) throw Error('REVIEW_FORMAT_REQUIRED');
      if (!this.authorized(pid,plan,principal)) throw Error('REVIEW_SCOPE_CHANGED');
      this.save(pid,record);
    } catch (error) {
      if (this.closed) return;
      record.state='blocked';
      const message=(error as Error).message;
      record.code=/^REVIEW_[A-Z_]+$/.test(message) ? message : 'REVIEW_CALL_FAILED';
      this.save(pid,record);
    }
  }
  isActive(id: string) { return this.active.has(id); }
  busy(pid: string) { return [...this.projects.values()].includes(pid); }
  async settled() { await Promise.all(this.active.values()); }
  close() {this.closed=true;}
}
