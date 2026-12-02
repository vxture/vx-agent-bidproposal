import test from 'node:test';
import assert from 'node:assert/strict';
import {buildTenderBatches} from './batch-analysis.mjs';
import {SourceVerification} from './source-verification.mjs';
import {buildAutomaticReview,validateAutomaticReview,applyAutomaticDecision,automaticReviewFailure} from './source-auto-review.mjs';
import {Requirements} from './requirements.mjs';

test('validation diagnostics identify an exact check without leaking quotations or error text',async()=>{
  const f=await fixture();
  for(const [patch,code] of [
    [{references:[{segmentId:f.issue.segmentId,quote:'unsupported confidential text'}]},'REVIEW_QUOTE_MISMATCH'],
    [{references:[f.decision.references[0],null]},'REVIEW_REFERENCE_INVALID'],
    [{kind:'conflict'},'REVIEW_MATERIAL_DECISION'],
    [{references:[]},'REVIEW_MATERIAL_DECISION'],
  ]) {
    try {await validateAutomaticReview(result(f.plan,[{...f.decision,...patch}]),f.plan,f.verifier);assert.fail('unsafe result accepted');}
    catch(error){const diagnostic=automaticReviewFailure(error);assert.equal(diagnostic.code,code);assert.equal(diagnostic.issueId,f.issue.id);
      assert.doesNotMatch(JSON.stringify(diagnostic),/unsupported confidential text|Supply|30 days/);}
  }
  assert.deepEqual(automaticReviewFailure(new Error('private raw server failure')), {code:'REVIEW_VALIDATION_FAILED'});
  assert.deepEqual(automaticReviewFailure(new SyntaxError('private raw model output')), {code:'REVIEW_JSON_INVALID'});
  for(const [patch,field,count] of [
    [{references:Array(9).fill(f.decision.references[0])},'references',{references:9}],
    [{reason:'x'.repeat(1601)},'reason',{reasonChars:1601}],
    [{references:[{segmentId:f.issue.segmentId,quote:''}]},'quote',{quoteChars:0}],
  ]) {
    try {await validateAutomaticReview(result(f.plan,[{...f.decision,...patch}]),f.plan,f.verifier);assert.fail('invalid output accepted');}
    catch(error){const diagnostic=automaticReviewFailure(error);assert.equal(diagnostic.field,field);
      for(const [key,value]of Object.entries(count))assert.equal(diagnostic.counts[key],value);}
  }
});

async function fixture() {
  const units=[{index:0,text:'First lot: monitoring equipment. Common rules apply to all bidders.',location:{page:1},tables:[],flags:[]},
    {index:1,text:'Supply >=5 units within 30 days.',location:{page:2},tables:[{rows:[['Item','Quantity'],['Monitor','5'],[null,'continued']]}],flags:[]},
    {index:2,text:'Second lot: supervision for 60 days.',location:{page:3},tables:[],flags:[]}];
  const reading={id:'reading',fileId:'file',name:'Tender.pdf',hash:'a'.repeat(64),state:'completed',units:3};
  const analysis=buildTenderBatches(units,reading,{runId:'extraction'}),segments=analysis.batches.flatMap(b=>b.segments);
  const segment=segments.find(s=>s.unit===1 && s.kind==='text');
  const docs=new Map();
  const bridge={request:async(method,path,body)=>{
    if(path==='/files')return{ok:true,body:{items:[{id:reading.fileId,hash:reading.hash,name:reading.name}]}};
    if(path==='/readings')return{ok:true,body:{items:[reading]}};
    if(path.includes('/units/'))return{ok:true,body:units[Number(path.split('/').at(-1))]};
    const id=path.split('/').at(-1),old=docs.get(id);
    if(method==='GET')return old?{ok:true,body:old}:{ok:false,status:404};
    if(body.revision!==(old?.revision || 0))return{ok:false,status:409};
    const next={id,markdown:body.markdown,revision:body.revision+1};docs.set(id,next);return{ok:true,body:next};
  }};
  const verifier=new SourceVerification(bridge,reading.id);
  await verifier.prepare(analysis,[{batchId:analysis.batches[0].id,requirements:[{text:'Supply at least five units within 30 days.',quote:'Supply >=5 units within 30 days.',segmentId:segment.id,unit:1,location:segment.location,category:'technical'}],issues:[]}]);
  verifier.plan={target:'First lot and common clauses',analysisRunId:analysis.runId,sourceHash:reading.hash};
  const run={id:'goal',scope:verifier.plan.target,basisDigest:'basis'},file={id:reading.fileId,readingId:reading.id,hash:reading.hash};
  const issue={id:'issue',type:'coverage',state:'open',fileId:file.id,segmentId:segment.id,detail:'Table continuation may be ambiguous'};
  const {plan}=await buildAutomaticReview(run,file,verifier,[issue]);
  const decision={id:issue.id,action:'resolve',kind:'structure',scope:'target',reason:'The original heading and clause confirm this association',references:[{segmentId:segment.id,quote:'Supply >=5 units within 30 days.'}]};
  return{units,reading,verifier,run,file,issue,plan,decision,docs};
}
const result=(plan,decisions)=>JSON.stringify({inputDigest:plan.inputDigest,decisions});

