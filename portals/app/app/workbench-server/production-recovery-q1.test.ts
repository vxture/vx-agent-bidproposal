import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { syntheticRuntime, tenderAccess as access, tenderPrincipal as principal } from "../../test-support/tender-runtime";
import { productionSeed, productionCall as call, productionCommand as command } from "../../test-support/production-scenario";
import type { BidRuntime } from "./service";
import { EMPTY_PROPOSAL, firstVersion } from "@bidproposal/shared/proposal-configuration";

const layout = async () => ({ docx: Buffer.from("PK q1"), pdf: Buffer.from("%PDF- q1"), pages: 3, engine: "synthetic-control-only" });
async function bounded<T>(label: string, operation: Promise<T>) {
  let timer: ReturnType<typeof setTimeout>;
  try { return await Promise.race([operation, new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(Error("Q1 operation stalled: " + label)), 8000);
  })]); } finally { clearTimeout(timer!); }
}
async function tenderCommand(service: BidRuntime, pid: string, action: string, requestId = randomUUID()) {
  return bounded(action, service.run(access, () => service.projectMutation(pid, async () => {
    const view = await service.tender.view(pid);
    return service.tender.command(pid, { action, revision: view.revision, requestId }, principal);
  })));
}
const productionCall: typeof call = (...args) => bounded(args[1].join("/") + " " + args[2], call(...args));
const productionCommand: typeof command = (...args) => bounded("production " + args[2], command(...args));
async function pauseProduction(service: BidRuntime, pid: string) {
  return service.run(access, () => service.projectMutation(pid, async () => {
    const view = await service.production.view(pid);
    return service.production.command(pid, { action: "pause", revision: view.revision, requestId: randomUUID() }, principal);
  }));
}
async function settleTender(service: BidRuntime, pid: string, until?: (view: Awaited<ReturnType<BidRuntime["tender"]["view"]>>) => boolean) {
  for (let i = 0; i < 250; i++) {
    await bounded("tender advance " + i, service.tender.advance(pid));
    for (const job of service.jobs.list(pid, "bidproposal")) await service.jobs.tick(pid, "bidproposal", job.id);
    await new Promise(resolve => setTimeout(resolve, 10));
    const view = await service.tender.view(pid);
    if (until ? until(view) : view.run?.state === "completed") return view;
  }
  assert.fail("Tender failed to settle: " + JSON.stringify(await service.tender.view(pid)));
}
function fingerprints(service: BidRuntime, pid: string) {
  return service.jobs.list(pid, "bidproposal").flatMap(job => job.steps.filter(s => s.state === "done").map(s => ({
    jobId: job.id, taskId: s.taskInstanceId, resultId: s.resultDocument,
    content: service.documents.get(pid, "bidproposal", s.resultDocument!)!.markdown,
  })));
}

test("cancelled analysis cannot leave whole production running without a child; explicit restart works and replays once", async () => {
  const root = mkdtempSync(join(tmpdir(), "bid-q1-cancelled-"));
  const service = syntheticRuntime(root, { manuscript: true, layout });
  try {
    const pid = await productionSeed(service);
    await tenderCommand(service, pid, "start");
    const cancelled = await tenderCommand(service, pid, "cancel");
    const old = service.documents.get(pid, "bidproposal", "bid_tender_execution")!.markdown;
    const started = await productionCommand(service, pid, "start");
    assert.equal(started.run.state, "waiting", "a cancelled child is a blocker, never active work");
    assert.equal(started.recovery.action, "restart-analysis");
    await service.tender.advance(pid);
    assert.equal((await service.production.view(pid)).run!.state, "waiting");
    await productionCommand(service, pid, "resume");
    assert.equal((await service.production.view(pid)).run!.state, "waiting", "ordinary continue cannot silently restart cancellation");
    const parent = await service.production.view(pid);
    const command = { action: "restart-analysis", revision: parent.revision, requestId: randomUUID() };
    const path = ["projects", pid, "production-execution"];
    await productionCall(service, path, "POST", command);
    const first = await service.tender.view(pid);
    assert.notEqual(first.run.id, cancelled.run.id);
    assert.equal(first.run.previousGoalId, cancelled.run.id);
    assert.equal(first.run.state, "running");
    const history = service.documents.get(pid, "bidproposal", "bid_tender_history_" + cancelled.run.id)!;
    assert.equal(history.markdown, old, "the cancelled snapshot is immutable history");
    await productionCall(service, path, "POST", command);
    assert.equal((await service.tender.view(pid)).run.id, first.run.id, "same request after a lost response cannot create another goal");
    await assert.rejects(productionCall(service, ["projects", pid, "documents", history.id], "PUT", { revision: history.revision, markdown: "{}" }), /owns|locked/i);
    await pauseProduction(service, pid);
  } finally { service.close(); await rm(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 50 }); }
});

