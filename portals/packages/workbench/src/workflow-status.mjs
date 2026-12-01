/** Read-only, shared verdicts. Historical milestones are never used as validity. */
import { Requirements } from './requirements.mjs';
import { PlanSession } from './plan.mjs';
import { DraftSession } from './draft.mjs';
import { ReviewSession } from './review.mjs';
import { DeliverySession } from './delivery.mjs';
import { evidenceRevisions } from './evidence-review.mjs';

export const WORKFLOW_STAGES = [
  ['analysis', '\u62db\u6807\u89e3\u8bfb', '\u8bfb\u53d6\u539f\u6587\uff0c\u63d0\u53d6\u5e76\u6838\u9a8c\u9700\u6c42\u4f9d\u636e\u3002'],
  ['requirements', '\u9700\u6c42\u786e\u8ba4', '\u67e5\u770b\u6765\u6e90\uff0c\u786e\u8ba4\u672c\u7248\u9700\u8981\u54cd\u5e94\u7684\u5185\u5bb9\u3002'],
  ['planning', '\u7f16\u5199\u89c4\u5212', '\u7ec4\u7ec7\u76ee\u5f55\u5e76\u786e\u8ba4\u7ae0\u8282\u4e0e\u9700\u6c42\u7684\u5bf9\u5e94\u5173\u7cfb\u3002'],
  ['chapters', '\u6807\u4e66\u7f16\u5199', '\u6309\u5df2\u786e\u8ba4\u76ee\u5f55\u7f16\u5199\u3001\u7f16\u8f91\u5e76\u91c7\u7eb3\u6b63\u6587\u3002'],
  ['review', '\u5ba1\u6838\u4fee\u8ba2', '\u6838\u5bf9\u5f53\u524d\u6b63\u6587\uff0c\u5b9a\u4f4d\u95ee\u9898\u5e76\u5904\u7406\u4fee\u8ba2\u3002'],
  ['export', '\u6210\u679c\u5bfc\u51fa', '\u5408\u7a3f\u6392\u7248\uff0c\u68c0\u67e5\u5e76\u4e0b\u8f7d\u672c\u7248\u6210\u679c\u3002'],
].map(([id, label, description]) => ({ id, label, description }));

