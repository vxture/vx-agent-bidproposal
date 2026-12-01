/** Server-observed inactivity, never a model ETA or a polling heartbeat. */
export const TENDER_BATCH_TIMEOUT_MS = 10 * 60_000;
export const TENDER_QUEUE_TIMEOUT_MS = 15 * 60_000;

export function watchTenderBatch(previous, job, current, at) {
  if (!current || !["running", "waiting", "cancelling"].includes(job.state) || job.cancelRequested ||
      ["waiting_human", "completed", "failed", "cancelled"].includes(current.taskState)) return null;
  const kind = current.driver === "queued" ? "queue" : "batch";
  const signature = JSON.stringify([job.id, current.batch, current.taskInstanceId || null,
    current.taskState, current.driver, current.updatedAt || null, current.outputs || 0,
    current.trace?.stream?.chunks || 0, current.trace?.stream?.lastDataAt || null]);
  const since = previous?.signature === signature ? previous.unchangedSince : new Date(at).toISOString();
  const limitMs = kind === "queue" ? TENDER_QUEUE_TIMEOUT_MS : TENDER_BATCH_TIMEOUT_MS;
  return { jobId: job.id, batch: current.batch, taskId: current.taskInstanceId, signature,
    kind, limitMs, unchangedSince: since, deadlineAt: new Date(Date.parse(since) + limitMs).toISOString() };
}
