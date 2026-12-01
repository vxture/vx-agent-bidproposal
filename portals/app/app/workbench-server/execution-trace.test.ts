import test from "node:test";
import assert from "node:assert/strict";
import { safeExecutionTrace, safeTaskStop, taskTraceKey, type ExecutionTrace } from "./execution-trace";
import { tenderTaskProgress, type TaskActivity } from "./tender-task-progress";
import type { BackgroundJob } from "@vxture/ruyin-node-runtime";

const start = "2026-12-01T01:00:00.000Z", at = Date.parse(start);
const sample: ExecutionTrace = { id: "12345678-1234-4234-8234-123456789abc", phase: "calling", startedAt: start, updatedAt: start, elapsedMs: 0, events: [{ phase: "authorizing", at: start }, { phase: "calling", at: start }] };

test("execution correlation validates route, verification capability and actual request size", () => {
  const actual = safeExecutionTrace({ ...sample, capability: "verify:batch_structure_review", endpointCode: "chat/default", requestBytes: 25903 }, at)!;
  assert.equal(actual.capability, "verify:batch_structure_review");
  assert.equal(actual.endpointCode, "chat/default"); assert.equal(actual.requestBytes, 25903);
  for (const invalid of [-1, 0.1, Infinity, "24000", Number.MAX_SAFE_INTEGER + 1]) {
    const unsafe = safeExecutionTrace({ ...sample, capability: "private source text", endpointCode: "https://private.example/?token=hidden", requestBytes: invalid }, at)!;
    assert.equal(unsafe.capability, undefined); assert.equal(unsafe.endpointCode, undefined); assert.equal(unsafe.requestBytes, undefined);
    assert.doesNotMatch(JSON.stringify(unsafe), /private|token|hidden/);
  }
  assert.equal(safeExecutionTrace(sample, at)!.endpointCode, undefined, "do not invent a route for historical calls");
  for (const endpointCode of ["https://private.example", "chat//default", "chat/default?token=hidden", "chat/default\nprivate"]) {
    assert.equal(safeExecutionTrace({ ...sample, endpointCode }, at)!.endpointCode, undefined, "only symbolic route codes may enter diagnostics");
  }
});

test("trace projection is read-only, whitelists fields and distinguishes waiting duration from terminal duration", () => {
  const raw = { ...sample, url: "https://private.example/token", source: "private source", events: [...sample.events, { phase: "private prompt", at: start }] };
  const before = JSON.stringify(raw), current = safeExecutionTrace(raw, at + 12000)!;
  assert.equal(current.elapsedMs, 12000); assert.equal(current.events.length, 2);
  assert.equal(JSON.stringify(raw), before); assert.doesNotMatch(JSON.stringify(current), /private|source|token|https/);
  assert.equal(safeExecutionTrace({ ...sample, phase: "failed", elapsedMs: 7000 }, at + 12000)!.elapsedMs, 7000);
  assert.ok(taskTraceKey("ti_" + "a".repeat(32)).length <= 80);
  const transport = safeExecutionTrace({ ...sample, phase: "requesting", requestId: sample.id, httpStatus: 403, transportAttempt: 2 })!;
  assert.equal(transport.requestId, sample.id); assert.equal(transport.httpStatus, 403); assert.equal(transport.transportAttempt, 2);
  const invalidFields = safeExecutionTrace({ ...sample, requestId: "private token", httpStatus: 999, transportAttempt: 3 })!;
  assert.equal(invalidFields.requestId, undefined); assert.equal(invalidFields.httpStatus, undefined); assert.equal(invalidFields.transportAttempt, undefined);
  for (const invalid of [null, { ...sample, id: "secret" }, { ...sample, phase: "unknown" }, { ...sample, startedAt: "bad" }, { ...sample, elapsedMs: -1 }, { ...sample, updatedAt: "2026-11-01T01:00:00.000Z" }])
    assert.equal(safeExecutionTrace(invalid), undefined);
});

test("recorded automatic stops remain distinct from user actions and never infer missing history", () => {
  assert.deepEqual(safeTaskStop({ reason: "inactivity_timeout", at: start, token: "private" }), { reason: "inactivity_timeout", at: start });
  assert.deepEqual(safeTaskStop({ reason: "user_cancel", at: start }), { reason: "user_cancel", at: start });
  assert.equal(safeTaskStop(undefined), undefined); assert.equal(safeTaskStop({ reason: "guess", at: start }), undefined);
});

test("diagnostic projection never mutates actual task timestamps", () => {
  const job = { id: "job", state: "running", steps: [{ state: "running", taskInstanceId: "task" }] } as BackgroundJob;
  const task: TaskActivity = { id: "task", state: "executing", updatedAt: start, capabilityOutputs: {}, executionTrace: sample };
  const runner = { isRunning: () => true, isQueued: () => false, queuePosition: () => 0 };
  const before = JSON.stringify(task), first = tenderTaskProgress(job, [task], runner)!.current!;
  task.executionTrace = { ...sample, phase: "returned", elapsedMs: 300000 };
  const next = tenderTaskProgress(job, [task], runner)!.current!;
  assert.equal(first.trace!.phase, "calling"); assert.equal(next.trace!.phase, "returned");
  assert.equal(first.updatedAt, start); assert.equal(next.updatedAt, start);
  task.executionTrace = sample; assert.equal(JSON.stringify(task), before);
});

test("stream projection keeps only real counters and a valid received timestamp", () => {
  const stream = { chunks: 3, textChars: 120, reasoningChars: 450, kind: "text", lastDataAt: start, raw: "private chain" };
  const value = safeExecutionTrace({ ...sample, phase: "streaming", stream }, at+999)!;
  assert.equal(value.elapsedMs, 999); assert.equal(value.stream!.textChars, 120);
  assert.doesNotMatch(JSON.stringify(value), /private chain|raw/);
  for (const bad of [{ ...stream, chunks: -1 }, { ...stream, kind: "heartbeat" }, { ...stream, lastDataAt: "2099-01-01T00:00:00.000Z" }, { ...stream, textChars: 1.5 }])
    assert.equal(safeExecutionTrace({ ...sample, stream: bad })!.stream, undefined);
});
