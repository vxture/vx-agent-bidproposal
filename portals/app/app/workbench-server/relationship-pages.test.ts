import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { syntheticRuntime, tenderAccess as access, tenderPrincipal as principal } from '../../test-support/tender-runtime';
import { firstVersion, EMPTY_PROPOSAL } from '@bidproposal/shared/proposal-configuration';
import { dispatch } from './dispatch';

test('real Harness pages a long relationship plan and retry/restart retain earlier page results',async t=>{
  const timeout=globalThis.setTimeout;
  t.mock.method(globalThis,'setTimeout',(callback:(...args:any[])=>void,ms?:number,...args:any[])=>timeout(callback,ms===1000||ms===1800?25:ms,...args));
  const root=mkdtempSync(join(tmpdir(),'bid-relationship-pages-'));
  const calls=new Map<string,number>();let failBatch:string|undefined,restore=false;
  const options={
    reader:async(bytes:Buffer,_format:unknown,start:any,unit:any)=>{
      const text=bytes.toString('utf8');start({engine:{name:'synthetic-reader'},total:89});
      for(let i=0;i<89;i++)unit({index:i,text:text.slice(i*2800,(i+1)*2800),markdown:text.slice(i*2800,(i+1)*2800),location:{page:i+1},tables:[],images:[],flags:[]});
    },
    transform:async(request:any,output:any)=>{
      if(output.kind!=='content')return output;
      const result=JSON.parse(output.content);
      if(result.runId){
        const input=JSON.parse(request.context.find((item:any)=>item.origin.kind==='connector').content.text),segment=input.segments.find((item:any)=>item.text?.trim());
        result.requirements=Array.from({length:20},(_,i)=>({segmentId:segment.id,category:'technical',text:('Monitoring operational service evidence '+result.batchId+'.'+i+' ').repeat(16),quote:segment.text.slice(0,60),attributes:[]}));
      }else if(result.requestId&&result.processedIds){
        calls.set(result.batchId,(calls.get(result.batchId)||0)+1);
        if(result.batchId===failBatch&&!restore)throw Error('Synthetic settled relationship failure');
      }
      return {...output,content:JSON.stringify(result)};
    },
  };
  let service=syntheticRuntime(root,options);
  // This test explicitly advances tender and jobs. A second accelerated host
  // timer can change the goal revision between its read and pause/retry command.
  // Actual host scheduling remains exercised by the browser acceptance suite.
  const manual=()=>t.mock.method(service.tender as unknown as {schedule:()=>void},'schedule',()=>{});
  manual();
  const call=(path:string[],method='GET',body?:unknown)=>service.run(access,()=>dispatch(service,access,path,new Request('https://local.test/api/workbench/'+path.join('/'),{method,...(body?{headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{})})));
  try{
    const created=await(await call(['projects'],'POST',{requestId:randomUUID(),project:{...EMPTY_PROPOSAL,name:'Long relationship pages',ownerId:principal.sub},version:firstVersion(principal.sub),inputs:{selections:[],files:[{name:'Tender.md',role:'tender',base64:Buffer.from('Monitoring must run for 24 hours. '.repeat(8000).slice(0,249200)).toString('base64')}]}})).json();
    const pid=created.selectedId;
    await call(['projects',pid,'tender-execution'],'POST',{revision:0,requestId:randomUUID(),action:'start'});
    const view=()=>call(['projects',pid,'tender-execution']).then(response=>response.json());
    const drive=async(until:(value:any)=>boolean)=>{
      const deadline=Date.now()+90000;
      while(Date.now()<deadline){
        await service.tender.advance(pid);for(const job of service.jobs.list(pid,'bidproposal'))await service.jobs.tick(pid,'bidproposal',job.id);
        await new Promise(resolve=>setTimeout(resolve,15));const value=await view();
        if(until(value))return value;
        if(value.run.error&&!failBatch)assert.fail(value.run.error);
      }assert.fail('relationship execution did not settle');
    };
    let state=await drive(value=>value.run.relationship?.pages?.length>1);
    const relation=state.run.relationship,plan=JSON.parse(service.documents.get(pid,'bidproposal','bid_tender_relation_'+relation.id)!.markdown);
    assert.equal(plan.schema,2);assert.ok(plan.groups.length>8);assert.ok(Buffer.byteLength(JSON.stringify(plan))<900000);
    failBatch=plan.batches[plan.pages[1].start].batchId;
    state=await drive(value=>value.progress.relationships?.current?.taskState==='failed'&&value.progress.relationships.state==='error');
    assert.equal(state.run.relationship.page,1);assert.equal(state.progress.relationships.total,plan.batches.length);
    assert.equal(state.progress.relationships.completed,plan.pages[0].count);
    assert.equal(state.progress.relationships.current.batch,plan.pages[1].start+1);
    const productionJobIds=(service.production as any).jobs(pid,{phase:'analysis'}).map((job:{id:string})=>job.id);
    assert.ok(productionJobIds.includes(plan.pages[0].id)&&productionJobIds.includes(plan.pages[1].id),'whole-production stop/watch owns all existing pages');
    const fingerprint=()=>service.jobs.list(pid,'bidproposal').flatMap(job=>job.steps.filter(step=>step.state==='done').map(step=>[step.taskInstanceId,step.resultDocument,service.documents.get(pid,'bidproposal',step.resultDocument!)!.markdown]));
    const before=fingerprint(),priorCalls=new Map(calls);
    const issue=state.run.issues.find((item:any)=>item.type==='failure'&&item.state==='open');assert.ok(issue);
    await call(['projects',pid,'tender-execution'],'POST',{requestId:randomUUID(),revision:state.revision,action:'pause'});
    service.close();service=syntheticRuntime(root,options);manual();
    state=await view();assert.equal(state.run.state,'paused');assert.deepEqual(fingerprint(),before);
    restore=true;
    await call(['projects',pid,'tender-execution','decision'],'POST',{requestId:randomUUID(),revision:state.revision,issueId:issue.id,choice:'retry-job',note:'Retry the failed pair, retain all completed pages'});
    state=await drive(value=>value.run.state==='completed');
    assert.equal(state.progress.relationships.completed,state.progress.relationships.total);
    const after=fingerprint();assert.ok(before.every(saved=>after.some(next=>JSON.stringify(next)===JSON.stringify(saved))));
    for(const [batch,count]of calls)assert.equal(count,batch===failBatch?2:1,'completed pairs must not replay');
    assert.ok(priorCalls.size>0);assert.equal(state.requirements.length,240);
    for(const page of plan.pages){const job=service.jobs.get(pid,'bidproposal',page.id)!;assert.equal(job.state,'completed');assert.ok(Buffer.byteLength(JSON.stringify(job))<1024*1024);}
    assert.equal(state.progress.files[0].analysis.completed,12);
  }finally{restore=true;service.close();await rm(root,{recursive:true,force:true,maxRetries:8,retryDelay:50});}
});
