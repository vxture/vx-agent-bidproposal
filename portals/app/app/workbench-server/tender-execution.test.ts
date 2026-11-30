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
