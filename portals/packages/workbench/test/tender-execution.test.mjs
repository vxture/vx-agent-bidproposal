import test from 'node:test';
import assert from 'node:assert/strict';
import {TenderExecution,TENDER_EXECUTION} from '../src/tender-execution.mjs';
import {Requirements} from '../src/requirements.mjs';
import {relationshipPlan,relationshipBatch,parseRelationships,tenderDigest} from '../src/tender-relations.mjs';
import {sourceAttributes,protectStructuredMatrix} from '../src/tender-structure.mjs';
import {tenderIntent} from '../src/tender-intent.mjs';
const actor={sub:'member-a'},id=()=>crypto.randomUUID();
function fixture({conflict=false,flags=[]}={}) {
  const docs=new Map(),jobs=new Map(),readings=new Map(),calls=[];
  const files=[{id:'file-main',name:'Tender.md',role:'tender',hash:'a'.repeat(64),addedAt:'2026-11-29',text:'Provide monitoring service for 24 hours.'},
    {id:'file-addendum',name:'Clarification.md',role:'clarification',hash:'b'.repeat(64),addedAt:'2026-11-30',text:'Provide monitoring service for 12 hours.'},
    {id:'file-template',name:'Template.docx',role:'template',hash:'c'.repeat(64),text:'Not a requirement'}];
  const put=(key,markdown,revision)=>{
    const old=docs.get(key);if(old&&old.markdown===markdown&&revision===0)return old;
    if((old?.revision||0)!==revision)throw Object.assign(Error('Conflict'),{status:409});
    const next={id:key,markdown,revision:revision+1};docs.set(key,next);return next;
  };
  const request=async(method,path,body)=>{
    calls.push({method,path,body});const p=path.split('/').slice(1);
    try{
      let value;
      if(p[0]==='documents')value=method==='GET'?docs.get(p[1]):put(p[1],body.markdown,body.revision);
      if(path==='/project')value={projectId:'version-a',name:'Tender project'};
      if(path==='/files')value={items:files};
      if(path==='/library-selection')value={items:[],revision:0};
      if(p[0]==='readings'){
        if(method==='POST'){
          const file=files.find(f=>f.id===body.fileId);
          value={id:body.id,fileId:file.id,hash:file.hash,name:file.name,state:'completed',units:1,createdAt:'2026-11-30T00:00:00Z'};readings.set(value.id,value);
        }else if(p[2]==='units')value={index:0,text:files.find(f=>f.id===readings.get(p[1]).fileId).text,tables:[],flags,location:{page:1}};
        else value=p.length===1?{items:[...readings.values()]}:readings.get(p[1]);
      }
      if(p[0]==='jobs'){
        if(method==='POST'&&p.length===1){
          if(jobs.has(body.id))value=jobs.get(body.id);
          else {
            value={...structuredClone(body),state:'completed',createdAt:'2026-11-30T00:00:00Z',updatedAt:'2026-11-30T00:01:00Z'};
            for(const step of value.steps){
              const input=JSON.parse(step.context.markdown);let result;
              if(step.taskId==='analyze_tender_batch')result={...input,processedSegmentIds:input.segments.map(s=>s.id),requirements:input.segments.filter(s=>s.text).map(s=>({segmentId:s.id,category:'technical',text:s.text,quote:s.text,attributes:[]})),issues:[]};
              else if(step.taskId==='verify_tender_sources')result={...input,reviews:input.candidates.map(c=>({id:c.id,support:'supported',scope:'shared',reason:'Explicit common requirement',conflicts:[]}))};
              else result={requestId:input.requestId,digest:input.digest,batchId:input.batchId,processedIds:input.items.map(i=>i.id),relations:conflict&&input.items.length>1?[{from:input.items[1].id,to:input.items[0].id,kind:'conflicts',quote:input.items[1].quote,reason:'Different service duration for the same scope',explicit:false}]:[]};
              step.state='done';step.resultDocument='output_'+id();put(step.resultDocument,JSON.stringify({verified:true,content:{requirement_analysis:JSON.stringify(result)}}),0);
            }jobs.set(value.id,value);
          }
        } else if(method==='POST')value=jobs.get(p[1]);
        else value=p.length===1?{items:[...jobs.values()]}:jobs.get(p[1]);
      }
      if(['/tasks','/renders'].includes(path))value={items:[]};
      return value===undefined?{ok:false,status:404}:{ok:true,status:200,body:value};
    }catch(e){return{ok:false,status:e.status||500,error:{message:e.message}};}
  };
  const ports={policy:'policy-1',request,load:async()=>docs.get(TENDER_EXECUTION),save:async(markdown,revision)=>put(TENDER_EXECUTION,markdown,revision),
    snapshot:async()=>({revision:1,scope:'All lots',files}),checkpoint:async()=>{}};
  const create=()=>new TenderExecution(ports);
  return {docs,jobs,readings,files,calls,ports,create};
}
async function start(f){const run=f.create();await run.command({requestId:id(),revision:0,action:'start'},actor);return run;}
async function drive(f,count=18){for(let i=0;i<count;i++)await f.create().tick();return f.create().view();}

