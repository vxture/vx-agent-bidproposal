import {
  Readings,
  BatchAnalysisSession,
  SourceVerification,
  Requirements,
  PlanSession,
  PlanCandidate,
  BackgroundRequest,
  syncBusinessPlan,
  WritingSession,
  ReviewSession,
  DeliverySession,
  EvidenceSession,
  WorkflowRecords,
  ClarificationSession,
  manuallyReviewMatrixRow,
  checked,
} from "@bidproposal/workbench/models";
import { inspectWorkflow } from "@bidproposal/workbench/workflow-status";
import { tenderMessage, tenderPrimaryAction } from "./tender-progress.mjs";

/** The persistent version layout owns these sessions; React owns every DOM node. */
export class WritingWorkspaceSession {
  constructor(runtime) {
    this.runtime = runtime;
    this.listeners = new Set();
    /** @type {{revision:number,busy:boolean,loading:boolean,error:string,notice:string,dirty:boolean,tenderAction?:string,status?:import('@bidproposal/workbench/workflow-status').WorkflowStatus}} */
    this.snapshot = {
      revision: 0,
      busy: false,
      loading: false,
      error: "",
      notice: "",
      dirty: false,
    };
    /** @type {{analysis?:{reading:Readings,batch:BatchAnalysisSession,verification:SourceVerification|null,results:any[],candidates:any[],clarification:ClarificationSession|null},requirements?:{matrix:Requirements},planning?:{matrix:Requirements,plan:PlanSession,candidate:PlanCandidate,request:BackgroundRequest},chapters?:{writer:WritingSession,sourceError:string},review?:{review:ReviewSession},export?:{delivery:DeliverySession},evidence?:EvidenceSession}} */
    this.models = {};
    /** @type {{chapterId:string,base:string,text:string}|null} */
    this.edit = null;
    /** @type {{chapterId:string,text:string}|null} */
    this.noteEdit = null;
    this.history = new WorkflowRecords(runtime, () => {});
    this.selection = {};
    this.active = "analysis";
    this.tender = null;
    this.planning = null;
    this.manuscript = null;
    this.production = null;
  }
  subscribe = (listener) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getSnapshot = () => this.snapshot;
  emit(patch = {}) {
    this.snapshot = {
      ...this.snapshot,
      ...patch,
      revision: this.snapshot.revision + 1,
    };
    for (const fn of this.listeners) fn();
  }
  changed() {
    this.dirtyStage = this.active;
    this.emit({ dirty: true, notice: "\u6709\u672a\u4fdd\u5b58\u4fee\u6539" });
  }
  async optional(id) {
    const r = await this.runtime.request("GET", "/documents/" + id);
    return r.status === 404 ? null : checked(r);
  }
  async initialize() {
    try {
      await this.history.load();
      this.historyError = "";
    } catch {
      // A damaged milestone record must not hide independently saved content.
      this.historyError =
        "\u5386\u53f2\u8fdb\u5ea6\u6682\u65f6\u65e0\u6cd5\u8bfb\u53d6\uff0c\u5df2\u4fdd\u5b58\u5185\u5bb9\u4ecd\u53ef\u67e5\u770b";
    }
    await this.refreshStatus();
    await this.loadTender();
    await this.loadPlanning();
    await this.loadManuscript();
    await this.loadProduction();
  }
  async loadProduction() {
    const previousError = this.productionError;
    try {
      const response = await this.runtime.request("GET", "/production-execution");
      if (response.status === 404) return;
      const value = checked(response), key = JSON.stringify(value);
      if (key !== this.productionKey) { this.production = value; this.productionKey = key; this.emit(); }
      this.productionError = "";
    } catch { this.productionError = "\u5168\u6d41\u7a0b\u8fdb\u5c55\u6682\u65f6\u65e0\u6cd5\u8bfb\u53d6"; }
    if (previousError !== this.productionError) this.emit();
  }
  async productionCommand(action) {
    if (this.snapshot.dirty || this.snapshot.busy) return;
    this.runtime.openAssistant?.();
    await this.perform(async () => {
      if (this.productionPending?.action !== action) this.productionPending = { action,
        requestId: this.production?.recovery?.action === action && this.production.recovery.requestId || crypto.randomUUID(), revision: this.production?.revision || 0 };
      const response = await this.runtime.request("POST", "/production-execution", this.productionPending);
      if (response.status === 409) { this.productionPending = null; await this.loadProduction(); }
      this.production = checked(response); this.productionPending = null;
      await this.loadProduction();
    });
  }
  async loadManuscript() {
    try {
      const response = await this.runtime.request(
        "GET",
        "/manuscript-execution",
      );
      if (response.status === 404) return;
      const value = checked(response),
        key = JSON.stringify(value);
      if (key !== this.manuscriptKey) {
        this.manuscript = value;
        this.manuscriptKey = key;
        this.emit();
      }
      this.manuscriptError = "";
    } catch (error) {
      this.manuscriptError = error.message;
    }
  }
  async sendManuscript(action, input = {}) {
    const body = { revision: this.manuscript?.revision || 0, action, ...input };
    const key = JSON.stringify({ action, ...input });
    if (this.manuscriptPending?.key !== key)
      this.manuscriptPending = {
        key,
        body: { ...body, requestId: crypto.randomUUID() },
      };
    this.manuscript = checked(
      await this.runtime.request("POST", "/manuscript-execution", {
        ...this.manuscriptPending.body,
      }),
    );
    this.manuscriptPending = null;
    if (action === "render") delete this.selection.delivery;
    await this.loadManuscript();
  }
  async manuscriptCommand(action, input = {}) {
    if (this.snapshot.dirty) {
      this.emit({ notice: "Save or cancel current edits first" });
      return;
    }
    await this.perform(async () => {
      if (action === "retry-command") {
        this.manuscript = checked(
          await this.runtime.request(
            "POST",
            "/manuscript-execution",
            this.manuscript.run.pendingCommand.input,
          ),
        );
        await this.loadManuscript();
      } else await this.sendManuscript(action, input);
      if (["chapters", "review", "export"].includes(this.active))
        await this.load();
    });
  }
  async loadPlanning() {
    try {
      const response = await this.runtime.request("GET", "/planning-execution");
      if (response.status === 404) return;
      const value = checked(response),
        key = JSON.stringify([
          value.revision,
          value.planRevision,
          value.matrixRevision,
          value.candidateError,
        ]);
      if (key !== this.planningKey) {
        this.planning = value;
        this.planningKey = key;
        this.emit();
      }
      this.planningError = "";
    } catch (error) {
      this.planningError = error.message;
    }
  }
  async planningCommand(action, input = {}) {
    if (
      this.snapshot.dirty &&
      !["save-outline", "discard-outline"].includes(action)
    ) {
      this.emit({
        notice:
          "\u8bf7\u5148\u4fdd\u5b58\u6216\u53d6\u6d88\u76ee\u5f55\u4fee\u6539",
      });
      return;
    }
    if (action === "discard-outline") {
      this.planningEdit = null;
      this.emit({ dirty: false });
      await this.loadPlanning();
      return;
    }
    await this.perform(async () => {
      const body = { revision: this.planning?.revision || 0, action, ...input };
      const key = JSON.stringify(body);
      if (this.planningPending?.key !== key)
        this.planningPending = { key, requestId: crypto.randomUUID() };
      this.planning = checked(
        await this.runtime.request("POST", "/planning-execution", {
          ...body,
          requestId: this.planningPending.requestId,
        }),
      );
      this.planningPending = null;
      if (action === "save-outline") {
        this.planningEdit = null;
        this.emit({ dirty: false });
      }
      await this.loadPlanning();
    });
  }
  async loadTender() {
    try {
      const response = await this.runtime.request("GET", "/tender-execution");
      if (response.status === 404) return;
      const value = checked(response);
      const key = JSON.stringify([
        value.revision,
        value.matrixRevision,
        value.basis,
        value.progress,
      ]);
      const recovered = !!this.tenderError;
      this.tenderError = "";
      if (key !== this.tenderKey) {
        this.tender = value;
        this.tenderKey = key;
        this.emit();
      } else if (recovered) this.emit();
    } catch (error) {
      const message = tenderMessage(error.message);
      if (message !== this.tenderError) {
        this.tenderError = message;
        this.emit();
      }
    }
  }
  async tenderCommand(action, input = {}) {
    if (action === "inspect") { this.runtime.openAssistant?.(); return; }
    if (action === "recover") {
      const primary = tenderPrimaryAction(this.tender);
      if (primary.action !== "recover") { this.runtime.openAssistant?.(); return; }
      return this.tenderCommand("decision", { issueId: primary.issueId, choice: "retry-job", note: "\u7528\u6237\u660e\u786e\u70b9\u51fb\u91cd\u8bd5\u672a\u5b8c\u6210\u6279\u6b21\uff1b\u4fdd\u7559\u5df2\u5b8c\u6210\u7ed3\u679c" });
    }
    if (this.snapshot.busy) return;
    if (this.snapshot.dirty) {
      this.emit({
        notice:
          "\u8bf7\u5148\u4fdd\u5b58\u6216\u53d6\u6d88\u5f53\u524d\u4fee\u6539",
      });
      return;
    }
    if (["start", "restart", "resume", "retry", "decision"].includes(action)) this.runtime.openAssistant?.();
    await this.perform(async () => {
      this.emit({ tenderAction: action });
      try {
        const path = action === "decision" ? "/tender-execution/decision" : "/tender-execution";
        const key = JSON.stringify({ action, input, run: this.tender?.run?.id });
        if (this.tenderPending?.key !== key) this.tenderPending = { key, body: {
          requestId: crypto.randomUUID(),
          revision: this.tender?.revision || 0,
          ...(action === "decision" ? {} : { action }),
          ...input,
        } };
        const response = await this.runtime.request("POST", path, this.tenderPending.body);
        if (response.status === 409) {
          this.tenderPending = null;
          await this.loadTender();
          if (["TENDER_RECOVERY_REQUIRED", "TASK_STILL_SETTLING"].includes(response.error?.code)) throw Error(response.error.message);
          throw Error("\u8fdb\u5ea6\u5df2\u66f4\u65b0\uff0c\u5df2\u5237\u65b0\u5de5\u4f5c\u72b6\u6001\u3002\u4f60\u586b\u5199\u7684\u5185\u5bb9\u5df2\u4fdd\u7559\uff0c\u8bf7\u6838\u5bf9\u540e\u91cd\u65b0\u63d0\u4ea4");
        }
        this.tender = checked(response);
        this.tenderPending = null;
        this.emit();
        if (action === "decision" && input.choice === "materials") this.emit({
          notice: "\u8865\u5145\u8bf4\u660e\u5df2\u4fdd\u5b58\uff0c\u5f85\u529e\u4ecd\u9700\u5904\u7406\u3002\u8bf7\u8865\u5145\u5bf9\u5e94\u8d44\u6599\uff0c\u6216\u6838\u5bf9\u539f\u6587\u540e\u4f5c\u51fa\u9009\u62e9",
        });
        await this.loadTender();
      } catch (error) {
        throw Error(tenderMessage(error.message));
      } finally {
        this.emit({ tenderAction: "" });
      }
    });
  }
  async saveTenderRequirement(input) {
    await this.perform(async () => {
      this.tender = checked(
        await this.runtime.request("POST", "/tender-execution/requirement", {
          requestId: crypto.randomUUID(),
          revision: this.tender.revision,
          matrixRevision: this.tender.matrixRevision,
          ...input,
        }),
      );
      this.emit({ dirty: false });
      this.requirementEdit = null;
      await this.loadTender();
    });
  }
  async refreshStatus() {
    const status = await inspectWorkflow(this.runtime);
    this.emit({ status });
    return status;
  }
  async activate(stage) {
    if (this.snapshot.dirty || this.snapshot.busy) return;
    this.active = stage;
    this.requestedStage = stage;
    return this.perform(() => this.load(stage), {
      loading: !this.models[stage],
    });
  }
  async perform(fn, { loading = false } = {}) {
    // Serialize explicit actions and reads without silently replaying mutations.
    if (this.snapshot.busy) return;
    this.emit({ busy: true, loading, error: "", notice: "" });
    try {
      await fn();
      await this.refreshStatus();
    } catch (error) {
      this.emit({ error: error.message || String(error) });
    } finally {
      this.emit({ busy: false, loading: false });
    }
  }
  async load(stage = this.active) {
    if (this.snapshot.dirty)
      throw Error(
        "\u8bf7\u5148\u4fdd\u5b58\u6216\u53d6\u6d88\u5f53\u524d\u4fee\u6539",
      );
    const r = this.runtime;
    if (stage === "planning" && this.planning) {
      await this.loadPlanning();
      this.models[stage] = { planning: true };
      this.loadedStage = stage;
      this.emit();
      return;
    }
    if (["analysis", "requirements"].includes(stage) && this.tender) {
      await this.loadTender();
      this.models[stage] = { tender: true };
      this.loadedStage = stage;
      this.emit();
      return;
    }
    if (stage === "analysis") {
      const reading = new Readings(r);
      await reading.load();
      const selected =
        this.selection.reading ||
        reading.selection?.readingId ||
        reading.jobs.find((j) => j.state === "completed")?.id;
      this.selection.reading = selected;
      const batch = new BatchAnalysisSession(r);
      await batch.load(selected);
      const results = batch.plan ? await batch.results() : [];
      let verification = null,
        candidates = [],
        clarification = null;
      if (batch.plan && results.length) {
        verification = new SourceVerification(r, batch.plan.readingId);
        await verification.prepare(batch.plan, results);
        await verification.load();
        candidates = await verification.ready();
        clarification = new ClarificationSession(r, batch.plan.readingId);
        await clarification.load();
        await clarification.check(verification, candidates);
      }
      this.models.analysis = {
        reading,
        batch,
        results,
        verification,
        candidates,
        clarification,
      };
    } else if (stage === "requirements") {
      const matrix = new Requirements(r);
      await matrix.load();
      this.models.requirements = { matrix };
    } else if (stage === "planning") {
      const matrix = new Requirements(r),
        plan = new PlanSession(r),
        candidate = new PlanCandidate(r),
        request = new BackgroundRequest(r, "bid_plan_request");
      await Promise.all([
        matrix.load(),
        plan.load(),
        candidate.load(),
        request.load(),
      ]);
      if (request.value && !request.value.applied) {
        if (request.value.reviewMode === "business")
          await syncBusinessPlan(request, plan, candidate, matrix);
        else {
          const job = await request.sync();
          if (job.steps[0]?.state === "done") {
            const result = await request.result(job.steps[0]);
            if (!result?.verified)
              throw Error("Planning result did not pass verification");
            if (
              plan.revision !==
              request.value.spec.sources.find((s) => s.id === "bid_plan")
                ?.revision
            )
              throw Error("Plan changed; saved result retained");
            await candidate.stage(
              result.content.proposal_generation,
              plan,
              matrix,
            );
            request.value.applied = true;
            await request.save();
          }
        }
      }
      this.models.planning = { matrix, plan, candidate, request };
    } else if (stage === "chapters") {
      const writer = new WritingSession(r);
      writer.backgroundEnabled = true;
      writer.businessReviewEnabled = true;
      await writer.load();
      let sourceError = "";
      try {
        await writer.sources();
        if (!this.manuscript && writer.value?.jobId) await writer.step();
      } catch (error) {
        sourceError = error.message==='Save and confirm the outline before writing'
          ? '\u8bf7\u5148\u5728\u7f16\u5199\u89c4\u5212\u4e2d\u786e\u8ba4\u5e76\u4fdd\u5b58\u76ee\u5f55\uff0c\u518d\u5f00\u59cb\u7f16\u5199'
          : tenderMessage(error.message);
      }
      this.models.chapters = { writer, sourceError };
      const notes = await this.optional("bid_writing_notes");
      this.instructions = notes ? JSON.parse(notes.markdown) : {};
      this.instructionRevision = notes?.revision || 0;
    } else if (stage === "review") {
      const review = new ReviewSession(r);
      await review.load({ readOnly: !!this.manuscript });
      this.models.review = { review };
    } else if (stage === "export") {
      const delivery = new DeliverySession(r);
      delivery.selected = this.selection.delivery || null;
      await delivery.load({ readOnly: !!this.manuscript });
      if (this.manuscript) {
        try {
          this.deliveryReadiness = checked(
            await r.request(
              "GET",
              "/delivery-readiness" +
                (delivery.selected ? "/" + delivery.selected : ""),
            ),
          );
        } catch (e) {
          this.deliveryReadinessError = e.message;
          this.deliveryReadiness = null;
        }
      }
      this.models.export = { delivery };
    }
    this.loadedStage = stage;
    this.emit();
  }
  hasActiveWork() {
    const m = this.models[this.active];
    const jobs = [
      m?.batch?.job,
      m?.verification?.request.job,
      m?.clarification?.request.job,
      m?.request?.job,
      m?.review?.request.job,
      ...(m?.delivery?.jobs || []),
    ];
    return (
      jobs.some(
        (j) => j && ["queued", "running", "waiting"].includes(j.state),
      ) ||
      (this.active === "analysis" &&
        m?.reading?.jobs.some((j) =>
          ["queued", "running"].includes(j.state),
        )) ||
      (m?.writer?.value &&
        ((!m.writer.value.paused && !m.writer.complete) ||
          m.writer.value.items.some(
            (i) =>
              ["running", "submitting"].includes(i.state) ||
              i.reviewTaskId ||
              i.reviewAccepted,
          )))
    );
  }
  async tick() {
    if (this.snapshot.dirty || this.snapshot.busy) return;
    const before =
      this.tenderKey + "|" + this.planningKey + "|" + this.manuscriptKey;
    await this.loadTender();
    await this.loadPlanning();
    await this.loadManuscript();
    await this.loadProduction();
    if (
      before !==
      this.tenderKey + "|" + this.planningKey + "|" + this.manuscriptKey
    ) {
      await this.refreshStatus();
      if (
        ["chapters", "review", "export"].includes(this.active) &&
        !this.snapshot.dirty &&
        !this.snapshot.busy
      )
        await this.load();
    }
    const evidenceActive = [
      this.models.evidence?.extract.job,
      this.models.evidence?.match.job,
    ].some(
      (job) => job && ["queued", "running", "waiting"].includes(job.state),
    );
    if (!this.hasActiveWork() && !evidenceActive) return;
    await this.perform(async () => {
      if (evidenceActive) await this.loadEvidence();
      if (this.active === "chapters") {
        if (!this.manuscript) await this.models.chapters.writer.step();
        await this.load("chapters");
      } else await this.load();
    });
  }
  async action(name, ...args) {
    if (
      this.snapshot.dirty &&
      ![
        "save",
        "save-text",
        "save-instruction",
        "discard",
        "confirm",
        "manual-review",
        "generate",
        "rewrite",
        "rewrite-evidence",
      ].includes(name)
    ) {
      this.emit({
        notice:
          "\u8bf7\u5148\u4fdd\u5b58\u6216\u53d6\u6d88\u5f53\u524d\u4fee\u6539",
      });
      return;
    }
    return this.perform(async () => {
      const r = this.runtime,
        stage = this.active;
      const m = this.models[stage];
      if (name === "refresh") {
        await this.load();
        return;
      }
      if (!m) throw Error("Stage not loaded");
      if (stage === "analysis") {
        const { reading, batch, verification } = m;
        if (name === "read") {
          const file = reading.files.find((f) => f.id === args[0]);
          if (!file) throw Error("Source unavailable");
          const job = await reading.start(file);
          this.selection.reading = job.id;
          await this.history.analysisStarted();
        }
        if (name === "select-reading") {
          await reading.remember(args[0]);
          this.selection.reading = args[0];
        }
        if (name === "analyze") {
          const source = reading.jobs.find(
            (j) => j.id === this.selection.reading,
          );
          if (!source || source.state !== "completed")
            throw Error(
              "\u8bf7\u5148\u8bfb\u53d6\u5e76\u4fdd\u5b58\u539f\u6587",
            );
          if (
            batch.job &&
            !["completed", "error", "cancelled"].includes(batch.job.state)
          )
            throw Error("\u5f53\u524d\u5df2\u6709\u89e3\u8bfb\u4efb\u52a1");
          const units = [];
          for (let start = 0; start < source.units; start += 3)
            units.push(
              ...(await Promise.all(
                Array.from(
                  { length: Math.min(3, source.units - start) },
                  (_, i) => reading.unit(source.id, start + i),
                ),
              )),
            );
          await batch.start(source, units);
          await this.history.analysisStarted();
        }
        if (name === "batch-control") await batch.control(args[0]);
        if (name === "retry-invalid") await batch.retryInvalid();
        if (name === "verify") {
          if (
            !verification ||
            m.results.some((result) => result.error) ||
            m.results.length !== batch.plan.batches.length
          )
            throw Error(
              "\u8bf7\u5148\u5b8c\u6210\u6240\u6709\u89e3\u8bfb\u6279\u6b21",
            );
          const source = batch.job.sources.find((s) =>
            s.id.startsWith("bid_analysis_manifest_"),
          );
          await verification.start(args[0], source);
        }
        if (name === "verification-control")
          await verification.request.control(args[0]);
        if (name === "source-decision")
          await verification.decide(args[0], args[1]);
        if (name === "clarify") await m.clarification.start(verification);
        if (name === "clarification-control")
          await m.clarification.control(args[0]);
        if (name === "adopt-requirements") {
          const rows = await verification.adoptable(),
            matrix = new Requirements(r);
          await matrix.load();
          matrix.adopt(rows);
          await matrix.save();
        }
      }
      if (stage === "requirements") {
        if (name === "manual-review") {
          await manuallyReviewMatrixRow(
            r,
            m.matrix.rows.find((row) => row.id === args[0]),
            args[1],
          );
          await m.matrix.recheck();
          await m.matrix.save();
          this.emit({ dirty: false });
        }
        if (name === "confirm") {
          await m.matrix.recheck();
          m.matrix.confirm(args[0]);
        }
        if (name === "save" || name === "confirm") {
          await m.matrix.save();
          this.emit({ dirty: false, notice: "\u9700\u6c42\u5df2\u4fdd\u5b58" });
        }
        if (name === "discard") this.emit({ dirty: false });
      }
      if (stage === "planning") {
        const { matrix, plan, candidate, request } = m;
        if (name === "control") await request.control(args[0]);
        if (name === "save") {
          await plan.save();
          this.emit({ dirty: false });
        }
        if (name === "discard") this.emit({ dirty: false });
        if (name === "generate") {
          if (plan.dirty) await plan.save();
          const context = plan.context(matrix);
          if (request.value && !request.value.applied) {
            const job = await request.sync();
            if (!["completed", "error", "cancelled"].includes(job.state))
              throw Error("A planning job is already running");
          }
          await request.start(
            {
              id: crypto.randomUUID(),
              label: "Bid outline planning",
              sources: [
                { id: "bid_plan", revision: plan.revision },
                { id: "bid_requirements", revision: matrix.revision },
              ],
              steps: [
                {
                  id: "outline",
                  taskId: "plan_outline",
                  context: {
                    id: "bid_plan_context",
                    markdown: JSON.stringify(context),
                  },
                },
              ],
            },
            { reviewMode: "business" },
          );
          await this.history.mark("planning", false, true);
          this.emit({ dirty: false });
        }
        if (name === "confirm") {
          if (candidate.value?.review) {
            if (candidate.value.review.invalid)
              throw Error("Candidate is no longer valid");
            r.review(candidate.value.review.taskInstanceId);
            return;
          }
          if (plan.dirty) await plan.save();
          if (candidate.value) await candidate.accept(plan, matrix);
          if (plan.value.template) {
            const files = checked(await r.request("GET", "/files")).items;
            if (
              !files.some(
                (f) =>
                  f.id === plan.value.template.id &&
                  f.hash === plan.value.template.hash,
              )
            )
              throw Error("Selected template unavailable");
          }
          plan.approve(matrix);
          await plan.save();
          await this.history.mark("planning", true);
          this.emit({ dirty: false });
        }
      }
      if (stage === "chapters") {
        const { writer } = m;
        if (this.edit && !["save-text", "discard"].includes(name))
          throw Error("Save or cancel the manuscript edit first");
        if (
          name === "save-instruction" ||
          ((name === "rewrite" || name === "rewrite-evidence") && this.noteEdit)
        ) {
          if (
            !writer.value?.items.some((item) => item.id === args[0]) ||
            typeof args[1] !== "string" ||
            args[1].length > 4000
          )
            throw Error("Invalid chapter instruction");
          const notes = { ...this.instructions, [args[0]]: args[1] };
          const saved = checked(
            await r.request("PUT", "/documents/bid_writing_notes", {
              revision: this.instructionRevision || 0,
              markdown: JSON.stringify(notes),
            }),
          );
          this.instructions = notes;
          this.instructionRevision = saved.revision;
          this.noteEdit = null;
          this.emit({ dirty: false });
        }
        if (this.manuscript) {
          if (name === "start") await this.sendManuscript("start-writing");
          if (name === "pause") await this.sendManuscript("pause");
          if (name === "reset")
            await this.sendManuscript("update-chapters", {
              chapterIds: writer.plan.value.outline.map((c) => c.id),
            });
          if (name === "rewrite" || name === "rewrite-evidence")
            await this.sendManuscript("rewrite", {
              chapterId: args[0],
              instruction:
                args[1] ||
                "Update this chapter using current adopted evidence; preserve correct content.",
            });
          if (name === "accept")
            await this.sendManuscript("accept", { chapterId: args[0] });
          if (name === "discard-candidate")
            await this.sendManuscript("reject", { chapterId: args[0] });
          if (name === "retry")
            await this.sendManuscript("retry", { chapterId: args[0] });
          if (name === "save-text") {
            await this.sendManuscript("save-chapter", {
              chapterId: args[0],
              baseBody: args[1],
              body: args[2],
            });
            this.edit = null;
            this.emit({ dirty: false });
          }
        } else {
          if (name === "start") {
            await writer.start();
            await this.history.mark("chapters");
            await writer.step();
          }
          if (name === "pause") await writer.pause();
          if (name === "reset") await writer.reset();
          if (name === "rewrite" || name === "rewrite-evidence") {
            if (name === "rewrite") await writer.rewrite(args[0], args[1]);
            else await writer.rewriteWithEvidence(args[0], args[1]);
            await this.history.mark("chapters");
            await writer.step();
          }
          if (name === "accept") await writer.accept(args[0]);
          if (name === "discard-candidate") await writer.discard(args[0]);
          if (name === "retry") await writer.retry(args[0]);
          if (name === "save-text") {
            await writer.saveHumanChapter(args[0], args[1], args[2]);
            this.edit = null;
            this.emit({ dirty: false });
          }
        }
        if (name === "discard") {
          this.edit = null;
          this.noteEdit = null;
          this.emit({ dirty: false });
        }
        if (writer.complete) {
          const time = await writer.completionTime();
          if (time) await this.history.mark("chapters", true, false, time);
        }
      }
      if (stage === "review" && this.manuscript) {
        if (name === "start") await this.sendManuscript("start-review");
        if (name === "control") await this.sendManuscript(args[0]);
        if (name === "decide")
          await this.sendManuscript("decide-finding", {
            findingId: args[0],
            decision: args[1],
          });
        if (name === "rewrite")
          await this.sendManuscript("revise-finding", {
            findingId:
              args[1] ||
              m.review.findings.find((f) => f.chapterId === args[0])?.id,
          });
      } else if (stage === "review") {
        if (name === "start") {
          await m.review.start(args[0] || "");
          await this.history.mark("review", false, true);
        }
        if (name === "control") await m.review.request.control(args[0]);
        if (name === "decide") await m.review.decide(args[0], args[1]);
        if (name === "rewrite") {
          const writer = new WritingSession(r);
          writer.backgroundEnabled = true;
          writer.businessReviewEnabled = true;
          await writer.load();
          await writer.sources();
          await writer.rewrite(args[0], m.review.rewriteInstruction(args[0]));
          await writer.step();
        }
      }
      if (stage === "export") {
        if (name === "create") {
          if (this.manuscript) await this.sendManuscript("render");
          else await m.delivery.create();
          if (m.delivery.job)
            await this.history.mark(
              "export",
              false,
              true,
              m.delivery.job.createdAt,
            );
        }
        if (name === "select") {
          this.selection.delivery = args[0];
          m.delivery.selected = args[0];
          await m.delivery.sync({ readOnly: !!this.manuscript });
          if (this.manuscript)
            this.deliveryReadiness = checked(
              await r.request("GET", "/delivery-readiness/" + args[0]),
            );
          this.emit();
          return;
        }
      }
      if (!this.snapshot.dirty) await this.load(stage);
    });
  }
  async loadEvidence() {
    const evidence = new EvidenceSession(this.runtime);
    await evidence.load();
    this.models.evidence = evidence;
    this.emit();
  }
  async evidenceAction(name, ...args) {
    if (this.snapshot.dirty) {
      this.emit({
        notice:
          "\u8bf7\u5148\u4fdd\u5b58\u6216\u53d6\u6d88\u5f53\u524d\u4fee\u6539",
      });
      return;
    }
    return this.perform(async () => {
      const e = this.models.evidence;
      if (name === "extract") await e.startExtraction();
      if (name === "match") await e.startMatching();
      if (name === "decide") await e.decide(args[0], args[1]);
      if (name === "control") await e[args[0]].control(args[1]);
      await this.loadEvidence();
    });
  }
}
