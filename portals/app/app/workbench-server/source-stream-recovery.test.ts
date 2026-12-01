import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { syntheticRuntime, tenderAccess as access, tenderPrincipal as principal } from "../../test-support/tender-runtime";
import { firstVersion, EMPTY_PROPOSAL } from "@bidproposal/shared/proposal-configuration";
import { atlasFixtureSse } from "../../test-support/atlas-sse";
import { AtlasTurnResolver } from "../capability/turn";
import { resetS2STokenCache } from "../lib/s2s-token";
import { toAuthUser } from "../auth/lib/claims";
import { executionGateway } from "./execution-gateway";
import { authorizeExecution } from "./identity";
import { taskFailureKey } from "./execution-failure";
import { taskTraceKey } from "./execution-trace";
import { dispatch } from "./dispatch";
import type { BidRuntime } from "./service";

test("server-owned source verification survives leaving the page; explicit socket-loss recovery preserves completed work", async t => {
  // Accelerate the actual server scheduler, never drive it from browser reads.
  const nativeTimeout = globalThis.setTimeout;
  t.mock.method(globalThis, "setTimeout", (callback: (...args: any[]) => void, ms?: number, ...args: any[]) => nativeTimeout(callback, ms === 1800 || ms === 1000 ? 25 : ms, ...args));
  const root = mkdtempSync(join(tmpdir(), "bid-source-stream-"));
  const keys = ["OIDC_ISSUER", "OIDC_CLIENT_ID", "OIDC_CLIENT_SECRET"];
  const saved = new Map(keys.map(key => [key, process.env[key]]));
  const extracted = new Map<string, number>(), reviewed = new Map<string, number>(), errors: unknown[] = [];
  let restored = false, lost = 0, service: BidRuntime;
  let enter!: () => void, release!: () => void;
  const entered = new Promise<void>(resolve => { enter = resolve; });
  const gate = new Promise<void>(resolve => { release = resolve; });
  const server = createServer(async (req, res) => {
    try {
      const chunks: Buffer[] = []; for await (const chunk of req) chunks.push(Buffer.from(chunk));
      res.setHeader("content-type", "application/json");
      if (req.url === "/oidc/token") {
        const claims = Buffer.from(JSON.stringify({ tenant_id: "7f1d1a1e-0000-4000-8000-00000000abcd", workspace_id: principal.workspaceId })).toString("base64url");
        res.end(JSON.stringify({ access_token: `test.${claims}.signature`, expires_in: 300 })); return;
      }
      assert.equal(req.url, "/v1/chat");
      const body = JSON.parse(Buffer.concat(chunks).toString());
      assert.equal(body.stream, true); assert.equal(body.timeoutMs, undefined);
      const fact = body.messages[0].content.split("\n").find((line: string) => line.startsWith('{"kind":"text","text":'));
      assert.ok(fact); const input = JSON.parse(JSON.parse(fact).text);
      const verifier = body.tools?.some((tool: { name: string }) => tool.name === "report_verdict");
      res.setHeader("content-type", "text/event-stream");
      if (!verifier && input.candidates && input.batchId === "review-5" && !restored) {
        lost++; res.flushHeaders();
        res.write('data: {"type":"reasoning","delta":"private unfinished reasoning"}\n\n');
        res.write('data: {"type":"text","delta":"unfinished JSON"}\n\n');
        enter(); await gate; res.destroy(); return;
      }
      let message;
      if (verifier) message = { role: "assistant", content: "", toolCalls: [{ id: randomUUID(), name: "report_verdict", arguments: { passed: true, reason: "Synthetic independent review" } }] };
      else {
        let result;
        if (input.runId && input.segments) {
          extracted.set(input.batchId, (extracted.get(input.batchId) || 0) + 1);
          const segment = input.segments.find((item: { text?: string }) => item.text?.trim());
          result = { runId: input.runId, readingId: input.readingId, sourceHash: input.sourceHash, batchId: input.batchId,
            processedSegmentIds: input.segments.map((item: { id: string }) => item.id),
            requirements: Array.from({ length: 20 }, (_, i) => ({ segmentId: segment.id, category: "technical",
              text: `Monitoring condition ${input.batchId}.${i}`, quote: segment.text.slice(0, 60) })), issues: [] };
        } else if (input.candidates) {
          reviewed.set(input.batchId, (reviewed.get(input.batchId) || 0) + 1);
          result = { reviewId: input.reviewId, analysisRunId: input.analysisRunId, readingId: input.readingId, sourceHash: input.sourceHash, batchId: input.batchId,
            reviews: input.candidates.map((item: { id: string }) => ({ id: item.id, support: "supported", scope: "shared", reason: "Explicit pinned source", conflicts: [] })) };
        } else result = { requestId: input.requestId, digest: input.digest, batchId: input.batchId, processedIds: input.items.map((item: { id: string }) => item.id), relations: [] };
        message = { role: "assistant", content: JSON.stringify(result) };
      }
      res.end(atlasFixtureSse({ modelCode: "synthetic-model", message, finishReason: verifier ? "tool_calls" : "stop", usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 } }));
    } catch (error) { errors.push(error); res.statusCode = 500; res.end(); }
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  Object.assign(process.env, { OIDC_ISSUER: base, OIDC_CLIENT_ID: "bidproposal", OIDC_CLIENT_SECRET: "synthetic-only" });
  resetS2STokenCache();
  const resolver = new AtlasTurnResolver({ baseUrl: base });
  service = syntheticRuntime(root, { reader: async (bytes, _format, start, unit) => {
    const text = bytes.toString("utf8"); start({ engine: { name: "synthetic-reader-v1" }, total: 89 });
    for (let i = 0; i < 89; i++) unit({ index: i, text: text.slice(i * 2800, (i + 1) * 2800), markdown: text.slice(i * 2800, (i + 1) * 2800), location: { page: i + 1 }, tables: [], images: [], flags: [] });
  }, gateway: executionGateway({
    principal: request => {
      const saved = service.documents.get(request.workspace, "bidproposal", "runtime_auth_task_" + request.taskId);
      return saved ? JSON.parse(saved.markdown) : undefined;
    },
    diagnostic: (request, value) => {
      const key = taskFailureKey(request.taskId), old = service.documents.get(request.workspace, "bidproposal", key);
      service.documents.put(request.workspace, "bidproposal", key, JSON.stringify(value || { cleared: true }), old?.revision || 0);
    },
    trace: (request, value) => {
      const key = taskTraceKey(request.taskId), old = service.documents.get(request.workspace, "bidproposal", key);
      service.documents.put(request.workspace, "bidproposal", key, JSON.stringify(value), old?.revision || 0);
    },
  }, {
    authorize: pinned => authorizeExecution(pinned, {
      session: async () => ({ user: toAuthUser({ sub: principal.sub, active_org: principal.orgId, active_workspace: principal.workspaceId, account_status: "active" }), accessToken: "synthetic-user-token", idToken: "synthetic-id-token" }),
      coverage: async () => access.entitlement,
    }), resolver: () => resolver,
  }) });
  const call = (path: string[], method = "GET", body?: unknown, signal?: AbortSignal) => service.run(access, () => dispatch(service, access, path,
    new Request(base + "/api/workbench/" + path.join("/"), { method, signal, ...(body ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) })));
  const wait = async (check: () => boolean) => {
    const deadline = Date.now() + 90000;
    while (!check()) { assert.deepEqual(errors, []); assert.ok(Date.now() < deadline, "the actual background scheduler must settle without page polling"); await new Promise(resolve => setTimeout(resolve, 25)); }
  };
  try {
    const created = await (await call(["projects"], "POST", { requestId: randomUUID(), project: { ...EMPTY_PROPOSAL, name: "Source stream recovery", ownerId: principal.sub }, version: firstVersion(principal.sub), inputs: { selections: [], files: [{ name: "Tender.md", role: "tender", base64: Buffer.from("Monitoring must run for 24 hours. ".repeat(8000).slice(0, 249200)).toString("base64") }] } })).json();
    const pid = created.selectedId;
    const browser = new AbortController();
    assert.equal((await call(["projects", pid, "tender-execution"], "POST", { requestId: randomUUID(), revision: 0, action: "start" }, browser.signal)).status, 200);
    browser.abort(); // Leaving/unmounting an execution page is not a stop command.
    await Promise.race([entered, wait(() => lost > 0)]);
    const extraction = service.jobs.list(pid, "bidproposal").find(job => job.steps[0]?.taskId === "analyze_tender_batch")!;
    const review = service.jobs.list(pid, "bidproposal").find(job => job.steps[0]?.taskId === "verify_tender_sources")!;
    assert.equal(extraction.steps.length, 12); assert.equal(extraction.state, "completed");
    assert.equal(review.steps.filter(step => step.state === "done").length, 4);
    await wait(() => {
      const saved = service.documents.get(pid, "bidproposal", taskTraceKey(review.steps[4]!.taskInstanceId!));
      return !!saved && JSON.parse(saved.markdown).stream?.reasoningChars > 0;
    }); // Destroy only after real client receipt, not merely res.write buffering.
    const fingerprint = (id: string) => service.jobs.get(pid, "bidproposal", id)!.steps.filter(step => step.state === "done").map(step => [step.taskInstanceId, step.resultDocument, service.documents.get(pid, "bidproposal", step.resultDocument!)!.markdown]);
    const extractionBefore = fingerprint(extraction.id), reviewBefore = fingerprint(review.id);
    const home = await (await call(["host", "projects", pid, "proposal-overview"])).json();
    assert.equal(home.summaries[0].activity, "running", "home reads expose a running task without becoming its driver");
    release();
    await wait(() => service.jobs.get(pid, "bidproposal", review.id)?.state === "error" && JSON.parse(service.documents.get(pid, "bidproposal", "bid_tender_execution")!.markdown).state === "waiting");
    const state = await (await call(["projects", pid, "tender-execution"])).json();
    const current = state.progress.files[0].verification.current;
    assert.equal(current.failure.code, "CALL_CONNECTION_LOST"); assert.ok(current.failure.requestId);
    assert.equal(current.trace.httpStatus, 200); assert.ok(current.trace.stream.textChars > 0);
    assert.equal(current.taskState, "failed"); assert.equal(lost, 1);
    assert.deepEqual(fingerprint(extraction.id), extractionBefore); assert.deepEqual(fingerprint(review.id), reviewBefore);
    assert.ok(!service.documents.get(pid, "bidproposal", review.steps[4]!.resultDocument || "unfinished"), "partial output is never a saved result");
    const beforeHistory = await service.runtime.listTaskInstances(pid);
    const history = await (await call(["host", "projects", pid, "tasks"])).json();
    assert.match(history.items.find((task: { id: string }) => task.id === current.taskInstanceId).error, /\u8fde\u63a5\u4e2d\u65ad/);
    assert.doesNotMatch(JSON.stringify(history), /unfinished JSON|private unfinished reasoning/);
    assert.deepEqual(await service.runtime.listTaskInstances(pid), beforeHistory, "localized API presentation never rewrites history");
    restored = true;
    const issue = state.run.issues.find((item: { state: string; jobId: string }) => item.state === "open" && item.jobId === review.id);
    assert.ok(issue);
    assert.equal((await call(["projects", pid, "tender-execution", "decision"], "POST", { requestId: randomUUID(), revision: state.revision, issueId: issue.id, choice: "retry-job", note: "Explicitly retry the unfinished source-verification batch" })).status, 200);
    await wait(() => JSON.parse(service.documents.get(pid, "bidproposal", "bid_tender_execution")!.markdown).state === "completed");
    const final = service.jobs.get(pid, "bidproposal", review.id)!;
    assert.equal(final.state, "completed"); assert.equal(final.steps[4]!.previousTasks?.length, 1);
    assert.deepEqual(fingerprint(extraction.id), extractionBefore); assert.deepEqual(fingerprint(review.id).slice(0, 4), reviewBefore);
    assert.equal(extracted.size, 12); assert.ok([...extracted.values()].every(n => n === 1));
    assert.ok([...reviewed.values()].every(n => n === 1)); assert.equal(lost, 1); assert.deepEqual(errors, []);
  } finally {
    release(); service.close(); server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve()));
    resetS2STokenCache(); for (const key of keys) { const value = saved.get(key); if (value === undefined) delete process.env[key]; else process.env[key] = value; }
    await rm(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 50 });
  }
});