async function stalledFixture() {
  const f=fixture();f.files.splice(1);await start(f);await drive(f,1);
  const job=[...f.jobs.values()][0],step=job.steps[0];job.state='running';
  job.steps=Array.from({length:12},(_,i)=>({...step,id:'batch-'+i,state:i<4?'done':i===4?'running':'pending',taskInstanceId:i===4?'task-five':undefined}));
  let at=Date.parse('2026-11-30T10:00:00Z'),cancelFailure=false;
  const activity={batch:5,taskInstanceId:'task-five',taskState:'executing',driver:'running',updatedAt:new Date(at).toISOString(),outputs:0};
  f.ports.now=()=>at;f.ports.activity=async()=>activity;
  const request=f.ports.request,controls=[];
  f.ports.stopJob=async()=>{
    controls.push('stop-task');job.paused=true;job.state='paused';
    if(cancelFailure){cancelFailure=false;throw Error('Interrupted cancellation');}
  };
  f.ports.request=async(method,path,body)=>{
    if(method==='POST'&&path==='/jobs/'+job.id+'/control'){
      controls.push(body.action);
      if(body.action==='retry'){
        if(!['completed','failed','cancelled'].includes(activity.taskState))throw Error('\u4e0a\u4e00\u6279\u4ecd\u5728\u505c\u6b62\u4e2d');
        if(job.state==='error'){job.state='running';delete job.paused;activity.taskState='executing';activity.driver='running';}
      }
      return {ok:true,status:200,body:job};
    }
    return request(method,path,body);
  };
  await drive(f,1);
  return {...f,job,activity,controls,elapse:ms=>{at+=ms;},interruptStop:()=>{cancelFailure=true;}};
}

test('ten minutes without batch activity requests one safe stop, retains four outputs and requires settled explicit retry',async()=>{
  const f=await stalledFixture(),sources=structuredClone(f.files),outputs=[...f.docs.keys()].filter(k=>k.startsWith('output_'));
  f.elapse(599999);let state=await drive(f,1);assert.equal(state.run.state,'running');assert.deepEqual(f.controls,[]);
  f.elapse(1);state=await drive(f,1);assert.equal(state.run.state,'paused');assert.deepEqual(f.controls,['stop-task']);
  const issue=state.run.issues.find(i=>i.type==='timeout');assert.equal(issue.automatic,true);assert.equal(issue.stopRequested,true);
  assert.equal(f.job.state,'paused');assert.equal(f.job.steps.filter(s=>s.state==='done').length,4);
  assert.deepEqual(f.files,sources);assert.deepEqual([...f.docs.keys()].filter(k=>k.startsWith('output_')),outputs);assert.equal(f.jobs.size,1);
  await drive(f,3);assert.deepEqual(f.controls,['stop-task'],'paused ticks do not replay a cancellation or model job');
  await assert.rejects(f.create().command({requestId:id(),revision:state.revision,action:'resume'},actor),/\u8d85\u65f6/);
  const retry={requestId:id(),revision:state.revision,issueId:issue.id,choice:'retry-job',note:'Explicitly retry only unfinished batches'};
  await assert.rejects(f.create().decide(retry,actor),/\u505c\u6b62\u4e2d/);assert.deepEqual(f.controls,['stop-task','retry']);
  f.job.state='error';f.activity.taskState='cancelled';f.activity.driver='idle';await f.create().decide(retry,actor);await f.create().decide(retry,actor);
  state=await f.create().view();assert.equal(state.run.state,'running');assert.equal(state.run.batchWatch,undefined);
  assert.deepEqual(f.controls,['stop-task','retry','retry']);assert.equal(f.job.steps.filter(s=>s.state==='done').length,4);
  await drive(f,1);f.elapse(600000);state=await drive(f,1);
  const second=state.run.issues.find(i=>i.type==='timeout'&&i.state==='open');assert.ok(second);assert.notEqual(second.id,issue.id,'a later timeout is a new unresolved incident');
  assert.equal(state.run.state,'paused');assert.deepEqual(f.controls,['stop-task','retry','retry','stop-task']);
});

test('a persisted timeout stop intent is completed after an interrupted cancellation without paid replay',async()=>{
  const f=await stalledFixture();f.interruptStop();f.elapse(600000);
  let state=await drive(f,1);assert.equal(state.run.state,'paused');assert.equal(state.run.issues.find(i=>i.type==='timeout').stopRequested,false);
  state=await drive(f,1);assert.equal(state.run.issues.find(i=>i.type==='timeout').stopRequested,true);
  assert.deepEqual(f.controls,['stop-task','stop-task']);assert.equal(f.jobs.size,1);
  assert.equal(f.job.steps.filter(s=>s.state==='done').length,4);
});

