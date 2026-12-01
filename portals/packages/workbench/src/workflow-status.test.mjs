import test from 'node:test';
import assert from 'node:assert/strict';
import { Requirements } from './requirements.mjs';
import { PlanSession } from './plan.mjs';
import { DraftSession } from './draft.mjs';
import { WritingSession } from './writing.mjs';
import { inspectWorkflow, workflowRecord } from './workflow-status.mjs';

function fixture() {
  const docs = new Map(), jobs = new Map(), renders = [], requests = [];
  const put = (id, markdown, revision = 1) => docs.set(id, { markdown, revision });
  const json = (id, value, revision = 1) => put(id, JSON.stringify(value), revision);
  const bridge = { async request(method, path) {
    requests.push([method, path]); assert.equal(method, 'GET', 'inspection must not write or restart jobs');
    const body = path.startsWith('/documents/') ? docs.get(path.slice(11)) : path.startsWith('/jobs/') ? jobs.get(path.slice(6)) : path === '/renders' ? { items: renders } : ['/files', '/readings'].includes(path) ? { items: [] } : undefined;
    return body ? { ok: true, body } : { ok: false, status: 404 };
  } };
  const matrix = new Requirements(bridge);
  matrix.rows = [{ id: 'r1', category: 'technical', text: 'Exact response', quote: 'Source', location: 'Page 1', origin: 'ai', confirmed: true }];
  put('bid_requirements', matrix.encode());
  const plan = new PlanSession(bridge);
  const chapterId = '00000000-0000-4000-a000-000000000001';
  plan.value.outline = [{ id: chapterId, title: 'Response', requirementIds: ['r1'] }];
  plan.value.approved = true; plan.value.requirementsRevision = 1;
  put('bid_plan', plan.encode());
  const draft = new DraftSession(bridge);
  draft.chapters = [{ id: chapterId, title: 'Response', body: 'Accepted chapter text.' }];
  put('bid_draft', draft.encode());
  json('bid_workflow', {}, 1);
  put('bid_workflow', '# Bid workflow\n\n' + JSON.stringify(Object.fromEntries(['analysis','requirements','planning','chapters','review','export'].map(id => [id, { startedAt: '2026-11-28T01:00:00Z', completedAt: '2026-11-28T02:00:00Z' }]))));
  const input = { requestId: 'review-request', chapterId, draftRevision: 1, planRevision: 1, requirementsRevision: 1, chapter: draft.chapters[0], requirements: [{ id: 'r1' }] };
  input.chapter.markdown = input.chapter.body;
  const job = { id: 'review-job', state: 'completed', steps: [{ id: chapterId, state: 'done', context: { markdown: JSON.stringify(input) }, resultDocument: 'review-result' }] };
  jobs.set(job.id, job);
  json('bid_review', { spec: { id: job.id, sources: ['bid_plan','bid_requirements','bid_draft'].map(id => ({ id, revision: 1 })), steps: job.steps } });
  const report = { ...input, summary: 'Checked', coverage: [{ requirementId: 'r1', status: 'covered', quote: 'Accepted chapter text.' }], findings: [] };
  json('review-result', { verified: true, content: { proposal_review: JSON.stringify(report) } });
  const fields = { projectName: 'Project', documentName: 'Response', documentNumber: '' };
  const settings = { title: 'Response', template: null, fields };
  json('bid_delivery_settings', settings);
  renders.push({ id: 'output', state: 'completed', title: settings.title, template: null, fields });
  json('bid_delivery_manifest_output', { revisions: { bid_plan: 1, bid_requirements: 1, bid_draft: 1, bid_writing: 0, bid_review: 1 }, warnings: [], pageFurniture: null });
  return { bridge, docs, jobs, renders, put, json, matrix, plan, draft, input, report, requests };
}
const by = (status, id) => status.items.find(item => item.id === id);

