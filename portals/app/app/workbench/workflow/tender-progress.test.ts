import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { tenderMessage, tenderSourceExplanation, tenderProgress, tenderPrimaryAction, tenderRequests, canStartProduction } from "./tender-progress.mjs";
import { ProductionProgressContent } from "./production-progress.jsx";
import { TenderProgress } from "./tender-progress.jsx";

test('a live relationship task overrides waiting-human copy and shares actual batch counts with its parent',()=>{
  const data=fixture() as any;
  Object.assign(data.run,{state:'waiting',phase:'relationships'});
  data.progress.relationships={state:'running',completed:2,total:3,current:{driver:'running',taskState:'verifying',batch:3}};
  const progress=tenderProgress(data)!;
  assert.equal(progress.processing,true);assert.equal(progress.stateKey,'relationships');
  assert.equal(progress.state,'\u5c0f\u745c\u6b63\u5728\u5904\u7406');
  assert.equal(progress.meter.completed,2);assert.equal(progress.meter.total,3);
  data.progress.relationships.current.driver='idle';
  assert.equal(tenderProgress(data)!.processing,false);
});
test('selected recovery is explicit beside a paused parent and never offers whole-flow resume',()=>{
  const session={production:{run:{state:'paused',phase:'analysis'},files:[],progress:[]},
    tender:{run:{state:'running',phase:'source-review',files:[],issues:[],reviewRetry:{state:'running'}}}};
  for(const detailed of [false,true]) {
    const html=renderToStaticMarkup(createElement(ProductionProgressContent,{session,snapshot:{},detailed}));
    assert.match(html,/\u6240\u9009\u7591\u70b9\u590d\u6838\u4e2d/);assert.match(html,/\u6682\u505c/);
    assert.doesNotMatch(html,/\u5904\u7406\u540e\u7ee7\u7eed/);
  }
  assert.equal(tenderPrimaryAction(session.tender).action,'pause');
});
test('the completed-source stage shows consolidated requirement counts rather than another source count',()=>{
  const data=fixture() as any;Object.assign(data.run,{phase:'applying',appliedDigest:'fixed',summary:{confirmed:38,total:38,pending:2}});
  const progress=tenderProgress(data)!;
  assert.equal(progress.meter.completed,38);assert.equal(progress.meter.total,40);
  assert.notEqual(progress.steps.find(step=>step.id==='applying')!.state,'done');
});
test('paused review retains actual in-flight evidence and says stopping until its call settles',()=>{
  const data={run:{state:'paused',phase:'source-review',files:[],issues:[]},progress:{automatic:[
    {state:'blocked',active:true,operationId:'ar_stopping',issues:1,phase:'generation'},
  ]}};
  const progress=tenderProgress(data)!;
  assert.equal(progress.processing,false);assert.equal(progress.current.driver,'running');
  assert.match(progress.state,/\u7b49\u5f85\u5f53\u524d\u590d\u6838\u8c03\u7528\u7ed3\u675f/);
  data.progress.automatic[0]!.active=false;
  assert.equal(tenderProgress(data)!.state,'\u5df2\u6682\u505c');
});

function fixture() {
  return {
    run: { state: "running", phase: "analysis", basisDigest: "fixed", files: [{ id: "main", name: "Original.pdf", state: "analyzing", units: 89 }], issues: [] },
    progress: { files: [{ fileId: "main", reading: { state: "completed", units: 89 }, analysis: { state: "running", completed: 2, total: 12 } }] },
  };
}

test("old source explanations retain exact evidence and distinguish bookmark doubts from transport failure", () => {
  const original = "The table of contents contains '\u9519\u8bef\uff01\u672a\u5b9a\u4e49\u4e66\u7b7e\u3002' for the small/micro enterprise declaration; cross-reference/page numbering may be unreliable.";
  const shown = tenderSourceExplanation(original);
  assert.equal(shown.original, original); assert.match(shown.text, /\u76ee\u5f55.*\u5b9e\u9645\u9875\u7801/);
  assert.doesNotMatch(shown.text, /\u5e9f\u6807|\u91cd\u8bd5|\u5df2\u786e\u8ba4/);
  assert.deepEqual(tenderSourceExplanation("\u8bf7\u6838\u5bf9\u539f\u6587"), { text: "\u8bf7\u6838\u5bf9\u539f\u6587" });
  assert.match(tenderSourceExplanation("Other historical English explanation needs review").text, /\u5386\u53f2\u8bf4\u660e/);
  assert.match(tenderMessage("terminated"), /\u8fde\u63a5\u4e2d\u65ad.*\u4fdd\u7559/);
  assert.match(tenderMessage("Task not declared by this product"), /\u4efb\u52a1\u5b9a\u4e49.*\u5c1a\u672a\u53d1\u8d77 AI.*\u4fdd\u7559/);
});