test('human checkpoints and user pauses do not consume a batch timeout window',async()=>{
  const f=await stalledFixture();f.activity.taskState='waiting_human';f.activity.driver='idle';f.job.state='waiting';
  f.elapse(3600000);let state=await drive(f,1);assert.equal(state.run.batchWatch,undefined);assert.deepEqual(f.controls,[]);
  f.job.state='running';f.activity.taskState='executing';f.activity.driver='running';state=await drive(f,1);
  await f.create().command({requestId:id(),revision:state.revision,action:'pause'},actor);
  f.elapse(3600000);state=await drive(f,1);assert.equal(state.run.state,'paused');assert.equal(state.run.batchWatch,undefined);
  await f.create().command({requestId:id(),revision:state.revision,action:'resume'},actor);
  state=await drive(f,1);assert.equal(state.run.state,'running');assert.equal(f.controls.includes('cancel'),false);
  assert.equal(Date.parse(state.run.batchWatch.deadlineAt)-Date.parse(state.run.batchWatch.unchangedSince),600000);
});

test('ordinary resume never bounces a settled failed batch into running or clears its failure',async()=>{
  const f=await stalledFixture();f.job.state='error';f.activity.taskState='failed';f.activity.driver='idle';
  let state=await drive(f,1);const issue=state.run.issues.find(i=>i.type==='failure'&&i.jobId===f.job.id&&i.state==='open');assert.ok(issue);
  const before=f.docs.get(TENDER_EXECUTION).markdown,controls=[...f.controls];
  await assert.rejects(f.create().command({requestId:id(),revision:state.revision,action:'resume'},actor),/\u91cd\u8bd5/);
  assert.equal(f.docs.get(TENDER_EXECUTION).markdown,before);assert.deepEqual(f.controls,controls);
});

test('excluding a main source cannot hide a failed paid task from explicit recovery checks',async()=>{
  const f=await stalledFixture();f.job.state='error';f.activity.taskState='failed';f.activity.driver='idle';
  const saved=f.docs.get(TENDER_EXECUTION),run=JSON.parse(saved.markdown);run.files[0].excluded=true;run.files[0].state='excluded';
  f.docs.set(TENDER_EXECUTION,{...saved,revision:saved.revision+1,markdown:JSON.stringify(run)});
  let state=await f.create().view();
  await assert.rejects(f.create().command({requestId:id(),revision:state.revision,action:'resume'},actor),{code:'TENDER_RECOVERY_REQUIRED'});
  assert.deepEqual(f.controls,[]);assert.ok(JSON.parse(f.docs.get(TENDER_EXECUTION).markdown).files[0].excluded);
  const issue=state.run.issues.find(issue=>issue.type==='failure'&&issue.state==='open');assert.ok(issue);
  await f.create().decide({requestId:id(),revision:state.revision,issueId:issue.id,choice:'retry-job',note:'Explicit retry and restore the same main source'},actor);
  state=await f.create().view();assert.ok(!state.run.files[0].excluded);assert.deepEqual(f.controls,['retry']);
  assert.equal(f.job.steps.filter(step=>step.state==='done').length,4);
});
test('one explicit failed-batch retry clears duplicate incidents and continues a user-paused goal without replaying four results',async()=>{
  const f=await stalledFixture();f.activity.taskState='suspended';f.activity.driver='idle';
  let state=await drive(f,1);f.job.state='error';f.activity.taskState='cancelled';
  state=await drive(f,1);
  const failures=state.run.issues.filter(i=>i.type==='failure'&&i.jobId===f.job.id&&i.state==='open');assert.equal(failures.length,2);
  await f.create().command({requestId:id(),revision:state.revision,action:'pause'},actor);state=await f.create().view();
  const source={id:'source-check',type:'extraction',state:'open',choices:['acknowledge'],fileId:f.files[0].id};
  const row=f.docs.get(TENDER_EXECUTION),saved=JSON.parse(row.markdown);saved.issues.push(source);row.markdown=JSON.stringify(saved);
  state=await f.create().view();
  const request={requestId:id(),revision:state.revision,issueId:failures.find(i=>i.code!=='TASK_SUSPENDED').id,choice:'retry-job',note:'User explicitly requested retry of the unfinished batch'};
  await f.create().decide(request,actor);await f.create().decide(request,actor);state=await f.create().view();
  assert.equal(state.run.state,'running');assert.equal(state.run.issues.filter(i=>i.type==='failure'&&i.jobId===f.job.id&&i.state==='open').length,0);
  assert.equal(state.run.issues.find(i=>i.id==='source-check').state,'open');assert.equal(f.controls.filter(c=>c==='retry').length,1);
  assert.equal(f.job.steps.filter(s=>s.state==='done').length,4);assert.equal(f.jobs.size,1);
});
test('opening a legacy paused failure exposes its real retry without writing or executing and the same revision can decide',async()=>{
  const f=await stalledFixture();let state=await f.create().view();
  await f.create().command({requestId:id(),revision:state.revision,action:'pause'},actor);
  f.job.state='error';f.activity.taskState='cancelled';f.activity.driver='idle';
  const before=f.docs.get(TENDER_EXECUTION).markdown,controls=[...f.controls];
  state=await f.create().view();const again=await f.create().view();
  const issue=state.run.issues.find(i=>i.type==='failure'&&i.jobId===f.job.id&&i.state==='open');assert.ok(issue);
  assert.equal(state.run.state,'paused');assert.equal(state.revision,again.revision);assert.equal(issue.id,again.run.issues.find(i=>i.jobId===f.job.id).id);
  assert.equal(f.docs.get(TENDER_EXECUTION).markdown,before);assert.deepEqual(f.controls,controls);
  await f.create().decide({requestId:id(),revision:state.revision,issueId:issue.id,choice:'retry-job',note:'Explicit retry from observed job failure'},actor);
  state=await f.create().view();assert.equal(state.run.state,'running');assert.equal(f.controls.filter(c=>c==='retry').length,1);
});

