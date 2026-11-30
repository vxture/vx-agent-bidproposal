import { ReviewSession } from "./review.mjs";
import { evidenceRevisions } from "./evidence-review.mjs";
export async function deliveryReadiness(delivery) {
  const review = new ReviewSession(delivery.bridge);
  await review.load({ readOnly: true });
  const plan = delivery.plan.value;
  const check = (id, stage, ok, detail) => ({ id, stage, ok: !!ok, detail });
  const writing = delivery.writing
    ? JSON.parse(
        delivery.writing.markdown.slice("# Bid writing progress\n\n".length),
      )
    : null;
  const checks = [
    check(
      "configuration",
      "export",
      delivery.settings.title?.trim() &&
        delivery.settings.fields?.projectName?.trim() &&
        delivery.settings.fields?.documentName?.trim(),
      "\u8865\u9f50\u672c\u7248\u6210\u679c\u914d\u7f6e",
    ),
    check(
      "requirements",
      "requirements",
      delivery.matrix.revision &&
        !(delivery.matrix.pendingRows || []).length &&
        (delivery.matrix.effectiveRows || delivery.matrix.rows).every(
          (r) => r.confirmed,
        ),
      "Confirm current effective requirements",
    ),
    check(
      "outline",
      "planning",
      plan.approved &&
        plan.outline.length &&
        plan.requirementsRevision === delivery.matrix.revision,
      "Confirm the current writing outline",
    ),
    check(
      "chapters",
      "chapters",
      plan.outline.length &&
        plan.outline.every((c) =>
          delivery.draft.chapters.some((d) => d.id === c.id && d.body.trim()),
        ),
      "Complete every planned chapter",
    ),
    check(
      "candidates",
      "chapters",
      !writing?.items.some((i) => i.state !== "done") && !writing?.jobId,
      "Resolve pending writing tasks and candidates",
    ),
    check(
      "materials",
      "chapters",
      !writing?.items.some((i) => i.materialGaps?.length),
      "\u8865\u9f50\u4f01\u4e1a\u8d44\u6599\uff0c\u66f4\u65b0\u53d7\u5f71\u54cd\u7ae0\u8282",
    ),
    check(
      "review",
      "review",
      review.readiness.passed,
      "Review current text; resolve findings and incomplete coverage",
    ),
    check(
      "layout",
      "export",
      delivery.manifest &&
        delivery.job?.state === "completed" &&
        ["md", "docx", "pdf"].every((f) => delivery.job.formats.includes(f)) &&
        !delivery.stale &&
        !delivery.settingsChanged &&
        !delivery.manifest.warnings?.length &&
        !delivery.job.warnings?.length,
      "Render the current manuscript in all three formats",
    ),
  ];
  return {
    ready: checks.every((c) => c.ok),
    checks,
    review: review.readiness,
    binding: {
      ...delivery.revisions(),
      ...(await evidenceRevisions(delivery.bridge)),
      bid_delivery_settings: delivery.settingsRevision,
      bid_review_decisions: review.decisionRevision,
    },
    renderId: delivery.selected,
  };
}
