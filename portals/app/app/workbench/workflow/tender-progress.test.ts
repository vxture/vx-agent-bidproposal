import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { tenderMessage, tenderProgress } from "./tender-progress.mjs";
import { TenderProgress } from "./tender-progress.jsx";

function fixture() {
  return {
    run: { state: "running", phase: "analysis", basisDigest: "fixed", files: [{ id: "main", name: "Original.pdf", state: "analyzing", units: 89 }], issues: [] },
    progress: { files: [{ fileId: "main", reading: { state: "completed", units: 89 }, analysis: { state: "running", completed: 2, total: 12 } }] },
  };
}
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
