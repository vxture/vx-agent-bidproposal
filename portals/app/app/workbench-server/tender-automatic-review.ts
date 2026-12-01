/** Durable source review operations using the existing authenticated AI gateway. */
import { randomUUID, createHash } from "node:crypto";
import type { AIGatewayPort } from "@vxture/ruyin-core";
import type { BidRuntime } from "./service";
import { samePrincipal, type Principal } from "./identity";
import { AUTO_REVIEW_POLICY, validateAutomaticReview, automaticReviewFailure } from "@bidproposal/workbench/tender";
import { WorkbenchError } from "./identity";
import { versionConfiguration } from "./proposal-configuration";

const PRODUCT = "bidproposal", key = (id: string) => "runtime_auth_source_review_" + id;
type Plan = {policy?:string;inputDigest:string;goalId:string;basisDigest:string;scope:string;fileId:string;sourceHash:string;issues:unknown[]};
type Operation = {id:string;inputDigest:string;goalId:string;basisDigest:string;fileId:string;sourceHash:string;
  state:"processing"|"completed"|"blocked";phase:"generation"|"verification";attempts:number;
  content?:string;code?:string;createdAt:string;updatedAt:string;verified?:boolean;verdict?:{passed:boolean;reason?:string}};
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
      record.content=generated.content; this.save(pid,record);
      // Deterministic format/source failures need no additional paid verdict.
      await this.validateOutput(pid,plan,generated.content);
      record.phase='verification'; record.attempts=0; this.save(pid,record);
      const review: Request = {...request,capability:'verify:tender_exception_check',messages:[{role:'assistant',content:generated.content}]};
      for (let attempt=0;attempt<2;attempt++) {
        if (this.closed || !this.authorized(pid,plan,principal)) throw Error('REVIEW_SCOPE_CHANGED');
        record.attempts++; this.save(pid,record);
        const reply = await this.service.gateway.turn(review);
        if (this.closed) return;
        if (reply.kind==='verdict') {
          record.verdict={passed:reply.passed,...(typeof reply.reason==='string' ? {reason:reply.reason.slice(0,1600)}:{})};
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
      const local=automaticReviewFailure(error).code;
      record.code=/^REVIEW_[A-Z_]+$/.test(message) ? message : local!=='REVIEW_VALIDATION_FAILED' ? local : 'REVIEW_CALL_FAILED';
      this.save(pid,record);
    }
  }
  isActive(id: string) { return this.active.has(id); }
  private async validateOutput(pid: string,plan: Plan & {readingId?:string},content: string) {
    const raw=this.service.documents.get(pid,PRODUCT,'bid_tender_execution');
    const run=raw && JSON.parse(raw.markdown);
    const file=run?.files.find((item:{id:string})=>item.id===plan.fileId);
    const manifest=file?.analysisManifest && this.service.documents.get(pid,PRODUCT,file.analysisManifest);
    if(!manifest || plan.goalId!==run.id || plan.basisDigest!==run.basisDigest || file.hash!==plan.sourceHash)
      throw Error('Automatic review plan changed');
    const configuration=await versionConfiguration(this.service,pid);
    const scope=(configuration.value.scopeMode || 'all')==='all' ? 'All tender lots and common requirements' : configuration.value.lot;
    const transport=this.service.tender.transport(pid);
    const bridge={request:(method:string,path:string)=>{
      if(method!=='GET')throw Error('Diagnostic reads cannot mutate data');
      return transport(method,path);
    }};
    await validateAutomaticReview(content,plan,{bridge,analysis:JSON.parse(manifest.markdown),plan:{target:scope}});
  }
  /** Explicit diagnostic read: no generation, adoption, private document export or writes. */
  async diagnose(pid: string, id: string) {
    await this.service.checkProject(pid);
    const raw=this.service.documents.get(pid,PRODUCT,'bid_tender_execution');
    const run=raw && JSON.parse(raw.markdown);
    const entry=run?.automaticReviews?.find((item:{id:string})=>item.id===id);
    const op=entry?.operationId && this.read(pid,entry.operationId);
    const savedPlan=entry && this.service.documents.get(pid,PRODUCT,'bid_tender_auto_'+entry.id);
    if (!entry || !op || !savedPlan) throw new WorkbenchError(404,'NOT_FOUND','Review record unavailable');
    const plan=JSON.parse(savedPlan.markdown);
    let validation:{valid:boolean;code?:string;issueId?:string;referenceIndex?:number}|undefined;
    if (op.content) {
      try {
        await this.validateOutput(pid,plan,op.content);
        validation={valid:true};
      } catch(error) { validation={valid:false,...automaticReviewFailure(error)}; }
    }
    return {id:entry.id,operationId:op.id,state:op.state,phase:op.phase,active:this.isActive(op.id),
      code:op.code || entry.code,verified:op.verified===true,hasSavedOutput:!!op.content,
      verdict:op.verdict,validation,policy:plan.policy,inputDigest:plan.inputDigest,
      issues:plan.issues.map((issue:{id:string;segmentId:string})=>({id:issue.id,segmentId:issue.segmentId})),
      updatedAt:op.updatedAt};
  }
  busy(pid: string) { return [...this.projects.values()].includes(pid); }
  async settled() { await Promise.all(this.active.values()); }
  close() {this.closed=true;}
}
