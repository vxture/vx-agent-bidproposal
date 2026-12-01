import test from 'node:test';
import assert from 'node:assert/strict';
import {tenderReviewQueue} from './tender-requests.mjs';
import {tenderProgress} from './tender-progress.mjs';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {TenderReviewQueue} from './tender-page.jsx';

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
  assert.match(html,/\u81ea\u52a8\u5904\u7406.*\u5df2\u81ea\u52a8\u5904\u7406.*\u9700\u8981\u4f60\u51b3\u5b9a/);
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
