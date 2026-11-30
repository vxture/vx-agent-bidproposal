import { PlanSession } from "./plan.mjs";
import { PlanCandidate } from "./plan-candidate.mjs";
import { Requirements } from "./requirements.mjs";
import { DraftSession } from "./draft.mjs";
import { BackgroundRequest } from "./background.mjs";
import { syncBusinessPlan } from "./business-review.mjs";
import { budgetOutline, planningReport, chapterSignature } from "./planning-details.mjs";
export const PLANNING_EXECUTION = "bid_planning_execution";
const now = () => new Date().toISOString();
const fail = (message, status = 409) => {
  throw Object.assign(Error(message), { status });
};
export function planningIntent(message) {
  if (typeof message !== "string") return undefined;
  const text = message.trim().replace(/[\u3002!\uff01]+$/, "");
  const verbs = {
    "\u5f00\u59cb": "start",
    "\u751f\u6210": "start",
    "\u6682\u505c": "pause",
    "\u7ee7\u7eed": "resume",
    "\u53d6\u6d88": "cancel",
    "\u786e\u8ba4": "accept",
    "\u653e\u5f03": "reject",
  };
  const match =
    /^(?:\u8bf7|\u5e2e\u6211)?(\u5f00\u59cb|\u751f\u6210|\u6682\u505c|\u7ee7\u7eed|\u53d6\u6d88|\u786e\u8ba4|\u653e\u5f03)(?:\u672c\u7248)?(?:\u7f16\u5199\u89c4\u5212|\u76ee\u5f55\u4e0e\u7bc7\u5e45\u9884\u7b97)(?:\u65b9\u6848)?$/.exec(
      text,
    );
  return match ? verbs[match[1]] : undefined;
}
export class PlanningExecution {
  constructor(ports) {
    this.ports = ports;
    this.value = null;
    this.revision = 0;
  }
  async load() {
    const row = await this.ports.load();
    this.value = row ? JSON.parse(row.markdown) : null;
    this.revision = row?.revision || 0;
  }
  async save() {
    this.value.updatedAt = now();
    const saved = await this.ports.save(JSON.stringify(this.value), this.revision);
    this.revision = saved.revision;
  }
  async models() {
    const bridge = { request: this.ports.request };
    const plan = new PlanSession(bridge),
      matrix = new Requirements(bridge),
      candidate = new PlanCandidate(bridge),
      request = new BackgroundRequest(bridge, "bid_plan_request"),
      draft = new DraftSession(bridge);
    await Promise.all([plan.load(), matrix.load(), candidate.load(), request.load(), draft.load()]);
    return { plan, matrix, candidate, request, draft };
  }
  async view() {
    await this.load();
    const { plan, matrix, candidate, draft, request } = await this.models();
    let proposal = null,
      candidateError = "";
    if (candidate.value && !candidate.value.review?.invalid)
      try {
        if (candidate.value.planRevision !== plan.revision)
          fail("The candidate uses an earlier plan; current outline and text are retained");
        const outline = candidate.preview(plan, matrix),
          value = { ...plan.value, outline };
        const old = new Map(plan.value.outline.map((c) => [c.id, c]));
        proposal = {
          outline,
          report: planningReport(value, matrix, draft),
          summary:
            JSON.parse(
              candidate.value.content
                .trim()
                .replace(/^```(?:json)?\s*/, "")
                .replace(/```\s*$/, ""),
            ).summary || "",
          changes: outline.map((c) => ({
            id: c.id,
            title: c.title,
            kind: !old.has(c.id)
              ? "added"
              : chapterSignature(old.get(c.id)) === chapterSignature(c)
                ? "retained"
                : "changed",
            hasBody: !!draft.chapters.find((d) => d.id === c.id && d.body.trim()),
          })),
          removed: plan.value.outline
            .filter((c) => !outline.some((n) => n.id === c.id))
            .map((c) => ({
              id: c.id,
              title: c.title,
              hasBody: !!draft.chapters.find((d) => d.id === c.id && d.body.trim()),
            })),
        };
      } catch (error) {
        candidateError = error.message;
      }
    return {
      schemaVersion: 1,
      revision: this.revision,
      run: this.value,
      planRevision: plan.revision,
      matrixRevision: matrix.revision,
      plan: plan.value,
      report: planningReport(plan.value, matrix, draft),
      candidate: proposal,
      candidateError,
      requirements: matrix.effectiveRows || matrix.rows,
      legacyRequest:
        !this.value && request.value && !request.value.applied ? request.value.spec.id : null,
    };
  }
  remember(input, actor) {
    this.value.commands = [
      ...(this.value.commands || []),
      { id: input.requestId, action: input.action, by: actor.sub, at: now() },
    ].slice(-200);
  }
  async command(input, actor) {
    await this.load();
    if (
      typeof input.requestId !== "string" ||
      !/^[-\w]{1,100}$/.test(input.requestId) ||
      !Number.isSafeInteger(input.revision)
    )
      fail("Invalid planning command", 400);
    if (this.value?.owner !== undefined && this.value.owner !== actor.sub)
      fail("Only the planning goal owner can decide", 403);
    if (this.value?.commands?.some((c) => c.id === input.requestId)) return this.view();
    if (this.value?.pendingWrite?.requestId === input.requestId) {
      await this.finishWrite(actor);
      return this.view();
    }
    if (this.value?.pendingWrite && ["retry-save", "discard-save"].includes(input.action)) {
      if (input.revision !== this.revision)
        fail("Planning changed; refresh before recovering the save");
      if (input.action === "retry-save") await this.finishWrite(actor);
      else {
        this.value.abandonedWrite = this.value.pendingWrite;
        delete this.value.pendingWrite;
        this.value.state = this.value.spec ? "stale" : "paused";
        this.value.phase = "manual";
      }
      this.remember(input, actor);
      await this.save();
      return this.view();
    }
    if (this.value?.pendingWrite)
      fail("Finish the previously saved outline command before another change");
    if (input.revision !== this.revision) fail("Planning changed; refresh before continuing");
    if (
      ![
        "start",
        "pause",
        "resume",
        "retry",
        "cancel",
        "accept",
        "reject",
        "save-outline",
        "confirm-outline",
      ].includes(input.action)
    )
      fail("Unknown planning command", 400);
    const { plan, matrix, request, candidate } = await this.models();
    if (input.action === "start") {
      await this.assertReady();
      if (this.value && ["running", "waiting", "paused"].includes(this.value.state))
        fail("A planning goal already exists");
      if (request.value && !request.value.applied) {
        const old = await this.ports.request("GET", "/jobs/" + request.value.spec.id);
        if (old.ok && !["completed", "error", "cancelled"].includes(old.body.state))
          fail("Finish or cancel the existing planning task first");
      }
      const context = plan.context(matrix);
      this.value = {
        schemaVersion: 1,
        id: crypto.randomUUID(),
        owner: actor.sub,
        state: "running",
        phase: "generating",
        createdAt: now(),
        commands: [],
        authorization: {
          by: actor.sub,
          at: now(),
          purpose: "W3 version outline planning",
          contextUse: "Pinned plan and confirmed requirements for plan_outline only",
        },
        spec: {
          id: crypto.randomUUID(),
          label: "Version outline planning",
          sources: [
            { id: "bid_plan", revision: plan.revision },
            { id: "bid_requirements", revision: matrix.revision },
          ],
          steps: [
            {
              id: "outline",
              taskId: "plan_outline",
              context: { id: "bid_plan_context", markdown: JSON.stringify(context) },
            },
          ],
        },
      };
    } else if (["save-outline", "confirm-outline"].includes(input.action)) {
      if (input.planRevision !== plan.revision || input.matrixRevision !== matrix.revision)
        fail("The plan or requirements changed; local edits are retained");
      if (this.value && ["running", "waiting"].includes(this.value.state))
        fail("Pause or cancel Xiaoyu before manual changes");
      this.value ||= {
        schemaVersion: 1,
        id: crypto.randomUUID(),
        owner: actor.sub,
        state: "paused",
        phase: "manual",
        createdAt: now(),
        commands: [],
      };
      if (input.action === "save-outline") {
        if (!Array.isArray(input.outline) || input.outline.length > 80)
          fail("Invalid outline", 400);
        const known = new Set(plan.value.outline.map((chapter) => chapter.id));
        if (
          input.outline.some(
            (chapter) =>
              !chapter ||
              typeof chapter.id !== "string" ||
              (!known.has(chapter.id) && !/^[-a-f0-9]{36}$/i.test(chapter.id)),
          )
        )
          fail("New chapters require a valid stable identity", 400);
        plan.value.outline = structuredClone(input.outline);
        plan.value.approved = false;
        delete plan.value.confirmation;
        plan.value.requirementsRevision = matrix.revision;
        plan.validate();
      } else {
        await this.assertReady();
        plan.value.outline = plan.value.outline.some((c) => c.pageBudget == null)
          ? budgetOutline(plan.value.outline, plan.value.pages)
          : plan.value.outline;
        plan.value.requirementsRevision = matrix.revision;
        plan.approve(matrix);
        plan.value.confirmation = { kind: "human", by: actor.sub, at: now() };
      }
      this.value.pendingWrite = {
        requestId: input.requestId,
        action: input.action,
        planRevision: plan.revision,
        matrixRevision: matrix.revision,
        value: structuredClone(plan.value),
      };
      await this.save();
      await this.finishWrite(actor);
      return this.view();
    } else {
      if (!this.value) fail("Start a planning goal first");
      if (["accept", "reject"].includes(input.action)) {
        if (
          this.value.state !== "waiting" ||
          !candidate.value?.review ||
          candidate.value.review.invalid
        )
          fail("There is no current outline decision");
        await this.checkSources(plan, matrix);
        const probe = new PlanSession({ request: this.ports.request });
        probe.value = {
          ...structuredClone(plan.value),
          outline: candidate.preview(plan, matrix),
          requirementsRevision: matrix.revision,
        };
        if (input.action === "accept") probe.approve(matrix);
        this.value.decision = {
          taskId: candidate.value.review.taskInstanceId,
          jobId: candidate.value.review.jobId,
          approve: input.action === "accept",
          by: actor.sub,
          at: now(),
          pending: true,
          ...(this.ports.automatic ? { policy: "production-v1", authorizedBy: actor.sub } : {}),
        };
        this.value.state = "running";
        this.value.phase = "applying";
      } else if (input.action === "cancel") {
        if (request.value?.spec.id === this.value.spec?.id) await request.control("cancel");
        this.value.state = "cancelled";
        if (candidate.value?.review)
          await candidate.put({
            ...candidate.value,
            review: { ...candidate.value.review, invalid: true },
          });
      } else if (input.action === "pause") {
        this.value.state = "paused";
        if (request.value?.spec.id === this.value.spec?.id && request.job?.state !== "completed") {
          const job = await this.ports.request("GET", "/jobs/" + request.value.spec.id);
          if (job.ok && !["completed", "error", "cancelled"].includes(job.body.state))
            await request.control("pause");
        }
      } else {
        if (!this.value.spec || ["completed", "cancelled", "stale"].includes(this.value.state))
          fail("Start a new planning goal for the current inputs");
        await this.checkSources(plan, matrix);
        this.value.state = "running";
        delete this.value.error;
        if (request.value?.spec.id === this.value.spec.id) {
          const job = await this.ports.request("GET", "/jobs/" + this.value.spec.id);
          if (job.ok && ["paused", "error"].includes(job.body.state))
            await request.control(input.action === "retry" || job.body.state === "error" ? "retry" : "resume");
        }
      }
    }
    this.remember(input, actor);
    await this.save();
    return this.view();
  }
  async assertReady() {
    const tender = await this.ports.request("GET", "/documents/bid_tender_execution");
    if (tender.ok && JSON.parse(tender.body.markdown).state !== "completed")
      fail("Complete tender processing before planning");
    if (!tender.ok && tender.status !== 404)
      fail(tender.error?.message || "Tender status unavailable");
  }
  async finishWrite(actor) {
    const pending = this.value.pendingWrite,
      { plan, matrix } = await this.models();
    if (matrix.revision !== pending.matrixRevision)
      fail("Requirements changed while saving; both plans are retained");
    const intended = new PlanSession({ request: this.ports.request });
    intended.value = structuredClone(pending.value);
    if (plan.encode() !== intended.encode()) {
      if (plan.revision !== pending.planRevision)
        fail("Another window changed the plan; local intent is retained");
      await this.ports.history(plan.revision, pending.requestId);
      plan.value = intended.value;
      await plan.save();
    }
    this.value.state =
      pending.action === "confirm-outline" ? "completed" : this.value.spec ? "stale" : "paused";
    this.value.phase = "manual";
    this.remember(pending, actor);
    delete this.value.pendingWrite;
    await this.save();
  }
  async checkSources(plan, matrix) {
    await this.assertReady();
    const sources = this.value.spec.sources;
    if (
      plan.revision !== sources.find((s) => s.id === "bid_plan").revision ||
      matrix.revision !== sources.find((s) => s.id === "bid_requirements").revision
    )
      fail("Planning inputs changed; original outline and text are retained");
    plan.context(matrix);
  }
  async tick() {
    await this.load();
    if (!this.value || !["running", "waiting"].includes(this.value.state)) return;
    try {
      const { plan, matrix, request, candidate } = await this.models();
      if (request.value?.spec.id === this.value.spec.id && request.value.applied) {
        this.value.state = "completed";
        this.value.phase = "complete";
        await this.save();
        return;
      }
      if (!request.value?.acceptance) await this.checkSources(plan, matrix);
      if (request.value?.spec.id !== this.value.spec.id)
        await request.start(this.value.spec, { reviewMode: "business" });
      if (this.value.decision?.pending) {
        request.value.confirmation = {
          kind: this.value.decision.policy ? "automatic" : "human",
          by: this.value.decision.policy ? "xiaoyu:production-v1" : this.value.decision.by,
          ...(this.value.decision.policy ? { policy: this.value.decision.policy, authorizedBy: this.value.decision.authorizedBy } : {}),
          at: this.value.decision.at,
          taskId: this.value.decision.taskId,
        };
        await request.save();
        await this.ports.history(plan.revision, this.value.id);
        await this.ports.checkpoint(this.value.decision);
        this.value.decision.pending = false;
        await this.save();
        if (!this.value.decision.approve) {
          this.value.state = "cancelled";
          await this.save();
          return;
        }
      }
      const job = await request.sync();
      await this.ports.consent(job);
      const outcome = await syncBusinessPlan(request, plan, candidate, matrix);
      const state = outcome.applied ? "completed" : outcome.review ? "waiting" : "running";
      const phase = outcome.applied ? "complete" : outcome.review ? "confirmation" : "generating";
      if (this.value.state !== state || this.value.phase !== phase) {
        this.value.state = state;
        this.value.phase = phase;
        await this.save();
      }
    } catch (error) {
      this.value.state =
        error.status === 409 || /changed|revision/i.test(error.message) ? "stale" : "error";
      this.value.error = error.message;
      await this.save();
    }
  }
}
