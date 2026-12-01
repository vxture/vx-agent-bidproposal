import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TaskDiagnostics, taskDebugText, StreamActivity } from "./task-diagnostics";

test("collapsed task diagnostics copy explicit correlation and Chinese stages without source content", () => {
  const traceId = "12345678-1234-4234-8234-123456789abc";
  const current = { batch: 5, taskInstanceId: "ti-current", taskState: "failed", driver: "idle",
    trace: { id: traceId, phase: "failed", startedAt: "2026-12-01T01:00:00.000Z", updatedAt: "2026-12-01T01:00:12.000Z", elapsedMs: 12000, capability: "verify:batch_structure_review", endpointCode: "chat/default", requestBytes: 25903, events: [{ phase: "calling", at: "2026-12-01T01:00:01.000Z" }] },
    failure: { code: "PROVIDER_UNAVAILABLE", status: 503, requestId: traceId }, raw: "private source and token" };
  const text = taskDebugText(current);
  assert.match(text, /ti-current/); assert.ok(text.includes(traceId)); assert.match(text, /12.0/); assert.match(text, /503/);
  assert.match(text, /verify:batch_structure_review/); assert.match(text, /chat\/default/); assert.match(text, /25903 B/);
  assert.match(text, /\u8c03\u7528\u5931\u8d25/); assert.doesNotMatch(text, /private|source|token/);
  const html = renderToStaticMarkup(createElement(TaskDiagnostics, { current }));
  assert.match(html, /<details/); assert.doesNotMatch(html, /<details[^>]*\bopen/);
  assert.match(html, /\u590d\u5236\u8c03\u8bd5\u4fe1\u606f/);
  assert.match(taskDebugText({ batch: 5, taskInstanceId: "old-task" }), /\u5c1a\u65e0\u53ef\u7528/);
});

test("work page shows real received characters and never raw reasoning or invented completion", () => {
  const current = { batch: 5, driver: "running", trace: { phase: "streaming", capability: "requirement_analysis",
    stream: { chunks: 4, textChars: 1234, reasoningChars: 567, kind: "text", lastDataAt: new Date().toISOString(), text: "private chain" } } };
  const html = renderToStaticMarkup(createElement(StreamActivity, { current }));
  assert.match(html, /1,234/); assert.match(html, /567/); assert.match(html, /\u6b63\u5728\u751f\u6210/);
  assert.match(html, /\u6700\u8fd1\u6536\u5230/); assert.doesNotMatch(html, /private chain|100%|\u672c\u6279\u5b8c\u6210/);
  assert.equal(renderToStaticMarkup(createElement(StreamActivity, { current: { batch: 5 } })), "");
  const stopped = renderToStaticMarkup(createElement(StreamActivity, { current: { ...current, driver: "idle" } }));
  assert.doesNotMatch(stopped, /\u6b63\u5728\u6301\u7eed\u63a5\u6536/);
  const quiet = renderToStaticMarkup(createElement(StreamActivity, { current: { ...current, trace: { ...current.trace, stream: { ...current.trace.stream, lastDataAt: new Date(Date.now()-30000).toISOString() } } } }));
  assert.match(quiet, /\u7b49\u5f85\u540e\u7eed\u8f93\u51fa/); assert.match(quiet, /30 \u79d2/);
});

test("copied diagnostics distinguish the transport boundary and recorded automatic stop from permission denial", () => {
  const requestId = "12345678-1234-4234-8234-123456789abc";
  const text = taskDebugText({ batch: 5, taskInstanceId: "ti-stopped", taskState: "cancelled", driver: "idle",
    trace: { id: requestId, phase: "failed", startedAt: "2026-12-01T01:00:00.000Z", updatedAt: "2026-12-01T01:01:30.000Z", elapsedMs: 90000, requestId, events: [{ phase: "exchanging", at: "2026-12-01T01:00:00.000Z" }, { phase: "requesting", at: "2026-12-01T01:00:00.010Z" }] },
    failure: { code: "CALL_TIMEOUT", requestId }, stop: { reason: "inactivity_timeout", at: "2026-12-01T01:11:30.000Z" },
  });
  assert.match(text, /Atlas \u8bf7\u6c42\u7f16\u53f7/); assert.match(text, /\u6362\u53d6 AI \u670d\u52a1\u4ee4\u724c/);
  assert.match(text, /\u7b49\u5f85 Atlas \u54cd\u5e94/); assert.match(text, /\u81ea\u52a8\u505c\u6b62/);
  assert.doesNotMatch(text, /\u7528\u6237\u53d6\u6d88|HTTP\uff1a403/);
});
