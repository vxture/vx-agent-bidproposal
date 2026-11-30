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
    state: tenderStates[run.state] || "\u6b63\u5728\u540c\u6b65\u5de5\u4f5c\u72b6\u6001",
    steps, files: facts, verified, total: files.length,
    meter: run.phase === "analysis" && analysis.total ? { ...analysis, label: "\u4e2a\u63d0\u53d6\u6279\u6b21\u5df2\u5b8c\u6210" }
      : run.phase === "verification" && verification.total ? { ...verification, label: "\u4e2a\u539f\u6587\u6838\u9a8c\u6279\u6b21\u5df2\u5b8c\u6210" }
      : run.phase === "relationships" && relations?.total ? { ...relations, label: "\u4e2a\u6761\u6b3e\u6838\u5bf9\u6279\u6b21\u5df2\u5b8c\u6210" }
      : run.phase === "reading" ? { completed: read, total: files.length, label: "\u4efd\u539f\u6587\u5df2\u8bfb\u53d6" }
      : { completed: verified, total: files.length, label: "\u4efd\u4f9d\u636e\u5df2\u5b8c\u6210\u6838\u9a8c" },
    issues: (run.issues || []).filter((i) => i.state === "open").length,
  };
}