test('cancelled analysis is blocked with an explicit restart explanation, not active model work', async () => {
  const f = fixture();
  f.json('bid_tender_execution', {state:'cancelled',issues:[],files:[]});
  const before = structuredClone([...f.docs]);
  const status = await inspectWorkflow(f.bridge), stage = by(status,'analysis');
  assert.equal(stage.valid,false); assert.equal(stage.state,'blocked'); assert.equal(stage.execution,'idle');
  assert.match(stage.reason,/\u5df2\u53d6\u6d88.*\u91cd\u542f/);
  assert.deepEqual([...f.docs],before);
});
test('current progress ignores old six-complete history after a requirement change and survives reopen', async () => {
  const f = fixture();
  assert.equal((await inspectWorkflow(f.bridge)).complete, true);
  const retained = new Map(f.docs);
  f.matrix.rows[0].confirmed = false;
  f.put('bid_requirements', f.matrix.encode(), 2);
  const status = await inspectWorkflow(f.bridge), reopened = await inspectWorkflow(f.bridge);
  assert.equal(by(status, 'requirements').valid, false);
  for (const id of ['planning','chapters','review','export']) assert.equal(by(status, id).valid, false);
  assert.equal(by(status, 'chapters').stale, true);
  assert.equal(by(status, 'requirements').historicalCompletedAt, '2026-11-28T02:00:00Z');
  assert.equal(by(status, 'requirements').completedAt, undefined);
  assert.deepEqual(reopened, status);
  assert.deepEqual(f.docs.get('bid_draft'), retained.get('bid_draft'));
  assert.deepEqual(f.docs.get('bid_workflow'), retained.get('bid_workflow'));
  assert.equal(workflowRecord(status, { recordedAt: 'old activity' }).recordedAt, 'old activity');
  assert.equal(workflowRecord(status).recordedAt, undefined);
});
test('output settings invalidate only rendering, never requirements, plan, text or review', async () => {
  const f = fixture();
  const value = JSON.parse(f.docs.get('bid_delivery_settings').markdown);
  f.json('bid_delivery_settings', { ...value, fields: { ...value.fields, documentNumber: 'Updated footer' } }, 2);
  const status = await inspectWorkflow(f.bridge);
  assert.deepEqual(status.items.filter(item => item.valid).map(item => item.id), ['analysis','requirements','planning','chapters','review']);
  assert.equal(by(status, 'export').stale, true);
});
test('report generation and outstanding findings are independent, and snapshots stay read-only', async () => {
  const f = fixture();
  f.report.findings.push({ severity: 'blocker', category: 'metric', title: 'Mismatch', detail: 'Check it', quote: 'Accepted', requirementIds: ['r1'], suggestion: 'Revise' });
  f.json('review-result', { verified: true, content: { proposal_review: JSON.stringify(f.report) } });
  const before = structuredClone([...f.docs]);
  const status = await inspectWorkflow(f.bridge);
  assert.equal(by(status, 'review').reportReady, true);
  assert.equal(by(status, 'review').count, 1);
  assert.equal(by(status, 'review').state, 'blocked');
  assert.equal(by(status, 'export').valid, false);
  assert.deepEqual([...f.docs], before);
  const paths = f.requests.map(([, path]) => path);
  assert.equal(paths.length, new Set(paths).size, 'memoize every source read per inspection');
});
test('missing jobs, corrupt sources and invalid reports cannot claim current completion or start work', async () => {
  const f = fixture();
  f.jobs.clear();
  assert.equal(by(await inspectWorkflow(f.bridge), 'review').valid, false);
  f.put('bid_plan', 'broken data');
  const status = await inspectWorkflow(f.bridge);
  assert.equal(by(status, 'planning').unavailable, true);
  assert.equal(by(status, 'chapters').valid, false);
  assert.equal(by(status, 'export').valid, false);
  assert.ok(f.requests.every(([method]) => method === 'GET'));
});
test('upstream confirmation failure keeps the saved manuscript readable without allowing new writing', async () => {
  const f = fixture(), writer = new WritingSession(f.bridge);
  f.matrix.rows[0].confirmed = false;
  f.put('bid_requirements', f.matrix.encode(), 2);
  await assert.rejects(writer.sources(), /Requirements changed|confirm/i);
  assert.equal(writer.draft.chapters[0].body, 'Accepted chapter text.');
  assert.equal(writer.plan.value.outline[0].title, 'Response');
});