/** One inspection caches reads, forbids writes and does not resume missing jobs. */
export async function inspectWorkflow(runtime) {
  const cache = new Map();
  const bridge = { request(method, path) {
    if (method !== 'GET') throw new Error('Workflow inspection is read-only');
    if (!cache.has(path)) cache.set(path, runtime.request(method, path));
    return cache.get(path);
  } };
  const get = async (path) => {
    const r = await bridge.request('GET', path);
    if (!r.ok && r.status === 404) return null;
    if (!r.ok) throw new Error(r.error?.message || 'Workflow source unavailable');
    return r.body;
  };
  const doc = async (id, prefix = '') => {
    const value = await get('/documents/' + id);
    return value ? JSON.parse(value.markdown.slice(prefix.length)) : null;
  };
  const failures = {};
  const safe = async (id, fn) => {
    try { return await fn(); }
    catch (error) { failures[id] = error.message; return null; }
  };
  const matrix = new Requirements(bridge), plan = new PlanSession(bridge), draft = new DraftSession(bridge);
  await Promise.all([
    safe('requirements', () => matrix.load()), safe('planning', () => plan.load()),
    safe('chapters', () => draft.load()),
  ]);
  const [writing, reviewValue, settings, renders, history] = await Promise.all([
    safe('chapters', async () => {
      const value = await doc('bid_writing', '# Bid writing progress\n\n');
      if (value && (!Array.isArray(value.items) || value.items.some((item) => !item || typeof item.state !== 'string'))) throw Error('Invalid writing progress');
      return value;
    }),
    safe('review', () => doc('bid_review')),
    safe('export', () => doc('bid_delivery_settings')),
    safe('export', () => get('/renders')),
    safe('history', () => doc('bid_workflow', '# Bid workflow\n\n')),
  ]);
  const items = WORKFLOW_STAGES.map((s) => ({ ...s, state: 'pending', valid: false, stale: false, count: 0, reason: '', target: s.id }));
  const [analysis, requirements, planning, chapters, review, output] = items;
  const tender=await safe('analysis',()=>doc('bid_tender_execution'));
  const confirmed = (!tender||tender.state==='completed') && !matrix.pendingRows?.length && (matrix.effectiveRows || matrix.rows).length > 0 && (matrix.effectiveRows || matrix.rows).every((r) => r.confirmed) && !matrix.unresolvedSources.length;
  analysis.valid = (!tender||tender.state==='completed') && (confirmed || (matrix.effectiveRows || matrix.rows).some((r) => r.origin === 'ai')) && !matrix.sourceProblems.size && !matrix.unresolvedSources.length && !failures.requirements;
  analysis.state = analysis.valid ? 'complete' : (matrix.effectiveRows || matrix.rows).length ? 'active' : 'pending';
  analysis.reason = analysis.valid ? '\u9700\u6c42\u4f9d\u636e\u5df2\u63a5\u5165' : '\u8bf7\u8bfb\u53d6\u5e76\u89e3\u8bfb\u62db\u6807\u539f\u6587';
  requirements.valid = confirmed && !failures.requirements;
  requirements.count = (matrix.effectiveRows || matrix.rows).filter((r) => !r.confirmed).length + matrix.unresolvedSources.length + (matrix.pendingRows?.length||0);
  requirements.state = confirmed ? 'complete' : (matrix.effectiveRows || matrix.rows).length ? 'active' : 'pending';
  requirements.reason = confirmed ? '\u9700\u6c42\u5df2\u786e\u8ba4' : (matrix.effectiveRows || matrix.rows).length ? '\u9700\u6c42\u6216\u6765\u6e90\u5f85\u786e\u8ba4' : '\u8bf7\u5148\u63a5\u5165\u9700\u6c42';
  if (!(matrix.effectiveRows || matrix.rows).length) requirements.target = 'analysis';
  planning.stale = !!plan.value.outline.length && (!requirements.valid || plan.value.requirementsRevision !== matrix.revision);
  planning.valid = !!plan.value.approved && !planning.stale;
  if (planning.valid) {
    try { plan.writingTasks(matrix); } catch { planning.valid = false; }
  }
  planning.state = planning.valid ? 'complete' : planning.stale ? 'blocked' : plan.value.outline.length ? 'active' : 'pending';
  planning.reason = planning.stale ? '\u9700\u6c42\u5df2\u53d8\u5316\uff0c\u76ee\u5f55\u9700\u91cd\u65b0\u786e\u8ba4' : planning.valid ? '\u76ee\u5f55\u5df2\u786e\u8ba4' : '\u76ee\u5f55\u5f85\u786e\u8ba4';
  if (!requirements.valid) planning.target = requirements.target;
  const outline = plan.value.outline, pending = writing?.items?.filter((i) => i.state !== 'done') || [];
  chapters.stale = !!draft.chapters.length && (!planning.valid || (!!writing && (writing.planRevision !== plan.revision || writing.requirementsRevision !== matrix.revision)));
  chapters.valid = planning.valid && !chapters.stale && outline.length > 0 && outline.every((c) => draft.chapters.some((d) => d.id === c.id && d.body.trim())) && !pending.length;
  chapters.count = pending.length;
  chapters.state = chapters.stale ? 'blocked' : chapters.valid ? 'complete' : draft.chapters.length || writing ? 'active' : 'pending';
  chapters.reason = chapters.stale ? '\u9700\u6c42\u6216\u76ee\u5f55\u5df2\u53d8\u5316\uff0c\u6b63\u6587\u9700\u6838\u5bf9' : chapters.valid ? '\u76ee\u5f55\u5185\u6b63\u6587\u5df2\u4fdd\u5b58' : '\u6b63\u6587\u6216\u5019\u9009\u7a3f\u5f85\u5904\u7406';
  if (!planning.valid) chapters.target = planning.target === 'planning' ? 'planning' : planning.target;
  review.reportReady = false;
  let audit;
  if (reviewValue) await safe('review', async () => {
    audit = new ReviewSession(bridge);
    audit.plan = plan; audit.matrix = matrix; audit.draft = draft;
    audit.enterpriseRevisions = await evidenceRevisions(bridge);
    audit.request.value = reviewValue;
    audit.request.sync = async () => (audit.request.job = await get('/jobs/' + reviewValue.spec.id));
    audit.decisions = await doc('bid_review_decisions') || {};
    const job = await audit.sync();
    review.stale = audit.stale || !chapters.valid;
    review.reportReady = job?.state === 'completed' && job.steps.length > 0 && audit.reports.length === job.steps.length && !audit.reports.some((r) => r.error);
    review.count = audit.openFindings.length + audit.readiness.uncovered.length;
    review.valid = review.reportReady && !review.stale && audit.readiness.passed;
  });
  review.state = review.stale || (review.reportReady && review.count) ? 'blocked' : review.valid ? 'complete' : reviewValue ? 'active' : 'pending';
  review.reason = review.stale ? '\u6b63\u6587\u6216\u4f9d\u636e\u5df2\u53d8\u5316\uff0c\u62a5\u544a\u9700\u66f4\u65b0' : review.reportReady ? (review.count ? '\u62a5\u544a\u5df2\u751f\u6210\uff0c\u95ee\u9898\u5f85\u5904\u7406' : '\u62a5\u544a\u6709\u6548\uff0c\u65e0\u5f85\u5904\u7406\u95ee\u9898') : '\u5ba1\u6838\u62a5\u544a\u5f85\u751f\u6210';
  if (!chapters.valid) review.target = chapters.stale ? chapters.target : 'chapters';
  const latest = renders?.items?.[0];
  if (latest) await safe('export', async () => {
    const delivery = new DeliverySession(bridge);
    delivery.plan = plan; delivery.matrix = matrix; delivery.draft = draft;
    delivery.writing = await get('/documents/bid_writing');
    delivery.review = await get('/documents/bid_review');
    delivery.jobs = renders.items; delivery.selected = latest.id;
    delivery.manifest = await doc('bid_delivery_manifest_' + latest.id);
    delivery.settings = settings || { title: latest.title, fields: latest.fields, template: plan.value.template };
    output.stale = delivery.stale || delivery.settingsChanged;
    output.valid = latest.state === 'completed' && !!delivery.manifest && !output.stale && review.valid && !(delivery.manifest.warnings?.length);
    output.count = delivery.manifest?.warnings?.length || 0;
  });
  output.state = output.valid ? 'complete' : latest && (output.stale || !review.valid) ? 'blocked' : latest ? 'active' : 'pending';
  output.reason = output.stale ? '\u5df2\u6709\u6210\u679c\u4e3a\u5386\u53f2\u5feb\u7167\uff0c\u8bf7\u751f\u6210\u65b0\u7248' : latest ? (review.valid ? '\u6210\u679c\u6392\u7248\u72b6\u6001\u5df2\u540c\u6b65' : '\u8349\u7a3f\u53ef\u67e5\u770b\uff0c\u5ba1\u6838\u4ecd\u5f85\u5904\u7406') : '\u5c1a\u672a\u751f\u6210\u6392\u7248\u6210\u679c';
  if (latest && latest.state !== 'completed') output.reason = ['queued', 'running'].includes(latest.state) ? '\u6b63\u5728\u540e\u53f0\u6392\u7248' : '\u6392\u7248\u672a\u5b8c\u6210\uff0c\u8bf7\u67e5\u770b\u539f\u56e0\u540e\u91cd\u8bd5';
  if (!chapters.valid) output.target = review.target;
  else if (!review.valid) output.target = 'review';
  const execution = (job) => job?.paused ? 'paused' : ({ queued: 'running', running: 'running', waiting: 'waiting', paused: 'paused', error: 'error', failed: 'error' }[job?.state] || 'idle');
  const [analysisPointer, planPointer] = await Promise.all([
    safe('analysis', () => doc('bid_analysis_pending')),
    safe('planning', () => doc('bid_plan_request')),
  ]);
  const planningGoal=await safe('planning',()=>doc('bid_planning_execution'));
  for (const [item, id] of [[analysis, analysisPointer?.id], [planning, planPointer?.spec?.id], [chapters, writing?.jobId]]) {
    item.execution = id ? execution(await safe(item.id, () => get('/jobs/' + id))) : 'idle';
  }
  if (writing?.paused) chapters.execution = 'paused';
  if(planningGoal){
    planning.execution=({running:'running',waiting:'waiting',paused:'paused',error:'error'}[planningGoal.state]||'idle');
    planning.count=planningGoal.state==='waiting'?1:planning.count;
    planning.state=planning.valid?'complete':planningGoal.state==='waiting'||planningGoal.state==='stale'||planningGoal.state==='error'?'blocked':'active';
    planning.startedAt=planningGoal.createdAt;
    if(planningGoal.state==='completed'&&planning.valid)planning.completedAt=planningGoal.updatedAt;
    if(!planning.valid)planning.reason=planningGoal.state==='waiting'?'\u5c0f\u745c\u5df2\u51c6\u5907\u76ee\u5f55\uff0c\u7b49\u5f85\u4f60\u786e\u8ba4':planningGoal.state==='stale'?'\u4f9d\u636e\u6216\u914d\u7f6e\u5df2\u53d8\u5316\uff0c\u539f\u65b9\u6848\u4fdd\u7559':planningGoal.state==='running'?'\u5c0f\u745c\u6b63\u5728\u89c4\u5212\u76ee\u5f55\u4e0e\u7bc7\u5e45':planning.reason;
  }
  review.execution = execution(audit?.request.job);
  output.execution = execution(latest);
  if(tender){
    analysis.execution=({running:'running',waiting:'waiting',paused:'paused',failed:'error'}[tender.state]||'idle');
    analysis.state=analysis.valid?'complete':['waiting','paused','cancelled','failed','error'].includes(tender.state)?'blocked':'active';
    analysis.count=tender.issues.filter(issue=>issue.state==='open').length;
    analysis.reason=analysis.valid?'\u672c\u7248\u4f9d\u636e\u5df2\u5b8c\u6574\u5904\u7406':analysis.count?'\u5c0f\u745c\u9700\u8981\u4fe1\u606f\u6216\u51b3\u7b56\u540e\u7ee7\u7eed':'\u5c0f\u745c\u6b63\u5728\u81ea\u52a8\u6574\u7406\u672c\u7248\u8981\u6c42';
    analysis.startedAt=tender.createdAt;
    if (tender.state==='cancelled') analysis.reason='\u89e3\u8bfb\u5df2\u53d6\u6d88\uff0c\u53ef\u660e\u786e\u91cd\u542f\u5e76\u590d\u7528\u5df2\u6838\u9a8c\u7ed3\u679c';
    if (tender.state==='paused') analysis.reason='\u89e3\u8bfb\u5df2\u6682\u505c\uff0c\u7b49\u5f85\u7ee7\u7eed';
    if(analysis.valid)analysis.completedAt=tender.completedAt;
    if(!confirmed)requirements.reason='\u6709\u6548\u9700\u6c42\u4e0e\u5f85\u51b3\u7b56\u9879\u7531\u5c0f\u745c\u6301\u7eed\u6574\u7406';
  }
  for (const item of items) {
    if (failures[item.id]) {
      item.valid = false; item.state = 'blocked'; item.unavailable = true;
      item.reason = '\u5f53\u524d\u72b6\u6001\u6682\u65f6\u65e0\u6cd5\u6838\u5bf9\uff0c\u8bf7\u91cd\u8bd5';
    }
    const record = history?.[item.id];
    if (record?.startedAt && Number.isFinite(Date.parse(record.startedAt))) item.startedAt = record.startedAt;
    const previous = record?.completedAt || (Array.isArray(record?.attempts) ? record.attempts : []).findLast((attempt) => attempt?.completedAt)?.completedAt;
    if (previous && Number.isFinite(Date.parse(previous))) item.historicalCompletedAt = previous;
    if (item.valid && record?.completedAt && record.completedAt >= record.startedAt) item.completedAt = record.completedAt;
  }
  // Fail closed for dependants even if their own documents parsed successfully.
  for (const [index, upstream] of [[2,1],[3,2],[4,3],[5,4]]) {
    if (items[upstream].unavailable) {
      items[index].valid = false; items[index].state = 'blocked'; items[index].unavailable = true;
      items[index].target = items[upstream].target;
      items[index].reason = '\u4e0a\u6e38\u72b6\u6001\u6682\u65f6\u65e0\u6cd5\u6838\u5bf9';
      delete items[index].completedAt;
    }
  }
  const next = items.find((item) => !item.valid) || output;
  return { schemaVersion: 1, items, recommended: next.target, complete: items.every((item) => item.valid) };
}

/** Current progress plus original times; viewing never fabricates activity. */
export function workflowRecord(status, historic) {
  const completedStages = status.items.flatMap((item, index) => item.valid ? [index] : []);
  const index = WORKFLOW_STAGES.findIndex((stage) => stage.id === status.recommended);
  return {
    stage: WORKFLOW_STAGES[index]?.label || WORKFLOW_STAGES[0].label,
    stageIndex: Math.max(0, index), completed: completedStages.length, completedStages,
    ...(historic?.recordedAt ? { recordedAt: historic.recordedAt } : {}),
    complete: status.complete,
  };
}
