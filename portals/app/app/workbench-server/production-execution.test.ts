import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { productionScenario, productionSeed, productionCommand, productionCall, driveProduction, productionText } from "../../test-support/production-scenario";
import { syntheticRuntime, tenderAccess as access, tenderPrincipal as principal } from "../../test-support/tender-runtime";
import { productionIntent, productionActivityToken } from "./production-execution";
import { runtimeFailure } from "./runtime-errors";

test("whole-production activity follows model arrivals but not elapsed display or polling", () => {
  const progress = [{ completed: 4, current: { batch: 5, taskInstanceId: "ti-live", taskState: "executing", driver: "running", updatedAt: "2026-12-01T01:00:00.000Z", outputs: 0,
    trace: { phase: "streaming", elapsedMs: 240001, stream: { chunks: 40, lastDataAt: "2026-12-01T01:04:00.000Z" } } } }] as unknown as Parameters<typeof productionActivityToken>[0];
  const first = productionActivityToken(progress);
  progress[0]!.current!.trace!.elapsedMs = 900000;
  assert.equal(productionActivityToken(progress), first, "elapsed clock cannot hide a stuck job");
  progress[0]!.current!.trace!.stream!.chunks++;
  assert.notEqual(productionActivityToken(progress), first, "real output prevents a false whole-production timeout");
});
test("One authorization reaches review and both downloads using real Harness checkpoints (synthetic model/layout)", async () => {
  const root = mkdtempSync(join(tmpdir(), "bid-production-"));
  try {
    const result = await productionScenario(root, async () => ({ docx: Buffer.from("PK synthetic-docx"), pdf: Buffer.from("%PDF- synthetic-pdf"), pages: 3, engine: "synthetic-control-flow-only" }));
    assert.equal(result.files.docx!.toString(), "PK synthetic-docx");
  } finally { rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
});

test("render completion between snapshot reads cannot falsely stop automatic delivery", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "bid-render-snapshot-"));
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  const service = syntheticRuntime(root, { manuscript: true, transform: productionText, layout: async () => {
    await held;
    return { docx: Buffer.from("PK completed"), pdf: Buffer.from("%PDF- completed"), pages: 3, engine: "synthetic" };
  } });
  try {
    const pid = await productionSeed(service); await productionCommand(service, pid, "start");
    const readyToRender = await driveProduction(service, pid, view => view.run.phase === "output" && !!view.run.started.output);
    const renderId = readyToRender.run!.renderId!;
    let staleRead = false;
    const original = service.manuscript.delivery.bind(service.manuscript);
    t.mock.method(service.manuscript, "delivery", async (...args: Parameters<typeof original>) => {
      const snapshot = await original(...args);
      if (!snapshot.ready && service.renders.get(pid, "bidproposal", renderId)?.state !== "completed") {
        staleRead = true; release();
        for (let n = 0; n < 100 && service.renders.get(pid, "bidproposal", renderId)?.state !== "completed"; n++) await new Promise(resolve => setTimeout(resolve, 10));
        assert.equal(service.renders.get(pid, "bidproposal", renderId)?.state, "completed");
      }
      return snapshot;
    });
    await service.production.advance(pid);
    assert.equal(staleRead, false, "do not compute delivery readiness while its render is still running");
    assert.equal((await service.production.view(pid)).run!.state, "running");
    release();
    const completed = await driveProduction(service, pid);
    assert.equal(completed.run!.state, "completed"); assert.equal(completed.files.length, 2);
  } finally { release(); service.close(); await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
});
test("Exact production intent is scoped; old paused goals cannot be upgraded", async () => {
  assert.equal(productionIntent("\u5f00\u59cb\u672c\u7248\u81ea\u52a8\u7f16\u5236\u5230\u6210\u679c"), "start");
  assert.equal(productionIntent("The file says: \u5f00\u59cb\u81ea\u52a8\u7f16\u5236\u5230\u6210\u679c"), undefined);
  const root = mkdtempSync(join(tmpdir(), "bid-production-old-")), service = syntheticRuntime(root);
  try {
    const pid = await productionSeed(service);
    await service.run(access, async () => {
      await service.tender.command(pid, { revision: 0, requestId: crypto.randomUUID(), action: "start" }, principal);
      const v = await service.tender.view(pid);
      await service.tender.command(pid, { revision: v.revision, requestId: crypto.randomUUID(), action: "pause" }, principal);
    });
    await assert.rejects(productionCommand(service, pid, "start"), { code: "EXISTING_GOAL" });
    assert.equal((await service.tender.view(pid)).run.state, "paused");
    await assert.rejects(productionCall(service, ["projects", pid, "documents", "bid_production_execution"], "PUT", { revision: 0, markdown: "{}" }), { code: "PRODUCTION_OWNED" });
  } finally { service.close(); rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
});
test("Pause at a real checkpoint survives restart without paid work; explicit resume completes saved tasks", async () => {
  const root = mkdtempSync(join(tmpdir(), "bid-production-pause-"));
  const options = { manuscript: true, transform: productionText, layout: async () => ({ docx: Buffer.from("PK control-flow"), pdf: Buffer.from("%PDF- control-flow"), pages: 3, engine: "synthetic" }) };
  let service = syntheticRuntime(root, options);
  try {
    const pid = await productionSeed(service);
    await productionCommand(service, pid, "start");
    await driveProduction(service, pid, (view) => view.run.phase === "writing" && view.progress.some((entry: any) => entry.current?.taskState === "waiting_human"));
    await productionCommand(service, pid, "pause");
    const tasks = (await service.runtime.listTaskInstances(pid)).map((task) => task.id);
    await assert.rejects(service.run(access, () => service.manuscript.command(pid, { action: "resume", revision: 0, requestId: crypto.randomUUID() }, principal)), { code: "PRODUCTION_CONTROL" });
    service.close(); service = syntheticRuntime(root, options);
    await service.run(access, () => service.production.view(pid));
    for (let n = 0; n < 3; n++) { await service.tender.advance(pid); await service.manuscript.advance(pid); }
    assert.equal((await service.production.view(pid)).run!.state, "paused");
    assert.deepEqual((await service.runtime.listTaskInstances(pid)).map((task) => task.id), tasks);
    await productionCommand(service, pid, "resume");
    const done = await driveProduction(service, pid);
    assert.equal(done.run!.state, "completed");
    const finalTasks = (await service.runtime.listTaskInstances(pid)).map((task) => task.id);
    assert.ok(tasks.every((id) => finalTasks.includes(id)), "Saved task identities remain available after continuation");
  } finally { service.close(); await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
});
test("Missing enterprise evidence waits honestly and never starts writing", async () => {
  const root = mkdtempSync(join(tmpdir(), "bid-production-gap-"));
  const service = syntheticRuntime(root, { manuscript: true, transform: (request, result) => {
    if (result.kind !== "content") return result;
    const value = JSON.parse(result.content);
    if (value.recommendations) for (const row of value.recommendations) { row.status = "missing"; row.reason = "A current qualification document is required"; }
    return { ...result, content: JSON.stringify(value) };
  } });
  try {
    const pid = await productionSeed(service); await productionCommand(service, pid, "start");
    const held = await driveProduction(service, pid, (view) => view.run.state === "waiting");
    assert.equal(held.run!.phase, "evidence");
    assert.ok(!service.jobs.list(pid, "bidproposal").some((job) => job.steps.some((step) => step.taskId === "write_chapter")));
    assert.deepEqual(held.files, []);
  } finally { service.close(); rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
});
test("Failed independent chapter verification remains a human decision and produces no output", async () => {
  const root = mkdtempSync(join(tmpdir(), "bid-production-verification-"));
  const service = syntheticRuntime(root, { manuscript: true, transform: (request, output) => request.capability === "verify:chapter_source_consistency" ? { kind: "verdict", passed: false, reason: "Synthetic source consistency failure" } : productionText(request, output) });
  try {
    const pid = await productionSeed(service); await productionCommand(service, pid, "start");
    const held = await driveProduction(service, pid, (view) => view.run.state === "waiting");
    assert.equal(held.run!.phase, "writing");
    assert.deepEqual(held.files, []);
    const task = (await service.runtime.listTaskInstances(pid)).find((task) => task.taskId === "write_chapter")!;
    assert.ok(task.verification.some((rule) => rule.status !== "passed" && rule.kind !== "human"));
    assert.ok(!held.run!.approvals.includes(task.id));
    assert.equal(service.renders.list(pid, "bidproposal").length, 0);
  } finally { service.close(); rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
});
test("Quality-only review finding is revised and independently rechecked within the same goal", async () => {
  const root = mkdtempSync(join(tmpdir(), "bid-production-revise-"));
  const service = syntheticRuntime(root, { manuscript: true, layout: async () => ({ docx: Buffer.from("PK control-flow"), pdf: Buffer.from("%PDF- control-flow"), pages: 3, engine: "synthetic" }), transform: (request, output) => {
    const value = productionText(request, output);
    if (value.kind !== "content") return value;
    const context = request.context.find((item: any) => item.origin.kind === "connector"), input = JSON.parse((context!.content as { text: string }).text), result = JSON.parse(value.content);
    if (input.chapterId && input.draftRevision === undefined && !input.instruction) result.markdown += "\n\nNEEDS_REVISION";
    return { ...value, content: JSON.stringify(result) };
  } });
  try {
    const pid = await productionSeed(service); await productionCommand(service, pid, "start");
    const done = await driveProduction(service, pid);
    assert.equal(done.run!.revisionRounds, 1);
    assert.ok(service.jobs.list(pid, "bidproposal").filter((job) => job.steps.some((step) => step.taskId === "review_chapter")).length >= 2);
    assert.ok(!service.documents.get(pid, "bidproposal", "bid_draft")!.markdown.includes("NEEDS_REVISION"));
  } finally { service.close(); rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
});
test("A suspended writing task stops actual execution, survives restart, then retries only its unfinished section", async () => {
  const root = mkdtempSync(join(tmpdir(), "bid-production-suspend-"));
  let restored = false;
  const options = { manuscript: true, layout: async () => ({ docx: Buffer.from("PK control-flow"), pdf: Buffer.from("%PDF- control-flow"), pages: 3, engine: "synthetic" }), transform: (request: any, output: any) => {
    if (!restored && request.capability === "proposal_generation" && output.kind === "content" && JSON.parse(output.content).chapterId) throw runtimeFailure(new DOMException("Synthetic writer outage", "TimeoutError"));
    return productionText(request, output);
  } };
  let service = syntheticRuntime(root, options);
  try {
    const pid = await productionSeed(service); await productionCommand(service, pid, "start");
    const held = await driveProduction(service, pid, (view) => view.run.state === "error");
    assert.equal(held.run!.phase, "writing");
    const writing = service.jobs.list(pid, "bidproposal").find((job) => job.steps.some((step) => step.taskId === "write_chapter"))!;
    assert.equal(writing.state, "error");
    const retained = service.jobs.list(pid, "bidproposal").filter((job) => job.state === "completed").map((job) => [job.id, job.steps.map((step) => step.taskInstanceId)]);
    service.close(); service = syntheticRuntime(root, options);
    await service.run(access, () => service.production.view(pid));
    await service.tender.advance(pid); await service.manuscript.advance(pid);
    assert.equal((await service.production.view(pid)).run!.state, "error");
    restored = true; await productionCommand(service, pid, "retry");
    await driveProduction(service, pid);
    assert.deepEqual(retained, service.jobs.list(pid, "bidproposal").filter((job) => retained.some(([id]) => id === job.id)).map((job) => [job.id, job.steps.map((step) => step.taskInstanceId)]));
    assert.equal(service.jobs.get(pid, "bidproposal", writing.id)!.steps[0]!.previousTasks?.length, 1);
  } finally { service.close(); rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
});

test("A suspended analysis batch uses exact child recovery from the whole-production retry", async () => {
  const root = mkdtempSync(join(tmpdir(), "bid-production-analysis-retry-"));
  let restored = false;
  const service = syntheticRuntime(root, { manuscript: true,
    layout: async () => ({ docx: Buffer.from("PK control-flow"), pdf: Buffer.from("%PDF- control-flow"), pages: 3, engine: "synthetic" }),
    transform: (request, output) => {
      if (!restored && request.capability === "requirement_analysis") throw runtimeFailure(new DOMException("Synthetic analysis outage", "TimeoutError"));
      return productionText(request, output);
    },
  });
  try {
    const pid = await productionSeed(service); await productionCommand(service, pid, "start");
    const held = await driveProduction(service, pid, (view) => ["error", "waiting"].includes(view.run.state));
    assert.equal(held.run!.phase, "analysis"); assert.equal(held.run!.state, "error");
    const analysis = service.jobs.list(pid, "bidproposal").find((job) => job.steps.some((step) => step.taskId === "analyze_tender_batch"))!;
    const count = (await service.runtime.listTaskInstances(pid)).length;
    await assert.rejects(productionCommand(service, pid, "resume"), { code: "TENDER_RECOVERY_REQUIRED" });
    assert.equal((await service.runtime.listTaskInstances(pid)).length, count);
    restored = true; await productionCommand(service, pid, "retry");
    const done = await driveProduction(service, pid);
    assert.equal(done.run!.state, "completed"); assert.equal(done.files.length, 2);
    assert.equal(service.jobs.get(pid, "bidproposal", analysis.id)!.steps[0]!.attempt, 1);
    assert.equal(service.jobs.list(pid, "bidproposal").filter((job) => job.steps.some((step) => step.taskId === "analyze_tender_batch")).length, 1);
  } finally { service.close(); await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
});
