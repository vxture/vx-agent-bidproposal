import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {syntheticRuntime,tenderAccess as access,tenderPrincipal as principal} from '../../test-support/tender-runtime';
import {dispatch} from './dispatch';
import {firstVersion,EMPTY_PROPOSAL} from '@bidproposal/shared/proposal-configuration';
import type {BidRuntime} from './service';
import {TransientError} from '@vxture/ruyin-core';
async function call(service:BidRuntime,path:string[],method='GET',body?:unknown){
  return service.run(access,()=>dispatch(service,access,path,new Request('https://local.test/api/workbench/'+path.join('/'),{method,...(body?{headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{})})));
}
async function proposal(service:BidRuntime){
  const result=await(await call(service,['projects'],'POST',{requestId:randomUUID(),project:{...EMPTY_PROPOSAL,name:'Synthetic tender',ownerId:principal.sub},version:firstVersion(principal.sub),inputs:{selections:[],files:[{name:'Tender.md',role:'tender',base64:Buffer.from('Monitoring must run for 24 hours.').toString('base64')}]}})).json();
  return result.selectedId as string;
}
test('actual runtime executes the W2 goal with one scoped context authorization and retains encrypted state after restart',async()=>{
  const root=mkdtempSync(join(tmpdir(),'w2-runtime-'));let service=syntheticRuntime(root);
  try{
    const pid=await proposal(service);assert.ok(pid);
    let state=await(await call(service,['projects',pid,'tender-execution'])).json();assert.equal(state.run,null);
    const input={revision:state.revision,requestId:randomUUID(),action:'start'};
    await call(service,['projects',pid,'tender-execution'],'POST',input);
    await call(service,['projects',pid,'tender-execution'],'POST',input);
    for(let i=0;i<300;i++){
      await service.tender.advance(pid);await new Promise(resolve=>setTimeout(resolve,40));
      state=await(await call(service,['projects',pid,'tender-execution'])).json();
      if(state.run.state==='completed')break;
      assert.equal(state.run.issues.filter((issue:{type:string;state:string})=>issue.type==='failure'&&issue.state==='open').length,0,JSON.stringify(state.run));
    }
    assert.equal(state.run.state,'completed',JSON.stringify(state.run));
    assert.equal(state.requirements.length,1);assert.equal(state.requirements[0].confirmed,true);
    assert.equal(service.jobs.list(pid,'bidproposal').length,3);
    assert.equal(state.progress.files.length,1);
    assert.equal(state.progress.files[0].analysis.completed,state.progress.files[0].analysis.total);
    assert.equal(state.progress.files[0].verification.state,'completed');
    assert.equal(state.progress.relationships.state,'completed');
    const unchanged=await(await call(service,['projects',pid,'tender-execution'])).json();
    assert.equal(unchanged.revision,state.revision,'progress reads must not rewrite execution');
    assert.doesNotMatch(JSON.stringify(state.progress),/context|markdown|token|runtime_auth_/);
    assert.ok(service.jobs.list(pid,'bidproposal').every(job=>job.contextApproval));
    assert.doesNotMatch(JSON.stringify(state),/local-w2-session|runtime_auth_/);
    await assert.rejects(call(service,['projects',pid,'documents','bid_tender_execution'],'PUT',{markdown:'{}',revision:state.revision}),/owns/);
    const saved=state.run.id;service.close();service=syntheticRuntime(root);
    state=await(await call(service,['projects',pid,'tender-execution'])).json();assert.equal(state.run.id,saved);assert.equal(state.run.state,'completed');
    const other={...access,principal:{...principal,sub:'other-user'}};
    await assert.rejects(service.run(other,()=>service.tender.command(pid,{revision:state.revision,requestId:randomUUID(),action:'resume'},other.principal)),/original member/);
  }finally{service.close();rmSync(root,{recursive:true,force:true});}
});

for(const recovery of ['timeout','manual-pause'])test(`a suspended Harness task remains observable and ${recovery} survives restart without model replay`,async()=>{
  const root=mkdtempSync(join(tmpdir(),'w2-suspended-'));let calls=0;
  const gateway={turn:async()=>{calls++;throw new TransientError('Private upstream transport details');}};
  let service=syntheticRuntime(root,{gateway});
  try{
    const pid=await proposal(service);
    let state=await(await call(service,['projects',pid,'tender-execution'])).json();
    await call(service,['projects',pid,'tender-execution'],'POST',{revision:state.revision,requestId:randomUUID(),action:'start'});
    for(let i=0;i<350;i++){
      await service.tender.advance(pid);await new Promise(resolve=>setTimeout(resolve,40));
      state=await(await call(service,['projects',pid,'tender-execution'])).json();
      if(state.progress.files[0]?.analysis?.current?.taskState==='suspended')break;
    }
    const job=state.progress.files[0].analysis;
    assert.equal(job.current.taskState,'suspended',JSON.stringify(state.progress));
    assert.equal(state.run.state,'waiting');assert.equal(job.state,'running');
    assert.equal(job.current.driver,'idle');assert.equal(job.completed,0);assert.equal(job.current.batch,1);
    assert.ok(job.current.updatedAt);assert.ok(calls>1,'the existing bounded kernel retry ran');
    assert.doesNotMatch(JSON.stringify(state.progress),/Private upstream|transport details/);
    const instances=await service.runtime.listTaskInstances(pid),count=calls;
    for(let i=0;i<3;i++){
      const next=await(await call(service,['projects',pid,'tender-execution'])).json();
      assert.equal(next.revision,state.revision);assert.deepEqual(next.progress,state.progress);
    }
    assert.equal(calls,count,'diagnostic reads do not replay the model call');
    assert.deepEqual(await service.runtime.listTaskInstances(pid),instances,'diagnostic reads do not change task records');
    assert.equal(service.jobs.list(pid,'bidproposal').length,1,'no replacement job is created');
    if(recovery==='timeout'){
      const stored=service.documents.get(pid,'bidproposal','bid_tender_execution')!,run=JSON.parse(stored.markdown),jobId=service.jobs.list(pid,'bidproposal')[0]!.id;
      run.state='paused';run.issues.push({id:'interrupted-timeout-stop',type:'timeout',state:'open',jobId,taskId:job.current.taskInstanceId,choices:['retry-job'],stopRequested:false});
      service.documents.put(pid,'bidproposal','bid_tender_execution',JSON.stringify(run),stored.revision);
    }else{
      const current=await(await call(service,['projects',pid,'tender-execution'])).json();
      await call(service,['projects',pid,'tender-execution'],'POST',{requestId:randomUUID(),revision:current.revision,action:'pause'});
    }
    service.close();service=syntheticRuntime(root,{gateway});
    state=await(await call(service,['projects',pid,'tender-execution'])).json();
    await service.tender.advance(pid);
    state=await(await call(service,['projects',pid,'tender-execution'])).json();
    assert.equal(state.run.state,'paused');assert.equal(state.progress.files[0].analysis.current.taskState,'cancelled');
    assert.equal(state.progress.files[0].analysis.current.stop.reason,recovery==='timeout'?'inactivity_timeout':'startup_paused');
    if(recovery==='timeout')assert.equal(state.run.issues.find((i:{id:string})=>i.id==='interrupted-timeout-stop').stopRequested,true);
    assert.equal(calls,count,'startup honours durable timeout cancellation before task recovery can call the model');
    assert.equal(service.jobs.list(pid,'bidproposal').length,1);
  }finally{service.close();rmSync(root,{recursive:true,force:true});}
});
