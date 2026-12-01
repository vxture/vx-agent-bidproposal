import { Readings } from "./reading.mjs";
import { BatchAnalysisSession } from "./batch-analysis.mjs";
import {
  SourceVerification,
  evidenceDigest,
  manuallyReviewMatrixRow,
} from "./source-verification.mjs";
import { Requirements } from "./requirements.mjs";
import { BackgroundRequest, checked } from "./background.mjs";
import { relationshipPlan, relationshipBatch, relationshipPages, relationshipPageSpec, relationshipJobIds, parseRelationships, tenderDigest } from "./tender-relations.mjs";
export { relationshipJobIds } from "./tender-relations.mjs";
export { AUTO_REVIEW_POLICY, automaticReviewFailure, validateAutomaticReview } from "./source-auto-review.mjs";
import { watchTenderBatch } from "./tender-timeout.mjs";
import { tenderFailure } from './tender-failure.mjs';
import { buildAutomaticReview, validateAutomaticReview, automaticReviewFailure, applyAutomaticDecision, AUTO_REVIEW_OBJECTIVE, AUTO_REVIEW_CONSTRAINTS } from './source-auto-review.mjs';

export const TENDER_EXECUTION = "bid_tender_execution";
const terminal = (job) => !job || ["completed", "error", "cancelled", "failed"].includes(job.state);
const now = () => new Date().toISOString();
const clone = (value) => structuredClone(value);
const plain = (raw) => raw && JSON.parse(raw.markdown);
const errorText = (e) => e.message || String(e);
const readable = (file) => /\.(pdf|docx|md)$/i.test(file.name);
export class TenderExecution {
  /** Ports are supplied by the existing authenticated BidRuntime, never a browser scheduler. */
  constructor(ports) {
    this.ports = ports;
    this.bridge = { request: (...args) => ports.request(...args) };
    this.value = null;
    this.revision = 0;
  }
  async load() {
    const saved = await this.ports.load();
    this.value = saved ? plain(saved) : null;
    this.savedMarkdown = saved?.markdown;
    this.savedValue = this.value ? JSON.stringify(this.value) : null;
    this.revision = saved?.revision || 0;
    if (this.value && this.value.schemaVersion !== 1) throw Error("Unsupported tender execution");
    return this;
  }
  async save() {
    if (JSON.stringify(this.value) === this.savedValue) return;
    this.value.updatedAt = now();
    const next = await this.ports.save(JSON.stringify(this.value), this.revision);
    this.revision = next.revision;
    this.savedValue = JSON.stringify(this.value);
  }
  async view() {
    await this.load();
    await this.discoverStoppedJobs();
    const basis = await this.ports.snapshot();
    const matrix = new Requirements(this.bridge);
    await matrix.load();
    const run = this.value ? clone(this.value) : null;
    if (run?.error && !run.failure) run.failure = tenderFailure(run.error,run.phase);
    for (const issue of run?.issues || [])
      if (run.files.some(file => file.id === issue.fileId && file.role === 'tender'))
        issue.choices = issue.choices.filter(choice => !['exclude','reference'].includes(choice));
    return {
      schemaVersion: 1,
      revision: this.revision,
      run,
      basis,
      requirements: clone(matrix.rows),
      matrixRevision: matrix.revision,
      sourceProblems: [...matrix.sourceProblems].map(([id, reason]) => ({ id, reason })),
    };
  }
  async editRequirement(input, actor) {
    await this.load();
    if (!this.assertCommand(input)) return this.view();
    if (!this.value || this.value.owner !== actor.sub || this.value.state === "running")
      throw Object.assign(Error("Pause the goal before making a manual correction"), {
        status: 409,
      });
    const matrix = new Requirements(this.bridge);
    await matrix.load();
    if (input.matrixRevision !== matrix.revision)
      throw Object.assign(Error("Requirement matrix changed"), { status: 409 });
    const row = matrix.rows.find((r) => r.id === input.id),
      patch = input.patch;
    if (
      !row ||
      !patch ||
      typeof input.note !== "string" ||
      input.note.trim().length < 4 ||
      input.note.length > 1600 ||
      Object.keys(patch).some((key) => !["text", "category", "quote", "attributes"].includes(key))
    )
      throw Error("Invalid manual correction");
    for (const key of ["text", "quote", "category"])
      if (patch[key] !== undefined) {
        if (typeof patch[key] !== "string" || !patch[key].trim() || patch[key].length > 4000)
          throw Error("Invalid corrected text");
        if (key === "category" && !["commercial", "technical"].includes(patch[key]))
          throw Error("Invalid corrected category");
        row[key] = patch[key];
      }
    row.structure = row.structure || {
      schema: 1,
      state: "pending",
      scope: "uncertain",
      attributes: [],
      relations: [],
      basisDigest: this.value.basisDigest,
    };
    if (patch.attributes !== undefined) {
      const { sourceAttributes } = await import("./tender-structure.mjs");
      row.structure.attributes = sourceAttributes(patch.attributes, row).map((a) => ({
        ...a,
        status: "verified",
        sourceCandidate: row.evidence?.candidateId || row.id,
      }));
    }
    row.structure.state = "active";
    row.structure.confirmation = {
      kind: "human",
      by: actor.sub,
      at: now(),
      note: input.note.trim(),
    };
    if (row.evidence) await manuallyReviewMatrixRow(this.bridge, row, input.note);
    await matrix.recheck();
    matrix.confirm(row.id);
    await matrix.save();
    const issue = this.value.issues.find((i) => i.requirementId === row.id && i.state === "open");
    if (issue) {
      issue.state = "resolved";
      issue.resolvedBy = actor.sub;
      issue.resolvedAt = now();
      issue.note = input.note;
    }
    this.remember(input, actor);
    this.event("manual-correction", "A source-backed manual correction was saved");
    await this.save();
    return this.view();
  }
  assertCommand(input) {
    if (
      !input ||
      !Number.isSafeInteger(input.revision) ||
      input.revision < 0 ||
      !/^[a-f0-9-]{36}$/.test(input.requestId)
    )
      throw Error("Invalid tender command");
    if (this.value?.commands.some((c) => c.id === input.requestId)) return false;
    if (input.revision !== this.revision)
      throw Object.assign(Error("Tender execution changed; refresh before deciding"), {
        status: 409,
      });
    return true;
  }
  remember(input, actor) {
    this.value.commands = [
      ...(this.value.commands || []),
      { id: input.requestId, action: input.action || "decision", at: now(), by: actor.sub },
    ].slice(-200);
  }
  async command(input, actor) {
    await this.load();
    if (!this.assertCommand(input)) {
      if (input.action === "restart" && this.value.restartPending) {
        if (this.value.owner !== actor.sub) throw Object.assign(Error("Only the goal owner can recover this execution"), { status: 403 });
        this.value.state = "running"; await this.save();
        await this.finishRestart();
      }
      return this.view();
    }
    if (!["start", "restart", "resume", "pause", "cancel", "retry"].includes(input.action))
      throw Error("Unknown tender action");
    if (input.action === "restart") {
      if (!this.value || this.value.state !== "cancelled")
        throw Object.assign(Error("Only a cancelled goal can be restarted"), { status: 409 });
      if (this.value.owner !== actor.sub)
        throw Object.assign(Error("Only the goal owner can restart this execution"), { status: 403 });
      await this.ports.assertRestart?.([...this.jobIds()]);
      checked(await this.bridge.request("PUT", "/documents/bid_tender_history_" + this.value.id,
        { revision: 0, markdown: this.savedMarkdown }));
      const previousGoalId = this.value.id;
      this.value = { ...clone(this.value), id: crypto.randomUUID(), previousGoalId,
        state: "running", phase: "basis", createdAt: now(), events: [], commands: [], attempts: 0,
        history: [...(this.value.history || []), { id: previousGoalId, state: "cancelled", at: this.value.updatedAt }].slice(-30),
        restartPending: true, authorization: { by: actor.sub, at: now(), purpose: "Explicit linked analysis restart" } };
      for (const key of ["error", "failure", "completedAt", "batchWatch"]) delete this.value[key];
      this.remember(input, actor);
      // Commit the linked identity before basis changes or any paid job dispatch.
      await this.save();
      await this.finishRestart();
      return this.view();
    }
    if (input.action === "start") {
      if (this.value?.state === "cancelled")
        throw Object.assign(Error("\u8bf7\u660e\u786e\u9009\u62e9\u91cd\u542f\u89e3\u8bfb\uff1b\u5df2\u5b8c\u6210\u7ed3\u679c\u5c06\u4fdd\u7559"), { status: 409 });
      if (this.value && !["completed", "cancelled", "failed"].includes(this.value.state))
        throw Object.assign(Error("This version already has a tender goal"), { status: 409 });
      const reusable=this.value?.state==='completed'?this.value:undefined;
      this.value = {
        ...reusable,
        schemaVersion: 1,
        id: crypto.randomUUID(),
        goal: "tender-requirements",
        owner: actor.sub,
        state: "running",
        phase: "basis",
        createdAt: now(),
        updatedAt: now(),
        files: reusable?.files||[],
        issues: reusable?.issues||[],
        events: [],
        commands: [],
        attempts: 0,
        policy: reusable?.policy||this.ports.policy,
        basisDigest: reusable?.basisDigest||"",
        scope: reusable?.scope||"",
        relations: reusable?.relations||[],
        history: this.value
          ? [
              ...(this.value.history || []),
              { id: this.value.id, state: this.value.state, at: this.value.updatedAt },
            ].slice(-30)
          : [],
      };
      this.value.authorization = {
        by: actor.sub,
        at: now(),
        purpose: "W2 analysis and requirements",
        contextUse: "Pinned version evidence for bounded W2 tasks",
      };
      await this.updateBasis();
    } else {
      if (!this.value) throw Error("Start a tender goal first");
      if (this.value.owner !== actor.sub)
        throw Object.assign(Error("Only the goal owner can control this execution"), {
          status: 403,
        });
      if (this.value.state === "cancelled") throw Error("Start a new goal after cancellation");
      if (this.value.reviewRetry?.state === 'running' && ['resume','retry'].includes(input.action))
        throw Object.assign(Error('Wait for the selected review to settle'), {status:409,code:'TASK_STILL_SETTLING'});
      if (["resume", "retry"].includes(input.action) && this.value.issues.some((i) => i.type === "timeout" && i.state === "open"))
        throw Object.assign(Error("\u8bf7\u5148\u67e5\u770b\u8d85\u65f6\u4efb\u52a1\uff0c\u518d\u660e\u786e\u9009\u62e9\u91cd\u8bd5\u672a\u5b8c\u6210\u6279\u6b21"), { status: 409 });
      if (["resume", "retry"].includes(input.action)) {
        if(this.value.reviewRetry)this.value.reviewRetry.continuedAt=now();
        const ids = this.jobIds();
        let failed = this.value.issues.some((issue) => issue.state === "open" && issue.type === "failure" && ids.has(issue.jobId));
        for (const jobId of ids) {
          const response = await this.bridge.request("GET", "/jobs/" + jobId);
          if (!response.ok) { if (response.status !== 404) checked(response); continue; }
          const activity = await this.ports.activity?.(response.body);
          if (["error", "cancelled", "failed"].includes(response.body.state) || ["suspended", "failed", "cancelled"].includes(activity?.taskState)) failed = true;
        }
        if (failed) throw Object.assign(Error("\u5f53\u524d\u6279\u6b21\u5df2\u505c\u6b62\uff0c\u8bf7\u660e\u786e\u9009\u62e9\u91cd\u8bd5\u672a\u5b8c\u6210\u6279\u6b21\uff1b\u5df2\u5b8c\u6210\u7ed3\u679c\u4fdd\u7559"), { status: 409, code: "TENDER_RECOVERY_REQUIRED" });
        await this.restoreMainBasis(actor);
      }
      delete this.value.batchWatch;
      this.value.state =
        input.action === "pause" ? "paused" : input.action === "cancel" ? "cancelled" : "running";
      if (['pause','cancel'].includes(input.action) && this.value.reviewRetry?.state === 'running')
        this.finishReviewRetry('REVIEW_INTERRUPTED');
      if (["resume", "retry"].includes(input.action)) {
        this.value.attempts = 0;
        delete this.value.error;
        delete this.value.failure;
        for (const issue of this.value.issues)
          if (issue.type === "failure" && !issue.jobId && issue.state === "open") issue.state = "resolved";
      }
      await this.controlJobs(
        input.action === "cancel" ? "cancel" : input.action === "pause" ? "pause" : "resume",
      );
    }
    this.remember(input, actor);
    await this.save();
    return this.view();
  }
  async finishRestart() {
    if (!this.value.restartPending) return;
    await this.updateBasis();
    const ids = this.jobIds();
    for (const id of ids) {
      const response = await this.bridge.request("GET", "/jobs/" + id);
      if (!response.ok) { if (response.status !== 404) checked(response); continue; }
      if (["cancelled", "error"].includes(response.body.state) || response.body.recoveryPending)
        checked(await this.bridge.request("POST", "/jobs/" + id + "/control", { action: "retry" }));
      else if (response.body.paused && response.body.state !== "completed")
        checked(await this.bridge.request("POST", "/jobs/" + id + "/control", { action: "resume" }));
    }
    // Close only technical incidents from the archived goal, never source doubts or decisions.
    for (const issue of this.value.issues)
      if (["failure", "timeout"].includes(issue.type) && issue.state === "open") {
        issue.state = "obsolete"; issue.supersededBy = this.value.id;
      }
    delete this.value.restartPending;
    this.event("restart", "Explicit linked restart; verified results retained");
    await this.save();
  }
  async restoreMainBasis(actor) {
    const basis = await this.ports.snapshot();
    for (const file of this.value.files.filter(file => file.excluded && file.role === 'tender')) {
      if (!basis.files.some(current => current.id === file.id && current.hash === file.hash && current.role === 'tender'))
        throw Object.assign(new Error('\u4e3b\u62db\u6807\u6587\u4ef6\u4f9d\u636e\u5df2\u53d8\u5316\uff0c\u4e0d\u80fd\u6062\u590d\u65e7\u5feb\u7167'), { code:'MAIN_SOURCE_CHANGED' });
      delete file.excluded;
      file.state = 'pending';
      if (file.analysisId) file.state = 'analyzing';
      if (file.analysisManifest && file.candidateCount) file.state = 'verifying';
      this.reopenMainIssues(file.id);
      delete this.value.appliedDigest;
      this.event('main-source-restored', '\u6839\u636e\u8d1f\u8d23\u4eba\u7ee7\u7eed\u6307\u4ee4\u6062\u590d\u540c\u4e00\u4e3b\u62db\u6807\u6587\u4ef6\u4f9d\u636e');
      this.value.mainSourceRecovery = { by:actor.sub, at:now(), fileId:file.id, hash:file.hash };
    }
  }
  reopenMainIssues(fileId) {
    for (const issue of this.value.issues) {
      if (issue.fileId !== fileId || issue.state !== 'obsolete' && issue.choice !== 'exclude') continue;
      if (issue.choice === 'exclude') {
        issue.history = [...(issue.history || []), {choice:issue.choice,note:issue.note,resolvedBy:issue.resolvedBy,resolvedAt:issue.resolvedAt,reopenedAt:now(),reason:'main-source-restored'}];
        for (const key of ['choice','note','resolvedBy','resolvedAt']) delete issue[key];
      }
      issue.state = 'open';
    }
  }
  event(kind, message) {
    this.value.events = [...this.value.events, { kind, message, at: now() }].slice(-100);
  }
  issue(id, type, title, detail, choices, extra = {}) {
    let issue = this.value.issues.find((i) => i.id === id);
    if (issue?.state==='obsolete') {
      const {history,...prior}=issue;
      issue={id,type,title,detail,choices,state:'open',createdAt:now(),...extra,
        history:[...(history || []),{...prior,reopenedAt:now(),reason:'current-basis-recheck'}]};
      this.value.issues[this.value.issues.findIndex(i=>i.id===id)]=issue;
    }
    if (!issue) {
      issue = { id, type, title, detail, choices, state: "open", createdAt: now(), ...extra };
      this.value.issues.push(issue);
    }
    return issue;
  }
  executionIssue() {
    const issue = this.issue("failure-" + this.value.id, "failure",
      "\u9700\u8981\u5904\u7406\u6267\u884c\u95ee\u9898", this.value.error, ["retry"]);
    if (issue.state !== "open") {
      const { history, ...prior } = issue;
      issue.history = [...(history || []), { ...prior, reopenedAt: now() }];
      for (const key of ["choice", "note", "resolvedBy", "resolvedAt"]) delete issue[key];
    }
    Object.assign(issue, { state: "open", detail: this.value.error, code: this.value.failure.code });
  }
  async updateBasis() {
    const snapshot = await this.ports.snapshot();
    const source = snapshot.files
      .filter(readable)
      .filter((f) => f.role !== "template" && !f.reference);
    const scope = snapshot.scope;
    const digest = await tenderDigest({
      files: source.map((f) => [f.id, f.hash, f.role,f.provenance||null]),
      scope,
      policy: this.ports.policy,
    });
    if (this.value.basisDigest === digest) return false;
    const previous = this.value.files;
    const scopeChanged = !!this.value.basisDigest && this.value.scope !== scope;
    this.value.files = source.map((file) => {
      const old = previous.find((f) => f.id === file.id && f.hash === file.hash);
      if (old && !scopeChanged && this.value.policy === this.ports.policy)
        return { ...old, ...file, role: old.role || file.role };
      return {
        ...file,
        state: "pending",
        readingId: old?.readingId || crypto.randomUUID(),
        analysisId:
          this.value.policy === this.ports.policy
            ? old?.analysisId || crypto.randomUUID()
            : crypto.randomUUID(),
        reviewId: crypto.randomUUID(),
        retries: 0,
      };
    });
    for (const old of previous)
      if (!this.value.files.some((f) => f.id === old.id && f.hash === old.hash) || scopeChanged) {
        for (const issue of this.value.issues)
          if (issue.fileId === old.id && issue.state === "open") issue.state = "obsolete";
      }
    if (scopeChanged)
      for (const issue of this.value.issues)
        if (['source','relation'].includes(issue.type) || issue.review?.kind==='scope') issue.state='obsolete';
    if (this.value.basisDigest) {
      const matrix = new Requirements(this.bridge);
      await matrix.load();
      let dirty = false;
      for (const row of matrix.rows)
        if (
          row.structure &&
          row.structure.state === "active" &&
          (scopeChanged ||
            !this.value.files.some(
              (f) => f.id === row.evidence?.fileId && f.hash === row.evidence?.sourceHash,
            ))
        ) {
          row.structure.state = "pending";
          delete row.structure.confirmation;
          row.confirmed = false;
          if (row.evidence) row.evidence.binding = await evidenceDigest(row);
          dirty = true;
        }
      if (dirty) await matrix.save();
      this.event(
        "basis-changed",
        "Source set or response scope changed; affected requirements need recheck",
      );
    }
    this.value.basisDigest = digest;
    this.value.scope = scope;
    this.value.policy = this.ports.policy;
    this.value.basisRevision = snapshot.revision;
    this.value.phase = "basis";
    this.value.state = "running";
    this.value.relations = [];
    delete this.value.relationship;
    delete this.value.appliedDigest;
    if (!source.length)
      this.issue(
        "missing-sources",
        "materials",
        "\u9700\u8981\u62db\u6807\u8d44\u6599",
        "\u8bf7\u5728\u672c\u7248\u8d44\u6599\u4e2d\u6dfb\u52a0\u62db\u6807\u6587\u4ef6\u3002",
        ["refresh"],
        { configuration: true },
      );
    else {
      const missing = this.value.issues.find((i) => i.id === "missing-sources");
      if (missing) missing.state = "resolved";
    }
    for (const file of this.value.files)
      if (!["tender", "attachment", "clarification", "reference"].includes(file.role))
        this.issue(
          "role-" + file.id,
          "role",
          "\u786e\u5b9a\u8d44\u6599\u7528\u9014",
          file.name,
          ["tender", "attachment", "clarification", "reference"],
          { fileId: file.id },
        );
    this.event("basis", "Version source evidence prepared");
    await this.save();
    return true;
  }
  jobIds() {
    return new Set(
      [
        ...this.value.files.filter((file) => file.role === 'tender' || !file.excluded && file.role !== "reference").flatMap((f) => [f.analysisId, f.reviewId]),
        ...relationshipJobIds(this.value.relationship),
      ].filter(Boolean),
    );
  }
  /** Older paused records may predate their failure incident. Reads project it without saving. */
  async discoverStoppedJobs() {
    if (!this.value || ["completed", "cancelled"].includes(this.value.state)) return;
    for (const id of this.jobIds()) {
      const response = await this.bridge.request("GET", "/jobs/" + id);
      if (!response.ok) { if (response.status !== 404) checked(response); continue; }
      const job = response.body, file = this.value.files.find((file) => [file.analysisId, file.reviewId].includes(id));
      let stopped = false;
      if (["error", "cancelled"].includes(job.state)) {
        this.failedIssue(job, file); stopped = true;
      } else if ((await this.ports.activity?.(job))?.taskState === "suspended") {
        this.suspendedIssue(job, file); stopped = true;
      }
      if (stopped && this.value.state === "running") this.value.state = "waiting";
    }
  }
  async controlJobs(action) {
    const ids = this.jobIds();
    for (const id of ids) {
      const r = await this.bridge.request("GET", "/jobs/" + id);
      if (r.ok && action === "resume" && this.ports.activity &&
          (await this.ports.activity(r.body))?.taskState === "suspended") {
        this.suspendedIssue(r.body, this.value.files.find((file) => [file.analysisId, file.reviewId].includes(id)));
        this.value.state = "waiting";
      } else if (r.ok && !terminal(r.body))
        checked(await this.bridge.request("POST", "/jobs/" + id + "/control", { action }));
    }
  }
  async tick() {
    await this.load();
    if (this.value?.restartPending && this.value.state === "running") {
      try { await this.finishRestart(); }
      catch (error) {
        this.value.state = "waiting"; this.value.error = errorText(error);
        this.value.failure = tenderFailure(error, this.value.phase);
        this.executionIssue(); await this.save();
      }
      return;
    }
    const interruptedStop = this.value?.issues.find((i) => i.type === "timeout" && i.state === "open" && !i.stopRequested);
    if (interruptedStop) {
      try { await this.stopTimedOutJob(interruptedStop); } catch { /* The durable intent is retried by the existing server tick. */ }
      await this.save();
      return;
    }
    if (!this.value || ["paused", "cancelled", "failed"].includes(this.value.state)) return;
    if (this.value.reviewRetry?.state==='running') {
      const scope=this.value.reviewRetry;
      try {
        if(!await this.automaticReview()) this.finishReviewRetry('REVIEW_INPUT_CHANGED');
        const selected=this.value.issues.filter(issue=>scope.issueIds.includes(issue.id));
        if(selected.length!==scope.issueIds.length || selected.every(issue=>issue.state!=='open' ||
            issue.review && issue.review.state!=='processing')) {
          scope.state=selected.some(issue=>issue.review?.state==='blocked')?'blocked':'completed';
          scope.completedAt=now();this.value.state=scope.returnState;
        }
      } catch(error) {
        this.finishReviewRetry(automaticReviewFailure(error).code);this.value.state=scope.returnState;
      }
      await this.save();return;
    }
    // A settled local recovery is a checkpoint, never an implicit whole-flow resume.
    if(this.value.reviewRetry && !this.value.reviewRetry.continuedAt && this.value.state==='waiting') return;
    // Repair an older resolved incident that hid a later deterministic failure.
    if (this.value.state === "waiting" && this.value.error && this.value.failure &&
        !this.value.issues.some(issue => issue.type === "failure" && !issue.jobId && issue.state === "open")) {
      this.value.failure = tenderFailure(this.value.error, this.value.phase);
      this.executionIssue();
      await this.save(); return;
    }
    if (this.value.files.some(file => file.role === 'tender' && file.excluded)) {
      this.value.state = 'waiting';
      this.value.error = '\u4e3b\u62db\u6807\u6587\u4ef6\u88ab\u6392\u9664\uff0c\u8bf7\u6062\u590d\u540c\u4e00\u4efd\u4e3b\u6587\u4ef6\u4f9d\u636e\u540e\u7ee7\u7eed\uff1b\u5df2\u5b8c\u6210\u7ed3\u679c\u4fdd\u7559';
      await this.save(); return;
    }
    try {
      const changed = await this.updateBasis();
      if (this.value.state === "completed" && !changed) return;
      await this.refreshExtractionIssues();
      if (
        this.value.issues.some(
          (issue) => issue.type === "failure" && issue.code !== "TASK_SUSPENDED" && !issue.fileId && issue.state === "open",
        )
      )
        return;
      let working = false;
      for (const file of this.value.files) {
        if (file.excluded || file.role === "reference") continue;
        if (
          this.value.issues.some(
            (i) =>
              i.state === "open" &&
              i.fileId === file.id &&
              (["role", "failure"].includes(i.type) && i.code !== "TASK_SUSPENDED" || (i.type === "extraction" && i.blocking !== false)),
          )
        )
          continue;
        if (file.state !== "verified") {
          await this.advanceFile(file);
          if (this.value.state === "paused") return;
          working = true;
          break;
        }
      }
      if (!working) {
        const ready = this.value.files.filter((f) => !f.excluded && f.role !== "reference");
        if (ready.length && ready.every((f) => f.state === "verified")) {
          working = await this.automaticReview();
          if (!working) await this.consolidate();
        }
        if (this.value.state === "paused") return;
      }
      const open = this.value.issues.filter((i) => i.state === "open");
      const ready = this.value.files.filter((f) => !f.excluded && f.role !== "reference");
      if (
        this.value.appliedDigest === this.value.basisDigest &&
        !open.length &&
        ready.length &&
        !this.value.summary?.pending &&
        this.value.summary?.total === this.value.summary?.confirmed
      ) {
        this.value.state = "completed";
        this.value.phase = "complete";
        this.value.completedAt = now();
      } else this.value.state = open.some((issue) => issue.type === "failure" && issue.jobId || issue.type === "checkpoint" && issue.systemReview?.state!=='processing')
        ? "waiting" : working || open.some(issue=>issue.systemReview?.state==='processing') ? "running" : open.length ? "waiting" : "running";
      this.value.attempts = 0;
      delete this.value.error;
      delete this.value.failure;
      await this.save();
    } catch (error) {
      if (this.value.issues.some((i) => i.type === "timeout" && i.state === "open" && !i.stopRequested)) {
        this.value.state = "paused";
        await this.save();
        return;
      }
      this.value.attempts = (this.value.attempts || 0) + 1;
      this.value.error = errorText(error);
      this.value.failure = tenderFailure(error,this.value.phase);
      const retryable = this.ports.transient?.(error) && this.value.attempts < 3;
      if (!retryable) {
        this.value.state = "waiting";
        this.executionIssue();
      }
      await this.save();
    }
  }
  extractionIssue(file, units) {
    const readable = units.some((u) => u.text?.trim() || u.tables?.some((t) => t.rows?.some((r) => r.some((c) => c?.trim()))));
    const affected = units.filter((u) => (u.flags || []).some((flag) =>
      ["images-not-transcribed", "sparse-text-needs-review", "unmapped-characters"].includes(flag)));
    if (!affected.length && readable) return;
    const issue = this.issue(
      "extract-" + file.id, "extraction",
      readable ? "\u90e8\u5206\u539f\u6587\u9700\u8981\u6838\u5bf9" : "\u539f\u6587\u6682\u65e0\u53ef\u8bfb\u5185\u5bb9",
      file.name, [], { fileId: file.id },
    );
    // Existing immutable reading snapshots can enrich old requests without replacing sources.
    Object.assign(issue, {
      title: readable ? "\u90e8\u5206\u539f\u6587\u9700\u8981\u6838\u5bf9" : "\u539f\u6587\u6682\u65e0\u53ef\u8bfb\u5185\u5bb9",
      blocking: !readable,
      choices: readable ? ["acknowledge", "materials", "exclude"] : ["retry-reading", "materials", "exclude"],
      flags: [...new Set(affected.flatMap((u) => u.flags || []))],
      affectedUnits: affected.map((u) => ({ index: u.index, location: u.location, flags: u.flags })),
    });
  }
  async refreshExtractionIssues() {
    for (const issue of this.value.issues.filter((i) => i.state === "open" && i.type === "extraction" && i.flags && i.blocking === undefined)) {
      const file = this.value.files.find((f) => f.id === issue.fileId);
      if (!file?.readingId || file.excluded) continue;
      const response = await this.bridge.request("GET", "/readings/" + file.readingId);
      if (!response.ok || response.body.state !== "completed") continue;
      const units = [];
      for (let i = 0; i < response.body.units; i++)
        units.push(checked(await this.bridge.request("GET", "/readings/" + file.readingId + "/units/" + i)));
      this.extractionIssue(file, units);
    }
  }
  async advanceFile(file) {
    if (file.state === "pending" || file.state === "reading") {
      this.value.phase = "reading";
      file.state = "reading";
      await this.save();
      let reply = await this.bridge.request("GET", "/readings/" + file.readingId);
      if (reply.status === 404) {
        const list = checked(await this.bridge.request("GET", "/readings")).items;
        const reusable = list.find(
          (r) => r.fileId === file.id && r.hash === file.hash && r.state === "completed",
        );
        if (reusable) {
          file.readingId = reusable.id;
          reply = { ok: true, body: reusable };
        } else
          reply = await this.bridge.request("POST", "/readings", {
            id: file.readingId,
            fileId: file.id,
            hash: file.hash,
          });
      }
      const reading = checked(reply);
      if (["failed", "error"].includes(reading.state)) {
        this.issue(
          "read-" + file.id,
          "extraction",
          "\u539f\u6587\u8bfb\u53d6\u672a\u5b8c\u6210",
          reading.error || file.name,
          ["retry-reading", "exclude"],
          { fileId: file.id },
        );
        return;
      }
      if (reading.state !== "completed") return;
      file.units = reading.units;
      file.engine = reading.engine;
      const units = [];
      for (let i = 0; i < reading.units; i++)
        units.push(
          checked(await this.bridge.request("GET", "/readings/" + file.readingId + "/units/" + i)),
        );
      const flags = [...new Set(units.flatMap((u) => u.flags || []))];
      file.flags = flags;
      this.extractionIssue(file, units);
      if (this.value.issues.some((issue) => issue.fileId === file.id && issue.type === "extraction" && issue.state === "open" && issue.blocking)) {
        await this.save();
        return;
      }
      file.state = "analyzing";
      await this.save();
    }
    const batch = new BatchAnalysisSession(this.bridge);
    await batch.load(file.readingId);
    if (file.state === "analyzing") {
      this.value.phase = "analysis";
      if (
        !batch.plan ||
        batch.plan.sourceHash !== file.hash ||
        batch.plan.runId !== file.analysisId
      ) {
        if (batch.plan && batch.plan.sourceHash === file.hash && batch.job?.state === "completed")
          file.analysisId = batch.plan.runId;
        else {
          const reading = checked(await this.bridge.request("GET", "/readings/" + file.readingId)),
            units = [];
          for (let i = 0; i < reading.units; i++)
            units.push(
              checked(
                await this.bridge.request("GET", "/readings/" + file.readingId + "/units/" + i),
              ),
            );
          await batch.start(reading, units, { runId: file.analysisId });
          return;
        }
      }
      await batch.refresh();
      if (await this.jobIssue(batch.job, file)) return;
      if (batch.job.state !== "completed") return;
      const results = await batch.results();
      if (results.length !== batch.plan.batches.length || results.some((r) => r.error)) {
        this.issue(
          "analysis-" + file.id,
          "failure",
          "\u89e3\u8bfb\u7ed3\u679c\u9700\u91cd\u8bd5",
          file.name,
          ["retry-analysis", "exclude"],
          { fileId: file.id },
        );
        return;
      }
      file.analysisManifest = "bid_analysis_manifest_" + batch.plan.runId;
      file.candidateCount = results.reduce((sum, r) => sum + r.requirements.length, 0);
      if (!file.candidateCount)
        this.issue(
          "empty-" + file.id,
          "coverage",
          "\u672a\u63d0\u53d6\u5230\u54cd\u5e94\u8981\u6c42",
          file.name,
          ["no-requirements", "retry-analysis", "exclude"],
          { fileId: file.id },
        );
      for (const result of results)
        for (const [index, issue] of result.issues.entries())
          this.issue(
            "coverage-" + file.id + "-" + result.batchId + "-" + index,
            "coverage",
            "\u539f\u6587\u7591\u70b9\u9700\u5904\u7406",
            issue.detail,
            ["acknowledge", "materials", "exclude"],
            { fileId: file.id, segmentId: issue.segmentId },
          );
      file.state = file.candidateCount ? "verifying" : "verified";
      await this.save();
      if (!file.candidateCount) return;
    }
    if (file.state === "verifying") {
      this.value.phase = "verification";
      const verifier = await this.verifier(file, batch);
      if (
        !verifier.plan ||
        verifier.plan.analysisRunId !== batch.plan.runId ||
        verifier.plan.target !== this.value.scope
      ) {
        const doc = checked(
          await this.bridge.request("GET", "/documents/" + file.analysisManifest),
        );
        await verifier.start(
          this.value.scope,
          { id: file.analysisManifest, revision: doc.revision },
          { id: file.reviewId },
        );
        return;
      }
      file.reviewId = verifier.plan.id;
      if (await this.jobIssue(verifier.request.job, file)) return;
      if (verifier.request.job?.state !== "completed") return;
      const candidates = await verifier.ready();
      for (const c of candidates)
        if (!["ready", "excluded"].includes(c.status))
          this.issue(
            "source-" + c.id,
            "source",
            "\u9700\u8981\u786e\u5b9a\u8981\u6c42\u4f9d\u636e",
            c.review?.reason || c.check?.reason || c.text,
            ["target", "shared", "other", "materials"],
            {
              fileId: file.id,
              candidateId: c.id,
              text: c.text,
              quote: c.quote,
              unit: c.unit,
              location: c.location,
            },
          );
      file.state = "verified";
      file.verifiedAt = now();
    }
  }
  async jobIssue(job, file) {
    if (!job) return false;
    for (const issue of this.value.issues.filter(i=>i.state==='open' && i.jobId===job.id && i.systemReview))
      if (job.steps.some(s=>s.taskInstanceId===issue.taskId && s.state==='done'))
        Object.assign(issue,{state:'resolved',resolvedBy:'xiaoyu:verification-recovery-v1',resolvedAt:now(),systemReview:{state:'completed'}});
    if (job.state === "waiting" && this.ports.recoverVerification) {
      const recovery = await this.ports.recoverVerification(job);
      if (recovery) {
        const step = job.steps.find(step => step.waitingOn?.length);
        if (step) {
          const issue = this.issue("task-" + step.taskInstanceId, "checkpoint",
            "\u5c0f\u745c\u6b63\u5728\u91cd\u65b0\u6838\u9a8c", "\u4ec5\u91cd\u505a\u6838\u9a8c\uff0c\u5df2\u751f\u6210\u7684\u5185\u5bb9\u4fdd\u7559", [],
            {fileId:file?.id,taskId:step.taskInstanceId,jobId:job.id});
          issue.systemReview = recovery;
          if (recovery.state === "completed") Object.assign(issue,{state:"resolved",resolvedBy:"xiaoyu:verification-recovery-v1",resolvedAt:now()});
          else if (recovery.state === "blocked") {
            issue.title = "\u6838\u9a8c\u9700\u8981\u68c0\u67e5";
            issue.choices = ["approve", "reject"];
          } else issue.choices = [];
        }
        return true;
      }
    }
    if (terminal(job) && this.value.batchWatch?.jobId === job.id) delete this.value.batchWatch;
    if (this.ports.activity && !terminal(job)) {
      const at = this.ports.now?.() ?? Date.now();
      const activity = await this.ports.activity(job);
      const watch = watchTenderBatch(this.value.batchWatch, job, activity, at);
      if (watch) this.value.batchWatch = watch;
      else delete this.value.batchWatch;
      if (watch && at >= Date.parse(watch.deadlineAt)) {
        const issue = this.issue("timeout-" + crypto.randomUUID(), "timeout",
          "\u672c\u6279\u8d85\u65f6\uff0c\u5df2\u8bf7\u6c42\u505c\u6b62",
          watch.kind === "queue"
            ? "\u6392\u961f\u5df2\u8d85\u8fc7 15 \u5206\u949f\u3002\u5df2\u505c\u6b62\u7ee7\u7eed\u7b49\u5f85\u548c\u540e\u7eed\u6d3e\u53d1\uff0c\u5df2\u5b8c\u6210\u7ed3\u679c\u4fdd\u7559"
            : "\u672c\u6279\u8fde\u7eed 10 \u5206\u949f\u6ca1\u6709\u4efb\u52a1\u72b6\u6001\u6216\u7ed3\u679c\u53d8\u5316\u3002\u5df2\u8bf7\u6c42\u505c\u6b62\u5e76\u6682\u505c\u540e\u7eed\u6279\u6b21\uff0c\u5df2\u5b8c\u6210\u7ed3\u679c\u4fdd\u7559",
          ["retry-job"], { fileId: file?.id, jobId: job.id, taskId: watch.taskId,
            code: "TENDER_BATCH_TIMEOUT", automatic: true, timeout: clone(watch), stopRequested: false });
        this.value.state = "paused";
        this.event("batch-timeout", "Automatic inactivity limit requested a safe batch stop; saved results retained");
        await this.save(); // A restart must retain the stop intent before cancellation is sent.
        await this.stopTimedOutJob(issue);
        await this.save();
        return true;
      }
      if (activity?.taskState === "suspended") {
        this.suspendedIssue(job, file);
        return true;
      }
    }
    if (["error", "cancelled"].includes(job.state)) {
      this.failedIssue(job, file);
      return true;
    }
    for (const step of job.steps || [])
      if (step.waitingOn?.length)
        this.issue(
          "task-" + step.taskInstanceId,
          "checkpoint",
          "\u4efb\u52a1\u9700\u8981\u4f60\u51b3\u5b9a",
          step.waitingOn.join(", "),
          ["approve", "reject"],
          { fileId: file?.id, taskId: step.taskInstanceId, jobId: job.id },
        );
    return job.state === "waiting";
  }
  suspendedIssue(job, file) {
    const step = job.steps.find((step) => step.state !== "done");
    return this.issue("suspended-" + (step?.taskInstanceId || job.id), "failure",
      "\u5f53\u524d\u6279\u6b21\u5df2\u6302\u8d77",
      "\u6709\u9650\u91cd\u8bd5\u540e\u672c\u6279\u4ecd\u672a\u5b8c\u6210\u3002\u666e\u901a\u7ee7\u7eed\u4e0d\u4f1a\u91cd\u65b0\u9a71\u52a8\u8be5\u4efb\u52a1\uff0c\u53ef\u660e\u786e\u9009\u62e9\u91cd\u8bd5\u672a\u5b8c\u6210\u6279\u6b21\uff1b\u5df2\u5b8c\u6210\u7ed3\u679c\u4fdd\u7559",
      ["retry-job"], { code: "TASK_SUSPENDED", fileId: file?.id, jobId: job.id });
  }
  failedIssue(job, file) {
    return this.issue("job-" + job.id, "failure", "\u4efb\u52a1\u672a\u5b8c\u6210", job.error || file?.name || job.label,
      ["retry-job"], { fileId: file?.id, jobId: job.id });
  }
  async stopTimedOutJob(issue) {
    if (!this.ports.stopJob) throw Error("The host must provide scoped safe task stopping");
    await this.ports.stopJob(issue.jobId);
    issue.stopRequested = true;
    if (this.value.state !== "cancelled") this.value.state = "paused";
  }
  async verifier(file, batch) {
    if (!batch) {
      batch = new BatchAnalysisSession(this.bridge);
      await batch.load(file.readingId);
    }
    const v = new SourceVerification(this.bridge, file.readingId);
    await v.prepare(batch.plan, await batch.results());
    await v.load();
    return v;
  }
  async candidates() {
    const out = [];
    for (const file of this.value.files.filter(
      (f) => f.state === "verified" && !f.excluded && f.role !== "reference" && f.candidateCount,
    )) {
      const v = await this.verifier(file);
      for (const row of await v.adoptable()) {
        const candidate = v.candidates.find((c) => c.id === row.evidence.candidateId);
        out.push({ row, file, candidate });
      }
    }
    const matrix = new Requirements(this.bridge);
    await matrix.load();
    for (const old of matrix.rows.filter(
      (r) => !r.structure || ["active", "pending"].includes(r.structure.state),
    ))
      if (
        !out.some((item) => item.row.evidence?.candidateId === old.evidence?.candidateId) &&
        old.evidence
      )
        out.push({
          row: clone(old),
          candidate: { id: old.evidence.candidateId, attributes: old.structure?.attributes || [] },
          file: { id: old.evidence.fileId, name: old.location, role: "historical" },
          historical: true,
        });
    return out;
  }
  async automaticReview() {
    if (!this.ports.automaticReview) return false;
    const scope=this.value.reviewRetry?.state==='running' ? this.value.reviewRetry : null;
    const pending = this.value.issues.filter(i=>i.state==='open' && ['coverage','source'].includes(i.type) && !i.review &&
      (!scope || scope.issueIds.includes(i.id)));
    const active = (this.value.automaticReviews || []).find(r=>r.basisDigest===this.value.basisDigest && r.state==='processing' &&
      (!scope || r.retryRequestId===scope.requestId));
    if (!pending.length && !active) return false;
    // A previous relationship page keeps its exact paid task/context binding.
    // Finish that page before a source disposition can change its candidate set.
    for (const id of relationshipJobIds(this.value.relationship)) {
      const response = await this.bridge.request('GET','/jobs/'+id);
      if (!scope && response.ok && !terminal(response.body)) return false;
      if (!response.ok && response.status!==404) checked(response);
    }
    const file = this.value.files.find(f=>f.id===(active?.fileId || pending[0]?.fileId));
    if (!file || file.excluded || file.role==='reference') return false;
    const verifier = await this.verifier(file);
    let entry = active, plan;
    if (!entry) {
      const built = await buildAutomaticReview(this.value,file,verifier,pending.filter(i=>i.fileId===file.id));
      for (const declined of built.declined) {
        const issue = this.value.issues.find(i=>i.id===declined.id);
        issue.review = {state:'human',kind:'missing_material',reason:declined.reason};
      }
      if (!built.plan.issues.length) { await this.save(); return true; }
      plan = built.plan;
      entry = {id:crypto.randomUUID(),fileId:file.id,basisDigest:this.value.basisDigest,inputDigest:plan.inputDigest,
        issueIds:plan.issues.map(i=>i.id),state:'processing',createdAt:now(),...(scope?{retryRequestId:scope.requestId}:{})};
      entry.operationId='ar_'+entry.id.replaceAll('-','');
      checked(await this.bridge.request('PUT','/documents/bid_tender_auto_'+entry.id,{revision:0,markdown:JSON.stringify(plan)}));
      this.value.automaticReviews = [...(this.value.automaticReviews || []),entry];
      for (const id of entry.issueIds) this.value.issues.find(i=>i.id===id).review={state:'processing',operation:entry.id};
      await this.save();
    } else plan = plain(checked(await this.bridge.request('GET','/documents/bid_tender_auto_'+entry.id)));
    this.value.phase='source-review';
    const result = await this.ports.automaticReview(plan,AUTO_REVIEW_OBJECTIVE,AUTO_REVIEW_CONSTRAINTS,entry.operationId);
    if (result.id) entry.operationId=result.id;
    if (result.state==='processing') { await this.save(); return true; }
    try {
      if (result.state!=='completed' || !result.verified) throw Error(result.code || 'REVIEW_UNVERIFIED');
      const current = await this.ports.snapshot();
      if (current.scope!==plan.scope || !current.files.some(f=>f.id===plan.fileId && f.hash===plan.sourceHash)) throw Error('REVIEW_INPUT_CHANGED');
      const decisions = await validateAutomaticReview(result.content,plan,verifier);
      const evidenceDocument='bid_tender_auto_result_'+entry.id;
      checked(await this.bridge.request('PUT','/documents/'+evidenceDocument,{revision:0,markdown:JSON.stringify({inputDigest:plan.inputDigest,decisions})}));
      let candidateChanged=false;
      for (const decision of decisions) {
        const issue = this.value.issues.find(i=>i.id===decision.id);
        if (!issue || issue.state!=='open') continue;
        const resolved = await applyAutomaticDecision(issue,decision,verifier,plan);
        issue.review={...issue.review,evidenceDocument,reason:decision.reason.slice(0,240),
          references:decision.references.map(ref=>({segmentId:ref.segmentId,location:plan.segments.find(s=>s.id===ref.segmentId)?.location}))};
        if (resolved && issue.type==='source') candidateChanged=true;
      }
      if (candidateChanged) { delete this.value.relationship; delete this.value.appliedDigest; }
      entry.state='completed'; entry.completedAt=now();
      this.event('source-reviewed','Evidence-based source exceptions reviewed; unresolved material decisions remain open');
    } catch (error) {
      entry.state='blocked'; entry.code=/^REVIEW_[A-Z_]+$/.test(error.message) ? error.message : automaticReviewFailure(error).code;
      entry.validation=automaticReviewFailure(error);
      for (const id of entry.issueIds) {
        const issue=this.value.issues.find(i=>i.id===id && i.state==='open');
        if (issue) {
          issue.review={state:'blocked',operation:entry.id,code:entry.code,reason:'\u81ea\u52a8\u590d\u6838\u672a\u5f97\u51fa\u53ef\u91c7\u7528\u7684\u7ed3\u8bba\uff0c\u539f\u95ee\u9898\u4e0e\u8bc1\u636e\u4fdd\u7559'};
          if (!issue.choices.includes('retry-review')) issue.choices.push('retry-review');
        }
      }
    }
    await this.save();
    return true;
  }
  finishReviewRetry(code) {
    const scope=this.value.reviewRetry;
    scope.state='blocked';scope.code=code;scope.completedAt=now();
    for (const entry of this.value.automaticReviews || [])
      if(entry.retryRequestId===scope.requestId && entry.state==='processing') Object.assign(entry,{state:'blocked',code});
    for (const issue of this.value.issues)
      if(scope.issueIds.includes(issue.id) && issue.state==='open' && (!issue.review || issue.review.state==='processing')) {
        issue.review={state:'blocked',code};
        if(!issue.choices.includes('retry-review'))issue.choices.push('retry-review');
      }
  }
  async consolidate() {
    this.value.phase = "relationships";
    const candidates = await this.candidates();
    if (!candidates.length) {
      const matrix = new Requirements(this.bridge);
      await matrix.load();
      for (const row of matrix.rows)
        if (!row.confirmed && (!row.structure || row.structure.state === "pending"))
          this.issue(
            "requirement-" + row.id,
            "requirement",
            "\u65e7\u8981\u6c42\u9700\u8981\u786e\u5b9a",
            row.text,
            ["materials", "exclude-requirement"],
            { requirementId: row.id },
          );
      this.value.summary = {
        total: matrix.effectiveRows.length,
        confirmed: matrix.effectiveRows.filter((r) => r.confirmed).length,
        pending: matrix.pendingRows.length,
      };
      this.value.appliedDigest = this.value.basisDigest;
      return;
    }
    const items = candidates.map(({ row, file, historical }) => ({
      id: row.evidence.candidateId,
      text: row.text,
      quote: row.quote,
      category: row.category,
      fileId: file.id,
      fileName: file.name,
      role: file.role,
      scope: row.evidence.scope,
      historical: !!historical,
      sourceProvenance:file.provenance||null,
    }));
    if (!this.value.relationship) this.value.relationship = { id:crypto.randomUUID(), digest:await tenderDigest({items,scope:this.value.scope,policy:this.ports.policy}) };
    const id = 'bid_tender_relation_' + this.value.relationship.id;
    let doc = await this.bridge.request('GET', '/documents/' + id);
    if (!doc.ok && doc.status !== 404) checked(doc);
    let plan = doc.ok ? JSON.parse(doc.body.markdown) : await relationshipPlan(items,this.value.scope,this.ports.policy,this.value.relationship.id);
    const currentDigest = await tenderDigest({items,scope:this.value.scope,policy:this.ports.policy});
    if (plan.digest !== this.value.relationship.digest || currentDigest !== plan.digest) {
      delete this.value.relationship;
      await this.save();
      return;
    }
    if (plan.schema === 1) {
      const job = await this.bridge.request('GET','/jobs/'+plan.id);
      const request = await this.bridge.request('GET','/documents/bid_tender_relations_'+plan.id);
      for (const response of [job,request]) if (!response.ok && response.status !== 404) checked(response);
      // A never-started legacy plan may have failed when its repeated job context
      // exceeded storage. Once a job/request exists, preserve its exact bindings.
      if (job.status === 404 && request.status === 404) {
        plan = await relationshipPlan(items,this.value.scope,this.ports.policy,plan.id);
        doc = {ok:true,body:checked(await this.bridge.request('PUT','/documents/'+id,{revision:doc.body.revision,markdown:JSON.stringify(plan)}))};
      }
    }
    if (!doc.ok) doc = {ok:true,body:checked(await this.bridge.request('PUT','/documents/'+id,{revision:0,markdown:JSON.stringify(plan)}))};
    const pages = relationshipPages(plan), pageIndex = this.value.relationship.page || 0;
    if (plan.schema === 2) Object.assign(this.value.relationship, { schema:2, pages, total:plan.batches.length });
    const page = pages[pageIndex];
    const request = new BackgroundRequest(this.bridge, "bid_tender_relations_" + page.id);
    await request.load();
    if (!request.value) {
      await this.save();
      await request.start(relationshipPageSpec(plan,pageIndex,{id,revision:doc.body.revision}));
      return;
    }
    await request.sync();
    if (await this.jobIssue(request.job)) return;
    if (request.job.state !== "completed") return;
    if (pageIndex < pages.length - 1) {
      this.value.relationship.page = pageIndex + 1;
      await this.save();
      return;
    }
    const relations = [];
    for (const completedPage of pages) {
      const saved = new BackgroundRequest(this.bridge,'bid_tender_relations_'+completedPage.id);
      await saved.load(); await saved.sync({readOnly:true});
      if (saved.job?.state !== 'completed') throw new Error('Relationship page is not complete');
      for (const step of saved.job.steps) {
        const raw = await saved.result(step);
        if (!raw?.verified) throw Error("Relationship review is unverified");
        relations.push(
          ...parseRelationships(
            raw.content.requirement_analysis,
            relationshipBatch(plan,plan.batches.find((b) => b.batchId === step.id)),
          ),
        );
      }
    }
    this.value.relations = [
      ...new Map(relations.map((r) => [JSON.stringify([r.from, r.to, r.kind]), r])).values(),
    ];
    for (const relation of this.value.relations)
      if (relation.kind === "conflicts" || (relation.kind === "replaces" && !relation.explicit))
        this.issue(
          "relation-" + (await tenderDigest(relation)),
          "relation",
          relation.kind === "replaces"
            ? "\u786e\u5b9a\u6761\u6b3e\u66ff\u4ee3\u5173\u7cfb"
            : "\u8981\u6c42\u5b58\u5728\u51b2\u7a81",
          relation.reason,
          ["replace", "keep-both", "exclude-new", "materials"],
          { relation },
        );
    await this.apply(candidates);
  }
  async apply(candidates) {
    this.value.phase = "applying";
    const matrix = new Requirements(this.bridge);
    await matrix.load();
    const decisionDigest = await tenderDigest(
      this.value.issues.filter((i) => i.state === "resolved").map((i) => [i.id, i.choice, i.note]),
    );
    let changed = false;
    for (const { row, candidate, historical } of candidates) {
      const old = matrix.rows.find((r) => r.evidence?.candidateId === row.evidence.candidateId);
      if (
        old?.structure?.confirmation?.kind === "human" &&
        old.structure.state === "active" &&
        old.structure.basisDigest === this.value.basisDigest
      )
        continue;
      if (
        old?.structure &&
        old.structure.basisDigest === this.value.basisDigest &&
        old.structure.decisionDigest === decisionDigest
      )
        continue;
      row.id = old?.id || "req_" + (await tenderDigest(row.evidence.candidateId)).slice(0, 32);
      const unresolved =
        historical ||
        this.value.issues.some(
          (i) =>
            i.state === "open" &&
            (i.candidateId === candidate.id ||
              (i.relation && (i.relation.from === candidate.id || i.relation.to === candidate.id))),
        );
      row.structure = {
        schema: 1,
        state: unresolved ? "pending" : "active",
        scope: row.evidence.scope,
        basisDigest: this.value.basisDigest,
        decisionDigest,
        attributes: (candidate.attributes || []).map((a) => ({
          ...a,
          status: "verified",
          sourceCandidate: candidate.id,
        })),
        relations: this.value.relations
          .filter((r) => r.from === candidate.id)
          .map((r) => ({
            kind: r.kind,
            targetId: r.to,
            reason: r.reason,
            quote: r.quote,
            resolution:
              this.value.issues.find(
                (i) => i.relation && JSON.stringify(i.relation) === JSON.stringify(r),
              )?.state === "open"
                ? "pending"
                : "automatic",
          })),
        confirmation: unresolved
          ? undefined
          : {
              kind: "automatic",
              by: "xiaoyu",
              at: old?.structure?.confirmation?.at || now(),
              note: "\u539f\u6587\u4f9d\u636e\u4e0e\u9002\u7528\u8303\u56f4\u6838\u9a8c\u901a\u8fc7",
            },
      };
      row.confirmed = !unresolved;
      for (const r of this.value.relations)
        if (
          (r.kind === "replaces" && r.explicit && r.to === candidate.id) ||
          (r.kind === "duplicates" && r.from === candidate.id)
        ) {
          row.structure.state = "superseded";
          row.confirmed = false;
        }
      for (const issue of this.value.issues.filter(
        (i) => i.type === "relation" && i.state === "resolved" && i.relation,
      )) {
        const r = issue.relation;
        if (
          (issue.choice === "replace" && r.to === candidate.id) ||
          (issue.choice === "exclude-new" && r.from === candidate.id)
        ) {
          row.structure.state = "superseded";
          row.confirmed = false;
        }
        if (r.from === candidate.id || r.to === candidate.id)
          row.structure.confirmation = {
            kind: "human",
            by: issue.resolvedBy,
            at: issue.resolvedAt,
            note: issue.note,
          };
      }
      row.evidence.binding = await evidenceDigest(row);
      if (old) Object.assign(old, row);
      else matrix.rows.push(row);
      changed = true;
    }
    // Confirm only after the original source validator accepts the structured binding.
    if (changed) {
      await matrix.recheck();
      for (const row of matrix.rows)
        if (matrix.sourceProblems.has(row.id)) {
          row.confirmed = false;
          if (row.structure) {
            row.structure.state = "pending";
            if (row.evidence) row.evidence.binding = await evidenceDigest(row);
          }
          this.issue(
            "requirement-" + row.id,
            "requirement",
            "\u9700\u6c42\u4f9d\u636e\u9700\u8981\u590d\u6838",
            matrix.sourceProblems.get(row.id),
            ["materials", "exclude-requirement"],
            { requirementId: row.id },
          );
        }
      for (const row of matrix.rows) {
        if (!row.confirmed && (!row.structure || row.structure.state === "pending"))
          this.issue(
            "requirement-" + row.id,
            "requirement",
            "\u9700\u8981\u590d\u6838\u65e7\u8981\u6c42",
            row.text,
            ["materials", "exclude-requirement"],
            { requirementId: row.id },
          );
        else {
          const issue = this.value.issues.find(
            (i) => i.id === "requirement-" + row.id && i.state === "open",
          );
          if (issue) issue.state = "obsolete";
        }
      }
      await matrix.save();
    }
    this.value.appliedDigest = this.value.basisDigest;
    this.value.summary = {
      total: matrix.effectiveRows.length,
      confirmed: matrix.effectiveRows.filter((r) => r.confirmed).length,
      pending: matrix.pendingRows.length,
    };
  }
  async decide(input, actor) {
    await this.load();
    if (!this.assertCommand(input)) return this.view();
    if (!this.value || this.value.owner !== actor.sub)
      throw Object.assign(Error("Only the goal owner can decide"), { status: 403 });
    if(this.value.reviewRetry?.state==='running')
      throw Object.assign(Error('Wait for the selected review to settle'),{status:409,code:'TASK_STILL_SETTLING'});
    await this.discoverStoppedJobs();
    const issue = this.value.issues.find((i) => i.id === input.issueId && i.state === "open");
    if (
      !issue ||
      !issue.choices.includes(input.choice) ||
      typeof input.note !== "string" ||
      input.note.trim().length < 4 ||
      input.note.length > 1600
    )
      throw Error("Select a current decision and provide its reason");
    const file = this.value.files.find((f) => f.id === issue.fileId);
    if (['exclude','reference'].includes(input.choice) && file?.role === 'tender')
      throw Object.assign(new Error('\u4e3b\u62db\u6807\u6587\u4ef6\u662f\u6574\u4e2a\u9879\u76ee\u7684\u6838\u5fc3\u4f9d\u636e\uff0c\u4e0d\u80fd\u901a\u8fc7\u5f85\u529e\u6392\u9664\u3002\u8bf7\u6838\u5bf9\u539f\u6587\u6216\u8865\u5145\u8bf4\u660e'),{code:'MAIN_SOURCE_REQUIRED',status:409});
    if (input.choice === "retry-job" && issue.type !== "timeout" && this.value.issues.some((i) => i.type === "timeout" && i.jobId === issue.jobId && i.state === "open"))
      throw Object.assign(Error("\u8bf7\u4ece\u8d85\u65f6\u5f85\u529e\u786e\u8ba4\u91cd\u8bd5\uff0c\u4e0d\u80fd\u7ed5\u8fc7\u672c\u6b21\u505c\u6b62\u8bb0\u5f55"), { status: 409 });
    if (input.choice === "materials") {
      issue.note = input.note;
      this.remember(input, actor);
      await this.save();
      return this.view();
    }
    if (input.choice==='retry-review' && issue.review?.state==='blocked') {
      const ids=input.issueIds ?? [issue.id];
      if(!Array.isArray(ids) || !ids.length || ids.length>6 || ids.some(id=>typeof id!=='string') || new Set(ids).size!==ids.length || !ids.includes(issue.id))
        throw Error('Invalid scoped review retry');
      const selected=this.value.issues.filter(item=>ids.includes(item.id));
      if(selected.length!==ids.length || selected.some(item=>item.state!=='open' || item.fileId!==issue.fileId ||
            !['coverage','source'].includes(item.type) || item.review?.state!=='blocked' || !item.choices.includes('retry-review')))
        throw Error('Invalid scoped review retry');
      if(this.value.reviewRetry?.state==='running') throw Object.assign(Error('A scoped review is still running'),{status:409,code:'TASK_STILL_SETTLING'});
      await this.ports.assertReviewRetry?.();
      this.value.reviewRetry={issueIds:ids,requestId:input.requestId,by:actor.sub,state:'running',
        returnState:this.value.state==='paused'?'paused':'waiting',createdAt:now()};
      for(const item of selected) {
        item.reviewHistory=[...(item.reviewHistory || []),{...item.review,at:now(),retriedBy:actor.sub}];
        delete item.review;item.choices=item.choices.filter(choice=>choice!=='retry-review');
      }
      this.value.state='running';
      this.remember(input,actor);await this.save();return this.view();
    }
    if (issue.type === "role") {
      file.role = input.choice;
      if (input.choice === "reference") file.excluded = true;
    }
    if (input.choice === "exclude" && file) {
      file.excluded = true;
      file.state = "excluded";
      for (const i of this.value.issues)
        if (i.fileId === file.id && i.state === "open") i.state = "obsolete";
    }
    if (input.choice === "retry-reading" && file) {
      file.readingId = crypto.randomUUID();
      file.state = "pending";
    }
    if (input.choice === "retry-analysis" && file) {
      file.analysisId = crypto.randomUUID();
      file.reviewId = crypto.randomUUID();
      file.state = "analyzing";
    }
    if (input.choice === "retry-job") {
      await this.restoreMainBasis(actor);
      checked(
        await this.bridge.request("POST", "/jobs/" + issue.jobId + "/control", { action: "retry" }),
      );
      for (const related of this.value.issues)
        if (related.jobId === issue.jobId && related.type === "failure" && related.state === "open")
          Object.assign(related, { state: "resolved", choice: input.choice, note: input.note.trim(), resolvedBy: actor.sub, resolvedAt: now() });
      this.value.state = "running";
      if (issue.type === "timeout") {
        delete this.value.batchWatch;
        this.value.state = "running";
      }
    }
    if (issue.type === "checkpoint")
      await this.ports.checkpoint(issue, input.choice === "approve", actor);
    if (issue.type === "source") {
      const v = await this.verifier(file),
        c = (await v.ready()).find((c) => c.id === issue.candidateId);
      await v.decide(c.id, {
        text: c.text,
        quote: c.quote,
        scope: input.choice,
        note: input.note,
        segmentId: c.segmentId,
      });
      if(input.choice==='other'){
        const matrix=new Requirements(this.bridge);await matrix.load();const row=matrix.rows.find(row=>row.evidence?.candidateId===c.id);
        if(row){row.structure={...(row.structure||{schema:1,attributes:[],relations:[]}),scope:'other',state:'excluded',confirmation:{kind:'human',by:actor.sub,at:now(),note:input.note}};row.confirmed=false;row.evidence.binding=await evidenceDigest(row);await matrix.save();}
      }
      delete this.value.appliedDigest;
      delete this.value.relationship;
    }
    issue.state = "resolved";
    issue.choice = input.choice;
    issue.note = input.note.trim();
    issue.resolvedBy = actor.sub;
    issue.resolvedAt = now();
    if (issue.type === "relation") delete this.value.appliedDigest;
    if (input.choice === "exclude-requirement") {
      const matrix = new Requirements(this.bridge);
      await matrix.load();
      const row = matrix.rows.find((r) => r.id === issue.requirementId);
      if (!row) throw Error("Requirement unavailable");
      row.structure = row.structure || {
        schema: 1,
        state: "pending",
        scope: "uncertain",
        attributes: [],
        relations: [],
      };
      row.structure.state = "excluded";
      row.structure.confirmation = { kind: "human", by: actor.sub, at: now(), note: input.note };
      row.confirmed = false;
      if (row.evidence) row.evidence.binding = await evidenceDigest(row);
      await matrix.save();
    }
    if (this.value.state !== "paused") this.value.state = "running";
    if(this.value.reviewRetry)this.value.reviewRetry.continuedAt=now();
    this.remember(input, actor);
    await this.save();
    return this.view();
  }
}
