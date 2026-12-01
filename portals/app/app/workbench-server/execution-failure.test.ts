import test from "node:test";
import assert from "node:assert/strict";
import { safeTaskFailure, presentTaskFailure } from "./execution-failure";
import { tenderTaskProgress, type TaskActivity } from "./tender-task-progress";
import type { BackgroundJob } from "@vxture/ruyin-node-runtime";

test("safe failure projection distinguishes identity, quota, timeout and incomplete output", () => {
  for (const [plane, code, text] of [
    ["access", "AUTH_REQUIRED", /\u767b\u5f55\u4f1a\u8bdd/],
    ["access", "SCOPE_CHANGED", /\u8eab\u4efd\u4e0d\u5339\u914d/],
    ["atlas", "QUOTA_EXCEEDED", /\u914d\u989d/],
    ["atlas", "INCOMPLETE_COMPLETION", /\u5185\u5bb9\u4e0d\u5b8c\u6574/],
    ["runtime", "CALL_TIMEOUT", /\u8d85\u65f6/],
  ] as const) {
    const diagnostic = safeTaskFailure({}, { plane, code, status: 502, requestId: "12345678-1234-4234-8234-123456789abc", message: "private upstream source and credential" })!;
    assert.equal(diagnostic.code, code); assert.match(diagnostic.message, text);
    assert.equal(diagnostic.requestId, "12345678-1234-4234-8234-123456789abc");
    assert.doesNotMatch(JSON.stringify(diagnostic), /private|credential|upstream/);
  }
});

test("legacy tasks expose only a safe typed marker and never raw errors", () => {
  const id = "12345678-1234-4234-8234-123456789abc";
  const known = safeTaskFailure({ suspendedReason: "Temporary [atlas:PROVIDER_UNAVAILABLE] HTTP 503 request " + id + " https://private.example/key=secret" })!;
  assert.equal(known.code, "PROVIDER_UNAVAILABLE"); assert.equal(known.status, 503); assert.equal(known.requestId, id);
  assert.equal(safeTaskFailure({ error: "atlas QUOTA_EXCEEDED: private payload" })!.code, "QUOTA_EXCEEDED");
  assert.equal(safeTaskFailure({ suspendedReason: "Temporary [atlas:PROVIDER_UNAVAILABLE] HTTP 503" }, { cleared: true }), undefined, "a new turn invalidates legacy failure markers from an earlier attempt");
  for (const task of [{ error: "private failure containing token" }, { suspendedReason: "https://private.example" }, { error: "prefix atlas QUOTA_EXCEEDED: raw prose" }])
    assert.equal(safeTaskFailure(task), undefined);
  for (const record of [{ plane: "other", code: "CALL_TIMEOUT" }, { plane: "atlas", code: "https://private.example" }, { plane: "runtime", code: "UNCLASSIFIED" }])
    assert.equal(safeTaskFailure({}, record), undefined);
  const invalid = safeTaskFailure({}, { plane: "runtime", code: "CALL_TIMEOUT", status: 999, requestId: "private-token" })!;
  assert.equal(invalid.status, undefined); assert.equal(invalid.requestId, undefined);
});

test("historical terminated has a Chinese presentation without rewriting history or inventing an Atlas cause", () => {
  const task = { error: "terminated", suspendedReason: undefined };
  const saved = JSON.stringify(task);
  const failure = safeTaskFailure(task, { plane: "runtime", code: "UNCLASSIFIED" })!;
  assert.equal(failure.plane, "runtime"); assert.equal(failure.code, "RESPONSE_INTERRUPTED");
  assert.match(failure.message, /\u8fde\u63a5\u4e2d\u65ad/);
  const shown = presentTaskFailure(task);
  assert.equal(shown.error, failure.message); assert.equal(JSON.stringify(task), saved);
  assert.doesNotMatch(presentTaskFailure({ error: "unknown https://private.example/token" }).error!, /private|token/);
  assert.equal(safeTaskFailure({ error: "not terminated but a different error" }), undefined);
});

test("cancelled fifth task retains its actual recorded cause without exposing raw task fields", () => {
  const job = { state: "error", steps: [{ state: "running", taskInstanceId: "fifth" }] } as BackgroundJob;
  const tasks = [{ id: "fifth", state: "cancelled", capabilityOutputs: {}, error: "private raw source", executionFailure: { plane: "access", code: "AUTH_REQUIRED", status: 401 } }] as TaskActivity[];
  const runner = { isRunning: () => false, isQueued: () => false, queuePosition: () => 0 };
  const value = tenderTaskProgress(job, tasks, runner)!;
  assert.equal(value.current!.failure!.code, "AUTH_REQUIRED");
  assert.match(value.current!.reason!, /\u767b\u5f55\u4f1a\u8bdd/);
  assert.doesNotMatch(JSON.stringify(value), /private raw source|executionFailure/);
  tasks[0]!.state = "executing";
  assert.equal(tenderTaskProgress(job, tasks, runner)!.current!.failure, undefined, "an old failure is never projected as a running attempt's outcome");
});
