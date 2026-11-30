import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TaskDiagnostics, taskDebugText } from "./task-diagnostics";

test("collapsed task diagnostics copy explicit correlation and Chinese stages without source content", () => {
  const traceId = "12345678-1234-4234-8234-123456789abc";
  const current = { batch: 5, taskInstanceId: "ti-current", taskState: "failed", driver: "idle",
    trace: { id: traceId, phase: "failed", startedAt: "2026-12-01T01:00:00.000Z", updatedAt: "2026-12-01T01:00:12.000Z", elapsedMs: 12000, events: [{ phase: "calling", at: "2026-12-01T01:00:01.000Z" }] },
    failure: { code: "PROVIDER_UNAVAILABLE", status: 503, requestId: traceId }, raw: "private source and token" };
  const text = taskDebugText(current);
  assert.match(text, /ti-current/); assert.ok(text.includes(traceId)); assert.match(text, /12.0/); assert.match(text, /503/);
  assert.match(text, /\u8c03\u7528\u5931\u8d25/); assert.doesNotMatch(text, /private|source|token/);
  const html = renderToStaticMarkup(createElement(TaskDiagnostics, { current }));
  assert.match(html, /<details/); assert.doesNotMatch(html, /<details[^>]*\bopen/);
  assert.match(html, /\u590d\u5236\u8c03\u8bd5\u4fe1\u606f/);
  assert.match(taskDebugText({ batch: 5, taskInstanceId: "old-task" }), /\u5c1a\u65e0\u53ef\u7528/);
});