test('opening the goal is read-only; one authorization drives multiple source files without template contamination',async()=>{
  const f=fixture();assert.equal((await f.create().view()).run,null);assert.equal(f.jobs.size,0);assert.equal(f.docs.size,0);
  await start(f);const state=await drive(f);
  assert.equal(state.run.state,'completed',state.run.error);
  assert.equal(state.run.files.length,2);assert.equal(f.readings.size,2);assert.equal(f.jobs.size,5);
  assert.equal(state.requirements.length,2);assert.ok(state.requirements.every(r=>r.confirmed&&r.structure.confirmation.kind==='automatic'));
  const revisions=[...f.docs].map(([key,value])=>[key,value.revision]);await drive(f,3);
  assert.deepEqual([...f.docs].map(([key,value])=>[key,value.revision]),revisions,'completed viewing must not keep rewriting content');
});
test('restart, repeated start command and pause retain the exact goal and task identities',async()=>{
  const f=fixture(),request={requestId:id(),revision:0,action:'start'};
  await f.create().command(request,actor);await f.create().command(request,actor);await drive(f,3);
  let state=await f.create().view();const jobs=[...f.jobs.keys()];
  await f.create().command({requestId:id(),revision:state.revision,action:'pause'},actor);
  state=await drive(f,3);assert.equal(state.run.state,'paused');assert.deepEqual([...f.jobs.keys()],jobs);
  await f.create().command({requestId:id(),revision:state.revision,action:'resume'},actor);
  state=await drive(f);assert.equal(state.run.state,'completed');assert.equal(f.jobs.size,5);
});
test('conflicting clauses become a decision with evidence, then continue using a real human record',async()=>{
  const f=fixture({conflict:true});await start(f);let state=await drive(f);
  assert.equal(state.run.state,'waiting');const issue=state.run.issues.find(i=>i.type==='relation'&&i.state==='open');assert.ok(issue);
  assert.ok(state.requirements.every(r=>!r.confirmed));
  await assert.rejects(f.create().decide({requestId:id(),revision:state.revision,issueId:issue.id,choice:'replace',note:'Approved'}, {sub:'member-b'}),/owner/);
  await f.create().decide({requestId:id(),revision:state.revision,issueId:issue.id,choice:'replace',note:'Use the explicit clarification duration'},actor);
  state=await drive(f);assert.equal(state.run.state,'completed',state.run.error);
  assert.equal(state.requirements.filter(r=>r.structure.state==='superseded').length,1);
  assert.equal(state.requirements.filter(r=>r.confirmed).length,1);
  assert.equal(state.run.issues.find(i=>i.id===issue.id).resolvedBy,'member-a');
});
test('missing original text remains a material request and never counts as completed',async()=>{
  const f=fixture({flags:['images-not-transcribed']});await start(f);const state=await drive(f);
  assert.equal(state.run.state,'waiting');assert.ok(state.run.issues.some(i=>i.type==='extraction'&&i.state==='open'));
});

test('a source doubt can never exclude the project main tender, even with a forged choice',async()=>{
  const f=fixture({flags:['images-not-transcribed']});await start(f);const state=await drive(f);
  const issue=state.run.issues.find(i=>i.fileId==='file-main'&&i.state==='open');
  assert.ok(issue);assert.ok(!issue.choices.includes('exclude'));
  const before=structuredClone([...f.docs]);
  await assert.rejects(f.create().decide({requestId:id(),revision:state.revision,issueId:issue.id,choice:'exclude',note:'Continue the original analysis'},actor),{code:'MAIN_SOURCE_REQUIRED'});
  assert.deepEqual([...f.docs],before,'rejection must not alter sources, jobs or decisions');
});

