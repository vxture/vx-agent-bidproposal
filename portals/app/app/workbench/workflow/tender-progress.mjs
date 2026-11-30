/** Read-only display projection. A stage position is never an estimated percentage. */
export const tenderStages = [
  ["basis", "\u6574\u7406\u4f9d\u636e", "files"],
  ["reading", "\u8bfb\u53d6\u539f\u6587", "read"],
  ["analysis", "AI \u63d0\u53d6\u8981\u6c42", "analysis"],
  ["verification", "\u6838\u9a8c\u539f\u6587", "verification"],
  ["relationships", "\u6838\u5bf9\u6761\u6b3e\u5173\u7cfb", "relationships"],
  ["applying", "\u6574\u7406\u9700\u6c42", "requirements"],
];
export const tenderStates = {
  running: "\u5c0f\u745c\u6b63\u5728\u5904\u7406",
  waiting: "\u9700\u8981\u4f60\u53c2\u4e0e",
  paused: "\u5df2\u6682\u505c",
  completed: "\u62db\u6807\u89e3\u8bfb\u5df2\u5b8c\u6210",
  cancelled: "\u5df2\u505c\u6b62\u540e\u7eed\u5904\u7406",
  stale: "\u4f9d\u636e\u5df2\u53d8\u5316",
  failed: "\u6267\u884c\u9700\u8981\u5904\u7406",
  error: "\u6267\u884c\u9700\u8981\u5904\u7406",
};
export function tenderMessage(message) {
  if (!message) return "";
  if (/changed; refresh|conflict|revision/i.test(message))
    return "\u5de5\u4f5c\u8fdb\u5ea6\u5df2\u66f4\u65b0\uff0c\u8bf7\u5237\u65b0\u72b6\u6001\u5e76\u6838\u5bf9\u540e\u91cd\u65b0\u63d0\u4ea4";
  if (/[\u3400-\u9fff]/.test(message)) return message;
  return "\u6682\u65f6\u65e0\u6cd5\u5b8c\u6210\u64cd\u4f5c\uff0c\u8bf7\u5237\u65b0\u5de5\u4f5c\u72b6\u6001\u540e\u91cd\u8bd5\u3002\u5df2\u4fdd\u5b58\u5185\u5bb9\u4e0d\u53d8";
}
export const extractionFlags = {
  "images-not-transcribed": "\u542b\u672a\u8f6c\u5199\u56fe\u7247",
  "sparse-text-needs-review": "\u53ef\u8bfb\u6587\u5b57\u8f83\u5c11",
  "unmapped-characters": "\u5b58\u5728\u65e0\u6cd5\u8bc6\u522b\u7684\u5b57\u7b26",
};
/** Footer and assistant share one action derived from actual failure evidence. */
export function tenderRequests(data) {
  const open = (data?.run?.issues || []).filter((issue) => issue.state === "open");
  const recovery = new Map();
  for (const issue of open) {
    if (!["failure", "timeout"].includes(issue.type) || !issue.jobId) continue;
    const prior = recovery.get(issue.jobId);
    if (!prior || issue.type === "timeout" || prior.code === "TASK_SUSPENDED" && issue.type === "failure") recovery.set(issue.jobId, issue);
  }
  return open.filter((issue) => !["failure", "timeout"].includes(issue.type) || !issue.jobId || recovery.get(issue.jobId) === issue);
}
export function canStartProduction(session) {
  return session.production && !session.production.run &&
    [session.tender?.run, session.planning?.run, session.manuscript?.run].every((run) => !run || ["completed", "cancelled"].includes(run.state));
}
export function activeProductionAction(session) {
  const run = session.production?.run;
  if (!run || ["completed", "cancelled"].includes(run.state)) return null;
  if (run.state === "running") return { action: "pause", label: "\u6682\u505c\u81ea\u52a8\u7f16\u5236" };
  if (run.state === "paused") return { action: "resume", label: "\u7ee7\u7eed\u81ea\u52a8\u7f16\u5236" };
  return { action: "inspect", label: "\u5904\u7406\u5f85\u529e" };
}
export function tenderPrimaryAction(data) {
  const run = data?.run, progress = tenderProgress(data);
  if (!run || ["completed", "cancelled"].includes(run.state)) return { action: "start", label: "\u4ea4\u7ed9\u5c0f\u745c\u81ea\u52a8\u5904\u7406" };
  if (progress?.timeout) return { action: "inspect", label: "\u67e5\u770b\u8d85\u65f6\u4efb\u52a1" };
  const issues = tenderRequests(data);
  const failure = issues.find((issue) => issue.type === "failure" && issue.jobId && issue.choices?.includes("retry-job"));
  const current = progress?.current;
  if (failure && !["running", "queued"].includes(current?.driver)) return { action: "recover", label: "\u91cd\u8bd5\u672a\u5b8c\u6210\u6279\u6b21", issueId: failure.id };
  if (failure || ["suspended", "failed", "cancelled"].includes(current?.taskState)) return { action: "inspect", label: "\u67e5\u770b\u6545\u969c\u4efb\u52a1" };
  if (run.state === "running") return { action: "pause", label: "\u6682\u505c" };
  if (run.state !== "paused" && issues.length) return { action: "inspect", label: "\u5904\u7406\u5f85\u529e" };
  return { action: "resume", label: "\u7ee7\u7eed\u81ea\u52a8\u5904\u7406" };
}
export function tenderProgress(data) {
  const run = data?.run;
  if (!run) return null;
  const files = (run.files || []).filter((f) => !f.excluded && !f.reference && !["reference", "template"].includes(f.role));
  const facts = files.map((file) => ({ ...file, work: data.progress?.files?.find((p) => p.fileId === file.id) }));
  const jobCount = (key) => {
    const jobs = facts.map((f) => f.work?.[key]).filter(Boolean);
    return { known: jobs.length, total: jobs.reduce((n, j) => n + j.total, 0), completed: jobs.reduce((n, j) => n + j.completed, 0) };
  };
  const read = facts.filter((f) => f.work?.reading?.state === "completed" || ["analyzing", "verifying", "verified"].includes(f.state)).length;
  const analyzed = facts.filter((f) => ["verifying", "verified"].includes(f.state) || f.work?.analysis?.state === "completed").length;
  const verified = facts.filter((f) => f.state === "verified").length;
  const analysis = jobCount("analysis"), verification = jobCount("verification"), relations = data.progress?.relationships;
  const activeJobs = run.phase === "relationships" ? [relations].filter(Boolean)
    : ["analysis", "verification"].includes(run.phase) ? facts.map((file) => file.work?.[run.phase]).filter(Boolean) : [];
  const activeJob = activeJobs.find((job) => job.current) || activeJobs.at(-1);
  const current = activeJob?.current;
  const timeout = !["cancelled", "completed"].includes(run.state) &&
    (run.issues || []).find((issue) => issue.type === "timeout" && issue.state === "open");
  const stopping = !!timeout && (!timeout.stopRequested || !activeJob || !["completed", "error", "cancelled"].includes(activeJob.state) ||
    (current?.driver === "running" && !["completed", "cancelled", "failed"].includes(current.taskState)));
  const stopped = run.state === "running" && (current?.reason || ["suspended", "waiting_human", "failed", "cancelled"].includes(current?.taskState) || ["error", "waiting", "paused", "cancelled"].includes(activeJob?.state));
  const idle = run.state === "running" && current?.driver === "idle" && !["completed", "failed", "cancelled", "waiting_human", "suspended"].includes(current.taskState);
  let state = tenderStates[run.state] || "\u6b63\u5728\u540c\u6b65\u5de5\u4f5c\u72b6\u6001";
  if (run.state === "running" && current?.taskState === "suspended") state = "\u5f53\u524d\u4efb\u52a1\u5df2\u6302\u8d77";
  else if (stopped) state = current?.taskState === "waiting_human" || activeJob?.state === "waiting" ? "\u5f53\u524d\u4efb\u52a1\u7b49\u5f85\u5904\u7406" : "\u5f53\u524d\u6279\u6b21\u5df2\u505c\u6b62";
  else if (idle) state = "\u6267\u884c\u72b6\u6001\u9700\u8981\u6838\u5bf9";
  else if (run.state === "running" && current?.driver === "queued") state = "\u5f53\u524d\u4efb\u52a1\u6392\u961f\u4e2d";
  else if (run.state === "running" && current && current.driver !== "running") state = "\u6b63\u5728\u51c6\u5907\u5f53\u524d\u6279\u6b21";
  else if (run.state === "running" && !current && ["analysis", "verification", "relationships"].includes(run.phase)) state = activeJob?.state === "completed" ? "\u672c\u9636\u6bb5\u6279\u6b21\u5df2\u4fdd\u5b58\uff0c\u7b49\u5f85\u6838\u9a8c" : "\u5c1a\u672a\u83b7\u53d6\u5f53\u524d\u4efb\u52a1\u8bb0\u5f55";
  if (timeout) state = stopping ? "\u672c\u6279\u5df2\u8d85\u65f6\uff0c\u6b63\u5728\u5b89\u5168\u505c\u6b62" : "\u672c\u6279\u5df2\u8d85\u65f6\u505c\u6b62";
  const count = (done, total, unit) => done + "/" + total + " " + unit;
  const all = (n) => files.length > 0 && n === files.length;
  const steps = tenderStages.map(([id, title]) => {
    let done = false, detail = "\u5c1a\u672a\u5f00\u59cb";
    if (id === "basis") { done = !!run.basisDigest && files.length > 0; detail = files.length + " \u4efd\u4f9d\u636e"; }
    if (id === "reading") { done = all(read); detail = count(read, files.length, "\u4efd\u5df2\u8bfb\u53d6"); }
    if (id === "analysis") { done = all(analyzed); detail = analysis.known ? count(analysis.completed, analysis.total, "\u6279\u6b21") : detail; }
    if (id === "verification") { done = all(verified); detail = verification.known ? count(verification.completed, verification.total, "\u6279\u6b21") : detail; }
    if (id === "relationships") { done = relations?.state === "completed" || (!!run.appliedDigest && run.appliedDigest === run.basisDigest); detail = relations ? count(relations.completed, relations.total, "\u6279\u6b21") : detail; }
    if (id === "applying") { done = !!run.appliedDigest && run.appliedDigest === run.basisDigest; detail = run.summary ? count(run.summary.confirmed, run.summary.total, "\u9879\u5df2\u6838\u9a8c") : detail; }
    return { id, title, detail, state: done ? "done" : run.phase === id ? "current" : "pending" };
  });
  return {
    title: tenderStages.find(([id]) => id === run.phase)?.[1] || tenderStates[run.state],
    state,
    stateKey: timeout ? stopping ? "stopping" : "timed_out" : run.state !== "running" ? run.state
      : current?.taskState === "suspended" ? "suspended"
      : stopped ? "waiting"
      : idle ? "unclaimed"
      : current?.driver === "queued" ? "queued" : run.phase,
    current,
    timeout,
    watch: run.batchWatch,
    currentTotal: activeJob?.total,
    lastCompletedAt: activeJob?.lastCompletedAt,
    processing: run.state === "running" && !timeout && !stopped && !idle && (current?.driver === "running" || ["basis", "reading"].includes(run.phase)),
    blocked: !!timeout || !!stopped || !!idle,
    steps, files: facts, verified, total: files.length,
    meter: run.phase === "analysis" && analysis.total ? { ...analysis, label: "\u4e2a\u63d0\u53d6\u6279\u6b21\u5df2\u5b8c\u6210" }
      : run.phase === "verification" && verification.total ? { ...verification, label: "\u4e2a\u539f\u6587\u6838\u9a8c\u6279\u6b21\u5df2\u5b8c\u6210" }
      : run.phase === "relationships" && relations?.total ? { ...relations, label: "\u4e2a\u6761\u6b3e\u6838\u5bf9\u6279\u6b21\u5df2\u5b8c\u6210" }
      : run.phase === "reading" ? { completed: read, total: files.length, label: "\u4efd\u539f\u6587\u5df2\u8bfb\u53d6" }
      : { completed: verified, total: files.length, label: "\u4efd\u4f9d\u636e\u5df2\u5b8c\u6210\u6838\u9a8c" },
    issues: tenderRequests(data).length,
  };
}
