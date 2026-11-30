import test from "node:test";
import assert from "node:assert/strict";
import type { BackgroundJob } from "@vxture/ruyin-node-runtime";
import { tenderTaskProgress, type TaskActivity } from "./tender-task-progress";

test("four saved batches and a suspended fifth stay distinct from a running generic job", () => {
  const job = { state: "running", steps: Array.from({ length: 12 }, (_, i) => ({ state: i < 4 ? "done" : i === 4 ? "running" : "pending", taskInstanceId: i <= 4 ? "task-" + i : undefined })) } as BackgroundJob;
  const tasks = Array.from({ length: 5 }, (_, i) => ({ id: "task-" + i, state: i < 4 ? "completed" : "suspended", updatedAt: "2026-11-30T10:00:0" + i + "Z", capabilityOutputs: i < 4 ? { requirement_analysis: "Private model/source content" } : {}, suspendedReason: "https://private-provider.example/key=secret" })) as TaskActivity[];
  const before = JSON.stringify({ job, tasks });
  const runner = { isRunning: () => false, isQueued: () => false, queuePosition: () => 0 };
  const p = tenderTaskProgress(job, tasks, runner)!;
  assert.equal(p.state, "running"); assert.equal(p.completed, 4); assert.equal(p.total, 12);
  assert.equal(p.current!.batch, 5); assert.equal(p.current!.taskState, "suspended");
  assert.equal(p.current!.driver, "idle");
  assert.equal(p.current!.updatedAt, tasks[4]!.updatedAt);
  assert.equal(p.lastCompletedAt, tasks[3]!.updatedAt);
  assert.match(p.current!.reason!, /\u6302\u8d77/);
  assert.doesNotMatch(JSON.stringify(p), /private-provider|secret|Private model/);
  assert.equal(JSON.stringify({ job, tasks }), before, "diagnosis never retries or changes stored work");
});

test("runner observations distinguish queued, in-flight and unclaimed tasks without inventing model timestamps", () => {
  const job = { state: "running", steps: [{ state: "running", taskInstanceId: "task" }] } as BackgroundJob;
  const tasks: TaskActivity[] = [{ id: "task", state: "verifying", capabilityOutputs: { requirement_analysis: "Saved" }, updatedAt: "2026-11-30T10:00:00Z" }];
  for (const state of ["queued", "running", "idle"]) {
    const p = tenderTaskProgress(job, tasks, { isRunning: () => state === "running", isQueued: () => state === "queued", queuePosition: () => state === "queued" ? 2 : 0 })!;
    assert.equal(p.current!.driver, state); assert.equal(p.current!.outputs, 1);
    assert.equal(p.current!.updatedAt, tasks[0]!.updatedAt);
  }
});