test("execution problems precede source questions and known capacity errors explain that no relationship call started", () => {
  const source = { id: "source", type: "coverage", state: "open" };
  const failure = { id: "execution", type: "failure", state: "open", choices: ["retry"] };
  const data = { run: { issues: [source, failure] } }, saved = JSON.stringify(data);
  assert.deepEqual(tenderRequests(data).map((issue: { id: string }) => issue.id), ["execution", "source"]);
  assert.equal(JSON.stringify(data), saved, "presentation sorting never rewrites saved decisions");
  for (const message of ["A requirement is too large for bounded relationship review", "Relationship review exceeds the current capacity; narrow the response scope without dropping evidence", "Relationship input exceeds the saved task budget"])
    assert.match(tenderMessage(message), /\u5206\u6279\u5bb9\u91cf.*\u5c1a\u672a\u53d1\u8d77.*\u7ed3\u679c\u4fdd\u7559/);
});

test('an excluded main source blocks execution without presenting saved batches as zero',()=>{
  const data=fixture();
  Object.assign(data.run,{phase:'relationships',files:[{id:'main',role:'tender',excluded:true,state:'excluded'}]});
  Object.assign(data.progress.files[0]!,{analysis:{state:'completed',completed:12,total:12},verification:{state:'completed',completed:17,total:17}});
  const view=tenderProgress(data)!;
  assert.equal(view.missingMain,true);assert.equal(view.processing,false);assert.equal(view.blocked,true);
  assert.equal(view.steps.find(step=>step.id==='analysis')!.detail,'12/12 \u6279\u6b21');
  assert.equal(view.steps.find(step=>step.id==='verification')!.detail,'17/17 \u6279\u6b21');
  assert.match(view.state,/\u4e3b\u62db\u6807\u6587\u4ef6\u5f85\u6062\u590d/);
  assert.equal(tenderPrimaryAction(data).action,'resume');
});
test("progress uses actual bounded job counts and never presents a stage number as an overall percentage", () => {
  const data = fixture(), p = tenderProgress(data)!;
  assert.equal(p.meter.completed, 2); assert.equal(p.meter.total, 12);
  assert.equal(p.steps.find(s => s.id === "analysis")!.state, "current");
  assert.equal(p.steps.find(s => s.id === "reading")!.state, "done");
  assert.equal(p.steps.find(s => s.id === "relationships")!.state, "pending");
  const session = { tender: data, snapshot: {}, runtime: { openAssistant() {} } };
  for (const detailed of [false, true]) {
    const html = renderToStaticMarkup(createElement(TenderProgress, { session, detailed }));
    assert.match(html, /12/); assert.match(html, /89|\u63d0\u53d6\u6279\u6b21/);
    assert.doesNotMatch(html, /aria-valuenow="100"|\u9884\u8ba1.*\u5206\u949f/);
  }
});
test("submission and connection failure are visible without claiming that AI has completed or started", () => {
  const session = { tender: null, snapshot: { tenderAction: "start" }, runtime: { openAssistant() {} } };
  const html = renderToStaticMarkup(createElement(TenderProgress, { session }));
  assert.match(html, /\u6b63\u5728\u63d0\u4ea4\u64cd\u4f5c/);
  assert.doesNotMatch(html, /aria-valuenow/);
  const disconnected = renderToStaticMarkup(createElement(TenderProgress, { session: { ...session, tender: fixture(), snapshot: {}, tenderError: "\u65e0\u6cd5\u540c\u6b65" } }));
  assert.match(disconnected, /\u72b6\u6001\u540c\u6b65\u5931\u8d25/);
  assert.doesNotMatch(disconnected, /animate-spin/);
  assert.match(tenderMessage("Tender execution changed; refresh before deciding"), /\u8fdb\u5ea6\u5df2\u66f4\u65b0/);
});

