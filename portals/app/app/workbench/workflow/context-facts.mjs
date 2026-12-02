import { tenderProgress, tenderRequests } from "./tender-progress.mjs";
/** Read saved stage models only. A missing model is not a zero-count result. */
export function workflowContextFacts(section, session) {
  const data = session?.tender;
  const run = data?.run;
  const requests =
    tenderRequests(data).length +
    (session?.planning?.run?.state === "waiting" || session?.planning?.run?.pendingWrite ? 1 : 0) +
    (session?.manuscript?.writing?.reduce((n,c)=>n+(c.checkpoints?.length||0)+(c.reviewTaskId?1:0),0)||0) +
    (session?.manuscript?.run?.pendingCommand?1:0);
  const facts = { requests, metric: "", state: undefined };
  const current = session?.snapshot.status?.items.find((item) => item.id === section);
  if (current?.stale || current?.unavailable) return facts;
  if (section === "planning" && session?.planning) {
    const planning = session.planning,
      report = planning.candidate?.report || planning.report;
    facts.state = planning.run?.pendingWrite ? "error" : planning.run?.state;
    if (report.total)
      facts.metric = "\u9700\u6c42\u8986\u76d6 " + report.covered + "/" + report.total;
    return facts;
  }
  if (["analysis", "requirements"].includes(section) && data) {
    facts.state = run ? tenderProgress(data).stateKey : undefined;
    if (section === "analysis") {
      const files = (run?.files || data.basis.files).filter(
        (file) =>
          !file.excluded && !file.reference && !["template", "reference"].includes(file.role),
      );
      if (files.length)
        facts.metric =
          "\u5df2\u6838\u9a8c " +
          files.filter((file) => file.state === "verified").length +
          "/" +
          files.length +
          " \u4efd";
    } else {
      const rows = data.requirements.filter(
        (row) => !row.structure || ["active","pending"].includes(row.structure.state),
      );
      if (rows.length)
        facts.metric =
          "\u5df2\u786e\u8ba4 " +
          rows.filter((row) => row.confirmed && row.structure?.state!=="pending").length +
          "/" +
          rows.length +
          " \u9879";
    }
    return facts;
  }
  if (session?.snapshot.loading) return facts;
  const model = session?.models[section];
  if (section === "planning" && model) {
    const plan = model.plan.value;
    const rows = (model.matrix.effectiveRows || model.matrix.rows).filter(
      (row) => plan.volume === "combined" || row.category === plan.volume,
    );
    const covered = new Set(plan.outline.flatMap((chapter) => chapter.requirementIds));
    const missing = rows.filter((row) => !covered.has(row.id)).length;
    if (missing) facts.metric = "\u5f85\u8986\u76d6 " + missing + " \u9879";
    else if (plan.outline.length) facts.metric = "\u76ee\u5f55 " + plan.outline.length + " \u7ae0";
  }
  if (section === "chapters" && model?.writer.value?.items.length) {
    const items = model.writer.value.items;
    facts.metric =
      "\u5df2\u5b8c\u6210 " +
      items.filter((item) => item.state === "done").length +
      "/" +
      items.length +
      " \u7ae0";
  }
  if (section === "review" && current?.reportReady && model?.review.reports.length) {
    const review = model.review;
    facts.metric =
      "\u5f85\u5904\u7406 " +
      review.findings.filter((item) => review.decisions[item.id]?.state !== "dismissed").length +
      " \u9879";
  }
  if (section === "export" && model?.delivery.job?.state === "completed") {
    facts.metric = model.delivery.job.formats
      .map((format) => (format === "md" ? "Markdown" : format.toUpperCase()))
      .join(" \u00b7 ");
  }
  return facts;
}