test('a targeted review hydrates anchors for legacy saved segments without replaying extraction',async()=>{
  const f=await fixture();
  const table=f.units[1].tables[0];table.cells=table.rows.map((row,r)=>row.map((_,c)=>({position:`r${r}c${c}`,anchor:r===2&&c===0?'r1c0':`r${r}c${c}`})));
  const before=JSON.stringify([...f.verifier.segments.values()]);
  const {plan}=await buildAutomaticReview(f.run,f.file,f.verifier,[f.issue]);
  assert.equal(plan.segments.find(s=>s.kind==='text'&&s.unit===1).tableStructure[0].state,'merged');
  assert.deepEqual(plan.segments.find(s=>s.kind==='table-row'&&s.unit===1&&s.row===2).cellAnchors,table.cells[2]);
  assert.equal(JSON.stringify([...f.verifier.segments.values()]),before);
  assert.ok(Buffer.byteLength(JSON.stringify(plan))<30000);
});

test('bounded second review includes neighboring pages and table rows and keeps exact original evidence',async()=>{
  const f=await fixture();
  assert.deepEqual(new Set(f.plan.segments.map(s=>s.unit)),new Set([0,1,2]));
  assert.ok(f.plan.segments.some(s=>s.kind==='table-row' && s.row===2));
  const original=JSON.stringify(f.units);
  const [decision]=await validateAutomaticReview(result(f.plan,[f.decision]),f.plan,f.verifier);
  assert.equal(await applyAutomaticDecision(f.issue,decision,f.verifier,f.plan),true);
  assert.equal(f.issue.state,'resolved');assert.equal(f.issue.resolvedBy,'xiaoyu:source-exception-v2');
  assert.equal(f.issue.review.references[0].location.page,2);
  assert.equal(JSON.stringify(f.units),original);
});

async function linkedConflictFixture() {
  const f=await fixture(),candidate=f.verifier.candidates[0];
  const unit={index:6,text:'The detailed schedule requires 60 days.',location:{page:7},tables:[],flags:[]};
  const remote={...f.plan.segments.find(s=>s.id===f.issue.segmentId),id:'remote-clause',unit:6,
    text:unit.text,start:0,end:unit.text.length,location:unit.location};
  f.units[6]=unit;f.reading.units=7;f.verifier.analysis.unitCount=7;
  f.verifier.segments.set(remote.id,remote);
  const linked={id:'linked-candidate',text:unit.text,quote:unit.text,segmentId:remote.id,review:{conflicts:[candidate.id]},status:'review'};
  const ready=[{...candidate,review:{conflicts:[linked.id]},status:'review'},linked];
  f.verifier.ready=async()=>ready;
  f.issue={...f.issue,type:'source',candidateId:candidate.id};
  return {...f,remote,ready};
}

test('targeted review pins distant conflict counterparts without adding decisions or changing originals',async()=>{
  const f=await linkedConflictFixture(),before=JSON.stringify(f.units);
  const {plan,declined}=await buildAutomaticReview(f.run,f.file,f.verifier,[f.issue]);
  assert.deepEqual(declined,[]);assert.equal(plan.issues.length,1);
  assert.equal(plan.issues[0].relatedCandidates[0].id,'linked-candidate');
  assert.deepEqual(plan.segments.find(s=>s.id===f.remote.id).text,f.units[6].text);
  assert.ok(Buffer.byteLength(JSON.stringify(plan))<30000);
  const human={...f.decision,id:f.issue.id,action:'human',kind:'conflict',scope:'uncertain',
    reason:'The two exact clauses state different delivery periods; an owner decision remains required',
    references:[...f.decision.references,{segmentId:f.remote.id,quote:f.remote.text}]};
  await validateAutomaticReview(result(plan,[human]),plan,f.verifier);
  await assert.rejects(validateAutomaticReview(result(plan,[{...human,action:'resolve',kind:'quotation'}]),plan,f.verifier),/material decision/);
  assert.equal(JSON.stringify(f.units),before);assert.deepEqual(f.verifier.decisions,{});
});