test('explicit resume restores a legacy excluded main snapshot without replaying saved tasks or dismissing doubts',async()=>{
  const f=fixture({flags:['images-not-transcribed']});await start(f);let state=await drive(f);
  const before=structuredClone([...f.jobs]), saved=f.docs.get(TENDER_EXECUTION),run=JSON.parse(saved.markdown),main=run.files.find(file=>file.role==='tender');
  main.excluded=true;main.state='excluded';run.state='running';
  for(const issue of run.issues)if(issue.fileId===main.id&&issue.state==='open')issue.state='obsolete';
  const excludedIssue=run.issues.find(issue=>issue.fileId===main.id);
  Object.assign(excludedIssue,{state:'resolved',choice:'exclude',note:'Historical exclusion',resolvedBy:actor.sub,resolvedAt:'2026-12-01T04:00:00Z'});
  f.docs.set(TENDER_EXECUTION,{...saved,revision:saved.revision+1,markdown:JSON.stringify(run)});
  state=await drive(f,1);assert.equal(state.run.state,'waiting');assert.deepEqual([...f.jobs],before);
  await f.create().command({requestId:id(),revision:state.revision,action:'resume'},actor);
  state=await drive(f);
  assert.ok(!state.run.files.find(file=>file.role==='tender').excluded);
  assert.equal(state.run.files.find(file=>file.role==='tender').readingId,main.readingId);
  assert.equal(state.run.mainSourceRecovery.by,actor.sub);
  assert.ok(state.run.issues.some(issue=>issue.fileId===main.id&&issue.state==='open'));
  const restoredIssue=state.run.issues.find(issue=>issue.id===excludedIssue.id);
  assert.equal(restoredIssue.state,'open');assert.equal(restoredIssue.choice,undefined);
  assert.equal(restoredIssue.history[0].choice,'exclude');assert.equal(restoredIssue.history[0].note,'Historical exclusion');
  assert.deepEqual([...f.jobs],before,'all completed extraction/review tasks and saved output bindings stay exact');
  assert.equal(state.run.state,'waiting','source doubts still require evidence-based handling');
});

test('resume cannot restore an excluded main file whose current hash changed',async()=>{
  const f=fixture();await start(f);await drive(f);
  const saved=f.docs.get(TENDER_EXECUTION),run=JSON.parse(saved.markdown);run.state='waiting';run.files[0].excluded=true;run.files[0].state='excluded';
  f.docs.set(TENDER_EXECUTION,{...saved,revision:saved.revision+1,markdown:JSON.stringify(run)});
  f.files[0].hash='f'.repeat(64);
  await assert.rejects(f.create().command({requestId:id(),revision:saved.revision+1,action:'resume'},actor),{code:'MAIN_SOURCE_CHANGED'});
});

test('pause and cancel include every existing relationship page without creating future jobs',async()=>{
  const f=fixture();await start(f);await drive(f);
  const saved=f.docs.get(TENDER_EXECUTION),run=JSON.parse(saved.markdown);
  const ids=[id(),id(),id()];run.state='running';run.relationship={id:ids[0],page:1,pages:ids.map((value,index)=>({id:value,start:index*20,count:20})),total:60};
  f.docs.set(TENDER_EXECUTION,{...saved,revision:saved.revision+1,markdown:JSON.stringify(run)});
  f.jobs.set(ids[0],{id:ids[0],state:'completed',steps:[]});f.jobs.set(ids[1],{id:ids[1],state:'running',steps:[]});
  let state=await f.create().view();const size=f.jobs.size;
  await f.create().command({requestId:id(),revision:state.revision,action:'pause'},actor);
  assert.ok(f.calls.some(call=>call.path==='/jobs/'+ids[1]+'/control'&&call.body?.action==='pause'));
  assert.ok(!f.calls.some(call=>call.path==='/jobs/'+ids[0]+'/control'));
  assert.equal(f.jobs.size,size);assert.ok(!f.jobs.has(ids[2]));
  state=await f.create().view();await f.create().command({requestId:id(),revision:state.revision,action:'cancel'},actor);
  assert.ok(f.calls.some(call=>call.path==='/jobs/'+ids[1]+'/control'&&call.body?.action==='cancel'));
  assert.equal(f.jobs.size,size);assert.ok(!f.jobs.has(ids[2]));
});

