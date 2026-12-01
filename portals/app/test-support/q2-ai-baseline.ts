/** Synthetic scale benchmark; all timers and bytes are observed locally, no live model. */
import {performance} from 'node:perf_hooks';
import {createHash} from 'node:crypto';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {buildTenderBatches,batchContext} from '../../packages/workbench/src/batch-analysis.mjs';
import {buildSourceReview,reviewContext} from '../../packages/workbench/src/source-verification.mjs';
import {relationshipPlan,relationshipPageSpec,relationshipBatch} from '../../packages/workbench/src/tender-relations.mjs';
import {composeMessages} from '../app/capability/turn';

const bytes=(value:unknown)=>Buffer.byteLength(JSON.stringify(value),'utf8');
const id='00000000-0000-4000-8000-000000000634';
const hash=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function q2PlanningFixture() {
  const units=Array.from({length:89},(_,index)=>{
    const text=(`Page ${index+1}. Monitoring must run for 24 hours. Retain all delivery records. `).repeat(50).slice(0,2800);
    return{index,text,markdown:text,location:{page:index+1},tables:[],images:[],flags:[]};
  });
  const reading={id:'synthetic-89-pages',fileId:'original',name:'Synthetic-89-pages.pdf',hash:hash(units),state:'completed',units:89};
  const extraction=buildTenderBatches(units,reading,{runId:id});
  const segments=extraction.batches.flatMap((b:any)=>b.segments);
  const candidates=Array.from({length:634},(_,index)=>{
    const segment=segments[Math.floor(index*segments.length/634)]!;
    const text=`Requirement ${index+1}: `+'Provide continuous monitored service with measurable inspections and retained evidence. '.repeat(2);
    return{id:'candidate-'+index,text,quote:'Monitoring must run for 24 hours.',category:'technical',
      segmentId:segment.id,unit:segment.unit,location:segment.location,scope:index<262?'target':'other',
      fileId:reading.fileId,fileName:reading.name,role:'tender',sourceProvenance:{publisher:'Synthetic fixture',notice:'Not an actual tender'}};
  });
  return{units,reading,extraction,segments,candidates};
}
function requestBytes(context:unknown,taskId:string) {
  return bytes({endpointCode:'chat/default',stream:true,taskId,requestId:id,
    messages:composeMessages({taskId,objective:'Synthetic benchmark only',constraints:[],messages:[],tools:[],
      context:[{type:'benchmark',name:'Pinned source context',content:{kind:'text',text:JSON.stringify(context)},origin:{kind:'connector',connector:'project-document',source:'project'}}]},'requirement_analysis')});
}
function volumes(contexts:any[],taskId:string) {
  const sizes=contexts.map(context=>requestBytes(context,taskId));
  return{plannedRequests:sizes.length,requestBytes:sizes.reduce((a,b)=>a+b,0),maxRequestBytes:Math.max(...sizes),
    maxContextBytes:Math.max(...contexts.map(bytes))};
}
export async function q2Baseline() {
  const start=performance.now(),f=q2PlanningFixture(),extractionMs=performance.now()-start;
  const extracted=volumes(f.extraction.batches.map((b:any)=>batchContext(f.extraction,b)),'analyze_tender_batch');
  const reviewStart=performance.now();
  const review=buildSourceReview(f.extraction,f.candidates,[],'First lot and common clauses',{id});
  const verificationMs=performance.now()-reviewStart;
  const sourceReview=volumes(review.batches.map((b:any)=>reviewContext(review,b)),'verify_tender_sources');
  const relations=[];
  for(const [name,items] of [['all-candidates',f.candidates],['first-lot-and-common',f.candidates.filter(c=>c.scope==='target')]] as const) {
    const at=performance.now(),plan=await relationshipPlan(items,'First lot and common clauses','q2-synthetic',id);
    const source={id:'bid_tender_relation_'+id,revision:1};
    const specs=plan.pages.map((_:unknown,index:number)=>relationshipPageSpec(plan,index,source));
    const data=volumes(plan.batches.map((b:any)=>relationshipBatch(plan,b)),'reconcile_tender_requirements');
    const covered=new Set(plan.batches.map((b:any)=>b.groups.join(':')));
    relations.push({name,items:items.length,groups:plan.groups.length,pages:plan.pages.length,batches:plan.batches.length,
      planBytes:bytes(plan),maxJobBytes:Math.max(...specs.map(bytes)),plannedMs:performance.now()-at,...data,
      coverage:{groupsRetained:plan.groups.flat().length,uniqueGroupPairs:covered.size,expectedGroupPairs:plan.groups.length*(plan.groups.length+1)/2},
      planHash:hash(plan)});
  }
  return{schema:1,fixture:'q2-synthetic-89p-634c',originalHash:f.reading.hash,serializedUnitsBytes:bytes(f.units),
    extractedTextBytes:f.units.reduce((sum,unit)=>sum+Buffer.byteLength(unit.text),0),originalFileBytes:null,pages:89,candidates:634,
    extraction:{...extracted,batches:f.extraction.batches.length,plannedMs:extractionMs},
    sourceReview:{...sourceReview,batches:review.batches.length,plannedMs:verificationMs},relations,
    observedTotalMs:performance.now()-start,
    model:{invoked:false,actualRequests:0,actualTokenUsage:null,actualCost:null,firstDataMs:null,totalLatencyMs:null},
    notes:['Synthetic original text; no live tender copied or altered.',
      'Request bytes use the actual composer with a benchmark objective; production task instructions, identity and reviewer messages differ.',
      'Counts are planned generation requests, not actual inference calls. Independent verification and recovery add calls.',
      'The first-lot subset is fixture annotation, not lexical filtering in the product.',
      'Wall-clock numbers describe local planning only; no claims about real model speed, quality or cost.']};
}
async function writeReport() {
  const report=await q2Baseline(),directory=join(process.cwd(),'test-results','q2');
  mkdirSync(directory,{recursive:true});writeFileSync(join(directory,'ai-baseline.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify({fixture:report.fixture,pages:report.pages,candidates:report.candidates,
    extraction:report.extraction.batches,sourceReview:report.sourceReview.batches,
    relations:report.relations.map(r=>({name:r.name,groups:r.groups,batches:r.batches,requestBytes:r.requestBytes,plannedMs:r.plannedMs})),
    modelInvoked:false}));
}
if(process.argv.includes('--write-report')) void writeReport().catch(error=>{console.error(error);process.exitCode=1;});
