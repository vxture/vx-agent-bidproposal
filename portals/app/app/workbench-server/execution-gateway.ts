import type { AIGatewayPort } from "@vxture/ruyin-core";
import { getTurnResolver, validateTurnRequest } from "../capability/turn";
import { authorizeExecution, WorkbenchError, type Principal } from "./identity";
import { executionDiagnostic, runtimeFailure } from "./runtime-errors";

type Turn = Parameters<AIGatewayPort["turn"]>[0];
type Diagnostic = ReturnType<typeof executionDiagnostic>;

/** The server composition; injected ports exercise the same authorization/error boundary. */
export function executionGateway(storage: {
  principal(request: Turn): Principal | undefined;
  diagnostic(request: Turn, value: Diagnostic | null): void;
}, ports = { authorize: authorizeExecution, resolver: getTurnResolver }): AIGatewayPort {
  const record = (request: Turn, value: Diagnostic | null) => {
    try { storage.diagnostic(request, value); }
    catch { /* Retention must never replace the execution outcome. */ }
  };
  return { turn: async (request) => {
    record(request, null);
    try {
      const pinned = storage.principal(request);
      if (!pinned || request.product !== "bidproposal")
        throw new WorkbenchError(403, "TASK_SCOPE_REQUIRED", "Task identity is unavailable");
      const caller = await ports.authorize(pinned);
      return await ports.resolver().turn(
        validateTurnRequest({ ...request, projectId: request.workspace }), request.capability, caller,
      );
    } catch (error) {
      const diagnostic = executionDiagnostic(error);
      console.warn("[bid-execution-failed]", JSON.stringify({ taskId: request.taskId, capability: request.capability, ...diagnostic }));
      record(request, diagnostic);
      throw runtimeFailure(error);
    }
  } };
}
