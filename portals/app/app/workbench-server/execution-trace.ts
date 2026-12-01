import type { StreamProgress } from "../chat/atlas-stream";
export const executionPhases = ["authorizing", "calling", "exchanging", "requesting", "receiving", "streaming", "returned", "failed"] as const;
export type ExecutionPhase = typeof executionPhases[number];
export const safeExecutionSymbol = (value: unknown): value is string => typeof value === "string" && value.length <= 128 && /^[A-Za-z][A-Za-z0-9_.-]*(?:[/:][A-Za-z][A-Za-z0-9_.-]*)*$/.test(value);
export interface ExecutionTrace {
  id: string;
  phase: ExecutionPhase;
  startedAt: string;
  updatedAt: string;
  elapsedMs: number;
  requestId?: string;
  httpStatus?: number;
  transportAttempt?: number;
  capability?: string;
  endpointCode?: string;
  requestBytes?: number;
  stream?: StreamProgress;
  events: { phase: ExecutionPhase; at: string }[];
}
export const taskTraceKey = (taskId: string) => "runtime_auth_execution_trace_" + taskId;
const timestamp = (value: unknown): value is string => typeof value === "string" &&
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) && Number.isFinite(Date.parse(value));

/** Whitelist the latest turn. Viewing elapsed time never writes task activity. */
export function safeExecutionTrace(value: unknown, now = Date.now()): ExecutionTrace | undefined {
  if (!value || typeof value !== "object") return;
  const v = value as Record<string, unknown>;
  if (typeof v.id !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v.id) ||
      !executionPhases.includes(v.phase as ExecutionPhase) || !timestamp(v.startedAt) || !timestamp(v.updatedAt) ||
      Date.parse(v.updatedAt) < Date.parse(v.startedAt) || typeof v.elapsedMs !== "number" ||
      !Number.isSafeInteger(v.elapsedMs) || v.elapsedMs < 0) return;
  const phase = v.phase as ExecutionPhase;
  const elapsedMs = ["authorizing", "calling", "exchanging", "requesting", "receiving", "streaming"].includes(phase)
    ? Math.max(v.elapsedMs, Math.floor(now - Date.parse(v.startedAt))) : v.elapsedMs;
  const events = (Array.isArray(v.events) ? v.events : []).slice(-12).flatMap((event) => {
    if (!event || typeof event !== "object" || !executionPhases.includes(event.phase) || !timestamp(event.at) ||
        Date.parse(event.at) < Date.parse(v.startedAt as string) || Date.parse(event.at) > Date.parse(v.updatedAt as string)) return [];
    return [{ phase: event.phase as ExecutionPhase, at: event.at }];
  });
  const stream = v.stream as Partial<StreamProgress> | undefined;
  const validStream = stream && [stream.chunks, stream.textChars, stream.reasoningChars].every(n => typeof n === "number" && Number.isSafeInteger(n) && n >= 0) &&
    Number(stream.chunks) > 0 && ["text", "reasoning", "tool_call"].includes(String(stream.kind)) && timestamp(stream.lastDataAt) &&
    Date.parse(stream.lastDataAt) >= Date.parse(v.startedAt) && Date.parse(stream.lastDataAt) <= Date.parse(v.updatedAt);
  return { id: v.id, phase, startedAt: v.startedAt, updatedAt: v.updatedAt, elapsedMs, events,
    ...(typeof v.requestId === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v.requestId) ? { requestId: v.requestId } : {}),
    ...(Number.isInteger(v.httpStatus) && Number(v.httpStatus) >= 100 && Number(v.httpStatus) <= 599 ? { httpStatus: Number(v.httpStatus) } : {}),
    ...(v.transportAttempt === 1 || v.transportAttempt === 2 ? { transportAttempt: v.transportAttempt } : {}),
    ...(safeExecutionSymbol(v.capability) ? { capability: v.capability } : {}),
    ...(safeExecutionSymbol(v.endpointCode) ? { endpointCode: v.endpointCode } : {}),
    ...(Number.isSafeInteger(v.requestBytes) && Number(v.requestBytes) >= 0 ? { requestBytes: Number(v.requestBytes) } : {}),
    ...(validStream ? { stream: { chunks: stream.chunks!, textChars: stream.textChars!, reasoningChars: stream.reasoningChars!, kind: stream.kind!, lastDataAt: stream.lastDataAt! } } : {}),
  };
}

export const taskStopReasons = ["inactivity_timeout", "explicit_retry", "startup_paused", "startup_interrupted", "production_failure", "production_pause", "production_cancel", "user_cancel"] as const;
export type TaskStopReason = typeof taskStopReasons[number];
export const taskStopKey = (taskId: string) => "runtime_auth_execution_stop_" + taskId;
export function safeTaskStop(value: unknown): { reason: TaskStopReason; at: string } | undefined {
  if (!value || typeof value !== "object") return;
  const v = value as { reason?: unknown; at?: unknown };
  if (taskStopReasons.includes(v.reason as TaskStopReason) && timestamp(v.at)) return { reason: v.reason as TaskStopReason, at: v.at };
}
