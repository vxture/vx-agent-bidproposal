import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {syntheticRuntime,tenderAccess as access,tenderPrincipal as principal} from '../../test-support/tender-runtime';
import {firstVersion,EMPTY_PROPOSAL} from '@bidproposal/shared/proposal-configuration';
import {dispatch} from './dispatch';
import type {BidRuntime} from './service';

for (const mode of ['pass','wrong-quote','negative','pause']) test(`durable source second review uses exact evidence without replaying extraction: ${mode}`,async t=>{
  const root=mkdtempSync(join(tmpdir(),'bid-auto-review-'));
  let service:BidRuntime,extractions=0,reviews=0,verifications=0,release!:()=>void,entered!:()=>void;
  let retrying=false;
  const reviewedIds:string[][]=[];
  const gate=new Promise<void>(resolve=>{release=resolve;}),started=new Promise<void>(resolve=>{entered=resolve;});
  const options={transform:async(request:any,output:any)=>{
    if(request.capability==='verify:tender_exception_check') {verifications++;return{kind:'verdict',passed:mode!=='negative',reason:'Independent evidence assessment'};}
    if(request.capability.startsWith('verify:'))return output;
    const input=JSON.parse(request.context[0].content.text);
    const value=JSON.parse(output.content);
    if(input.runId && input.segments) {
      extractions++;
      value.issues=[{segmentId:input.segments[0].id,detail:'Neighboring page contains table continuation'},
        {segmentId:input.segments[0].id,detail:'Missing image needs original material'}];
    } else if(input.reviewId) value.reviews.forEach((r:any)=>{r.scope='uncertain';r.support='needs_review';});
    else if(input.policy==='source-exception-v2') {
      reviewedIds.push(input.issues.map((issue:any)=>issue.id));
      reviews++;entered();if(mode==='pause')await gate;
      value.decisions=input.issues.map((issue:any)=>({id:issue.id,action:issue.detail.includes('Missing image')?'human':'resolve',
        kind:issue.detail.includes('Missing image')?'missing_material':issue.type==='source'?'scope':'structure',
        scope:issue.detail.includes('Missing image')?'uncertain':'shared',reason:'The exact common clause is supported by the original evidence',
        ...(issue.type==='source' ? {scopeBasis:{kind:'common_rule',segmentId:issue.segmentId,quote:'Common rules apply to all bidders.'}} : {}),
        references:issue.detail.includes('Missing image')?[]:[{segmentId:issue.segmentId,quote:mode==='wrong-quote'&&!retrying?'invented 500 hours':'Monitoring must run for 24 hours.'},
          ...(issue.type==='source'?[{segmentId:issue.segmentId,quote:'Common rules apply to all bidders.'}]:[])]}));
    }
    return{kind:'content',content:JSON.stringify(value)};
  }};
  service=syntheticRuntime(root,options);
  // This suite advances the state machine explicitly. A concurrent host timer
  // would race diagnostic read assertions; actual scheduling has browser tests.
  const manual=()=>t.mock.method(service.tender as unknown as {schedule:()=>void},'schedule',()=>{});
  manual();
  const call=(path:string[],method='GET',body?:unknown)=>service.run(access,()=>dispatch(service,access,path.map(part=>part.split('?')[0]!),
    new Request('https://local.test/api/workbench/'+path.join('/'),{method,...(body?{headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{})})));
  try{
    const created=await(await call(['projects'],'POST',{requestId:randomUUID(),project:{...EMPTY_PROPOSAL,name:'Automatic source review',ownerId:principal.sub},version:firstVersion(principal.sub),
      inputs:{selections:[],files:[{name:'Tender.md',role:'tender',base64:Buffer.from('Common rules apply to all bidders. Monitoring must run for 24 hours.').toString('base64')}]}})).json();
    const pid=created.selectedId,view=()=>service.run(access,()=>service.tender.view(pid));
    const command=async(action:string)=>call(['projects',pid,'tender-execution'],'POST',{requestId:randomUUID(),revision:(await view()).revision,action});
    await command('start');
    for(let i=0;i<350;i++){
      await service.tender.advance(pid);
      for(const job of service.jobs.list(pid,'bidproposal'))await service.jobs.tick(pid,'bidproposal',job.id);
      await new Promise(resolve=>setTimeout(resolve,10));
      if(reviews)break;
    }
    assert.equal(reviews,1,JSON.stringify((await view()).run));
    if(mode==='pause') {await started;await command('pause');release();}
    await service.tender.automaticReview.settled();
    for(let i=0;i<50;i++){
      await service.tender.advance(pid);
      for(const job of service.jobs.list(pid,'bidproposal'))await service.jobs.tick(pid,'bidproposal',job.id);
      const state=await view();
      if(mode==='pause' || state.run.automaticReviews?.some((r:any)=>r.state!=='processing'))break;
      await new Promise(resolve=>setTimeout(resolve,10));
    }
    const state=await view(),issues=state.run.issues;
    const entry=state.run.automaticReviews[0];
    const beforeDiagnostic=service.documents.get(pid,'bidproposal','bid_tender_execution');
    const counts=[extractions,reviews,verifications];
    const diagnostic=await(await call(['projects',pid,'tender-execution?reviewDiagnostic='+entry.id])).json();
    assert.deepEqual([extractions,reviews,verifications],counts,'diagnostics never invoke AI');
    assert.deepEqual(service.documents.get(pid,'bidproposal','bid_tender_execution'),beforeDiagnostic,'diagnostics never write the goal');
    assert.equal(diagnostic.hasSavedOutput,true);
    assert.doesNotMatch(JSON.stringify(diagnostic),/runtime_auth_|Monitoring must run|source_exception_review|local-w2-session/);
    if(mode==='wrong-quote') {
      assert.equal(diagnostic.validation.code,'REVIEW_QUOTE_MISMATCH');
      assert.ok(diagnostic.validation.issueId);assert.equal(diagnostic.validation.referenceIndex,0);
    }
    if(mode==='negative') {
      assert.equal(diagnostic.verdict.passed,false);assert.equal(diagnostic.verdict.reason,'Independent evidence assessment');
      assert.equal(diagnostic.validation.valid,true);assert.equal(diagnostic.verified,false);
    }
    if(mode==='pause') {
      assert.equal(state.progress.automatic[0].state,'blocked');
      assert.equal(state.progress.automatic[0].active,false);
    }
    assert.equal(extractions,1);assert.equal(reviews,1);
    const planDocument='bid_tender_auto_'+state.run.automaticReviews[0].id;
    await assert.rejects(call(['projects',pid,'documents',planDocument],'PUT',{markdown:'{}',revision:1}),/owns/);
    if(mode==='pass') {
      assert.equal(issues.filter((i:any)=>i.resolvedBy==='xiaoyu:source-exception-v2').length,2);
      const human=issues.find((i:any)=>i.review?.state==='human');
      assert.equal(human.state,'open');assert.equal(human.review.kind,'missing_material');
      assert.ok(issues.filter((i:any)=>i.state==='resolved').every((i:any)=>i.review.references.length));
      assert.equal(state.run.automaticReviews[0].state,'completed');
      const evidence=issues.find((i:any)=>i.review?.evidenceDocument).review;
      const saved=service.documents.get(pid,'bidproposal',evidence.evidenceDocument)!;
      assert.ok(JSON.parse(saved.markdown).decisions.some((d:any)=>d.references.some((r:any)=>r.quote==='Monitoring must run for 24 hours.')));
      assert.equal(verifications,1);
      const before=JSON.stringify(issues),count=reviews;
      service.close();service=syntheticRuntime(root,options);manual();
      await service.tender.advance(pid);
      assert.equal(reviews,count);assert.equal(JSON.stringify((await view()).run.issues),before);
    } else {
      assert.ok(issues.every((i:any)=>i.state==='open'));
      assert.equal(verifications,['pause','wrong-quote'].includes(mode)?0:1);
      if(mode==='pause')assert.equal(state.run.state,'paused');
      else {
        assert.ok(issues.every((i:any)=>i.review?.state==='blocked'));
        const issue=issues[0];assert.ok(issue.choices.includes('retry-review'));
        const selected=issues.slice(0,mode==='wrong-quote'?2:1).map((i:any)=>i.id);
        const untouched=JSON.stringify(issues.filter((i:any)=>!selected.includes(i.id)));
        const retry={requestId:randomUUID(),revision:state.revision,issueId:issue.id,issueIds:selected,
          choice:'retry-review',note:'Explicitly retry only the pinned source review items'};
        for(const issueIds of ['bad-shape',[],[issue.id,issue.id],Array.from({length:7},(_,i)=>'id-'+i),[issue.id,'missing']])
          await assert.rejects(call(['projects',pid,'tender-execution','decision'],'POST',{...retry,requestId:randomUUID(),issueIds}));
        const busy=t.mock.method(service.tender.automaticReview,'busy',()=>true);
        await assert.rejects(call(['projects',pid,'tender-execution','decision'],'POST',retry),{code:'TASK_STILL_SETTLING'});
        busy.mock.restore();
        assert.deepEqual((await view()).run.issues,issues,'invalid or busy retries preserve every issue');
        retrying=true;
        await call(['projects',pid,'tender-execution','decision'],'POST',retry);
        const next=(await view()).run.issues.find((i:any)=>i.id===issue.id);
        assert.equal(next.state,'open');assert.equal(next.review,undefined);assert.equal(next.reviewHistory[0].state,'blocked');
        assert.equal(extractions,1);assert.equal(reviews,1,'a decision records intent; it does not synchronously replay extraction');
        await call(['projects',pid,'tender-execution','decision'],'POST',retry);
        assert.equal((await view()).run.issues[0].reviewHistory.length,1,'repeating one request is idempotent');
        const parent={schemaVersion:1,id:randomUUID(),owner:principal.sub,state:'paused',phase:'analysis',commands:[],approvals:[],started:{analysis:true},revisionRounds:0};
        service.documents.put(pid,'bidproposal','bid_production_execution',JSON.stringify(parent),0);
        await assert.rejects(call(['projects',pid,'production-execution'],'POST',{requestId:randomUUID(),revision:1,action:'resume'}),{code:'TASK_STILL_SETTLING'});
        const jobsBefore=JSON.stringify(service.jobs.list(pid,'bidproposal'));
        // Restart before first dispatch: the selected scope is durable, not a UI-only filter.
        service.close();service=syntheticRuntime(root,options);manual();
        for(let i=0;i<30;i++) {
          await service.tender.advance(pid);await service.tender.automaticReview.settled();
          if((await view()).run.reviewRetry.state!=='running')break;
        }
        const recovered=await view();
        assert.equal(recovered.run.state,'waiting');
        assert.equal(JSON.parse(service.documents.get(pid,'bidproposal','bid_production_execution')!.markdown).state,'paused');
        assert.equal(recovered.run.reviewRetry.state,mode==='wrong-quote'?'completed':'blocked');
        assert.deepEqual(reviewedIds[1],selected);
        assert.equal(reviews,2);assert.equal(extractions,1);
        assert.equal(JSON.stringify(recovered.run.issues.filter((i:any)=>!selected.includes(i.id))),untouched);
        assert.equal(JSON.stringify(service.jobs.list(pid,'bidproposal')),jobsBefore,'a scoped retry cannot start relationships or another workflow');
        for(let i=0;i<3;i++)await service.tender.advance(pid);
        assert.equal(reviews,2,'a settled scope never replays AI');
        assert.equal((await view()).run.phase,'source-review','full-flow continuation remains explicit');
      }
    }
    assert.doesNotMatch(JSON.stringify(state.progress),/runtime_auth_|content|local-w2-session/);
  }finally{release();await service!.tender.automaticReview.settled();service!.close();await rm(root,{recursive:true,force:true,maxRetries:8,retryDelay:50});}
});
