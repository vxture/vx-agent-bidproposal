import test from "node:test";
import assert from "node:assert/strict";
import { safeExecutionTrace, taskTraceKey, type ExecutionTrace } from "./execution-trace";
import { tenderTaskProgress, type TaskActivity } from "./tender-task-progress";
import type { BackgroundJob } from "@vxture/ruyin-node-runtime";

const start = "2026-12-01T01:00:00.000Z", at = Date.parse(start);
const sample: ExecutionTrace = { id: "12345678-1234-4234-8234-123456789abc", phase: "calling", startedAt: start, updatedAt: start, elapsedMs: 0, events: [{ phase: "authorizing", at: start }, { phase: "calling", at: start }] };

test("trace projection is read-only, whitelists fields and distinguishes waiting duration from terminal duration", () => {
  const raw = { ...sample, url: "https://private.example/token", source: "private source", events: [...sample.events, { phase: "private prompt", at: start }] };
  const before = JSON.stringify(raw), current = safeExecutionTrace(raw, at + 12000)!;
  assert.equal(current.elapsedMs, 12000); assert.equal(current.events.length, 2);
  assert.equal(JSON.stringify(raw), before); assert.doesNotMatch(JSON.stringify(current), /private|source|token|https/);
  assert.equal(safeExecutionTrace({ ...sample, phase: "failed", elapsedMs: 7000 }, at + 12000)!.elapsedMs, 7000);
  assert.ok(taskTraceKey("ti_" + "a".repeat(32)).length <= 80);
  for (const invalid of [null, { ...sample, id: "secret" }, { ...sample, phase: "unknown" }, { ...sample, startedAt: "bad" }, { ...sample, elapsedMs: -1 }, { ...sample, updatedAt: "2026-11-01T01:00:00.000Z" }])
    assert.equal(safeExecutionTrace(invalid), undefined);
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
