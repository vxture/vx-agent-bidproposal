import test from "node:test";
import assert from "node:assert/strict";
import { watchTenderBatch, TENDER_BATCH_TIMEOUT_MS, TENDER_QUEUE_TIMEOUT_MS } from "../src/tender-timeout.mjs";

test("batch inactivity survives repeated polling/restart; actual activity resets its ten-minute window", () => {
  const at = Date.parse("2026-11-30T10:00:00Z"), job = { id: "job", state: "running" };
  const current = { batch: 5, taskInstanceId: "task", taskState: "executing", driver: "running", updatedAt: new Date(at).toISOString(), outputs: 0 };
  const watch = watchTenderBatch(null, job, current, at);
  assert.equal(Date.parse(watch.deadlineAt) - at, TENDER_BATCH_TIMEOUT_MS);
  assert.deepEqual(watchTenderBatch(structuredClone(watch), { ...job, updatedAt: new Date(at+599999).toISOString() }, current, at+599999), watch, "job polling is not progress");
  assert.deepEqual(watchTenderBatch(watch, job, { ...current, trace: { phase: "calling", elapsedMs: 599999 } }, at+599999), watch, "diagnostic duration is never task activity");
  const realData = { ...current, trace: { stream: { chunks: 3, lastDataAt: new Date(at+599999).toISOString() } } };
  const receiving = watchTenderBatch(watch, job, realData, at+599999);
  assert.equal(Date.parse(receiving.deadlineAt), at+599999+TENDER_BATCH_TIMEOUT_MS, "real model deltas renew inactivity without a total elapsed cap");
  assert.deepEqual(watchTenderBatch(receiving, job, { ...realData, trace: { ...realData.trace, elapsedMs: 999999 } }, at+999999), receiving);
  const changed = watchTenderBatch(watch, job, { ...current, outputs: 1, updatedAt: new Date(at+500000).toISOString() }, at+500000);
  assert.equal(Date.parse(changed.deadlineAt), at+500000+TENDER_BATCH_TIMEOUT_MS);
  assert.notEqual(watchTenderBatch(watch, job, { ...current, batch: 6 }, at+500000).signature, watch.signature);
});

test("queue has its own fifteen-minute bound; human waits, intentional pause and settled tasks are exempt", () => {
  const at = Date.parse("2026-11-30T10:00:00Z"), job = { id: "job", state: "running" };
  const queued = { batch: 5, taskInstanceId: "task", taskState: "created", driver: "queued", queuePosition: 2 };
  const watch = watchTenderBatch(null, job, queued, at);
  assert.equal(watch.kind, "queue");assert.equal(Date.parse(watch.deadlineAt)-at, TENDER_QUEUE_TIMEOUT_MS);
  assert.deepEqual(watchTenderBatch(watch, job, { ...queued, queuePosition: 1 }, at+600000), watch, "queue position is not task progress");
  for (const taskState of ["waiting_human", "completed", "failed", "cancelled"])
    assert.equal(watchTenderBatch(watch, job, { ...queued, taskState }, at+1800000), null);
  assert.equal(watchTenderBatch(watch, { ...job, state: "paused" }, queued, at+1800000), null);
  assert.equal(watchTenderBatch(watch, { ...job, cancelRequested: true }, queued, at+1800000), null);
  assert.ok(watchTenderBatch(null, job, { batch: 5, taskState: "not_started", driver: "unknown" }, at), "missing admission cannot wait indefinitely");
});