test('missing or oversized linked evidence declines the whole issue before any paid review',async()=>{
  const f=await linkedConflictFixture();
  const {plan}=await buildAutomaticReview(f.run,f.file,f.verifier,[f.issue]);
  const bounded=await buildAutomaticReview(f.run,f.file,f.verifier,[f.issue],{budget:Buffer.byteLength(JSON.stringify(plan))-100});
  assert.equal(bounded.plan.issues.length,0);assert.equal(bounded.declined[0].id,f.issue.id);
  f.verifier.segments.delete(f.remote.id);
  const missing=await buildAutomaticReview(f.run,f.file,f.verifier,[f.issue]);
  assert.equal(missing.plan.issues.length,0);assert.equal(missing.declined[0].id,f.issue.id);
  f.verifier.segments.set(f.remote.id,f.remote);f.ready.pop();
  const candidateMissing=await buildAutomaticReview(f.run,f.file,f.verifier,[f.issue]);
  assert.equal(candidateMissing.plan.issues.length,0);assert.equal(candidateMissing.declined[0].id,f.issue.id);
});

test('assistant source decisions preserve candidate text and retain their citation and actor',async()=>{
  const f=await fixture(),candidate=f.verifier.candidates[0];
  f.issue={...f.issue,type:'source',candidateId:candidate.id};
  const {plan}=await buildAutomaticReview(f.run,f.file,f.verifier,[f.issue]);
  const basis=plan.segments.find(s=>s.unit===0 && s.kind==='text');
  const scopeBasis={kind:'heading',segmentId:basis.id,quote:'First lot'};
  const decision={...f.decision,kind:'scope',scopeBasis,references:[...f.decision.references,{segmentId:basis.id,quote:'First lot'}]};
  await validateAutomaticReview(result(plan,[decision]),plan,f.verifier);
  await applyAutomaticDecision(f.issue,decision,f.verifier,plan);
  assert.equal(f.verifier.decisions[candidate.id].reviewer,'assistant');
  assert.equal(f.verifier.decisions[candidate.id].text,candidate.text);
  assert.equal(f.verifier.decisions[candidate.id].references[0].quote,candidate.quote);
});

for(const patch of [
  {references:[{segmentId:'forged',quote:'fake'}]},
  {references:[{segmentId:null,quote:'Supply >=500 units within 30 days.'}]},
  {kind:'critical_value'}, {kind:'missing_material'}, {kind:'conflict'}, {kind:'bid_choice'},
  {references:[]}, {scope:'uncertain'},
]) test('unproved or material automatic resolutions fail closed: '+JSON.stringify(patch),async()=>{
  const f=await fixture();
  const changes=patch.references?.[0]?.segmentId===null ? {...patch,references:[{...patch.references[0],segmentId:f.issue.segmentId}]} : patch;
  await assert.rejects(validateAutomaticReview(result(f.plan,[{...f.decision,...changes}]),f.plan,f.verifier));
  assert.equal(f.issue.state,'open');assert.deepEqual(f.verifier.decisions,{});
});

test('missing material and true conflicts remain human with their source references',async()=>{
  const f=await fixture(),decision={...f.decision,action:'human',kind:'missing_material',scope:'uncertain'};
  await validateAutomaticReview(result(f.plan,[decision]),f.plan,f.verifier);
  assert.equal(await applyAutomaticDecision(f.issue,decision,f.verifier,f.plan),false);
  assert.equal(f.issue.state,'open');assert.equal(f.issue.review.state,'human');
  assert.deepEqual(f.verifier.decisions,{});
});

test('budget exhaustion and changed source/scope never truncate or adopt a conclusion',async()=>{
  const f=await fixture();
  const bounded=await buildAutomaticReview(f.run,f.file,f.verifier,[f.issue],{budget:100});
  assert.equal(bounded.plan.issues.length,0);assert.equal(bounded.declined[0].id,f.issue.id);
  f.verifier.plan.target='Second lot';
  await assert.rejects(validateAutomaticReview(result(f.plan,[f.decision]),f.plan,f.verifier),/source changed/);
  f.verifier.plan.target=f.plan.scope;f.reading.hash='b'.repeat(64);
  await assert.rejects(validateAutomaticReview(result(f.plan,[f.decision]),f.plan,f.verifier),/source changed/);
});

test('missing/extra/duplicate issue IDs and fabricated assistant exclusions are refused',async()=>{
  const f=await fixture();
  for(const decisions of [[],[f.decision,f.decision],[{...f.decision,id:'other'}]])
    await assert.rejects(validateAutomaticReview(result(f.plan,decisions),f.plan,f.verifier));
  const c=f.verifier.candidates[0];
  await assert.rejects(f.verifier.decide(c.id,{text:c.text,quote:'not in source',scope:'other',note:'Exclude by unsupported model claim',reviewer:'assistant'}));
});

