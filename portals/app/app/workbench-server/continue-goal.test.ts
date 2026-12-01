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
import { isContinueCommand } from './continue-goal';

test('generic continue is exact and source/quoted phrases remain data',()=>{
  assert.ok(isContinueCommand('\u7ee7\u7eed\u6267\u884c'));
  assert.ok(isContinueCommand('\u8bf7\u7ee7\u7eed\u5904\u7406\u3002'));
  for(const value of ['Source says \u7ee7\u7eed\u6267\u884c','"\u7ee7\u7eed\u6267\u884c"','\u7ee7\u7eed\u6267\u884c\u662f\u4ec0\u4e48\u610f\u601d'])assert.equal(isContinueCommand(value),false);
});

test('actual project chat continues the saved goal and restores an unchanged legacy main without decisions or replay',async()=>{
  const root=mkdtempSync(join(tmpdir(),'bid-chat-continue-'));
  const service=syntheticRuntime(root,{flags:['images-not-transcribed']});
  const call=(path:string[],method='GET',body?:unknown)=>service.run(access,()=>dispatch(service,access,path,new Request('https://local.test/api/workbench/'+path.join('/'),{method,...(body?{headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{})})));
  try{
    const created=await(await call(['projects'],'POST',{requestId:randomUUID(),project:{...EMPTY_PROPOSAL,name:'Chat continuation',ownerId:principal.sub},version:firstVersion(principal.sub),inputs:{selections:[],files:[{name:'Tender.md',role:'tender',base64:Buffer.from('Monitoring must run for 24 hours.').toString('base64')}]}})).json();
    const pid=created.selectedId;
    await call(['projects',pid,'tender-execution'],'POST',{revision:0,requestId:randomUUID(),action:'start'});
    let state:any;
    for(let i=0;i<450;i++){
      await service.tender.advance(pid);for(const job of service.jobs.list(pid,'bidproposal'))await service.jobs.tick(pid,'bidproposal',job.id);
      await new Promise(resolve=>setTimeout(resolve,15));
      state=await(await call(['projects',pid,'tender-execution'])).json();
      if(state.run.appliedDigest)break;
    }
    assert.ok(state.run.appliedDigest);assert.equal(state.run.state,'waiting');
    const before=await service.runtime.listTaskInstances(pid), jobs=service.jobs.list(pid,'bidproposal');
    const saved=service.documents.get(pid,'bidproposal','bid_tender_execution')!,run=JSON.parse(saved.markdown),main=run.files[0];
    main.excluded=true;main.state='excluded';run.state='running';
    for(const issue of run.issues)if(issue.fileId===main.id&&issue.state==='open')issue.state='obsolete';
    service.documents.put(pid,'bidproposal','bid_tender_execution',JSON.stringify(run),saved.revision);
    const answer=await service.run(access,()=>service.assistant.send(principal,{requestId:randomUUID(),revision:0,message:'\u7ee7\u7eed\u6267\u884c',projectId:pid}));
    assert.equal(answer.state,'ready');assert.match(answer.messages.at(-1)!.content,/\u5df2\u63d0\u4ea4\u7ee7\u7eed\u62db\u6807\u89e3\u8bfb/);
    state=await(await call(['projects',pid,'tender-execution'])).json();
    assert.ok(!state.run.files[0].excluded);assert.equal(state.run.mainSourceRecovery.by,principal.sub);
    assert.ok(state.run.issues.some((issue:any)=>issue.state==='open'));
    assert.deepEqual(await service.runtime.listTaskInstances(pid),before);assert.deepEqual(service.jobs.list(pid,'bidproposal'),jobs);
    assert.equal(service.storage.openHostStore(pid)!.listFiles().length,1);
    service.documents.put(pid,'bidproposal','bid_planning_execution',JSON.stringify({state:'paused'}),0);
    const ambiguous=await service.run(access,()=>service.assistant.send(principal,{requestId:randomUUID(),revision:0,message:'\u7ee7\u7eed\u6267\u884c',projectId:pid}));
    assert.match(ambiguous.messages.at(-1)!.content,/\u591a\u4e2a\u672a\u5b8c\u6210\u76ee\u6807/);
    assert.deepEqual(await service.runtime.listTaskInstances(pid),before,'ambiguous continuation never launches an inferred goal');
    const noScope=await service.run(access,()=>service.assistant.send(principal,{requestId:randomUUID(),revision:0,message:'\u7ee7\u7eed\u6267\u884c'}));
    assert.match(noScope.messages.at(-1)!.content,/\u64cd\u4f5c\u8303\u56f4/);
  }finally{service.close();await rm(root,{recursive:true,force:true,maxRetries:8,retryDelay:50});}
});
