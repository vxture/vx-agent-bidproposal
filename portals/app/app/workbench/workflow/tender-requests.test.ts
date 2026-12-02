import test from 'node:test';
import assert from 'node:assert/strict';
import {tenderReviewQueue} from './tender-requests.mjs';
import {tenderProgress} from './tender-progress.mjs';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {TenderReviewQueue} from './tender-page.jsx';

test('technical groups retain exact membership across retries and ignore obsolete-basis operations',()=>{
  const issues=['a','b','c'].map(id=>({id,fileId:'main',state:'open',type:'source',review:{state:'blocked',code:'REVIEW_DISPOSITION_INVALID'}}));
  const data={run:{basisDigest:'current',files:[],issues,automaticReviews:[
    {id:'old',basisDigest:'current',state:'blocked',issueIds:['a','b','c']},
    {id:'retry',basisDigest:'current',state:'blocked',issueIds:['a']},
    {id:'obsolete',basisDigest:'previous',state:'blocked',issueIds:['a','b','c']},
  ]}};
  const before=JSON.stringify(data),queue=tenderReviewQueue(data);
  assert.deepEqual(queue.systemGroups.map(group=>group.items.map((i:{id:string})=>i.id)),[['a'],['b','c']]);
  assert.equal(JSON.stringify(data),before);
  const html=renderToStaticMarkup(createElement(TenderReviewQueue,{session:{tender:data,snapshot:{},runtime:{}}}));
  assert.equal((html.match(/data-system-review-group/g)||[]).length,2);
  assert.doesNotMatch(html,/data-issue=|<select|<textarea/);
  assert.match(html,/\u590d\u6838\u7ed3\u679c\u5b57\u6bb5\u4e0d\u7b26\u5408\u8981\u6c42/);
});

test('eligible legacy doubts in a cancelled goal are pending automation, never active model work',()=>{
  const data={run:{state:'cancelled',issues:[{id:'one',type:'coverage',state:'open'}],files:[]},
    progress:{autoReviewEnabled:true,automatic:[]}};
  const queue=tenderReviewQueue(data);
  assert.equal(queue.pendingAutomatic.length,1);
  assert.equal(queue.activeAutomatic.length,0);
  const html=renderToStaticMarkup(createElement(TenderReviewQueue,{session:{tender:data,snapshot:{},runtime:{}}}));
  assert.match(html,/\u5f85\u81ea\u52a8\u590d\u6838/);
  assert.match(html,/\u5c1a\u672a\u542f\u52a8|\u5df2\u505c\u6b62/);
});

test('accepted scoped recovery shows evidence preparation before a real AI operation starts',()=>{
  const data={run:{state:'running',reviewRetry:{state:'running',issueIds:['selected']},
    files:[],issues:[{id:'selected',type:'coverage',state:'open'}]},progress:{autoReviewEnabled:true,automatic:[]}};
  const before=JSON.stringify(data),queue=tenderReviewQueue(data);
  assert.equal(queue.preparing,true);assert.equal(queue.activeAutomatic.length,0);
  const html=renderToStaticMarkup(createElement(TenderReviewQueue,{session:{tender:data,snapshot:{},runtime:{}}}));
  assert.match(html,/\u6b63\u5728\u51c6\u5907\u539f\u6587\u4f9d\u636e/);
  assert.doesNotMatch(html,/\u5df2\u505c\u6b62|\u660e\u786e\u91cd\u542f/);
  assert.equal(JSON.stringify(data),before);
  data.run.state='paused';assert.equal(tenderReviewQueue(data).preparing,false);
  data.run.state='running';data.run.reviewRetry.issueIds=['unrelated'];
  assert.equal(tenderReviewQueue(data).preparing,false);
});

test('a long legacy queue separates automatic work, completed reviews and actual grouped human decisions without dropping IDs',()=>{
  const issues=Array.from({length:253},(_,n)=>({id:'i'+n,type:n<182?'coverage':'source',fileId:'main',state:'open',
    ...(n<100?{review:{state:'processing'}}:n<180?{review:{state:'human',kind:'missing_material'}}:n<200?{state:'resolved',resolvedBy:'xiaoyu:source-exception-v1'}:{})}));
  const data={run:{issues,files:[{id:'main',name:'Original.pdf'}]},progress:{autoReviewEnabled:true}};
  const before=JSON.stringify(data),queue=tenderReviewQueue(data);
  assert.equal(queue.automatic.length,153);assert.equal(queue.human.length,80);assert.equal(queue.processed.length,20);
  assert.equal(queue.groups.length,1);assert.equal(queue.groups[0].items.length,80);
  assert.equal(new Set([...queue.automatic,...queue.human,...queue.processed,...queue.system].map(i=>i.id)).size,253);
  assert.equal(JSON.stringify(data),before);
  const html=renderToStaticMarkup(createElement(TenderReviewQueue,{session:{tender:data,snapshot:{},runtime:{}}}));
  assert.match(html,/\u5f85\u81ea\u52a8\u590d\u6838.*\u6b63\u5728\u590d\u6838.*\u5df2\u81ea\u52a8\u5904\u7406.*\u9700\u8981\u4f60\u51b3\u5b9a/);
  assert.equal((html.match(/data-decision-group/g) || []).length,1);
  assert.doesNotMatch(html,/data-issue=|<select|<textarea/,'collapsed groups do not eagerly render hundreds of forms');
});
test('technical failures remain visible separately and a live review operation shows actual activity',()=>{
  const data={run:{state:'running',phase:'source-review',basisDigest:'basis',files:[],issues:[
    {id:'format',state:'open',type:'checkpoint',systemReview:{state:'processing'}},
    {id:'blocked',state:'open',type:'source',review:{state:'blocked'}},
    {id:'choice',state:'open',type:'relation'},
  ]},progress:{automatic:[{id:'op',operationId:'ar_local',state:'processing',phase:'verification',active:true,issues:6}],files:[]}};
  const queue=tenderReviewQueue(data);assert.equal(queue.system.length,1);assert.equal(queue.automatic.length,1);assert.equal(queue.human.length,1);
  const progress=tenderProgress(data)!;assert.equal(progress.processing,true);assert.equal(progress.current.operationId,'ar_local');
  assert.equal(progress.current.taskInstanceId,undefined,'an operation is never presented as a fabricated kernel task');
  assert.match(progress.state,/\u81ea\u52a8\u590d\u6838/);
});

test('only issues owned by a current live operation count as actively reviewed',()=>{
  const data={run:{state:'waiting',basisDigest:'current',files:[],automaticReviews:[{id:'review',basisDigest:'current',issueIds:['live']}],
    issues:[{id:'live',type:'source',state:'open',review:{state:'processing'}},{id:'queued',type:'coverage',state:'open'}]},
    progress:{autoReviewEnabled:true,automatic:[{id:'review',state:'processing',active:true}]}};
  let queue=tenderReviewQueue(data);
  assert.deepEqual(queue.activeAutomatic.map(i=>i.id),['live']); assert.deepEqual(queue.pendingAutomatic.map(i=>i.id),['queued']);
  data.progress.automatic[0].active=false;
  queue=tenderReviewQueue(data); assert.equal(queue.activeAutomatic.length,0); assert.equal(queue.pendingAutomatic.length,2);
});
