import test from 'node:test';
import assert from 'node:assert/strict';
import {q2Baseline,q2PlanningFixture} from '../../test-support/q2-ai-baseline';
import {buildSourceReview} from '../../../packages/workbench/src/source-verification.mjs';

test('89-page/634-candidate planning retains every group pair and reports bounded actual byte volumes',async()=>{
  const report=await q2Baseline();
  assert.equal(report.pages,89);assert.equal(report.candidates,634);
  assert.equal(report.extraction.batches,12);assert.ok(report.sourceReview.batches>1);
  assert.ok(report.extraction.maxContextBytes<=24000);assert.ok(report.sourceReview.maxContextBytes<=42000);
  for(const row of report.relations) {
    assert.equal(row.coverage.groupsRetained,row.items);
    assert.equal(row.coverage.uniqueGroupPairs,row.coverage.expectedGroupPairs);
    assert.equal(row.batches,row.coverage.expectedGroupPairs);
    assert.ok(row.planBytes<=900000);assert.ok(row.maxJobBytes<=800000);
    assert.ok(row.requestBytes>row.maxRequestBytes && row.maxContextBytes<=40000);
    assert.ok(row.plannedMs>=0);assert.match(row.planHash,/^[a-f0-9]{64}$/);
  }
  assert.equal(report.relations[0]!.items,634);assert.equal(report.relations[1]!.items,262);
  assert.ok(report.relations[0]!.batches>report.relations[1]!.batches);
  assert.equal(report.model.invoked,false);assert.equal(report.model.actualCost,null);
});

test('interleaved historical candidates share source context without overflowing the saved review plan',()=>{
  const f=q2PlanningFixture(),before=JSON.stringify(f.candidates);
  const interleaved=[...f.candidates].sort((a,b)=>(Number(a.id.split('-')[1])%7)-(Number(b.id.split('-')[1])%7));
  const plan=buildSourceReview(f.extraction,interleaved,[],'First lot and common clauses');
  assert.ok(Buffer.byteLength(JSON.stringify(plan))<=950000);
  const covered=plan.batches.flatMap((b:any)=>b.candidates.map((c:any)=>c.id));
  assert.equal(covered.length,634);assert.equal(new Set(covered).size,634);
  assert.deepEqual([...covered].sort(),f.candidates.map(c=>c.id).sort());
  assert.equal(JSON.stringify(f.candidates),before);
});