test("a suspended fifth batch overrides the saved running goal and stops the animation", () => {
  const data = fixture();
  Object.assign(data.progress.files[0]!.analysis, { completed: 4, current: { batch: 5, taskState: "suspended", driver: "idle", reason: "\u4efb\u52a1\u5df2\u6302\u8d77", updatedAt: "2026-11-30T10:00:00Z", outputs: 0 } });
  const p = tenderProgress(data)!;
  assert.equal(p.meter.completed, 4); assert.equal(p.processing, false); assert.equal(p.blocked, true);
  for (const detailed of [false, true]) {
    const html = renderToStaticMarkup(createElement(TenderProgress, { session: { tender: data, snapshot: {}, runtime: {} }, detailed }));
    assert.match(html, /\u6302\u8d77/); assert.match(html, /5\/12/); assert.match(html, /2026-11-30T10:00:00Z/);
    assert.doesNotMatch(html, /animate-spin|\u540e\u53f0\u6301\u7eed\u5904\u7406/);
  }
});

test("waiting, queued and idle batch evidence cannot masquerade as active model work", () => {
  for (const task of [
    { taskState: "waiting_human", driver: "idle", reason: "\u7b49\u5f85\u786e\u8ba4" },
    { taskState: "executing", driver: "queued", queuePosition: 2 },
    { taskState: "executing", driver: "idle" },
  ]) {
    const data = fixture(); Object.assign(data.progress.files[0]!.analysis, { current: { batch: 5, ...task } });
    assert.equal(tenderProgress(data)!.processing, false);
  }
});

test("main and Xiaoyu show the actual safe error classification with correlation in details", () => {
  const data = fixture() as any, requestId = "12345678-1234-4234-8234-123456789abc";
  const reason = "\u672c\u6279\u4efb\u52a1\u7684\u767b\u5f55\u4f1a\u8bdd\u5df2\u5931\u6548";
  data.progress.files[0].analysis.current = { batch: 5, taskState: "failed", driver: "idle", reason, failure: { code: "AUTH_REQUIRED", status: 401, requestId } };
  for (const detailed of [false, true]) {
    const html = renderToStaticMarkup(createElement(TenderProgress, { session: { tender: data, snapshot: {}, runtime: {} }, detailed }));
    assert.match(html, /AUTH_REQUIRED/); assert.match(html, /HTTP 401/); assert.ok(html.includes(reason));
    assert.equal(html.includes(requestId), detailed); assert.doesNotMatch(html, /animate-spin/);
    assert.equal(html.includes("data-task-diagnostics"), detailed);
  }
});

test("timed out batches distinguish cancellation in flight from stopped and never animate as model work", () => {
  const data = fixture() as any;
  data.run.state = "paused";
  data.run.issues = [{ id: "timeout", state: "open", type: "timeout", stopRequested: true, detail: "\u672c\u6279\u8fde\u7eed 10 \u5206\u949f\u65e0\u8fdb\u5c55" }];
  Object.assign(data.progress.files[0].analysis, { state: "cancelling", completed: 4, current: { batch: 5, taskState: "executing", driver: "running" } });
  assert.equal(tenderProgress(data)!.stateKey, "stopping");assert.equal(tenderProgress(data)!.processing, false);
  let html = renderToStaticMarkup(createElement(TenderProgress, { session: { tender: data, snapshot: {}, runtime: {} } }));
  assert.match(html, /\u6b63\u5728\u5b89\u5168\u505c\u6b62/);assert.match(html, /\u6a21\u578b\u7528\u91cf/);assert.doesNotMatch(html, /animate-spin/);
  Object.assign(data.progress.files[0].analysis, { state: "cancelled", current: { batch: 5, taskState: "cancelled", driver: "idle" } });
  assert.equal(tenderProgress(data)!.stateKey, "timed_out");
  html = renderToStaticMarkup(createElement(TenderProgress, { session: { tender: data, snapshot: {}, runtime: {} }, detailed: true }));
  assert.match(html, /\u5df2\u8d85\u65f6\u505c\u6b62/);assert.doesNotMatch(html, /animate-spin/);
  data.run.issues[0].stopRequested = false;
  assert.equal(tenderProgress(data)!.stateKey, "stopping", "a persisted but unsent stop intent is never reported as settled");
});
test("settled batch failure offers explicit recovery while human requests and stopping never offer generic continue", () => {
  const data = fixture() as any;
  data.run.state = "waiting";
  data.run.issues = [{ id: "failed-fifth", type: "failure", state: "open", jobId: "job", choices: ["retry-job"] }];
  Object.assign(data.progress.files[0].analysis, { state: "error", completed: 4, current: { batch: 5, taskState: "cancelled", driver: "idle" } });
  assert.deepEqual(tenderPrimaryAction(data), { action: "recover", label: "\u91cd\u8bd5\u672a\u5b8c\u6210\u6279\u6b21", issueId: "failed-fifth" });
  data.progress.files[0].analysis.current.driver = "running";
  assert.equal(tenderPrimaryAction(data).action, "inspect");
  data.run.issues = [{ id: "source", type: "source", state: "open" }];
  data.progress.files[0].analysis.current = { taskState: "waiting_human", driver: "idle" };
  assert.equal(tenderPrimaryAction(data).action, "inspect");
  data.run.state = "paused"; data.run.issues = [];
  data.progress.files[0].analysis.current = null;
  assert.equal(tenderPrimaryAction(data).action, "resume");
});
test("an unstarted production goal has no introductory card in content or Xiaoyu", () => {
  for (const detailed of [false, true]) {
    const html = renderToStaticMarkup(createElement(ProductionProgressContent, { session: { production: { run: null } }, snapshot: {}, detailed }));
    assert.equal(html, "");
  }
});

