/**
 * Preserve the original Harness retry contract for direct server calls.
 * @package @bidproposal/app
 * @layer Application
 * @category RuntimeErrors
 * @author AI-Generated
 * @date 2026-11-25
 */
import { TransientError } from "@vxture/ruyin-core";
import { AtlasError, AtlasTransportError } from "../chat/atlas-client";
import { S2STokenError } from "../lib/s2s-token";
import { WorkbenchError } from "./identity";

/** Correlation only: upstream prose, URLs and request payloads never enter logs. */
export function executionDiagnostic(error: unknown) {
  const plane = error instanceof AtlasTransportError ? error.plane : error instanceof AtlasError ? "atlas" : error instanceof S2STokenError ? "identity"
    : error instanceof WorkbenchError ? "access" : "runtime";
  const code = error instanceof AtlasTransportError ? error.code : error instanceof AtlasError ? error.envelope.code
    : error instanceof S2STokenError || error instanceof WorkbenchError ? error.code
      : error instanceof DOMException && error.name === "TimeoutError" ? "CALL_TIMEOUT"
        : error instanceof DOMException && error.name === "AbortError" ? "CALL_ABORTED" : "UNCLASSIFIED";
  const status = error instanceof AtlasError || error instanceof S2STokenError || error instanceof WorkbenchError ? error.status : undefined;
  const requestId = error instanceof AtlasTransportError ? error.requestId : error instanceof AtlasError ? error.envelope.requestId : undefined;
  return { plane, code: typeof code === "string" && /^[A-Za-z][A-Za-z0-9_]{0,79}$/.test(code) ? code : "UNCLASSIFIED",
    ...(status && Number.isInteger(status) && status >= 100 && status <= 599 ? { status } : {}),
    ...(typeof requestId === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(requestId) ? { requestId } : {}),
  };
}

/** Only known transient failures retry; ambiguous dispatched calls require inspection. */
export function runtimeFailure(error: unknown): unknown {
  const temporary =
    (error instanceof AtlasTransportError && error.retryable) ||
    (error instanceof AtlasError && error.retryable) ||
    (error instanceof S2STokenError && error.retryable) ||
    (error instanceof WorkbenchError &&
      (error.status === 429 || error.status >= 500)) ||
    (error instanceof DOMException &&
      ["TimeoutError", "AbortError"].includes(error.name));
  if (temporary) {
    const diagnostic = executionDiagnostic(error);
    return new TransientError(
      "\u6267\u884c\u670d\u52a1\u6682\u65f6\u4e0d\u53ef\u7528 [" + diagnostic.plane + ":" + diagnostic.code + "]" +
        (diagnostic.status ? " HTTP " + diagnostic.status : "") + (diagnostic.requestId ? " request " + diagnostic.requestId : ""),
      { cause: error },
    );
  }
  return error;
}
