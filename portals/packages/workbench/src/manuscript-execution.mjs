import { WritingSession } from "./writing.mjs";
import { ReviewSession } from "./review.mjs";
import { DeliverySession } from "./delivery.mjs";
import { deliveryReadiness } from "./delivery-readiness.mjs";
import { checked } from "./background.mjs";
export const MANUSCRIPT_EXECUTION = "bid_manuscript_execution";
const now = () => new Date().toISOString();
const fail = (message, status = 409) => {
  throw Object.assign(Error(message), { status });
};
export function manuscriptIntent(message) {
  if (typeof message !== "string") return undefined;
  const m =
    /^(?:\u8bf7|\u5e2e\u6211)?(\u5f00\u59cb|\u6682\u505c|\u7ee7\u7eed)(?:\u672c\u7248)?(\u6b63\u6587\u7f16\u5199|\u5ba1\u6838\u4fee\u8ba2)[\u3002!\uff01]*$/.exec(
      message.trim(),
    );
  if (!m) return undefined;
  return m[1] === "\u6682\u505c"
    ? "pause"
    : m[1] === "\u7ee7\u7eed"
      ? "resume"
      : m[2] === "\u6b63\u6587\u7f16\u5199"
        ? "start-writing"
        : "start-review";
}
export class ManuscriptExecution {
  constructor(ports) {
    this.ports = ports;
    this.revision = 0;
    this.value = null;
    this.bridge = { request: ports.request };
  }
  async load() {
    const row = await this.ports.load();
    this.value = row ? JSON.parse(row.markdown) : null;
    this.revision = row?.revision || 0;
    this.saved = row?.markdown;
  }
  async save() {
    if (JSON.stringify(this.value) === this.saved) return;
    this.value.updatedAt = now();
    const markdown = JSON.stringify(this.value);
    this.revision = (await this.ports.save(markdown, this.revision)).revision;
    this.saved = markdown;
  }
  async writer() {
    const w = new WritingSession(this.bridge);
    w.backgroundEnabled = true;
    w.businessReviewEnabled = true;
    w.sectionExecutionEnabled = true;
    await w.load();
    return w;
  }
  async review() {
    const r = new ReviewSession(this.bridge);
    await r.load({ readOnly: true });
    return r;
  }
  async view() {
    await this.load();
    const w = await this.writer();
    let sourceError = "";
    try {
      await w.sources();
    } catch (e) {
      sourceError = e.message;
    }
    const review = await this.review();
    const tasks = structuredClone(w.value?.items || []);
    if (this.ports.pending)
      for (const item of tasks) {
        const pending = [];
        for (const checkpoint of item.checkpoints || [])
          if (await this.ports.pending(checkpoint.taskId))
            pending.push(checkpoint);
        item.checkpoints = pending;
        if (item.reviewTaskId && !(await this.ports.pending(item.reviewTaskId)))
          delete item.reviewTaskId;
      }
    return {
      schemaVersion: 1,
      revision: this.revision,
      run: this.value,
      sourceError,
      writing: tasks.map((i) => ({
        id: i.id,
        title: i.title,
        state: i.state,
        error: i.error,
        sectionDone: i.sectionDone,
        sectionTotal: i.sectionTotal,
        held: i.held,
        checkpoints: i.checkpoints || [],
        candidate: !!i.candidate,
        reviewTaskId: i.reviewTaskId,
        materialGaps: i.materialGaps || [],
      })),
      review: {
        job: review.request.job,
        stale: review.stale,
        ...review.readiness,
        findings: review.findings.map(({ id, chapterId, category, severity, title }) => ({ id, chapterId, category, severity, title })),
      },
    };
  }
  async command(input, actor) {
    await this.load();
    if (
      !/^[-\w]{1,100}$/.test(input.requestId || "") ||
      !Number.isSafeInteger(input.revision)
    )
      fail("Invalid manuscript command", 400);
    if (this.value?.owner && this.value.owner !== actor.sub)
      fail("Only the goal owner can control this manuscript", 403);
    if (this.value?.commands?.some((c) => c.id === input.requestId))
      return this.view();
    if (input.action === "discard-command" && this.value?.pendingCommand) {
      if (input.revision !== this.revision)
        fail("Command changed; refresh first");
      this.value.abandonedCommand = this.value.pendingCommand;
      delete this.value.pendingCommand;
      this.value.state = "paused";
      await this.save();
      return this.view();
    }
    if (this.value?.pendingCommand) {
      if (this.value.pendingCommand.input.requestId !== input.requestId)
        fail("Recover the pending manuscript command first");
    } else {
      if (input.revision !== this.revision)
        fail("Manuscript changed; refresh before continuing");
      if (
        this.value?.phase === "delivery" &&
        ["pause", "resume", "cancel", "retry"].includes(input.action)
      )
        fail(
          "Document layout cannot be paused; wait for completion or start a new render after a failure",
          400,
        );
      if (
        ["running", "waiting"].includes(this.value?.state) &&
        ((input.action === "start-writing" && this.value.phase !== "writing") ||
          (input.action === "render" && this.value.phase !== "delivery"))
      )
        fail(
          "Pause or finish the active goal before starting a different workflow",
        );
      if (
        ![
          "start-writing",
          "update-chapters",
          "rewrite",
          "pause",
          "resume",
          "cancel",
          "retry",
          "accept",
          "reject",
          "checkpoint",
          "start-review",
          "revise-finding",
          "decide-finding",
          "save-chapter",
          "restore-chapter",
          "render",
          "confirm-delivery",
        ].includes(input.action)
      )
        fail("Unknown manuscript command", 400);
      this.value ||= {
        schemaVersion: 1,
        owner: actor.sub,
        state: "paused",
        phase: "writing",
        commands: [],
      };
      const review = await this.review();
      this.value.pendingCommand = {
        input: structuredClone(input),
        by: actor.sub,
        at: now(),
        previousReviewId: review.request.value?.spec.id || null,
      };
      await this.save();
    }
    await this.finishCommand(actor);
    return this.view();
  }
  async finishCommand(actor) {
    const pending = this.value.pendingCommand;
    if (!pending) return;
    const i = pending.input,
      w = await this.writer();
    if (i.action === "start-writing") {
      await w.start();
      delete this.value.revisionLink;
      this.value.phase = "writing";
      this.value.state = "running";
    }
    if (i.action === "update-chapters") {
      await w.updateChapters(i.chapterIds);
      delete this.value.revisionLink;
      this.value.phase = "writing";
      this.value.state = "running";
    }
    if (i.action === "rewrite" || i.action === "revise-finding") {
      if (i.action === "rewrite") delete this.value.revisionLink;
      let instruction = i.instruction;
      if (i.action === "revise-finding") {
        const review = await this.review();
        if (review.stale)
          fail(
            "Review is stale; review current text before requesting revision",
          );
        const finding = review.findings.find((f) => f.id === i.findingId);
        if (!finding) fail("Finding unavailable");
        i.chapterId = finding.chapterId;
        instruction = review.rewriteInstruction(i.chapterId);
        this.value.revisionLink = {
          findingId: i.findingId,
          chapterId: i.chapterId,
          reviewId: review.request.value.spec.id,
          at: now(),
        };
        await this.save();
      }
      if (!w.value) {
        await w.start();
        if (i.action === "revise-finding") {
          for (const row of w.value.items)
            if (w.draft.chapters.some((c) => c.id === row.id && c.body.trim()))
              row.state = "done";
          await w.save();
        }
      }
      await w.sources();
      const item = w.value.items.find((c) => c.id === i.chapterId);
      if (
        !(
          item?.state === "pending" &&
          item.rewrite &&
          item.instruction === instruction
        )
      )
        await w.rewrite(i.chapterId, instruction);
      this.value.phase = "writing";
      this.value.state = "running";
    }
    if (i.action === "pause" || i.action === "cancel") {
      if (this.value.phase === "review") {
        const r = await this.review();
        await r.request.control(i.action === "cancel" ? "cancel" : "pause");
      } else {
        await w.pause();
        if (i.action === "cancel" && w.value?.jobId)
          await w.background.control("cancel");
      }
      this.value.state = i.action === "cancel" ? "cancelled" : "paused";
    }
    if (i.action === "resume") {
      if (this.value.phase === "review") {
        const r = await this.review();
        await r.request.control(r.request.job?.state === "error" ? "retry" : "resume");
      } else await w.start();
      this.value.state = "running";
    }
    if (i.action === "retry") {
      if (this.value.phase === "review") {
        const r = await this.review();
        await r.request.control("retry");
      } else await w.retry(i.chapterId);
      this.value.state = "running";
      delete this.value.error;
    }
    if (i.action === "accept") {
      await w.accept(i.chapterId);
      this.value.state = "running";
    }
    if (i.action === "reject") {
      await w.discard(i.chapterId);
      this.value.state = "paused";
    }
    if (i.action === "checkpoint") {
      if (!w.value?.jobId || typeof i.taskId !== "string")
        fail("This chapter decision is no longer pending");
      await this.ports.checkpoint({
        jobId: w.value.jobId,
        taskId: i.taskId,
        approve: i.approve,
        by: actor.sub,
      });
      this.value.state = "running";
    }
    if (i.action === "save-chapter" || i.action === "restore-chapter") {
      if (!w.value) {
        await w.start();
        w.value.paused = true;
        for (const row of w.value.items)
          if (w.draft.chapters.some((c) => c.id === row.id && c.body.trim()))
            row.state = "done";
        await w.save();
      }
      let body = i.body;
      if (i.action === "restore-chapter") {
        const item = w.value?.items.find((c) => c.id === i.chapterId);
        if (!item?.history?.includes(i.historyId))
          fail("Unknown chapter history");
        const record = JSON.parse(
          checked(await this.bridge.request("GET", "/documents/" + i.historyId))
            .markdown,
        );
        if (record.chapterId !== i.chapterId)
          fail("History belongs to a different chapter");
        body = record.body;
      }
      await w.saveHumanChapter(i.chapterId, i.baseBody, body);
    }
    if (i.action === "start-review") {
      const r = await this.review();
      if ((r.request.value?.spec.id || null) === pending.previousReviewId)
        await r.start(i.instruction || "");
      this.value.phase = "review";
      this.value.state = "running";
    }
    if (i.action === "decide-finding") {
      const r = await this.review();
      await r.decide(i.findingId, i.decision, actor.sub, i.requestId);
    }
    if (i.action === "render" || i.action === "confirm-delivery") {
      const d = new DeliverySession(this.bridge);
      await d.load({ readOnly: true });
      if (i.action === "render") {
        // The request ID is the render ID, recovering lost HTTP responses without a duplicate render.
        await d.create(i.requestId);
        this.value.phase = "delivery";
        this.value.state = "running";
      } else {
        if (
          typeof i.renderId !== "string" ||
          !d.jobs.some((j) => j.id === i.renderId)
        )
          fail("Unknown output snapshot");
        d.selected = i.renderId;
        await d.sync({ readOnly: true });
        const readiness = await deliveryReadiness(d);
        if (!readiness.ready)
          fail(
            "Delivery checks are incomplete: " +
              readiness.checks
                .filter((c) => !c.ok)
                .map((c) => c.id)
                .join(", "),
          );
        if (
          typeof i.note !== "string" ||
          !i.note.trim() ||
          i.note.length > 1600
        )
          fail("Record the delivery confirmation note", 400);
        const id = "bid_delivery_confirmation_" + i.renderId;
        const old = await this.bridge.request("GET", "/documents/" + id);
        if (old.status === 404)
          checked(
            await this.bridge.request("PUT", "/documents/" + id, {
              revision: 0,
              markdown: JSON.stringify({
                schemaVersion: 1,
                renderId: i.renderId,
                binding: readiness.binding,
                by: actor.sub,
                note: i.note.trim(),
                at: now(),
                requestId: i.requestId,
              }),
            }),
          );
        else checked(old);
        this.value.phase = "delivery";
        this.value.state = "completed";
      }
    }
    this.value.commands = [
      ...this.value.commands,
      { id: i.requestId, action: i.action, by: actor.sub, at: now() },
    ].slice(-200);
    delete this.value.pendingCommand;
    delete this.value.error;
    await this.save();
  }
  async tick(actor) {
    await this.load();
    if (this.value?.pendingCommand) {
      await this.finishCommand(actor);
      return;
    }
    if (!this.value || !["running", "waiting"].includes(this.value.state))
      return;
    try {
      if (this.value.phase === "writing") {
        const w = await this.writer();
        await w.step();
        const pending = w.value?.items.some(
          (i) =>
            i.checkpoints?.length || i.reviewTaskId || i.state === "candidate",
        );
        this.value.state = w.complete
          ? "completed"
          : pending
            ? "waiting"
            : w.value?.items.some((i) => i.state === "error")
              ? "error"
              : w.value?.paused &&
                  !w.value.jobId &&
                  !w.value?.items.some(
                    (i) => i.rewrite && i.state === "pending",
                  )
                ? "paused"
                : "running";
        if (
          w.complete &&
          this.value.revisionLink &&
          !this.value.revisionLink.recheckId
        ) {
          const r = await this.review();
          await r.start(
            "Recheck the revised current manuscript. Prior findings are historical; verify current evidence.",
          );
          this.value.revisionLink.recheckId = r.request.value.spec.id;
          this.value.phase = "review";
          this.value.state = "running";
        }
        if (this.value.state === "error")
          this.value.error =
            w.value.items.find((i) => i.error)?.error ||
            w.value.backgroundError;
      } else if (this.value.phase === "review") {
        const r = await this.review();
        if (r.stale) {
          this.value.state = "stale";
          this.value.error =
            "Manuscript or evidence changed; run a current review";
        } else {
          const job = await r.sync();
          this.value.state =
            job?.state === "completed"
              ? "completed"
              : job?.state === "error"
                ? "error"
                : job?.state === "waiting"
                  ? "waiting"
                  : "running";
          if (job?.error) this.value.error = job.error;
        }
      } else if (this.value.phase === "delivery") {
        const d = new DeliverySession(this.bridge);
        await d.load();
        this.value.state =
          d.job?.state === "completed"
            ? "completed"
            : d.job?.state === "failed"
              ? "error"
              : "running";
      }
      await this.save();
    } catch (e) {
      this.value.state = "error";
      this.value.error = e.message;
      await this.save();
    }
  }
}
