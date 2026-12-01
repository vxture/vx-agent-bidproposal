const known = new Set(['RELATION_ITEM_LIMIT','RELATION_PAGE_LIMIT','RELATION_PLAN_LIMIT','TENDER_STATE_LIMIT','MAIN_SOURCE_REQUIRED','MAIN_SOURCE_CHANGED','PROJECT_CONTRACT_BUSY','PROJECT_CONTRACT_INCOMPATIBLE']);
const legacy = new Map([
  ['A requirement is too large for bounded relationship review','RELATION_ITEM_LIMIT'],
  ['Relationship review exceeds the current capacity; narrow the response scope without dropping evidence','RELATION_GROUP_LIMIT'],
  ['Relationship input exceeds the saved task budget','RELATION_PLAN_LIMIT'],
  ['Invalid background job','RELATION_JOB_INPUT_INVALID'],
  ['Task not declared by this product','PROJECT_TASK_UNDECLARED'],
]);
/** Safe controller evidence, never arbitrary error prose or document contents. */
export function tenderFailure(error, phase) {
  const code = known.has(error?.code) ? error.code : legacy.get(typeof error === 'string' ? error : error?.message) || 'TENDER_EXECUTION_FAILED';
  const counts = {};
  for (const key of ['items','groups','batches','itemBytes','planBytes','limitBytes'])
    if (Number.isSafeInteger(error?.counts?.[key]) && error.counts[key] >= 0 && error.counts[key] < 1000000000) counts[key] = error.counts[key];
  return { code, phase:['basis','reading','analysis','verification','relationships','applying'].includes(phase) ? phase : 'unknown', ...Object.keys(counts).length ? {counts} : {} };
}