test("cancelled-child recovery renders one explicit action and aggregated counts in both panels", () => {
  const session = { production: { run: {state:"waiting",phase:"analysis"},files:[],title:"Analysis",
    recovery:{action:"restart-analysis",label:"\u91cd\u542f\u89e3\u8bfb\u5e76\u7ee7\u7eed"},
    phaseProgress:{completed:13,total:253,label:"\u4e2a\u6761\u6b3e\u6838\u5bf9\u6279\u6b21\u5df2\u5b8c\u6210"},
    progress:[{completed:13,total:21,current:{driver:"idle"}}] } };
  for (const detailed of [false,true]) {
    const html = renderToStaticMarkup(createElement(ProductionProgressContent,{session,snapshot:{},detailed}));
    assert.match(html,/13 \/ 253/); assert.doesNotMatch(html,/13 \/ 21/);
    assert.match(html,/\u91cd\u542f\u89e3\u8bfb\u5e76\u7ee7\u7eed/); assert.doesNotMatch(html,/\u5904\u7406\u540e\u7ee7\u7eed|AI \u8c03\u7528\u6b63\u5728\u6267\u884c/);
  }
  assert.equal(tenderPrimaryAction({run:{state:"cancelled",files:[],issues:[]}}).action,"restart");
});
test("recovery incidents for one job share one action and retain independent source decisions", () => {
  const data = fixture() as any;
  data.run.issues = [
    { id: "suspended", state: "open", type: "failure", code: "TASK_SUSPENDED", jobId: "one-job" },
    { id: "failed", state: "open", type: "failure", jobId: "one-job" },
    { id: "source", state: "open", type: "source", fileId: "main" },
  ];
  assert.deepEqual(tenderRequests(data).map((issue: { id: string }) => issue.id), ["failed", "source"]);
  assert.equal(tenderProgress(data)!.issues, 2);
  data.run.issues.push({ id: "timeout", state: "open", type: "timeout", jobId: "one-job" });
  assert.deepEqual(tenderRequests(data).map((issue: { id: string }) => issue.id), ["timeout", "source"]);
});
test("whole-flow start belongs to the existing action area and cannot advertise over an active or paused goal", () => {
  const session = { production: { run: null }, tender: { run: null }, planning: { run: null }, manuscript: { run: null } } as any;
  assert.equal(canStartProduction(session), true);
  session.tender.run = { state: "waiting" }; assert.equal(canStartProduction(session), false);
  session.tender.run = { state: "completed" }; assert.equal(canStartProduction(session), true, "completed child goals do not remove the whole-flow entry");
  session.tender.run = null; session.manuscript.run = { state: "paused" }; assert.equal(canStartProduction(session), false);
});
