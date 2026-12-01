import test from 'node:test';
import assert from 'node:assert/strict';
import {evidenceCorpus} from '../test-support/evidence-corpus.mjs';
import {buildAutomaticReview,validateAutomaticReview,applyAutomaticDecision} from './source-auto-review.mjs';
import {tenderDigest} from './tender-relations.mjs';
import {lotLabels,allLots} from './scope-evidence.mjs';

test('annotated historical issue replay preserves evidence, genuine conflicts and bidder decisions across reopen',async()=>{
  let f=await evidenceCorpus();
  const before=await tenderDigest(f.units),issues=[];
  for(const entry of f.annotations) {
    const {plan}=await buildAutomaticReview(f.run,f.file,f.verifier,[entry.issue]);
    const [decision]=await validateAutomaticReview(JSON.stringify({inputDigest:plan.inputDigest,decisions:[entry.decision]}),plan,f.verifier);
    await applyAutomaticDecision(entry.issue,decision,f.verifier,plan);
    assert.equal(entry.issue.state,entry.expected,entry.issue.id);
    if(entry.expected==='resolved')assert.ok(entry.issue.review.references.length);
    else {assert.equal(entry.issue.review.state,'human');assert.equal(entry.issue.review.kind,entry.decision.kind);}
    issues.push(structuredClone(entry.issue));
  }
  assert.equal(await tenderDigest(f.units),before);
  f.docs.set('bid_tender_execution',{id:'bid_tender_execution',revision:1,markdown:JSON.stringify({
    ...f.run,state:'waiting',phase:'relationships',issues,
    history:[{state:'cancelled',phase:'relationships',relationshipStep:14,extractionCompleted:12,verificationCompleted:17}]
  })});
  const serialized=JSON.stringify([...f.docs]),issueHash=await tenderDigest(issues);
  f=await evidenceCorpus(JSON.parse(serialized));await f.verifier.load();
  assert.equal(JSON.stringify([...f.docs]),serialized);
  const saved=f.verifier.decisions;
  assert.equal(Object.values(saved).filter(d=>d.reviewer==='assistant').length,3);
  assert.ok(Object.values(saved).every(d=>d.reviewPolicy==='source-exception-v2' && d.text));
  const reopened=JSON.parse(f.docs.get('bid_tender_execution').markdown);
  assert.equal(await tenderDigest(reopened.issues),issueHash);
  assert.equal(reopened.issues.filter(i=>i.state==='open').length,5);
  assert.equal(reopened.history[0].state,'cancelled');assert.equal(reopened.history[0].relationshipStep,14);
  assert.ok(f.requests.every(([method])=>method==='GET'),'reopening cannot dispatch model work or change decisions');
});

test('history snapshots with old policy, changed scope or original hash cannot apply new source decisions',async()=>{
  const f=await evidenceCorpus(),entry=f.annotations[0];
  const {plan}=await buildAutomaticReview(f.run,f.file,f.verifier,[entry.issue]);
  const encoded=JSON.stringify({inputDigest:plan.inputDigest,decisions:[entry.decision]}),before=JSON.stringify([...f.docs]);
  const old={...plan,policy:'source-exception-v1'};delete old.inputDigest;old.inputDigest=await tenderDigest(old);
  await assert.rejects(validateAutomaticReview(JSON.stringify({inputDigest:old.inputDigest,decisions:[entry.decision]}),old,f.verifier),/policy changed/);
  f.verifier.plan.target='Second lot';await assert.rejects(validateAutomaticReview(encoded,plan,f.verifier),/source changed/);
  f.verifier.plan.target=plan.scope;f.reading.hash='b'.repeat(64);
  await assert.rejects(validateAutomaticReview(encoded,plan,f.verifier),/source changed/);
  assert.equal(JSON.stringify([...f.docs]),before);assert.equal(entry.issue.state,'open');
});

test('scope identity annotations reject reversed lots, all-lot exclusion and arbitrary headings',async()=>{
  const f=await evidenceCorpus();
  for(const [index,patch] of [[0,{scope:'other'}],[2,{scope:'target'}],[3,{scope:'other'}]]) {
    const entry=f.annotations[index],{plan}=await buildAutomaticReview(f.run,f.file,f.verifier,[entry.issue]);
    await assert.rejects(validateAutomaticReview(JSON.stringify({inputDigest:plan.inputDigest,decisions:[{...entry.decision,...patch}]}),plan,f.verifier));
  }
  const entry=f.annotations[2];f.run.scope=f.verifier.plan.target='All tender lots and common requirements';
  const {plan}=await buildAutomaticReview(f.run,f.file,f.verifier,[entry.issue]);
  await assert.rejects(validateAutomaticReview(JSON.stringify({inputDigest:plan.inputDigest,decisions:[entry.decision]}),plan,f.verifier));
});

test('Chinese scope labels, procurement-package numbers and English lot labels identify the same explicit scope',()=>{
  for(const scope of ['\u4ec5\u7b2c\u4e00\u6807\u5305\u53ca\u901a\u7528\u6761\u6b3e','\u91c7\u8d2d\u5305\uff1a1','First lot and common clauses','Lot 1'])
    assert.deepEqual(lotLabels(scope),['1']);
  assert.deepEqual(lotLabels('\u7b2c\u5341\u4e8c\u6807\u5305'),['12']);
  assert.equal(allLots('\u5168\u90e8\u6807\u5305'),true);assert.equal(allLots('All tender lots and common requirements'),true);
  assert.deepEqual(lotLabels('\u6807\u5305\u4ee5\u5b9e\u9645\u8d44\u6599\u4e3a\u51c6'),[]);
});
