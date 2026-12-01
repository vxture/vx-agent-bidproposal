/** Hand-annotated synthetic originals; never a copy of the user's real tender. */
import {buildTenderBatches} from '../src/batch-analysis.mjs';
import {SourceVerification} from '../src/source-verification.mjs';
import {tenderDigest} from '../src/tender-relations.mjs';
export const annotatedUnits = [
  {text:'First lot: monitoring equipment. Common rules apply to all bidders.'},
  {text:'Supply five units within 30 days.',tables:[{rows:[['Item','Quantity'],['Monitor','5']]}]},
  {text:'Continuation of the monitor table: service included.',tables:[{rows:[[null,'continued service']]}]},
  {text:'Second lot: supervision. Provide supervision for 60 days.'},
  {text:'Common rules apply to all bidders. Retain the delivery records. Service must last 24 hours. Service must last 48 hours.'},
  {text:'The quantity is shown only in an unreadable figure.',flags:['images-not-transcribed']},
  {text:'The bidder must choose its delivery method.'},
].map((u,index)=>({index,location:{page:index+1},tables:[],flags:[],...u}));

export async function evidenceCorpus(snapshot) {
  const units=structuredClone(annotatedUnits),hash=await tenderDigest(units);
  const reading={id:'annotated-reading',fileId:'original',name:'Annotated.pdf',hash,state:'completed',units:units.length};
  const analysis=buildTenderBatches(units,reading,{runId:'annotated-extraction'});
  const docs=new Map(snapshot || []), requests=[];
  const bridge={async request(method,path,body) {
    requests.push([method,path]);
    if(path==='/files')return{ok:true,body:{items:[{id:reading.fileId,hash:reading.hash,name:reading.name}]}};
    if(path==='/readings')return{ok:true,body:{items:[reading]}};
    if(path.includes('/units/'))return{ok:true,body:units[Number(path.split('/').at(-1))]};
    const id=path.split('/').at(-1),old=docs.get(id);
    if(method==='GET')return old?{ok:true,body:old}:{ok:false,status:404};
    if(body.revision!==(old?.revision || 0))return{ok:false,status:409};
    const next={id,markdown:body.markdown,revision:body.revision+1};docs.set(id,next);return{ok:true,body:next};
  }};
  const text=(unit,quote)=>({segmentId:'u'+unit+'-text-0',quote});
  const items=[
    {key:'first',unit:1,quote:'Supply five units within 30 days.',scope:'target',basis:{kind:'heading',...text(0,'First lot')}},
    {key:'continuation',unit:2,quote:'Continuation of the monitor table: service included.',scope:'target',kind:'structure'},
    {key:'second',unit:3,quote:'Provide supervision for 60 days.',scope:'other',basis:{kind:'heading',...text(3,'Second lot')}},
    {key:'common',unit:4,quote:'Retain the delivery records.',scope:'shared',basis:{kind:'common_rule',...text(4,'Common rules apply to all bidders.')}},
    {key:'conflict24',unit:4,quote:'Service must last 24 hours.',scope:'uncertain',human:'conflict'},
    {key:'conflict48',unit:4,quote:'Service must last 48 hours.',scope:'uncertain',human:'conflict'},
    {key:'figure',unit:5,quote:'The quantity is shown only in an unreadable figure.',scope:'uncertain',human:'missing_material'},
    {key:'quantity',unit:1,quote:'Supply five units within 30 days.',scope:'uncertain',human:'critical_value'},
    {key:'choice',unit:6,quote:'The bidder must choose its delivery method.',scope:'uncertain',human:'bid_choice'},
  ];
  const segments=analysis.batches.flatMap(b=>b.segments);
  const requirements=items.map(item=>({text:item.quote,quote:item.quote,category:'technical',...text(item.unit,item.quote),unit:item.unit,location:units[item.unit].location}));
  const verifier=new SourceVerification(bridge,reading.id);
  await verifier.prepare(analysis,[{batchId:analysis.batches[0].id,requirements,issues:[]}]);
  verifier.plan={target:'First lot and common clauses',analysisRunId:analysis.runId,sourceHash:reading.hash};
  const annotations=items.map(item=>{
    const candidate=verifier.candidates.find(c=>c.text===item.quote);
    const issue={id:item.key,type:item.basis?'source':'coverage',fileId:reading.fileId,state:'open',
      segmentId:candidate.segmentId,...(item.basis?{candidateId:candidate.id}:{}),detail:item.key};
    const primary=text(item.unit,item.quote);
    const decision={id:issue.id,action:item.human?'human':'resolve',kind:item.human || item.kind || 'scope',
      scope:item.scope,reason:'Hand-annotated fixture disposition: '+item.key,references:item.human?[]:[primary],
      ...(item.basis?{scopeBasis:item.basis}: {})};
    if(item.basis)decision.references.push(text(Number(item.basis.segmentId.match(/^u(\d+)/)[1]),item.basis.quote));
    return{issue,decision,expected:item.human?'open':'resolved',expectedScope:item.scope};
  });
  const run={id:'snapshot-goal',scope:verifier.plan.target,basisDigest:'source-basis'};
  return{units,reading,analysis,docs,bridge,requests,verifier,annotations,segments,run,
    file:{id:reading.fileId,readingId:reading.id,hash:reading.hash}};
}
