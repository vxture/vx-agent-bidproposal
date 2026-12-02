/** Read-only display projection. A stage position is never an estimated percentage. */
import { tenderReviewQueue } from './tender-requests.mjs';
export const tenderStages = [
  ["basis", "\u6574\u7406\u4f9d\u636e", "files"],
  ["reading", "\u8bfb\u53d6\u539f\u6587", "read"],
  ["analysis", "AI \u63d0\u53d6\u8981\u6c42", "analysis"],
  ["verification", "\u6838\u9a8c\u539f\u6587", "verification"],
  ["source-review", "\u81ea\u52a8\u590d\u6838\u7591\u70b9", "source-review"],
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
  if (message === "Task not declared by this product")
    return "\u65e7\u9879\u76ee\u5c1a\u672a\u5305\u542b\u672c\u73af\u8282\u7684\u4efb\u52a1\u5b9a\u4e49\uff0c\u9700\u8981\u517c\u5bb9\u5347\u7ea7\u540e\u7ee7\u7eed\uff1b\u5c1a\u672a\u53d1\u8d77 AI \u8bf7\u6c42\uff0c\u5df2\u5b8c\u6210\u7ed3\u679c\u4fdd\u7559";
  if (/^(terminated|AI response connection was interrupted)$/.test(message))
    return "AI \u54cd\u5e94\u8fde\u63a5\u4e2d\u65ad\uff0c\u672c\u6279\u672a\u5b8c\u6210\uff1b\u5df2\u5b8c\u6210\u6279\u6b21\u4fdd\u7559\uff0c\u8bf7\u6838\u5bf9\u540e\u91cd\u8bd5\u672a\u5b8c\u6210\u6279\u6b21";
  if (["A requirement is too large for bounded relationship review", "Relationship review exceeds the current capacity; narrow the response scope without dropping evidence", "Relationship input exceeds the saved task budget"].includes(message))
    return "\u6761\u6b3e\u5173\u7cfb\u6838\u5bf9\u7684\u8d44\u6599\u8d85\u51fa\u5f53\u524d\u7cfb\u7edf\u5206\u6279\u5bb9\u91cf\uff0c\u5c1a\u672a\u53d1\u8d77 AI \u6838\u5bf9\u8bf7\u6c42\u3002\u9700\u8981\u4fee\u6b63\u7cfb\u7edf\u5206\u6279\u65b9\u5f0f\uff1b\u5df2\u5b8c\u6210\u7684\u63d0\u53d6\u548c\u539f\u6587\u6838\u9a8c\u7ed3\u679c\u4fdd\u7559";
  if (/changed; refresh|conflict|revision/i.test(message))
    return "\u5de5\u4f5c\u8fdb\u5ea6\u5df2\u66f4\u65b0\uff0c\u8bf7\u5237\u65b0\u72b6\u6001\u5e76\u6838\u5bf9\u540e\u91cd\u65b0\u63d0\u4ea4";
  if (/[\u3400-\u9fff]/.test(message)) return message;
  return "\u6682\u65f6\u65e0\u6cd5\u5b8c\u6210\u64cd\u4f5c\uff0c\u8bf7\u5237\u65b0\u5de5\u4f5c\u72b6\u6001\u540e\u91cd\u8bd5\u3002\u5df2\u4fdd\u5b58\u5185\u5bb9\u4e0d\u53d8";
}
/** A presentation gloss only; keep the exact historical explanation available. */
export function tenderSourceExplanation(message = "") {
  if (!/^[A-Za-z]/.test(message) || (message.match(/[A-Za-z]+/g) || []).length < 4) return { text: message };
  const bookmark = /table of contents/i.test(message) && message.includes("\u9519\u8bef\uff01\u672a\u5b9a\u4e49\u4e66\u7b7e\u3002");
  return { text: bookmark
    ? "\u76ee\u5f55\u4e2d\u5b58\u5728\u201c\u9519\u8bef\uff01\u672a\u5b9a\u4e49\u4e66\u7b7e\u3002\u201d\u63d0\u793a\uff0c\u8bf7\u6838\u5bf9\u5bf9\u5e94\u6761\u76ee\u548c\u5b9e\u9645\u9875\u7801"
    : "\u8fd9\u6761\u539f\u6587\u7591\u70b9\u7684\u5386\u53f2\u8bf4\u660e\u4e3a\u82f1\u6587\uff0c\u8bf7\u7ed3\u5408\u539f\u4ef6\u6838\u5bf9\uff1b\u5c55\u5f00\u53ef\u67e5\u770b\u539f\u59cb\u8bf4\u660e", original: message };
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
  const priority = issue => ["failure", "timeout", "checkpoint"].includes(issue.type) ? 0 : 1;
  return open.filter((issue) => !["failure", "timeout"].includes(issue.type) || !issue.jobId || recovery.get(issue.jobId) === issue)
    .sort((a, b) => priority(a) - priority(b));
}
export function canStartProduction(session) {
  return session.production && !session.production.run &&
    [session.tender?.run, session.planning?.run, session.manuscript?.run].every((run) => !run || ["completed", "cancelled"].includes(run.state));
}
export function activeProductionAction(session) {
  const run = session.production?.run;
  if (!run || ["completed", "cancelled"].includes(run.state)) return null;
  if (session.tender?.run?.reviewRetry?.state==='running') return {action:'pause',label:'\u6682\u505c\u7591\u70b9\u590d\u6838'};
  if (session.production.recovery) return session.production.recovery;
  if (run.state === "running") return { action: "pause", label: "\u6682\u505c\u81ea\u52a8\u7f16\u5236" };
  if (run.state === "paused") return { action: "resume", label: "\u7ee7\u7eed\u81ea\u52a8\u7f16\u5236" };
  return { action: "inspect", label: "\u5904\u7406\u5f85\u529e" };
}
export function tenderPrimaryAction(data) {
  const run = data?.run, progress = tenderProgress(data);
  if (run?.state === "cancelled") return { action: "restart", label: "\u91cd\u542f\u89e3\u8bfb\uff08\u4fdd\u7559\u5df2\u5b8c\u6210\u7ed3\u679c\uff09" };
  if(run?.reviewRetry?.state==='running') return {action:'pause',label:'\u6682\u505c\u7591\u70b9\u590d\u6838'};
  if (!run || ["completed", "cancelled"].includes(run.state)) return { action: "start", label: "\u4ea4\u7ed9\u5c0f\u745c\u81ea\u52a8\u5904\u7406" };
  if (progress?.timeout) return { action: "inspect", label: "\u67e5\u770b\u8d85\u65f6\u4efb\u52a1" };
  const issues = tenderRequests(data);
  const failure = issues.find((issue) => issue.type === "failure" && issue.jobId && issue.choices?.includes("retry-job"));
  const current = progress?.current;
  if (failure && !["running", "queued"].includes(current?.driver)) return { action: "recover", label: "\u91cd\u8bd5\u672a\u5b8c\u6210\u6279\u6b21", issueId: failure.id };
  if (failure || ["suspended", "failed", "cancelled"].includes(current?.taskState)) return { action: "inspect", label: "\u67e5\u770b\u6545\u969c\u4efb\u52a1" };
  if (progress?.missingMain) return { action:'resume',label:'\u6062\u590d\u4e3b\u6587\u4ef6\u5e76\u7ee7\u7eed' };
  if (run.state === "running") return { action: "pause", label: "\u6682\u505c" };
  if (run.state !== "paused" && issues.length) return { action: "inspect", label: "\u5904\u7406\u5f85\u529e" };
  return { action: "resume", label: "\u7ee7\u7eed\u81ea\u52a8\u5904\u7406" };
}
export function tenderProgress(data) {
  const run = data?.run;
  if (!run) return null;
  const missingMain = (run.files || []).some(file => file.role === 'tender' && file.excluded);
  const files = (run.files || []).filter((f) => (!f.excluded || missingMain && f.role === 'tender') && !f.reference && !["reference", "template"].includes(f.role));
  const facts = files.map((file) => ({ ...file, work: data.progress?.files?.find((p) => p.fileId === file.id) }));
  const jobCount = (key) => {
    const jobs = facts.map((f) => f.work?.[key]).filter(Boolean);
    return { known: jobs.length, total: jobs.reduce((n, j) => n + j.total, 0), completed: jobs.reduce((n, j) => n + j.completed, 0) };
  };
  const read = facts.filter((f) => f.work?.reading?.state === "completed" || ["analyzing", "verifying", "verified"].includes(f.state)).length;
  const analyzed = facts.filter((f) => ["verifying", "verified"].includes(f.state) || f.work?.analysis?.state === "completed").length;
  const verified = facts.filter((f) => f.state === "verified" || missingMain && f.work?.verification?.state === 'completed').length;
  const analysis = jobCount("analysis"), verification = jobCount("verification"), relations = data.progress?.relationships;
  const automatic = (data.progress?.automatic || []).find(r=>r.active) || (data.progress?.automatic || []).find(r=>r.state==='processing');
  const automaticJob = automatic ? {total:1,current:{operationId:automatic.operationId,issues:automatic.issues,
    taskState:automatic.phase==='verification' ? 'verifying' : 'executing',driver:automatic.active ? 'running' : 'idle',trace:automatic.trace}} : null;
  const activeJobs = run.phase === 'source-review' ? [automaticJob].filter(Boolean) : run.phase === "relationships" ? [relations].filter(Boolean)
    : ["analysis", "verification"].includes(run.phase) ? facts.map((file) => file.work?.[run.phase]).filter(Boolean) : [];
  const activeJob = activeJobs.find((job) => job.current) || activeJobs.at(-1);
  const current = activeJob?.current;
  const timeout = !["cancelled", "completed"].includes(run.state) &&
    (run.issues || []).find((issue) => issue.type === "timeout" && issue.state === "open");
  const stopping = !!timeout && (!timeout.stopRequested || !activeJob || !["completed", "error", "cancelled"].includes(activeJob.state) ||
    (current?.driver === "running" && !["completed", "cancelled", "failed"].includes(current.taskState)));
  const stopped = run.state === "running" && ((current?.reason && !['running','queued'].includes(current?.driver)) || ["suspended", "waiting_human", "failed", "cancelled"].includes(current?.taskState) ||
    ["error", "waiting", "paused", "cancelled"].includes(activeJob?.state) && current?.driver!=='running');
  const idle = run.state === "running" && current?.driver === "idle" && !["completed", "failed", "cancelled", "waiting_human", "suspended"].includes(current.taskState);
  let state = tenderStates[run.state] || "\u6b63\u5728\u540c\u6b65\u5de5\u4f5c\u72b6\u6001";
  if (run.state === "running" && current?.taskState === "suspended") state = "\u5f53\u524d\u4efb\u52a1\u5df2\u6302\u8d77";
  else if (stopped) state = current?.taskState === "waiting_human" || activeJob?.state === "waiting" ? "\u5f53\u524d\u4efb\u52a1\u7b49\u5f85\u5904\u7406" : "\u5f53\u524d\u6279\u6b21\u5df2\u505c\u6b62";
  else if (idle) state = "\u6267\u884c\u72b6\u6001\u9700\u8981\u6838\u5bf9";
  else if (run.state === "running" && current?.driver === "queued") state = "\u5f53\u524d\u4efb\u52a1\u6392\u961f\u4e2d";
  else if (run.state === "running" && current && current.driver !== "running") state = "\u6b63\u5728\u51c6\u5907\u5f53\u524d\u6279\u6b21";
  else if (run.state === "running" && !current && ["analysis", "verification", "relationships"].includes(run.phase)) state = activeJob?.state === "completed" ? "\u672c\u9636\u6bb5\u6279\u6b21\u5df2\u4fdd\u5b58\uff0c\u7b49\u5f85\u6838\u9a8c" : "\u5c1a\u672a\u83b7\u53d6\u5f53\u524d\u4efb\u52a1\u8bb0\u5f55";
  if (timeout) state = stopping ? "\u672c\u6279\u5df2\u8d85\u65f6\uff0c\u6b63\u5728\u5b89\u5168\u505c\u6b62" : "\u672c\u6279\u5df2\u8d85\u65f6\u505c\u6b62";
  if (missingMain) state = '\u4e3b\u62db\u6807\u6587\u4ef6\u5f85\u6062\u590d\uff0c\u5df2\u5b8c\u6210\u7ed3\u679c\u4fdd\u7559';
  if (['running','waiting'].includes(run.state) && !missingMain && !timeout && current?.driver==='running')
    state=tenderStates.running;
  if (['running','waiting'].includes(run.state) && !missingMain && !timeout && current?.driver==='running' && (current.operationId || run.issues?.some(i=>i.systemReview?.state==='processing')))
    state='\u5c0f\u745c\u6b63\u5728\u81ea\u52a8\u590d\u6838';
  if(run.reviewRetry?.state==='running' && !missingMain && !timeout)
    state='\u6b63\u5728\u590d\u6838\u6240\u9009\u7591\u70b9\uff0c\u5b8c\u6210\u540e\u505c\u4e0b';
  if(['paused','cancelled'].includes(run.state) && automatic?.active)
    state='\u5df2\u8bf7\u6c42\u505c\u6b62\uff0c\u7b49\u5f85\u5f53\u524d\u590d\u6838\u8c03\u7528\u7ed3\u675f';
  const queue=tenderReviewQueue(data);
  const retry=Array.isArray(run.reviewRetry?.issueIds) ? run.reviewRetry : null;
  const selection=retry && !retry.continuedAt ? (run.issues || []).filter(issue=>retry.issueIds.includes(issue.id)) : [];
  const recovery=retry && !retry.continuedAt ? {state:retry.state,total:retry.issueIds.length,
    resolved:selection.filter(issue=>issue.state==='resolved').length,
    human:selection.filter(issue=>issue.state==='open' && issue.review?.state==='human').length,
    blocked:selection.filter(issue=>issue.state==='open' && issue.review?.state==='blocked').length} : null;
  if(recovery)recovery.settled=recovery.resolved+recovery.human+recovery.blocked;
  const requirementTotal=run.summary ? run.summary.total+(run.summary.pending || 0) : 0;
  const count = (done, total, unit) => done + "/" + total + " " + unit;
  const all = (n) => files.length > 0 && n === files.length;
  const steps = tenderStages.map(([id, title]) => {
    let done = false, detail = "\u5c1a\u672a\u5f00\u59cb";
    if (id === "basis") { done = !!run.basisDigest && files.length > 0; detail = files.length + " \u4efd\u4f9d\u636e"; }
    if (id === "reading") { done = all(read); detail = count(read, files.length, "\u4efd\u5df2\u8bfb\u53d6"); }
    if (id === "analysis") { done = all(analyzed); detail = analysis.known ? count(analysis.completed, analysis.total, "\u6279\u6b21") : detail; }
    if (id === "verification") { done = all(verified); detail = verification.known ? count(verification.completed, verification.total, "\u6279\u6b21") : detail; }
    if (id === 'source-review') {done=all(verified) && !queue.automatic.length;detail=queue.processed.length+' \u9879\u5df2\u81ea\u52a8\u5904\u7406';}
    if (id === "relationships") { done = relations?.state === "completed" || (!!run.appliedDigest && run.appliedDigest === run.basisDigest); detail = relations ? count(relations.completed, relations.total, "\u6279\u6b21") : detail; }
    if (id === "applying") { done = !!run.appliedDigest && run.appliedDigest === run.basisDigest && !run.summary?.pending; detail = run.summary ? count(run.summary.confirmed, requirementTotal, "\u9879\u5df2\u6838\u9a8c") : detail; }
    return { id, title, detail, state: done ? "done" : run.phase === id ? "current" : "pending" };
  });
  return {
    title: tenderStages.find(([id]) => id === run.phase)?.[1] || tenderStates[run.state],
    state,
    missingMain,
    stateKey: missingMain ? 'waiting' : timeout ? stopping ? "stopping" : "timed_out" : ['running','waiting'].includes(run.state) && current?.driver==='running' ? run.phase : run.state !== "running" ? run.state
      : current?.taskState === "suspended" ? "suspended"
      : stopped ? "waiting"
      : idle ? "unclaimed"
      : current?.driver === "queued" ? "queued" : run.phase,
    current,
    queue,
    recovery,
    timeout,
    watch: run.batchWatch,
    currentTotal: activeJob?.total,
    lastCompletedAt: activeJob?.lastCompletedAt,
    processing: ['running','waiting'].includes(run.state) && !missingMain && !timeout && !stopped && !idle && (current?.driver === "running" || run.state==='running' && ["basis", "reading"].includes(run.phase)),
    blocked: missingMain || !!timeout || !!stopped || !!idle,
    steps, files: facts, verified, total: files.length,
    meter: recovery ? {completed:recovery.settled,total:recovery.total,label:'\u9879\u6240\u9009\u7591\u70b9\u5df2\u5904\u7406'} : run.phase==='source-review' ? {completed:queue.processed.length+queue.human.filter(i=>i.review?.state==='human').length,
      total:queue.processed.length+queue.human.filter(i=>i.review?.state==='human').length+queue.automatic.length+queue.system.filter(i=>i.review).length,
      label:'\u9879\u7591\u70b9\u5df2\u590d\u6838'} : run.phase === "analysis" && analysis.total ? { ...analysis, label: "\u4e2a\u63d0\u53d6\u6279\u6b21\u5df2\u5b8c\u6210" }
      : run.phase === "verification" && verification.total ? { ...verification, label: "\u4e2a\u539f\u6587\u6838\u9a8c\u6279\u6b21\u5df2\u5b8c\u6210" }
      : run.phase === "relationships" && relations?.total ? { ...relations, label: "\u4e2a\u6761\u6b3e\u6838\u5bf9\u6279\u6b21\u5df2\u5b8c\u6210" }
      : run.phase === "reading" ? { completed: read, total: files.length, label: "\u4efd\u539f\u6587\u5df2\u8bfb\u53d6" }
      : run.phase === 'applying' && run.summary ? {completed:run.summary.confirmed,total:requirementTotal,label:'\u9879\u9700\u6c42\u5df2\u6838\u9a8c'}
      : { completed: verified, total: files.length, label: "\u4efd\u4f9d\u636e\u5df2\u5b8c\u6210\u6838\u9a8c" },
    issues: tenderRequests(data).length,
  };
}
