import test from 'node:test';
import assert from 'node:assert/strict';
import * as relations from '../src/tender-relations.mjs';
const { relationshipPlan } = relations;
const relationshipBatch = (...args) => relations.relationshipBatch(...args);
const relationshipPageSpec = (...args) => relations.relationshipPageSpec(...args);
const bytes = value => new TextEncoder().encode(JSON.stringify(value)).length;
const source = { id: 'bid_tender_relation_' + 'a'.repeat(36), revision: 1 };

test('262 long source-backed requirements retain every pair in compact documents and bounded sequential jobs', async () => {
  const items = Array.from({ length: 262 }, (_, index) => ({ id: 'req-' + index,
    text: '\u63d0\u4f9b\u6301\u7eed\u670d\u52a1\u5e76\u4fdd\u7559\u8bb0\u5f55'.repeat(26),
    quote: '\u54cd\u5e94\u5e94\u8986\u76d6\u5168\u90e8\u670d\u52a1\u8981\u6c42'.repeat(26),
    category: 'technical', scope: 'shared', fileId: 'original', fileName: 'Tender.pdf', role: 'tender',
    sourceProvenance: { publisher: 'Source agency', notice: 'Pinned tender' } }));
  const plan = await relationshipPlan(items, 'All lots', 'policy', '00000000-0000-4000-8000-000000000111');
  assert.equal(plan.schema, 2); assert.ok(plan.groups.length > 8, 'regression exceeds the old eight-group cap');
  assert.ok(bytes(plan) <= 900000); assert.ok(plan.pages.length > 1);
  assert.deepEqual(plan.groups.flat(), items);
  const covered = new Set(), batches = [];
  for (let page = 0; page < plan.pages.length; page++) {
    const spec = relationshipPageSpec(plan, page, source);
    assert.ok(spec.steps.length <= 80); assert.ok(bytes(spec) <= 800000);
    assert.ok(bytes({ spec }) < 1024 * 1024);
    assert.match(spec.id, /^[a-f0-9-]{36}$/);
    for (const step of spec.steps) {
      assert.ok(bytes(step.context.markdown) < 200000);
      const batch = JSON.parse(step.context.markdown); batches.push(batch.batchId);
      for (const a of batch.items) for (const b of batch.items) covered.add([a.id, b.id].sort().join('|'));
      assert.deepEqual(batch, relationshipBatch(plan, plan.batches.find(item => item.batchId === step.id)));
    }
  }
  assert.equal(new Set(batches).size, plan.batches.length);
  assert.deepEqual(batches, plan.batches.map(item => item.batchId));
  for (const a of items) for (const b of items) assert.ok(covered.has([a.id, b.id].sort().join('|')));
  assert.deepEqual(await relationshipPlan(items, 'All lots', 'policy', plan.id), plan, 'page identities stay stable across reload');
});

test('legacy relationship batches keep exact contexts and single-job identity', () => {
  const batch = { requestId: 'old', digest: 'digest', batchId: 'relations-0-0', scope: 'All', items: [{ id: 'r1', quote: 'exact' }] };
  const plan = { schema: 1, id: 'old', digest: 'digest', batches: [batch] };
  assert.equal(relationshipBatch(plan, batch), batch);
  const spec = relationshipPageSpec(plan, 0, source);
  assert.equal(spec.id, 'old'); assert.deepEqual(JSON.parse(spec.steps[0].context.markdown), batch);
});
