import {RELATION_KINDS} from './tender-structure.mjs';
export const tenderDigest = async value => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value))))).map(b=>b.toString(16).padStart(2,'0')).join('');
const size = value => new TextEncoder().encode(JSON.stringify(value)).length;
/** All group pairs are inspected; no lexical shortcut silently drops possible conflicts. */
export async function relationshipPlan(items,scope,policy,id=crypto.randomUUID()) {
  const groups=[];let group=[];
  for(const item of items) {
    if(size(item)>14000)throw Error('A requirement is too large for bounded relationship review');
    if(group.length && size([...group,item])>18000){groups.push(group);group=[];}
    group.push(item);
  }
  if(group.length)groups.push(group);
  if(groups.length>8)throw Error('Relationship review exceeds the current capacity; narrow the response scope without dropping evidence');
  const digest=await tenderDigest({items,scope,policy}),batches=[];
  for(let i=0;i<groups.length;i++)for(let j=i;j<groups.length;j++) {
    const values=i===j?groups[i]:[...groups[i],...groups[j]];
    batches.push({requestId:id,digest,batchId:'relations-'+i+'-'+j,scope,items:values});
  }
  const plan={schema:1,id,digest,batches};
  if(size(plan)>900000)throw Error('Relationship input exceeds the saved task budget');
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