test("linked restart activates first-lot scope and retains completed original and extraction identities and bytes", async () => {
  const root = mkdtempSync(join(tmpdir(), "bid-q1-scope-"));
  const service = syntheticRuntime(root, { manuscript: true, layout });
  try {
    const pid = await productionSeed(service);
    await tenderCommand(service, pid, "start");
    const completed = await settleTender(service, pid);
    await tenderCommand(service, pid, "cancel");
    const retained = fingerprints(service, pid);
    const configPath = ["projects", pid, "version-configuration"];
    const config = await (await productionCall(service, configPath)).json();
    await productionCall(service, configPath, "PUT", { ...config, value: { ...config.value, scopeMode: "custom", lot: "First lot and common clauses" } });
    await productionCommand(service, pid, "start");
    await productionCommand(service, pid, "restart-analysis");
    const next = await service.tender.view(pid);
    assert.equal(next.run.scope, "First lot and common clauses");
    assert.equal(next.run.files[0].readingId, completed.run.files[0].readingId);
    assert.equal(next.run.files[0].analysisId, completed.run.files[0].analysisId);
    assert.notEqual(next.run.files[0].reviewId, completed.run.files[0].reviewId, "scope review must not inherit all-lot acceptance");
    await settleTender(service, pid);
    const after = fingerprints(service, pid);
    assert.ok(retained.every(saved => after.some(row => JSON.stringify(saved) === JSON.stringify(row))));
    assert.equal(service.jobs.list(pid, "bidproposal").filter(j => j.steps.some(s => s.taskId === "analyze_tender_batch")).length, 1);
    await pauseProduction(service, pid);
  } finally { service.close(); await rm(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 50 }); }
});

test("whole-production analysis progress uses the same aggregated relationship counts as its child", async () => {
  const root = mkdtempSync(join(tmpdir(), "bid-q1-progress-"));
  const service = syntheticRuntime(root, { manuscript: true, layout });
  try {
    const pid = await productionSeed(service);
    await tenderCommand(service, pid, "start");
    await settleTender(service, pid);
    await productionCommand(service, pid, "start");
    const saved = service.documents.get(pid, "bidproposal", "bid_tender_execution")!, run = JSON.parse(saved.markdown);
    const originalId = run.relationship.id;
    run.state = "paused"; run.phase = "relationships";
    run.relationship = { id: originalId, schema: 2, page: 0, pages: [{ id: originalId, start: 0, count: 1 }, { id: randomUUID(), start: 1, count: 252 }], total: 253 };
    service.documents.put(pid, "bidproposal", saved.id, JSON.stringify(run), saved.revision);
    const child = await service.tender.view(pid), parent = await service.production.view(pid);
    assert.equal(parent.phaseProgress.total, 253);
    assert.ok(child.progress.relationships);
    assert.equal(parent.phaseProgress.completed, child.progress.relationships.completed);
    assert.equal(parent.phaseProgress.total, child.progress.relationships.total);
    await pauseProduction(service, pid);
  } finally { service.close(); await rm(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 50 }); }
});