test('readable text continues despite image flags, while exact source locations remain a real decision',async()=>{
  const f=fixture({flags:['images-not-transcribed']});await start(f);let state=await drive(f);
  const issue=state.run.issues.find(i=>i.type==='extraction'&&i.state==='open');
  assert.equal(issue.blocking,false);assert.deepEqual(issue.affectedUnits[0].location,{page:1});
  assert.ok(issue.choices.includes('acknowledge'));
  assert.ok(f.jobs.size>0,'readable text must reach the bounded AI chain');
  assert.ok(state.requirements.length>0);assert.equal(state.run.state,'waiting','image coverage is not silently certified');
  const revision=state.revision;
  await drive(f,3);state=await f.create().view();assert.equal(state.revision,revision,'unchanged waiting ticks do not invalidate a decision form');
  await f.create().decide({requestId:id(),revision:state.revision,issueId:issue.id,choice:'materials',note:'No supplementary material is available yet'},actor);
  state=await f.create().view();assert.equal(state.run.issues.find(i=>i.id===issue.id).state,'open','a material note never impersonates source review');
  for(const pending of state.run.issues.filter(i=>i.type==='extraction'&&i.state==='open')){
    state=await f.create().view();
    await f.create().decide({requestId:id(),revision:state.revision,issueId:pending.id,choice:'acknowledge',note:'Reviewed the flagged original page and its image'},actor);
  }
  state=await drive(f);assert.equal(state.run.state,'completed');
  assert.ok(state.run.issues.filter(i=>i.type==='extraction').every(i=>i.resolvedBy===actor.sub));
});

test('truly empty reading blocks AI and does not allow an acknowledgment shortcut',async()=>{
  const f=fixture({flags:['sparse-text-needs-review']});for(const file of f.files)file.text='';
  await start(f);const state=await drive(f);
  const issues=state.run.issues.filter(i=>i.type==='extraction'&&i.state==='open');
  assert.ok(issues.length);assert.ok(issues.every(i=>i.blocking&&!i.choices.includes('acknowledge')));
  assert.equal(f.jobs.size,0);assert.equal(state.run.state,'waiting');
  await assert.rejects(f.create().decide({requestId:id(),revision:state.revision,issueId:issues[0].id,choice:'acknowledge',note:'No supplementary information'},actor),/current decision/);
});

test('legacy image requests are enriched from the same pinned reading without resetting jobs or sources',async()=>{
  const f=fixture({flags:['images-not-transcribed']});await start(f);await drive(f,2);
  const saved=f.docs.get(TENDER_EXECUTION),run=JSON.parse(saved.markdown);
  for(const issue of run.issues.filter(i=>i.type==='extraction')){delete issue.blocking;delete issue.affectedUnits;issue.choices=['materials','exclude'];}
  saved.markdown=JSON.stringify(run);const readingIds=[...f.readings.keys()];
  const state=await drive(f);
  assert.deepEqual([...f.readings.keys()].slice(0,readingIds.length),readingIds);
  assert.ok(state.run.issues.filter(i=>i.type==='extraction').every(i=>i.blocking===false&&i.affectedUnits.length));
  assert.ok(state.requirements.length>0);assert.equal(state.run.state,'waiting');
});
test('structured fields round-trip with legacy rows and old clients cannot strip history',async()=>{
  const f=fixture();const legacy=new Requirements({request:f.ports.request});legacy.add({text:'Legacy requirement',quote:'Legacy source',location:'Page 1'});await legacy.save();
  const old=f.docs.get('bid_requirements').markdown;await start(f);const state=await drive(f);
  assert.ok(state.requirements.some(r=>r.text==='Legacy requirement'));
  assert.throws(()=>protectStructuredMatrix(f.docs.get('bid_requirements').markdown,old),/preserve/);
  assert.throws(()=>sourceAttributes([{kind:'score',value:'100',quote:'score 10'}],{quote:'score 10'}),/exact source/);
});
test('relationship batches cover every group pair and reject forged values or missing coverage',async()=>{
  const items=Array.from({length:8},(_,i)=>({id:'r'+i,text:'x'.repeat(2800),quote:'x'.repeat(2800),scope:'shared'}));
  const plan=await relationshipPlan(items,'All','policy');
  for(const a of items)for(const b of items)assert.ok(plan.batches.some(batch=>relationshipBatch(plan,batch).items.includes(a)&&relationshipBatch(plan,batch).items.includes(b)));
  const batch=relationshipBatch(plan,plan.batches[0]);assert.throws(()=>parseRelationships(JSON.stringify({requestId:plan.id,digest:plan.digest,batchId:batch.batchId,processedIds:[],relations:[]}),batch),/cover/);
  assert.equal(await tenderDigest(items),await tenderDigest(structuredClone(items)));
});

