/**
 * @package @bidproposal/app
 * @layer Application
 * @category Tests
 * @author AI-Generated
 * @date 2026-11-25
 */
import test from "node:test";
import assert from "node:assert/strict";
import { TransientError } from "@vxture/ruyin-core";
import { AtlasError, AtlasTransportError } from "../chat/atlas-client";
import { S2STokenError } from "../lib/s2s-token";
import { WorkbenchError } from "./identity";
import { executionDiagnostic, runtimeFailure } from "./runtime-errors";

test("execution errors retain typed failure correlation without leaking upstream prose or invalid identifiers", () => {
  const error = new AtlasError(503, { code: "PROVIDER_UNAVAILABLE", message: "https://private.example/?key=secret", retryable: true, requestId: "12345678-1234-4234-8234-123456789abc" });
  assert.deepEqual(executionDiagnostic(error), { plane: "atlas", code: "PROVIDER_UNAVAILABLE", status: 503, requestId: error.envelope.requestId });
  const parked = runtimeFailure(error) as Error;
  assert.ok(parked instanceof TransientError); assert.match(parked.message, /PROVIDER_UNAVAILABLE.*503.*12345678/);
  assert.doesNotMatch(parked.message, /private|secret|https/);
  const malicious = new AtlasError(503, { code: "https://private.example", message: "secret", requestId: "https://private.example", retryable: true });
  assert.deepEqual(executionDiagnostic(malicious), { plane: "atlas", code: "UNCLASSIFIED", status: 503 });
  assert.equal(executionDiagnostic(new DOMException("Private payload", "TimeoutError")).code, "CALL_TIMEOUT");
});

test("direct server execution preserves parking for transient failures without retrying commercial or authentication denial", () => {
  for (const error of [
    new AtlasError(429, {
      code: "RATE_LIMITED",
      message: "busy",
      retryable: true,
    }),
    new S2STokenError(503, "temporarily_unavailable", "busy"),
    new WorkbenchError(503, "ENTITLEMENT_UNAVAILABLE", "busy"),
    new DOMException("timeout", "TimeoutError"),
  ])
    assert.ok(runtimeFailure(error) instanceof TransientError);
  for (const error of [
    new AtlasError(429, {
      code: "QUOTA_EXCEEDED",
      message: "limit",
      retryable: false,
    }),
    new WorkbenchError(401, "AUTH_REQUIRED", "sign in"),
    new WorkbenchError(403, "NOT_ENTITLED", "denied"),
    new Error("invalid output"),
  ])
    assert.equal(runtimeFailure(error), error);
});

test("only identity timeout retries; dispatched Atlas timeout retains UUID and requires explicit inspection", () => {
  const requestId = "12345678-1234-4234-8234-123456789abc";
  for (const phase of ["exchanging", "requesting", "receiving"] as const) {
    const error = new AtlasTransportError(requestId, phase), diagnostic = executionDiagnostic(error);
    assert.equal(diagnostic.plane, phase === "exchanging" ? "identity" : "atlas");
    assert.equal(diagnostic.code, phase === "exchanging" ? "TOKEN_EXCHANGE_TIMEOUT" : "CALL_TIMEOUT");
    assert.equal(diagnostic.requestId, requestId); assert.equal(diagnostic.status, undefined, "never invent a gateway HTTP response");
    const result = runtimeFailure(error) as Error;
    assert.equal(error.retryable, phase === "exchanging");
    if (phase === "exchanging") {
      assert.ok(result instanceof TransientError); assert.ok(result.message.includes(requestId));
    } else assert.equal(result, error, "unknown upstream outcome must not trigger a new paid call");
  }
  assert.equal(executionDiagnostic(new AtlasTransportError(requestId, "exchanging", "aborted")).code, "TOKEN_EXCHANGE_ABORTED");
  assert.equal(executionDiagnostic(new AtlasTransportError(requestId, "requesting", "aborted")).code, "CALL_ABORTED");
  const disconnected = new AtlasTransportError(requestId, "streaming", "disconnected");
  assert.deepEqual(executionDiagnostic(disconnected), { plane: "atlas", code: "CALL_CONNECTION_LOST", requestId });
  assert.equal(runtimeFailure(disconnected), disconnected, "an ambiguous disconnect never automatically replays paid work");
});