test("partial cancellation and a host restart reuse verified steps and the same residual dispatch intent", { timeout: 30000 }, async t => {
  const root = mkdtempSync(join(tmpdir(), "bid-q1-residual-"));
  const options = { transform: (_request: any, output: any) => {
    if (output.kind !== "content") return output;
    const result = JSON.parse(output.content);
    if (result.runId) for (const row of result.requirements) { row.text = row.text.slice(0, 100); row.quote = row.quote.slice(0, 100); }
    return { ...output, content: JSON.stringify(result) };
  } };
  let service = syntheticRuntime(root, options);
  try {
    const text = "Monitoring must run for 24 hours. ".repeat(1500);
    const created = await (await productionCall(service, ["projects"], "POST", {
      requestId: randomUUID(), project: { ...EMPTY_PROPOSAL, name: "Q1 residual", ownerId: principal.sub },
      version: firstVersion(principal.sub), inputs: { selections: [], files: [
        { name: "Tender.md", role: "tender", base64: Buffer.from(text).toString("base64") },
      ] },
    })).json();
    const pid = created.selectedId;
    await tenderCommand(service, pid, "start");
    let original;
    for (let i = 0; i < 150; i++) {
      await service.tender.advance(pid);
      for (const job of service.jobs.list(pid, "bidproposal")) await service.jobs.tick(pid, "bidproposal", job.id);
      original = service.jobs.list(pid, "bidproposal").find(j => j.steps.some(s => s.state === "done") && j.steps.some(s => s.state !== "done"));
      if (original) break;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.ok(original, "the real Harness must retain at least one verified step before cancellation");
    await tenderCommand(service, pid, "cancel");
    for (let i = 0; i < 100; i++) {
      await service.jobs.tick(pid, "bidproposal", original.id);
      original = service.jobs.get(pid, "bidproposal", original.id)!;
      if (original.state === "cancelled") break;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.equal(original.state, "cancelled");
    const before = fingerprints(service, pid);
    const oldJob = service.documents.get(pid, "bidproposal", "runtime_job_" + original.id)!.markdown;
    await productionCommand(service, pid, "start");
    const parent = await service.production.view(pid);
    const input = { action: "restart-analysis", revision: parent.revision, requestId: randomUUID() };
    const path = ["projects", pid, "production-execution"];
    const start = service.startJob.bind(service);
    let interrupt = true, preparedTask: string | undefined;
    t.mock.method(service, "startJob", async (...args: Parameters<BidRuntime["startJob"]>) => {
      const job = await start(...args);
      if (interrupt) {
        interrupt = false;
        await service.jobs.tick(pid, "bidproposal", job.id);
        const deadline = Date.now() + 2000;
        while (Date.now() < deadline) {
          const pending = service.jobs.get(pid, "bidproposal", job.id)!.steps[0]!.taskInstanceId;
          const task = (await service.runtime.listTaskInstances(pid)).find(t => t.id === pending);
          if (task?.state === "waiting_human") { preparedTask = task.id; break; }
          await new Promise(resolve => setTimeout(resolve, 10));
        }
        assert.ok(preparedTask, "accepted residual context waits before any model call");
        throw Error("Synthetic process loss after accepted residual creation");
      }
      return job;
    });
    await assert.rejects(productionCall(service, path, "POST", input), { code: "TENDER_COMMAND" });
    assert.equal(interrupt, false, "the failure must occur after accepted creation, not input validation");
    const record = JSON.parse(service.documents.get(pid, "bidproposal", "runtime_auth_tender_residual_" + original.id)!.markdown);
    assert.equal(record.ready, false);
    assert.equal(record.spec.steps.length, original.steps.filter(s => s.state !== "done").length);
    assert.equal(service.jobs.list(pid, "bidproposal").length, 2);
    await assert.rejects(service.tender.jobRecovery.recover(pid, original.id, { ...principal, sub: "another" }), { code: "TENDER_OWNER_CHANGED" });
    const get = service.documents.get.bind(service.documents), sourceId = original.sources[0]!.id;
    let corrupted = "source";
    const corruptedRead = t.mock.method(service.documents, "get", (...args: Parameters<typeof get>) => {
      const doc = get(...args);
      if (doc && args[2] === sourceId && corrupted === "source") return { ...doc, revision: doc.revision + 1 };
      if (doc && args[2] === before[0]!.resultId && corrupted === "result")
        return { ...doc, markdown: JSON.stringify({ ...JSON.parse(doc.markdown), verified: false }) };
      return doc;
    });
    await assert.rejects(service.tender.jobRecovery.recover(pid, original.id, principal), { code: "TENDER_RECOVERY_CHANGED" });
    corrupted = "result";
    await assert.rejects(service.tender.jobRecovery.recover(pid, original.id, principal), { code: "TENDER_RESULT_UNVERIFIED" });
    corruptedRead.mock.restore();
    const running = t.mock.method(service.tasks, "isRunning", () => true);
    await assert.rejects(service.tender.jobRecovery.assertSettled(pid, [original.id]), { code: "TASK_STILL_SETTLING" });
    running.mock.restore();
    assert.equal(service.jobs.list(pid, "bidproposal").length, 2, "invalid recovery cannot dispatch another job");
    const interrupted = await service.production.view(pid);
    assert.equal(interrupted.recovery?.requestId, input.requestId);
    assert.doesNotMatch(interrupted.run?.message || "", /\u5f53\u524d\u6ca1\u6709\u5728\u6267\u884c/);
    await pauseProduction(service, pid);
    service.close(); service = syntheticRuntime(root, options);
    let accepted = false;
    for (let i = 0; i < 100 && !accepted; i++) {
      try { await productionCall(service, path, "POST", input); accepted = true; }
      catch (error) {
        assert.equal((error as {code:string}).code, "TASK_STILL_SETTLING");
        await new Promise(resolve => setTimeout(resolve, 20));
      }
    }
    assert.ok(accepted, "the old stop must settle before the original intent can continue");
    await productionCall(service, path, "POST", input);
    await settleTender(service, pid, view => view.progress.files[0]?.analysis?.state === "completed");
    await pauseProduction(service, pid);
    await service.jobs.tick(pid, "bidproposal", original.id); // A late old tick cannot change terminal history.
    assert.equal(service.documents.get(pid, "bidproposal", "runtime_job_" + original.id)!.markdown, oldJob);
    const logical = service.tender.jobRecovery.get(pid, original.id)!;
    assert.equal(logical.state, "completed");
    assert.equal(service.tender.jobRecovery.list(pid).filter(j => j.steps.some(s => s.taskId === "analyze_tender_batch")).length, 1);
    assert.equal(service.jobs.list(pid, "bidproposal").filter(j => j.steps.some(s => s.taskId === "analyze_tender_batch")).length, 2);
    const after = fingerprints(service, pid);
    assert.ok(before.every(saved => after.some(row => JSON.stringify(saved) === JSON.stringify(row))));
    const residual = service.jobs.get(pid, "bidproposal", record.spec.id)!;
    assert.equal(residual.steps[0]!.taskInstanceId, preparedTask, "continuing an approved context reuses its existing task");
    assert.ok(residual.steps.every(s => s.state === "done" && !original!.steps.filter(s => s.state === "done").some(old => old.taskInstanceId === s.taskInstanceId)));
  } finally { service.close(); await rm(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 50 }); }
});

test("recovery keeps owner, entitlement and stale-revision boundaries", async () => {
  const root = mkdtempSync(join(tmpdir(), "bid-q1-boundaries-")), service = syntheticRuntime(root);
  try {
    const pid = await productionSeed(service);
    await tenderCommand(service, pid, "start"); await tenderCommand(service, pid, "cancel");
    await productionCommand(service, pid, "start");
    const parent = await service.production.view(pid);
    const input = { action: "restart-analysis", revision: parent.revision, requestId: randomUUID() };
    await assert.rejects(service.run(access, () => service.production.command(pid, input, { ...principal, sub: "another" })), { code: "PRODUCTION_OWNER" });
    const free = { ...access, entitlement: { ...access.entitlement, tier: "free" as const } };
    await assert.rejects(service.run(free, () => import("./dispatch").then(({ dispatch }) => dispatch(service, free,
      ["projects", pid, "production-execution"], new Request("https://local.test/restart", { method: "POST", body: JSON.stringify(input) })))), { code: "PLAN_REQUIRED" });
    await assert.rejects(productionCall(service, ["projects", pid, "production-execution"], "POST", { ...input, revision: 0 }), { code: "PRODUCTION_CHANGED" });
    const tender = await service.tender.view(pid);
    await assert.rejects(service.run(access, () => service.tender.command(pid, { action: "restart", requestId: randomUUID(), revision: tender.revision }, principal)), { code: "PRODUCTION_CONTROL" });
    assert.equal((await service.tender.view(pid)).run.state, "cancelled");
    await pauseProduction(service, pid);
  } finally { service.close(); await rm(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 50 }); }
});

test("the existing server scheduler drives restarted analysis with read-only polling and no page ticks", { timeout: 15000 }, async t => {
  const timeout = globalThis.setTimeout;
  t.mock.method(globalThis, "setTimeout", (callback: (...args: any[]) => void, ms?: number, ...args: any[]) =>
    timeout(callback, [100, 1000, 1800].includes(ms || 0) ? 20 : ms, ...args));
  const root = mkdtempSync(join(tmpdir(), "bid-q1-scheduler-")), service = syntheticRuntime(root);
  try {
    const pid = await productionSeed(service);
    await tenderCommand(service, pid, "start"); await tenderCommand(service, pid, "cancel");
    await productionCommand(service, pid, "start"); await productionCommand(service, pid, "restart-analysis");
    const deadline = Date.now() + 10000;
    let view = await service.tender.view(pid);
    while (Date.now() < deadline && view.run.state !== "completed") {
      await new Promise(resolve => timeout(resolve, 20));
      view = await service.tender.view(pid);
    }
    assert.equal(view.run.state, "completed", JSON.stringify(view));
    assert.equal(view.progress.files[0]!.analysis?.completed, 1);
    await pauseProduction(service, pid);
  } finally { service.close(); await rm(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 50 }); }
});
