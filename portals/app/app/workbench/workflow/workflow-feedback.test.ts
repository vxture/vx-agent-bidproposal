import test from 'node:test';
import assert from 'node:assert/strict';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {navigationNotice} from './navigation-notice.mjs';
import {PlanningIssues} from './planning-page.jsx';
import {TenderProgress} from './tender-progress.jsx';
import {tenderProgress} from './tender-progress.mjs';
import {ManuscriptAssistantContent} from './manuscript-assistant.jsx';

test('navigation notices distinguish read loading, a confirming operation and real unsaved edits',()=>{
  assert.match(navigationNotice({dirty:false,loading:true,busy:true}),/\u6b63\u5728\u8bfb\u53d6/);
  assert.match(navigationNotice({dirty:false,loading:false,busy:true}),/\u6b63\u5728\u786e\u8ba4/);
  assert.match(navigationNotice({dirty:true,loading:true,busy:true}),/\u4fdd\u5b58\u6216\u53d6\u6d88/);
});
test('an unstarted plan summarizes coverage without rendering dozens of detail warnings',()=>{
  const report={missing:Array.from({length:38},(_,n)=>({id:'r'+n,text:'Coverage requirement '+n})),invalid:[{}],empty:[{}],duplicates:[]};
  const html=renderToStaticMarkup(createElement(PlanningIssues,{report}));
  assert.match(html,/data-planning-issues/);assert.match(html,/38/);
  assert.doesNotMatch(html,/Coverage requirement|<p>| open=""/);
  assert.equal(renderToStaticMarkup(createElement(PlanningIssues,{report:{missing:[],invalid:[],empty:[],duplicates:[]}})),'');
});
test('a selected recovery shows its own outcomes and stop checkpoint without counting other decisions',()=>{
  const data={run:{state:'waiting',phase:'source-review',files:[],issues:[
    {id:'a',state:'resolved',resolvedBy:'xiaoyu:review',review:{state:'resolved'}},
    {id:'b',state:'open',review:{state:'human'}},
    {id:'c',state:'open',review:{state:'blocked'}},
    {id:'other',state:'resolved',resolvedBy:'xiaoyu:review',review:{state:'resolved'}},
  ],reviewRetry:{issueIds:['a','b','c'],state:'blocked',continuedAt:undefined as string|undefined}}};
  const before=JSON.stringify(data),progress=tenderProgress(data)!;
  assert.deepEqual(progress.recovery,{state:'blocked',total:3,resolved:1,human:1,blocked:1,settled:3});
  assert.equal(progress.meter.total,3);assert.equal(progress.meter.completed,3);
  for(const detailed of [false,true]) {
    const html=renderToStaticMarkup(createElement(TenderProgress,{session:{tender:data,snapshot:{},runtime:{}},detailed}));
    assert.match(html,/data-scoped-review-result/);assert.match(html,/\u6d41\u7a0b\u5df2\u505c\u4e0b/);
    assert.match(html,/\u5df2\u81ea\u52a8\u89e3\u51b3 1.*\u9700\u4f60\u51b3\u5b9a 1.*\u672a\u5b8c\u6210 1/);
  }
  assert.equal(JSON.stringify(data),before);
  Object.assign(data.run,{state:'paused'});
  Object.assign(data,{progress:{automatic:[{state:'blocked',active:true,operationId:'ar_stopping',issues:3}]}});
  const stopping=renderToStaticMarkup(createElement(TenderProgress,{session:{tender:data,snapshot:{},runtime:{}}}));
  assert.doesNotMatch(stopping,/data-scoped-review-result|\u6d41\u7a0b\u5df2\u505c\u4e0b/);
  assert.match(stopping,/\u7b49\u5f85\u5f53\u524d\u590d\u6838\u8c03\u7528\u7ed3\u675f/);
  data.run.reviewRetry.continuedAt='2026-12-02T02:00:00Z';assert.equal(tenderProgress(data)!.recovery,null);
});
test('a paused whole-flow goal has one control owner while its real human checkpoint remains actionable',()=>{
  const session={active:'chapters',selection:{},manuscript:{run:null,writing:[] as any[]},production:{run:{state:'paused'}}};
  let html=renderToStaticMarkup(createElement(ManuscriptAssistantContent,{session,snapshot:{}}));
  assert.doesNotMatch(html,/>\u5f00\u59cb\u7f16\u5199</);
  session.manuscript.writing=[{id:'chapter',title:'A',checkpoints:[{taskId:'task',title:'Check',candidate:{summary:'Actual candidate'}}],materialGaps:[]}];
  html=renderToStaticMarkup(createElement(ManuscriptAssistantContent,{session,snapshot:{}}));
  assert.match(html,/>\u786e\u8ba4\u672c\u8282</);
  session.production.run.state='completed';session.manuscript.writing=[];
  html=renderToStaticMarkup(createElement(ManuscriptAssistantContent,{session,snapshot:{}}));
  assert.match(html,/>\u5f00\u59cb\u7f16\u5199</);
});
