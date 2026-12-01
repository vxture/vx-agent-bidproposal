import test from 'node:test';
import assert from 'node:assert/strict';
import {TenderExecution} from '../src/tender-execution.mjs';

function fixture() {
  const actor={sub:'owner'};
  let value={schemaVersion:1,id:crypto.randomUUID(),owner:actor.sub,state:'paused',phase:'applying',commands:[],files:[],events:[],
    issues:[['a','main'],['b','other']].map(([id,fileId])=>({id,fileId,type:'source',state:'open',
      choices:['retry-review'],review:{state:'blocked',code:'REVIEW_REJECTED'}}))},revision=1;
  const ports={load:async()=>({markdown:JSON.stringify(value),revision}),
    save:async(markdown,expected)=>{assert.equal(expected,revision);value=JSON.parse(markdown);return{revision:++revision};},
    snapshot:async()=>({files:[],scope:'All lots'}),request:async()=>({ok:false,status:404})};
  const controller=()=>new TenderExecution(ports);
  const retry=async(issueIds=['a'])=>controller().decide({requestId:crypto.randomUUID(),revision,issueId:'a',issueIds,
    choice:'retry-review',note:'Retry only the selected evidence'},actor);
  const command=async(action)=>controller().command({requestId:crypto.randomUUID(),revision,action},actor);
  return{ports,controller,retry,command,get value(){return structuredClone(value);}};
}
test('a scoped retry rejects another file and refuses broad resume until settlement',async()=>{
  const f=fixture(),before=f.value;
  await assert.rejects(f.retry(['a','b']),/Invalid scoped/);assert.deepEqual(f.value,before);
  await f.retry();assert.equal(f.value.reviewRetry.returnState,'paused');
  await assert.rejects(f.command('resume'),{code:'TASK_STILL_SETTLING'});
  await assert.rejects(f.retry(),{code:'TASK_STILL_SETTLING'});
  assert.equal(f.value.state,'running');
});
test('pausing a selected retry makes it recoverable without starting a call',async()=>{
  const f=fixture();await f.retry();await f.command('pause');
  assert.equal(f.value.state,'paused');assert.equal(f.value.reviewRetry.state,'blocked');
  assert.equal(f.value.issues[0].review.code,'REVIEW_INTERRUPTED');
  assert.ok(f.value.issues[0].choices.includes('retry-review'));
  await f.retry();assert.equal(f.value.reviewRetry.state,'running');
  assert.equal(f.value.issues[0].reviewHistory.length,2);
});
test('an exception during scoped dispatch preserves other issues and returns a retryable checkpoint',async()=>{
  const f=fixture(),other=f.value.issues[1];await f.retry();
  const controller=f.controller();controller.automaticReview=async()=>{throw Error('transport unavailable');};
  await controller.tick();
  assert.equal(f.value.state,'paused');assert.equal(f.value.reviewRetry.state,'blocked');
  assert.equal(f.value.issues[0].review.state,'blocked');assert.deepEqual(f.value.issues[1],other);
});
test('a selected retry with unavailable pinned evidence stops instead of waiting forever',async()=>{
  const f=fixture();await f.retry();await f.controller().tick();
  assert.equal(f.value.state,'paused');assert.equal(f.value.reviewRetry.state,'blocked');
  assert.equal(f.value.issues[0].review.code,'REVIEW_INPUT_CHANGED');
  await f.command('resume');assert.ok(f.value.reviewRetry.continuedAt);
});
