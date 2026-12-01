import {RELATION_KINDS} from './tender-structure.mjs';
export const tenderDigest = async value => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value))))).map(b=>b.toString(16).padStart(2,'0')).join('');
const size = value => new TextEncoder().encode(JSON.stringify(value)).length;
const capacity = (code, message, counts = {}) => Object.assign(new Error(message), { code, counts });
export const relationshipPages = plan => plan.schema === 2 ? plan.pages : [{ id: plan.id, start: 0, count: plan.batches.length }];
export const relationshipJobIds = relationship => relationship?.pages?.map(page => page.id) || (relationship?.id ? [relationship.id] : []);
export function relationshipBatch(plan, batch) {
  if (plan.schema !== 2) return batch;
  const [from, to] = batch.groups;
  return { requestId: plan.id, digest: plan.digest, batchId: batch.batchId, scope: plan.scope,
    items: from === to ? plan.groups[from] : [...plan.groups[from], ...plan.groups[to]] };
}
export function relationshipPageSpec(plan, index, source) {
  const page = relationshipPages(plan)[index];
  if (!page) throw new Error('Relationship page unavailable');
  return { id: page.id, label: 'Tender cross-source relationships', sources: [source],
    steps: plan.batches.slice(page.start, page.start + page.count).map(batch => ({ id: batch.batchId,
      taskId: 'reconcile_tender_requirements', context: { id: 'bid_tender_relation_context', markdown: JSON.stringify(relationshipBatch(plan, batch)) } })) };
}
function evidenceGroups(items) {
  const groups=[];let group=[];
  for(const item of items) {
    if(size(item)>14000)throw capacity('RELATION_ITEM_LIMIT', '\u5355\u6761\u9700\u6c42\u8d85\u51fa\u6761\u6b3e\u6838\u5bf9\u7684\u5355\u9879\u5bb9\u91cf\uff0c\u5c1a\u672a\u53d1\u8d77 AI \u8bf7\u6c42', { items: items.length, itemBytes: size(item), limitBytes: 14000 });
    if(group.length && size([...group,item])>18000){groups.push(group);group=[];}
    group.push(item);
  }
  if(group.length)groups.push(group);
  return groups;
}
async function planPages(plan) {
  const pageIds = await Promise.all(plan.batches.map(async (_, start) => {
    if (!start) return plan.id;
    const hash = await tenderDigest([plan.id,start]);
    return [hash.slice(0,8),hash.slice(8,12),hash.slice(12,16),hash.slice(16,20),hash.slice(20,32)].join('-');
  }));
  let page = {id:plan.id,start:0,count:0};
  if(plan.batches.length)plan.pages.push(page);
  for(let index=0;index<plan.batches.length;index++) {
    page.count++;
    const source={id:'bid_tender_relation_'+plan.id,revision:Number.MAX_SAFE_INTEGER};
    if(page.count>80 || size(relationshipPageSpec(plan,plan.pages.length-1,source))>800000) {
      page.count--;
      if(!page.count)throw capacity('RELATION_PAGE_LIMIT','\u6761\u6b3e\u6838\u5bf9\u5355\u6279\u8d44\u6599\u8d85\u51fa\u4f5c\u4e1a\u5bb9\u91cf\uff0c\u672a\u622a\u65ad\u4f9d\u636e');
      page={id:pageIds[index],start:index,count:1};plan.pages.push(page);
    }
  }
}
/** All group pairs are inspected; no lexical shortcut silently drops possible conflicts. */
export async function relationshipPlan(items,scope,policy,id=crypto.randomUUID()) {
  const groups=evidenceGroups(items),digest=await tenderDigest({items,scope,policy}),batches=[];
  if(size({groups,scope})>900000)throw capacity('RELATION_PLAN_LIMIT','\u6761\u6b3e\u5173\u7cfb\u8d44\u6599\u8d85\u51fa\u4fdd\u5b58\u5bb9\u91cf\uff0c\u672a\u622a\u65ad\u4f9d\u636e', {items:items.length,groups:groups.length,planBytes:size({groups,scope}),limitBytes:900000});
  for(let i=0;i<groups.length;i++)for(let j=i;j<groups.length;j++)batches.push({batchId:'relations-'+i+'-'+j,groups:[i,j]});
  const plan={schema:2,id,digest,scope,groups,batches,pages:[]};
  await planPages(plan);
  if(size(plan)>900000)throw capacity('RELATION_PLAN_LIMIT','\u6761\u6b3e\u5173\u7cfb\u8d44\u6599\u8d85\u51fa\u4fdd\u5b58\u5bb9\u91cf\uff0c\u5c1a\u672a\u53d1\u8d77 AI \u6838\u5bf9\uff1b\u5df2\u5b8c\u6210\u7ed3\u679c\u4fdd\u7559', { items:items.length,groups:groups.length,batches:batches.length,planBytes:size(plan),limitBytes:900000 });
  return plan;
}
export function parseRelationships(raw,expected) {
  if(typeof raw!=='string'||raw.length>240000)throw Error('Invalid relationship result');
  const v=JSON.parse(raw.trim().replace(/^```(?:json)?\s*/,'').replace(/```$/,''));
  if(v.requestId!==expected.requestId||v.digest!==expected.digest||v.batchId!==expected.batchId||
    !Array.isArray(v.processedIds)||v.processedIds.length!==expected.items.length||
    new Set(v.processedIds).size!==v.processedIds.length||v.processedIds.some(id=>!expected.items.some(i=>i.id===id))||
    !Array.isArray(v.relations)||v.relations.length>120)throw Error('Relationship result does not cover its pinned inputs');
  return v.relations.map(r=>{
    const from=expected.items.find(i=>i.id===r.from),to=expected.items.find(i=>i.id===r.to);
    if(!from||!to||from.id===to.id||!RELATION_KINDS.includes(r.kind)||typeof r.quote!=='string'||!r.quote.trim()||
      !from.quote.includes(r.quote)||typeof r.reason!=='string'||!r.reason.trim()||r.reason.length>1600||typeof r.explicit!=='boolean')
      throw Error('Relationship lacks a valid source excerpt');
    return {from:r.from,to:r.to,kind:r.kind,quote:r.quote,reason:r.reason,explicit:r.explicit};
  });
}
