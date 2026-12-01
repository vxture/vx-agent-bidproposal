import type { AIGatewayPort } from "@vxture/ruyin-core";
import { randomUUID } from "node:crypto";
import { getTurnResolver, validateTurnRequest } from "../capability/turn";
import { authorizeExecution, WorkbenchError, type Principal } from "./identity";
import { executionDiagnostic, runtimeFailure } from "./runtime-errors";
import { safeExecutionSymbol, type ExecutionTrace, type ExecutionPhase } from "./execution-trace";

type Turn = Parameters<AIGatewayPort["turn"]>[0];
type Diagnostic = ReturnType<typeof executionDiagnostic>;

/** The server composition; injected ports exercise the same authorization/error boundary. */
export function executionGateway(storage: {
  principal(request: Turn): Principal | undefined;
  diagnostic(request: Turn, value: Diagnostic | null): void;
  trace?(request: Turn, value: ExecutionTrace): void;
  cancelled?(request: Turn): boolean;
}, ports = { authorize: authorizeExecution, resolver: getTurnResolver }): AIGatewayPort {
  const record = (request: Turn, value: Diagnostic | null) => {
    try { storage.diagnostic(request, value); }
    catch { /* Retention must never replace the execution outcome. */ }
  };
  return { turn: async (request) => {
    const started = Date.now(), startedAt = new Date(started).toISOString();
    const trace: ExecutionTrace = { id: randomUUID(), phase: "authorizing", startedAt, updatedAt: startedAt, elapsedMs: 0, events: [] };
    let lastPersisted = 0;
    const abort = new AbortController();
    const cancellation = storage.cancelled ? setInterval(() => { if (storage.cancelled?.(request)) abort.abort(); }, 250) : undefined;
    cancellation?.unref();
    if (safeExecutionSymbol(request.capability)) trace.capability = request.capability;
    const mark = (phase: ExecutionPhase) => {
      const repeated = phase === "streaming" && trace.phase === phase;
      trace.phase = phase; trace.updatedAt = new Date().toISOString(); trace.elapsedMs = Math.max(0, Date.now() - started);
      if (repeated && Date.now() - lastPersisted < 2000) return;
      if (!repeated) trace.events = [...trace.events, { phase, at: trace.updatedAt }].slice(-12);
      if (!repeated)
      console.info("[bid-execution]", JSON.stringify({ taskId: request.taskId, capability: request.capability,
        traceId: trace.id, phase, at: trace.updatedAt, elapsedMs: trace.elapsedMs,
        ...(trace.requestId ? { requestId: trace.requestId, httpStatus: trace.httpStatus, transportAttempt: trace.transportAttempt } : {}),
        ...(trace.endpointCode ? { endpointCode: trace.endpointCode } : {}),
        ...(trace.requestBytes !== undefined ? { requestBytes: trace.requestBytes } : {}) }));
      try { storage.trace?.(request, structuredClone(trace)); } catch { /* Diagnostics never alter execution. */ }
      lastPersisted = Date.now();
    };
    record(request, null);
    mark("authorizing");
    try {
      const pinned = storage.principal(request);
      if (!pinned || request.product !== "bidproposal")
        throw new WorkbenchError(403, "TASK_SCOPE_REQUIRED", "Task identity is unavailable");
      const caller = await ports.authorize(pinned);
      mark("calling");
      const result = await ports.resolver().turn(
        validateTurnRequest({ ...request, projectId: request.workspace }), request.capability, caller,
        (event) => {
          trace.requestId = event.requestId; trace.transportAttempt = event.attempt;
          if (safeExecutionSymbol(event.endpointCode)) trace.endpointCode = event.endpointCode;
          if (typeof event.requestBytes === "number" && Number.isSafeInteger(event.requestBytes) && event.requestBytes >= 0) trace.requestBytes = event.requestBytes;
          if (event.stream) trace.stream = event.stream;
          if (event.status) trace.httpStatus = event.status; else delete trace.httpStatus;
          mark(event.phase);
        },
        abort.signal,
      );
      mark("returned");
      return result;
    } catch (error) {
      mark("failed");
      const diagnostic = executionDiagnostic(error);
      if (!diagnostic.requestId && trace.requestId) diagnostic.requestId = trace.requestId;
      console.warn("[bid-execution-failed]", JSON.stringify({ taskId: request.taskId, capability: request.capability, traceId: trace.id, ...diagnostic }));
      record(request, diagnostic);
      throw runtimeFailure(error);
    } finally { clearInterval(cancellation); }
  } };
}
