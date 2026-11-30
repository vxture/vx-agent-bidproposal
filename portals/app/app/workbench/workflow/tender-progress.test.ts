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