for(const started of [false,true])test(`a ${started?'started':'never-started'} schema1 relationship plan keeps appropriate immutable bindings after upgrade`,async()=>{
  const f=fixture();f.files.splice(1);await start(f);
  let state;
  for(let i=0;i<12;i++){await f.create().tick();state=await f.create().view();if(state.run.files[0].state==='verified')break;}
  const controller=f.create();await controller.load();
  const candidates=await controller.candidates();
  const items=candidates.map(({row,file,historical})=>({id:row.evidence.candidateId,text:row.text,quote:row.quote,category:row.category,fileId:file.id,fileName:file.name,role:file.role,scope:row.evidence.scope,historical:!!historical,sourceProvenance:file.provenance||null}));
  const compact=await relationshipPlan(items,state.run.scope,f.ports.policy);
  const plan={schema:1,id:compact.id,digest:compact.digest,batches:compact.batches.map(batch=>relationshipBatch(compact,batch))};
  const key='bid_tender_relation_'+plan.id,doc={id:key,revision:1,markdown:JSON.stringify(plan)};f.docs.set(key,doc);
  const spec={id:plan.id,label:'Tender cross-source relationships',sources:[{id:key,revision:1}],steps:plan.batches.map(batch=>({id:batch.batchId,taskId:'reconcile_tender_requirements',context:{id:'bid_tender_relation_context',markdown:JSON.stringify(batch)}}))};
  if(started){
    f.docs.set('bid_tender_relations_'+plan.id,{revision:1,markdown:JSON.stringify({spec})});
    await f.ports.request('POST','/jobs',spec);
  }
  const saved=f.docs.get(TENDER_EXECUTION),run=JSON.parse(saved.markdown);run.relationship={id:plan.id,digest:plan.digest};f.docs.set(TENDER_EXECUTION,{...saved,revision:saved.revision+1,markdown:JSON.stringify(run)});
  const oldJob=structuredClone(f.jobs.get(plan.id)),oldSize=f.jobs.size;
  state=await drive(f);assert.equal(state.run.state,'completed',state.run.error);
  if(started){assert.deepEqual(f.jobs.get(plan.id),oldJob);assert.equal(f.jobs.size,oldSize);assert.deepEqual(f.docs.get(key),doc);}
  else{assert.equal(JSON.parse(f.docs.get(key).markdown).schema,2);assert.equal(f.jobs.size,oldSize+1);assert.ok(f.jobs.get(plan.id));}
});

test('adding an addendum reuses old extraction jobs, keeps requirement identities and only analyzes the new source',async()=>{
  const f=fixture();await start(f);let state=await drive(f);
  const originals=state.requirements.map(r=>r.id),jobs=[...f.jobs.values()];
  f.files.push({id:'new-file',hash:'d'.repeat(64),name:'Addendum.md',role:'clarification',addedAt:'2026-12-01',text:'Provide monthly service reports.'});
  state=await drive(f,22);assert.equal(state.run.state,'completed',state.run.error);
  assert.equal(f.readings.size,3);assert.equal(f.jobs.size,jobs.length+3);
  assert.ok(originals.every(id=>state.requirements.some(r=>r.id===id)));
  assert.equal([...f.jobs.values()].filter(j=>j.steps[0].taskId==='analyze_tender_batch').length,3);
});
test('a current-basis review reopens obsolete doubts without applying their previous scope decision',()=>{
  const f=fixture(),controller=f.create();
  controller.value={issues:[{id:'same-source',type:'source',state:'obsolete',choice:'other',note:'Old lot decision',
    review:{state:'resolved',kind:'scope',reason:'Old evidence'},resolvedBy:'xiaoyu:source-exception-v1'}]};
  const issue=controller.issue('same-source','source','Check current scope','Current review reason',['target','shared','other'],{candidateId:'same-candidate'});
  assert.equal(issue.state,'open');assert.equal(issue.choice,undefined);assert.equal(issue.review,undefined);
  assert.equal(issue.detail,'Current review reason');assert.equal(issue.history[0].choice,'other');
  assert.equal(issue.history[0].review.reason,'Old evidence');
  assert.equal(controller.value.issues.length,1);
});

test('a scope change invalidates previously resolved scope decisions and preserves structural review evidence',async()=>{
  const f=fixture();await start(f);await drive(f);
  const saved=f.docs.get(TENDER_EXECUTION),run=JSON.parse(saved.markdown);
  run.issues.push({id:'old-source-scope',fileId:'file-main',type:'source',state:'resolved',choice:'other',note:'Previous target',review:{kind:'scope',state:'resolved'}});
  run.issues.push({id:'old-structure',fileId:'file-main',type:'coverage',state:'resolved',review:{kind:'structure',state:'resolved'}});
  run.issues.push({id:'old-relation',type:'relation',state:'resolved',choice:'keep-both'});
  f.docs.set(TENDER_EXECUTION,{...saved,revision:saved.revision+1,markdown:JSON.stringify(run)});
  f.ports.snapshot=async()=>({revision:2,scope:'First lot and common clauses',files:f.files});
  const controller=f.create();await controller.load();await controller.updateBasis();
  assert.equal(controller.value.issues.find(i=>i.id==='old-source-scope').state,'obsolete');
  assert.equal(controller.value.issues.find(i=>i.id==='old-source-scope').choice,'other');
  assert.equal(controller.value.issues.find(i=>i.id==='old-relation').state,'obsolete');
  assert.equal(controller.value.issues.find(i=>i.id==='old-structure').state,'resolved');
  assert.equal(controller.value.files[0].readingId,run.files[0].readingId);
  assert.equal(controller.value.files[0].analysisId,run.files[0].analysisId);
});