test('a grounded other-lot disposition also retires a previously adopted row without deleting its original evidence',async()=>{
  const f=await fixture(),candidate=f.verifier.candidates[0],matrix=new Requirements(f.verifier.bridge);
  const source=f.plan.segments.find(s=>s.unit===2 && s.kind==='text');
  Object.assign(candidate,{text:'Supervision for 60 days.',quote:'supervision for 60 days.',segmentId:source.id,unit:2,location:source.location});
  matrix.rows=[{id:'existing',category:'technical',text:candidate.text,quote:candidate.quote,location:'page 2',origin:'ai',confirmed:false,
    evidence:{candidateId:candidate.id},structure:{schema:1,state:'pending',scope:'uncertain',attributes:[],relations:[]}}];
  await matrix.save();
  const issue={...f.issue,type:'source',candidateId:candidate.id,segmentId:source.id};
  const {plan}=await buildAutomaticReview(f.run,f.file,f.verifier,[issue]);
  const scopeBasis={kind:'heading',segmentId:source.id,quote:'Second lot'};
  const decision={...f.decision,kind:'scope',scope:'other',scopeBasis,
    references:[{segmentId:source.id,quote:candidate.quote},{segmentId:source.id,quote:'Second lot'}]};
  await validateAutomaticReview(result(plan,[decision]),plan,f.verifier);
  await applyAutomaticDecision(issue,decision,f.verifier,plan);
  const next=new Requirements(f.verifier.bridge);await next.load();
  assert.equal(next.rows.length,1);assert.equal(next.rows[0].text,candidate.text);assert.equal(next.rows[0].quote,candidate.quote);
  assert.equal(next.rows[0].structure.state,'excluded');assert.equal(next.rows[0].structure.confirmation.kind,'automatic');
  assert.equal(next.effectiveRows.length,0,'historical adoption must not return to downstream writing after exclusion');
});

test('a quotation repair cannot silently exclude a candidate from this lot',async()=>{
  const f=await fixture(),candidate=f.verifier.candidates[0];
  const issue={...f.issue,type:'source',candidateId:candidate.id};
  const {plan}=await buildAutomaticReview(f.run,f.file,f.verifier,[issue]);
  await assert.rejects(validateAutomaticReview(result(plan,[{...f.decision,kind:'quotation',scope:'other'}]),plan,f.verifier));
  assert.deepEqual(f.verifier.decisions,{});
});

test('scope decisions require a separate original basis; a later heading cannot govern an earlier clause',async()=>{
  const f=await fixture(),candidate=f.verifier.candidates[0];
  const {plan}=await buildAutomaticReview(f.run,f.file,f.verifier,[{...f.issue,type:'source',candidateId:candidate.id}]);
  const later=plan.segments.find(s=>s.unit===2 && s.kind==='text');
  for(const scopeBasis of [undefined,{kind:'heading',segmentId:later.id,quote:'Second lot'}])
    await assert.rejects(validateAutomaticReview(result(plan,[{...f.decision,kind:'scope',scope:'other',scopeBasis,
      references:[...f.decision.references,...(scopeBasis?[{segmentId:later.id,quote:'Second lot'}]:[])]}]),plan,f.verifier));
});

test('untranscribed source images cannot be waived as a structural continuation',async()=>{
  const f=await fixture();
  f.units[1].flags=['images-not-transcribed'];
  await assert.rejects(validateAutomaticReview(result(f.plan,[f.decision]),f.plan,f.verifier));
  assert.equal(f.issue.state,'open');
});

test('a known conflicting source obligation cannot be waived as a scope or quotation correction',async()=>{
  const f=await fixture(),candidate=f.verifier.candidates[0];
  const {plan}=await buildAutomaticReview(f.run,f.file,f.verifier,[{...f.issue,type:'source',candidateId:candidate.id}]);
  plan.issues[0].candidate.review={scope:'target',conflicts:['another-obligation']};
  delete plan.inputDigest;
  const {tenderDigest}=await import('./tender-relations.mjs');plan.inputDigest=await tenderDigest(plan);
  for(const kind of ['scope','quotation'])
    await assert.rejects(validateAutomaticReview(result(plan,[{...f.decision,kind}]),plan,f.verifier));
});

test('putting the scope heading first in references cannot replace the actual candidate quotation',async()=>{
  const f=await fixture(),candidate=f.verifier.candidates[0];
  const {plan}=await buildAutomaticReview(f.run,f.file,f.verifier,[{...f.issue,type:'source',candidateId:candidate.id}]);
  const basis=plan.segments.find(s=>s.unit===0 && s.kind==='text');
  const scopeBasis={kind:'heading',segmentId:basis.id,quote:'First lot'};
  const decision={...f.decision,kind:'scope',scopeBasis,
    references:[{segmentId:basis.id,quote:'First lot'},...f.decision.references]};
  const issue={...f.issue,type:'source',candidateId:candidate.id};
  await validateAutomaticReview(result(plan,[decision]),plan,f.verifier);
  await applyAutomaticDecision(issue,decision,f.verifier,plan);
  assert.equal(f.verifier.decisions[candidate.id].quote,candidate.quote);
});
