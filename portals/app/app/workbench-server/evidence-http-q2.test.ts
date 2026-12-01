import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import type {AddressInfo} from 'node:net';
import {mkdtempSync,mkdirSync,writeFileSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID,createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {syntheticRuntime,tenderAccess as access,tenderPrincipal as principal} from '../../test-support/tender-runtime';
import {productionCall} from '../../test-support/production-scenario';
import {AtlasTurnResolver} from '../capability/turn';
import {executionGateway} from './execution-gateway';
import {taskTraceKey} from './execution-trace';
import {taskFailureKey as failureKey} from './execution-failure';
import {resetS2STokenCache} from '../lib/s2s-token';
import {atlasFixtureSse,atlasRequestInput} from '../../test-support/atlas-sse';
import type {BidRuntime} from './service';

const digest=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
for(const mode of ['pass','negative','prose','invalid-verdict','disconnect','quota'] as const)
  test(`HTTP source review separates generation from independent acceptance and preserves history: ${mode}`, {timeout:30000}, async t=>{
    const root=mkdtempSync(join(tmpdir(),'bid-q2-evidence-http-'));
    const envKeys=['OIDC_ISSUER','OIDC_CLIENT_ID','OIDC_CLIENT_SECRET'];
    const oldEnv=new Map(envKeys.map(key=>[key,process.env[key]]));
    const seen:any[]=[],errors:unknown[]=[],measures:any[]=[];
    let service:BidRuntime,extractions=0;
    const server=createServer(async(req,res)=>{
      try {
        const chunks:Buffer[]=[];for await(const chunk of req)chunks.push(Buffer.from(chunk));
        if(req.url==='/oidc/token') {
          const claims=Buffer.from(JSON.stringify({tenant_id:'7f1d1a1e-0000-4000-8000-00000000abcd',workspace_id:principal.workspaceId})).toString('base64url');
          res.setHeader('content-type','application/json');res.end(JSON.stringify({access_token:`test.${claims}.signature`,expires_in:300}));return;
        }
        assert.equal(req.url,'/v1/chat');
        const body=JSON.parse(Buffer.concat(chunks).toString());seen.push(body);
        const input=atlasRequestInput(body),review=body.tools?.some((tool:any)=>tool.name==='report_verdict');
        assert.equal(input.policy,'source-exception-v2');assert.equal(body.stream,true);assert.equal(body.timeoutMs,undefined);
        if(review) {
          const [system,data]=body.messages;
          assert.match(system.content,/independently verify/);
          assert.doesNotMatch(system.content,/Return ONLY JSON/);
          assert.ok(JSON.parse(data.content).transcript[0].content);
        }
        if(mode==='quota' && !review) {
          res.statusCode=429;res.setHeader('content-type','application/json');
          res.end(JSON.stringify({code:'QUOTA_EXCEEDED',retryable:false,message:'Synthetic commercial limit'}));return;
        }
        res.setHeader('content-type','text/event-stream');
        if(mode==='disconnect' && !review) {
          res.flushHeaders();res.write('data: {"type":"reasoning","delta":"private incomplete hypothesis"}\n\n');
          res.write('data: {"type":"text","delta":"unfinished output"}\n\n');
          await new Promise(resolve=>setTimeout(resolve,25));res.destroy();return;
        }
        let message;
        if(review) message=mode==='prose'?{role:'assistant',content:'Looks acceptable'}:
          {role:'assistant',content:'',toolCalls:[{id:randomUUID(),name:'report_verdict',arguments:{passed:mode==='invalid-verdict'?'true':mode!=='negative',reason:'Synthetic independent source assessment'}}]};
        else message={role:'assistant',content:JSON.stringify({inputDigest:input.inputDigest,decisions:input.issues.map((issue:any)=>({
          id:issue.id,action:'resolve',kind:issue.type==='source'?'scope':'structure',scope:'shared',reason:'The original explicitly states this common obligation',
          ...(issue.type==='source'?{scopeBasis:{kind:'common_rule',segmentId:issue.segmentId,quote:'Common rules apply to all bidders.'}}:{}),
          references:[{segmentId:issue.segmentId,quote:'Common rules apply to all bidders. Monitor for 24 hours'},
            ...(issue.type==='source'?[{segmentId:issue.segmentId,quote:'Common rules apply to all bidders.'}]:[])]
        }))})};
        res.end(atlasFixtureSse({modelCode:'synthetic-reviewer',message,finishReason:review&&mode!=='prose'?'tool_calls':'stop',
          usage:{promptTokens:10,completionTokens:20,totalTokens:30}}));
      }catch(error){errors.push(error);res.statusCode=500;res.end();}
    });
    await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
    const base=`http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    Object.assign(process.env,{OIDC_ISSUER:base,OIDC_CLIENT_ID:'bidproposal',OIDC_CLIENT_SECRET:'synthetic-only'});resetS2STokenCache();
    const options={transform:(request:any,output:any)=>{
      if(request.capability.startsWith('verify:'))return output;
      const input=JSON.parse(request.context[0].content.text),value=JSON.parse(output.content);
      if(input.runId&&input.segments){extractions++;value.issues=[{segmentId:input.segments[0].id,detail:'Synthetic legacy continuation doubt'}];}
      if(input.reviewId)for(const review of value.reviews){review.scope='uncertain';review.support='needs_review';}
      return{...output,content:JSON.stringify(value)};
    }};
    function install() {
      t.mock.method(service.tender as unknown as {schedule:()=>void},'schedule',()=>{});
      const original=service.gateway.turn.bind(service.gateway),resolver=new AtlasTurnResolver({baseUrl:base});
      const put=(pid:string,key:string,value:unknown)=>{const before=service.documents.get(pid,'bidproposal',key);
        service.documents.put(pid,'bidproposal',key,JSON.stringify(value),before?.revision || 0);};
      const gateway=executionGateway({principal:()=>principal,
        diagnostic:(request,value)=>put(request.workspace,failureKey(request.taskId),value),
        trace:(request,value)=>put(request.workspace,taskTraceKey(request.taskId),value)},
        {authorize:async()=>access.caller,resolver:()=>resolver});
      t.mock.method(service.gateway,'turn',async (request: Parameters<typeof original>[0])=>{
        if(!request.taskId.startsWith('ar_'))return original(request);
        const start=performance.now();
        try {return await gateway.turn(request);}
        finally {
          const raw=service.documents.get(request.workspace,'bidproposal',taskTraceKey(request.taskId));
          const trace=raw&&JSON.parse(raw.markdown);
          const firstData=trace?.events.find((event:any)=>event.phase==='streaming')?.at;
          measures.push({capability:request.capability,elapsedMs:performance.now()-start,
            firstDataMs:firstData?Date.parse(firstData)-Date.parse(trace.startedAt):null,
            requestBytes:trace?.requestBytes,transportAttempt:trace?.transportAttempt,phase:trace?.phase});
        }
      });
    }
    service=syntheticRuntime(root,options);install();
    try {
      // Real product creation/dispatch; the original and task results live in isolated encrypted storage.
      const create=await import('@bidproposal/shared/proposal-configuration');
      const created=await(await productionCall(service,['projects'],'POST',{requestId:randomUUID(),
        project:{...create.EMPTY_PROPOSAL,name:'Q2 source evidence',ownerId:principal.sub},version:create.firstVersion(principal.sub),
        inputs:{selections:[],files:[{name:'Tender.md',role:'tender',base64:Buffer.from('Common rules apply to all bidders. Monitor for 24 hours').toString('base64')}]}})).json();
      const pid=created.selectedId;
      await productionCall(service,['projects',pid,'tender-execution'],'POST',{action:'start',revision:0,requestId:randomUUID()});
      for(let i=0;i<200 && !seen.length;i++) {
        await service.tender.advance(pid);for(const job of service.jobs.list(pid,'bidproposal'))await service.jobs.tick(pid,'bidproposal',job.id);
        await new Promise(resolve=>setTimeout(resolve,10));
      }
      assert.ok(seen.length);await service.tender.automaticReview.settled();
      await service.tender.advance(pid);
      const view=await service.tender.view(pid),entry=view.run.automaticReviews[0];
      assert.equal(extractions,1);assert.deepEqual(errors,[]);
      const callCount=seen.length;
      assert.equal(callCount,mode==='prose'?3:['pass','negative','invalid-verdict'].includes(mode)?2:1);
      if(mode==='pass') {
        assert.equal(entry.state,'completed');assert.ok(view.run.issues.every((issue:any)=>issue.state==='resolved'));
        assert.ok(view.run.issues.every((issue:any)=>issue.review.policy==='source-exception-v2' && issue.review.evidenceDocument));
      }else {
        assert.equal(entry.state,'blocked');assert.ok(view.run.issues.every((issue:any)=>issue.state==='open'));
        assert.equal(entry.code,mode==='negative'?'REVIEW_REJECTED':mode==='prose'?'REVIEW_FORMAT_REQUIRED':'REVIEW_CALL_FAILED');
      }
      const rawPlan=service.documents.get(pid,'bidproposal','bid_tender_auto_'+entry.id)!;
      const plan=JSON.parse(rawPlan.markdown),legacy={...plan,policy:'source-exception-v1'};delete legacy.inputDigest;legacy.inputDigest=digest(legacy);
      assert.equal((await service.tender.automaticReview.review(pid,legacy,'Fixture',[],principal)).code,'REVIEW_POLICY_CHANGED');
      assert.equal(seen.length,callCount,'old pending policy is refused before a paid request');
      if(mode==='quota'||mode==='disconnect') {
        const failure=JSON.parse(service.documents.get(pid,'bidproposal',failureKey(entry.operationId))!.markdown);
        assert.equal(failure.code,mode==='quota'?'QUOTA_EXCEEDED':'CALL_CONNECTION_LOST');
        assert.equal(failure.requestId,seen[0].requestId);
      }
      const saved=service.jobs.list(pid,'bidproposal').flatMap(job=>job.steps.filter(s=>s.state==='done').map(s=>
        [s.taskInstanceId,s.resultDocument,digest(service.documents.get(pid,'bidproposal',s.resultDocument!)!.markdown)]));
      const issuesBefore=digest(view.run.issues);
      service.close();service=syntheticRuntime(root,options);install();await service.tender.view(pid);await service.tender.advance(pid);
      assert.equal(seen.length,callCount,'reopen cannot silently resubmit a blocked or already completed review');
      assert.equal(extractions,1);assert.equal(digest((await service.tender.view(pid)).run.issues),issuesBefore);
      for(const [taskId,resultId,contentHash]of saved) {
        assert.ok((await service.runtime.listTaskInstances(pid)).some(task=>task.id===taskId));
        assert.equal(digest(service.documents.get(pid,'bidproposal',resultId!)!.markdown),contentHash);
      }
      assert.doesNotMatch(JSON.stringify(view.progress),/private incomplete hypothesis|unfinished output|synthetic-only/);
      const directory=join(process.cwd(),'test-results','q2');mkdirSync(directory,{recursive:true});
      writeFileSync(join(directory,`http-${mode}.json`),JSON.stringify({mode,fixture:'local synthetic Atlas wire',actualRequests:seen.length,
        generationRequests:seen.filter(body=>!body.tools?.some((tool:any)=>tool.name==='report_verdict')).length,
        verificationRequests:seen.filter(body=>body.tools?.some((tool:any)=>tool.name==='report_verdict')).length,
        extractionCalls:extractions,reviewState:entry.state,measures,liveModel:false},null,2));
    } finally {
      await service.tender.automaticReview.settled();service.close();server.closeAllConnections();
      await new Promise<void>(resolve=>server.close(()=>resolve()));resetS2STokenCache();
      for(const key of envKeys){const prior=oldEnv.get(key);if(prior===undefined)delete process.env[key];else process.env[key]=prior;}
      await rm(root,{recursive:true,force:true,maxRetries:8,retryDelay:50});
    }
  });