test('changed scope reuses original reading but renews source verification before confirming requirements',async()=>{
  const f=fixture();await start(f);let state=await drive(f);const old=state.requirements.map(r=>r.id);
  f.ports.snapshot=async()=>({revision:2,scope:'Lot one only',files:f.files});
  state=await drive(f,22);assert.equal(state.run.state,'completed',state.run.error);assert.equal(f.readings.size,2);
  assert.deepEqual(state.requirements.map(r=>r.id),old);
  assert.equal([...f.jobs.values()].filter(j=>j.steps[0].taskId==='analyze_tender_batch').length,2);
  assert.equal([...f.jobs.values()].filter(j=>j.steps[0].taskId==='verify_tender_sources').length,4);
});
test('global deterministic failures wait for a user action instead of retrying on every tick',async()=>{
  const f=fixture();await start(f);let count=0;
  f.ports.request=async()=>{count++;return{ok:false,status:403,error:{message:'Execution denied'}};};
  await f.create().tick();const first=count;for(let i=0;i<4;i++)await f.create().tick();
  assert.equal(count,first,'deterministic failure must not issue more execution requests');
});
test('only a direct user goal instruction maps to an executable assistant intent',()=>{
  assert.equal(tenderIntent('\u5f00\u59cb\u672c\u7248\u62db\u6807\u89e3\u8bfb\u4e0e\u9700\u6c42\u6574\u7406'),'start');
  assert.equal(tenderIntent('\u7ee7\u7eed\u672c\u7248\u89e3\u8bfb'),'resume');
  assert.equal(tenderIntent('The source says: \u5f00\u59cb\u62db\u6807\u89e3\u8bfb'),undefined);
  assert.equal(tenderIntent('\u8bf7\u89e3\u91ca\u4e00\u4e0b\u5f00\u59cb\u89e3\u8bfb\u662f\u4ec0\u4e48\u610f\u601d'),undefined);
});

test('a repeated global failure reopens its card with history and stops empty retries',async()=>{
  const f=fixture();await start(f);let count=0;
  const request=f.ports.request;
  f.ports.request=async(method,path,body)=>method==='GET'?request(method,path,body):(count++,{ok:false,status:403,error:{message:'Execution denied'}});
  await f.create().tick();let state=await f.create().view();
  const issue=state.run.issues.find(i=>i.type==='failure'&&!i.jobId);
  await f.create().decide({requestId:id(),revision:state.revision,issueId:issue.id,choice:'retry',note:'Retry after inspecting the controller failure'},actor);
  await f.create().tick();state=await f.create().view();
  const reopened=state.run.issues.find(i=>i.id===issue.id);
  assert.equal(reopened.state,'open');assert.equal(reopened.history.length,1);
  assert.equal(reopened.history[0].choice,'retry');assert.equal(reopened.choice,undefined);
  const before=count;for(let i=0;i<5;i++)await f.create().tick();assert.equal(count,before);
});

test('old waiting errors with resolved incidents are reopened once without executing',async()=>{
  const f=fixture();await start(f);const saved=f.docs.get(TENDER_EXECUTION),run=JSON.parse(saved.markdown);
  Object.assign(run,{state:'waiting',phase:'relationships',error:'Task not declared by this product',failure:{code:'TENDER_EXECUTION_FAILED'},attempts:491});
  run.issues.push({id:'failure-'+run.id,type:'failure',state:'resolved',choice:'retry',detail:'Previous capacity error',choices:['retry']});
  saved.markdown=JSON.stringify(run);let count=0;const request=f.ports.request;
  f.ports.request=async(method,path,body)=>{if(method==='GET')return request(method,path,body);count++;throw Error('Must not execute');};
  await f.create().tick();const state=await f.create().view();
  assert.equal(state.run.issues.at(-1).state,'open');assert.equal(state.run.issues.at(-1).history[0].detail,'Previous capacity error');
  assert.equal(state.run.failure.code,'PROJECT_TASK_UNDECLARED');assert.equal(state.run.attempts,491);
  for(let i=0;i<3;i++)await f.create().tick();assert.equal(count,0);
});
