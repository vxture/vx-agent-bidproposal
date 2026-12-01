import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { syntheticRuntime, tenderAccess as access, tenderPrincipal as principal } from "../../test-support/tender-runtime";
import { firstVersion, EMPTY_PROPOSAL } from "@bidproposal/shared/proposal-configuration";
import { AtlasTurnResolver } from "../capability/turn";
import { ATLAS_STREAM_IDLE_MS } from "../chat/atlas-stream";
import { atlasFixtureSse } from "../../test-support/atlas-sse";
import { resetS2STokenCache } from "../lib/s2s-token";
import { executionGateway } from "./execution-gateway";
import { authorizeExecution } from "./identity";
import { toAuthUser } from "../auth/lib/claims";
import { taskFailureKey } from "./execution-failure";
import { taskTraceKey, taskStopKey } from "./execution-trace";
import { dispatch } from "./dispatch";
import type { BidRuntime } from "./service";

// Real Harness, queue, encrypted storage, batch parser and HTTP adapters.
// The upstream and identity are local synthetic ports, never live credentials.
for (const mode of ["suspended", "timeout", "ambiguous"]) test(`four completed batches survive a fifth-batch HTTP outage; ${mode} recovery completes the original job`, async (t) => {
  if (mode === "ambiguous") {
    const realTimeout = globalThis.setTimeout;
    t.mock.method(globalThis, "setTimeout", (callback: (...args: any[]) => void, ms?: number, ...args: any[]) => realTimeout(callback, ms === ATLAS_STREAM_IDLE_MS ? 1000 : ms, ...args));
  }
  const root = mkdtempSync(join(tmpdir(), "bid-http-recovery-"));
  const keys = ["OIDC_ISSUER", "OIDC_CLIENT_ID", "OIDC_CLIENT_SECRET"];
  const saved = new Map(keys.map((key) => [key, process.env[key]]));
  let restored = false, failures = 0, service: BidRuntime | undefined;
  let releaseFifth!: () => void;
  const fifthGate = new Promise<void>(resolve => { releaseFifth = resolve; });
  const extracted = new Map<string, number>(), httpErrors: unknown[] = [];
  const extractionContexts = new Map<string, string>();
  const server = createServer(async (req, res) => {
    try {
      const chunks = []; for await (const chunk of req) chunks.push(Buffer.from(chunk));
      res.setHeader("content-type", "application/json");
      if (req.url === "/oidc/token") {
        const claims = Buffer.from(JSON.stringify({ aud: "atlas", tenant_id: "7f1d1a1e-0000-4000-8000-00000000abcd", workspace_id: principal.workspaceId })).toString("base64url");
        res.end(JSON.stringify({ access_token: `test.${claims}.signature`, expires_in: 300 })); return;
      }
      assert.equal(req.url, "/v1/chat");
      const body = JSON.parse(Buffer.concat(chunks).toString());
      assert.match(body.taskId, /^(?:task|ti)_/);
      assert.equal(body.endpointCode, "chat/default");
      assert.equal(body.stream, true); assert.equal(body.timeoutMs, undefined);
      const line = body.messages[0].content.split("\n").find((line: string) => line.startsWith('{"kind":"text","text":'));
      assert.ok(line, "the actual wire contains the pinned source context");
      const input = JSON.parse(JSON.parse(line).text);
      const verification = body.tools?.some((tool: { name: string }) => tool.name === "report_verdict");
      if (!verification && input.runId && input.segments) {
        assert.ok(Buffer.byteLength(JSON.stringify(input), "utf8") <= 24000, "the actual extraction context stays within one batch budget");
        assert.equal(body.messages[0].content.split("\n").filter((part: string) => part.startsWith('{"kind":"text","text":')).length, 1,
          "do not append the complete source manifest or unrelated project documents");
        extractionContexts.set(input.batchId, JSON.stringify(input));
      }
      if (!verification && input.runId && input.segments && input.batchId === "batch-5" && !restored) {
        failures++; await fifthGate; // Keep the in-flight retry guard deterministic.
        if (mode === "ambiguous") return; // Upstream outcome unknown; no response headers.
        res.statusCode = 503;
        res.end(JSON.stringify({ code: "PROVIDER_UNAVAILABLE", message: "Synthetic upstream outage", retryable: true, requestId: randomUUID() })); return;
      }
      let message, result;
      if (verification) message = { role: "assistant", content: "", toolCalls: [{ id: randomUUID(), name: "report_verdict", arguments: { passed: true, reason: "Synthetic independent review" } }] };
      else {
        if (input.runId && input.segments) {
          extracted.set(input.batchId, (extracted.get(input.batchId) || 0) + 1);
          const segment = input.segments.find((item: { text?: string }) => item.text?.trim());
          result = { runId: input.runId, readingId: input.readingId, sourceHash: input.sourceHash, batchId: input.batchId,
            processedSegmentIds: input.segments.map((item: { id: string }) => item.id),
            requirements: segment ? [{ segmentId: segment.id, category: "technical", text: segment.text.slice(0, 60), quote: segment.text.slice(0, 60) }] : [], issues: [] };
        } else if (input.candidates) result = { reviewId: input.reviewId, analysisRunId: input.analysisRunId, readingId: input.readingId, sourceHash: input.sourceHash, batchId: input.batchId,
          reviews: input.candidates.map((item: { id: string }) => ({ id: item.id, support: "supported", scope: "shared", reason: "Explicit pinned source", conflicts: [] })) };
        else result = { requestId: input.requestId, digest: input.digest, batchId: input.batchId, processedIds: input.items.map((item: { id: string }) => item.id), relations: [] };
        message = { role: "assistant", content: JSON.stringify(result) };
      }
      res.setHeader("content-type", "text/event-stream");
      res.end(atlasFixtureSse({ modelCode: "synthetic-model", message, finishReason: verification ? "tool_calls" : "stop", usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 } }));
    } catch (error) { httpErrors.push(error instanceof Error ? error.stack : error); res.statusCode = 500; res.end(JSON.stringify({ code: "FIXTURE_FAILED", message: "Synthetic fixture failure", retryable: false })); }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  Object.assign(process.env, { OIDC_ISSUER: base, OIDC_CLIENT_ID: "bidproposal", OIDC_CLIENT_SECRET: "synthetic-only" });
  resetS2STokenCache();
  const resolver = new AtlasTurnResolver({ baseUrl: base });
  service = syntheticRuntime(root, { reader: async (bytes, _format, start, unit) => {
    const text = bytes.toString("utf8");
    start({ engine: { name: "synthetic-reader-v1" }, total: 89 });
    for (let index = 0; index < 89; index++) unit({ index, text: text.slice(index * 2800, (index + 1) * 2800), markdown: text.slice(index * 2800, (index + 1) * 2800), location: { page: index + 1 }, tables: [], images: [], flags: [] });
  }, gateway: executionGateway({
    principal: (request) => {
      const saved = service!.documents.get(request.workspace, "bidproposal", "runtime_auth_task_" + request.taskId);
      return saved ? JSON.parse(saved.markdown) : undefined;
    },
    diagnostic: (request, value) => {
      const key = taskFailureKey(request.taskId), prior = service!.documents.get(request.workspace, "bidproposal", key);
      service!.documents.put(request.workspace, "bidproposal", key, JSON.stringify(value || { cleared: true }), prior?.revision || 0);
    },
    trace: (request, value) => {
      const key = taskTraceKey(request.taskId), prior = service!.documents.get(request.workspace, "bidproposal", key);
      service!.documents.put(request.workspace, "bidproposal", key, JSON.stringify(value), prior?.revision || 0);
    },
  }, {
    authorize: (pinned) => authorizeExecution(pinned, {
      session: async (_cfg, id) => {
        assert.equal(id, principal.sessionId);
        return { user: toAuthUser({ sub: principal.sub, active_org: principal.orgId, active_workspace: principal.workspaceId, account_status: "active" }), accessToken: "synthetic-user-token", idToken: "synthetic-id-token" };
      },
      coverage: async (caller) => { assert.equal(caller.workspaceId, principal.workspaceId); return access.entitlement; },
    }),
    resolver: () => resolver,
  }) });
  const runtime = service;
  const call = (path: string[], method = "GET", body?: unknown) => runtime.run(access, () => dispatch(runtime, access, path, new Request(base + "/api/workbench/" + path.join("/"), { method, ...(body ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) })));
  try {
    const text = "Monitoring must run for 24 hours. ".repeat(8000).slice(0, 249200);
    const created = await (await call(["projects"], "POST", { requestId: randomUUID(), project: { ...EMPTY_PROPOSAL, name: "Twelve batch HTTP recovery", ownerId: principal.sub }, version: firstVersion(principal.sub), inputs: { selections: [], files: [{ name: "Tender.md", role: "tender", base64: Buffer.from(text).toString("base64") }] } })).json();
    const pid = created.selectedId;
    const view = () => runtime.run(access, () => runtime.tender.view(pid));
    let state: any = await view();
    const command = async (action: string) => call(["projects", pid, "tender-execution"], "POST", { requestId: randomUUID(), revision: (await view()).revision, action });
    const drive = async (until: (state: any) => boolean) => {
      for (let i = 0; i < 900; i++) {
        await runtime.tender.advance(pid);
        for (const job of runtime.jobs.list(pid, "bidproposal")) await runtime.jobs.tick(pid, "bidproposal", job.id);
        await new Promise((resolve) => setTimeout(resolve, 15));
        assert.deepEqual(httpErrors, [], "the local upstream fixture must remain valid");
        state = await view(); if (until(state)) return;
        if (state.run.state === "waiting" && state.run.issues.some((issue: any) => issue.state === "open" && issue.code !== "TASK_SUSPENDED"))
          assert.fail("unexpected workflow request: " + JSON.stringify(state.run.issues));
      }
      assert.fail("execution did not settle: " + JSON.stringify(state.progress) + " " + JSON.stringify(state.run.issues) + " " + JSON.stringify(httpErrors));
    };
    assert.equal((await command("start")).status, 200);
    await drive((value) => value.progress.files[0]?.analysis?.completed === 4 && value.progress.files[0]?.analysis?.current?.driver === "running" && failures > 0);
    const busyJob = runtime.jobs.list(pid, "bidproposal")[0]!;
    const busyRetry = await runtime.run(access, () => runtime.tender.transport(pid, principal)("POST", "/jobs/" + busyJob.id + "/control", { action: "retry" }));
    assert.equal(busyRetry.status, 409, "retry must not interrupt or duplicate an in-flight provider call");
    releaseFifth();
    await drive((value) => value.progress.files[0]?.analysis?.current?.taskState === (mode === "ambiguous" ? "failed" : "suspended") &&
      (mode !== "ambiguous" || value.progress.files[0]?.analysis?.state === "error"));
    const original = runtime.jobs.list(pid, "bidproposal")[0]!;
    assert.equal(original.steps.length, 12); assert.equal(original.steps.filter((step) => step.state === "done").length, 4);
    assert.equal(failures, mode === "ambiguous" ? 1 : 3, "unknown remote outcome never silently resubmits; declared 503 still retries");
    const failure = state.progress.files[0].analysis.current.failure;
    assert.equal(failure.code, mode === "ambiguous" ? "CALL_TIMEOUT" : "PROVIDER_UNAVAILABLE");
    assert.equal(failure.status, mode === "ambiguous" ? undefined : 503);
    const trace = state.progress.files[0].analysis.current.trace;
    assert.equal(trace.phase, "failed"); assert.deepEqual(trace.events.map((event: { phase: string }) => event.phase),
      mode === "ambiguous" ? ["authorizing", "calling", "exchanging", "requesting", "failed"] : ["authorizing", "calling", "exchanging", "requesting", "receiving", "failed"]);
    assert.ok(trace.requestId); assert.equal(trace.httpStatus, mode === "ambiguous" ? undefined : 503);
    assert.equal(trace.capability, "requirement_analysis"); assert.equal(trace.endpointCode, "chat/default");
    assert.ok(trace.requestBytes > 0);
    assert.ok(trace.elapsedMs >= 0);
    await assert.rejects(call(["projects", pid, "documents", taskTraceKey(original.steps[4]!.taskInstanceId!)]), /unavailable/);
    assert.match(failure.message, mode === "ambiguous" ? /\u505c\u6b62\u81ea\u52a8\u91cd\u53d1/ : /\u670d\u52a1\u4e0d\u53ef\u7528/);
    const diagnosticKey = taskFailureKey(original.steps[4]!.taskInstanceId!);
    assert.equal(JSON.parse(runtime.documents.get(pid, "bidproposal", diagnosticKey)!.markdown).code, failure.code);
    await assert.rejects(call(["projects", pid, "documents", diagnosticKey]), /unavailable/);
    const exported = await (await call(["host", "projects", pid, "export"])).text();
    assert.doesNotMatch(exported, /runtime_auth_execution_failure|runtime_auth_execution_trace|synthetic-user-token/);
    assert.deepEqual([...extracted], [["batch-1", 1], ["batch-2", 1], ["batch-3", 1], ["batch-4", 1]]);
    const firstTasks = original.steps.slice(0, 4).map((step) => step.taskInstanceId);
    const firstOutputs = original.steps.slice(0, 4).map((step) => runtime.documents.get(pid, "bidproposal", step.resultDocument!)!.markdown);
    let issue;
    if (mode === "ambiguous") {
      await runtime.tender.advance(pid); state = await view();
      issue = state.run.issues.find((issue: any) => issue.type === "failure" && issue.state === "open");
      assert.equal(failures, 1);
      assert.equal(runtime.jobs.get(pid, "bidproposal", original.id)!.state, "error");
      restored = true;
    } else if (mode === "suspended") {
      assert.equal((await command("pause")).status, 200);
      restored = true;
      await assert.rejects(command("resume"), { code: "TENDER_RECOVERY_REQUIRED" });
      state = await view();
      assert.equal(state.run.state, "paused");
      issue = state.run.issues.find((issue: any) => issue.code === "TASK_SUSPENDED" && issue.state === "open");
    } else {
      await runtime.tender.advance(pid);
      const savedRun = runtime.documents.get(pid, "bidproposal", "bid_tender_execution")!, run = JSON.parse(savedRun.markdown);
      assert.ok(run.batchWatch);
      run.batchWatch.unchangedSince = new Date(Date.now() - 610000).toISOString();
      run.batchWatch.deadlineAt = new Date(Date.now() - 10000).toISOString();
      runtime.documents.put(pid, "bidproposal", "bid_tender_execution", JSON.stringify(run), savedRun.revision);
      await runtime.tender.advance(pid); state = await view();
      issue = state.run.issues.find((issue: any) => issue.type === "timeout" && issue.state === "open");
      assert.equal(state.run.state, "paused"); assert.equal(runtime.jobs.get(pid, "bidproposal", original.id)!.state, "error", "stop the task, not the job: public retry accepts error only");
      assert.equal(failures, 3, "timeout and reads do not call the model again");
      restored = true;
    }
    assert.ok(issue, "resume must expose a real recovery action instead of leaving a suspended task running");
    const denied = await runtime.run(access, () => runtime.tender.transport(pid, { ...principal, sub: "another-member" })("POST", "/jobs/" + original.id + "/control", { action: "retry" }));
    assert.equal(denied.status, 403, "recovery never rebinds a different member");
    const unrelated = await runtime.run(access, () => runtime.tender.transport(pid, principal, ["write_chapter"])("POST", "/jobs/" + original.id + "/control", { action: "retry" }));
    assert.equal(unrelated.status, 403, "another goal cannot cancel/retry this batch");
    assert.deepEqual(runtime.jobs.get(pid, "bidproposal", original.id)!.steps.slice(0, 4).map((step) => step.taskInstanceId), firstTasks);
    const decision = { requestId: randomUUID(), revision: state.revision, issueId: issue.id, choice: "retry-job", note: "Explicitly retry the unfinished batch after upstream recovery" };
    const retried = await call(["projects", pid, "tender-execution", "decision"], "POST", decision);
    assert.equal(retried.status, 200, JSON.stringify(await retried.json()));
    const stopKey = taskStopKey(original.steps[4]!.taskInstanceId!);
    const stop = runtime.documents.get(pid, "bidproposal", stopKey);
    if (mode === "ambiguous") assert.equal(stop, undefined, "the task already failed once; explicit recovery need not cancel it");
    else assert.equal(JSON.parse(stop!.markdown).reason, mode === "timeout" ? "inactivity_timeout" : "explicit_retry");
    await assert.rejects(call(["projects", pid, "documents", stopKey]), /unavailable/);
    await call(["projects", pid, "tender-execution", "decision"], "POST", decision);
    await drive((value) => value.run.state === "completed");
    assert.equal(state.progress.files[0].analysis.completed, 12, "source verification must not replace the saved extraction count");
    assert.equal(state.progress.files[0].analysis.total, 12);
    const final = runtime.jobs.get(pid, "bidproposal", original.id)!;
    assert.equal(final.state, "completed"); assert.equal(final.steps.filter((step) => step.state === "done").length, 12);
    assert.deepEqual(final.steps.slice(0, 4).map((step) => step.taskInstanceId), firstTasks);
    assert.deepEqual(final.steps.slice(0, 4).map((step) => runtime.documents.get(pid, "bidproposal", step.resultDocument!)!.markdown), firstOutputs);
    assert.ok([...extracted.values()].every((count) => count === 1)); assert.equal(extracted.size, 12);
    assert.equal(extractionContexts.size, 12);
    for (const step of final.steps) assert.deepEqual(JSON.parse(extractionContexts.get(step.id)!), JSON.parse(step.context!.markdown),
      "every actual extraction request uses exactly its own saved batch snapshot");
    assert.equal(final.steps[4]!.attempt, 1); assert.equal(final.steps[4]!.previousTasks?.length, 1);
    assert.equal(runtime.jobs.list(pid, "bidproposal").filter((job) => job.steps.some((step) => step.taskId === "analyze_tender_batch")).length, 1);
    const active = state.requirements.filter((item: any) => !item.structure || item.structure.state === "active");
    assert.ok(active.length > 0); assert.ok(active.every((item: any) => item.confirmed), JSON.stringify({ problems: state.sourceProblems, summary: state.run.summary }));
    assert.equal(state.run.summary.confirmed, state.run.summary.total); assert.equal(state.run.summary.pending, 0);
    assert.deepEqual(state.sourceProblems, []);
    assert.deepEqual(httpErrors, []);
  } finally {
    releaseFifth();
    runtime.close(); server.closeAllConnections(); await new Promise<void>((resolve) => server.close(() => resolve()));
    for (const key of keys) { const value = saved.get(key); if (value === undefined) delete process.env[key]; else process.env[key] = value; }
    resetS2STokenCache(); rmSync(root, { recursive: true, force: true });
  }
});
