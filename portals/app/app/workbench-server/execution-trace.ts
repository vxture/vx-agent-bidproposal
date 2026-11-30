export const executionPhases = ["authorizing", "calling", "returned", "failed"] as const;
export type ExecutionPhase = typeof executionPhases[number];
export interface ExecutionTrace {
  id: string;
  phase: ExecutionPhase;
  startedAt: string;
  updatedAt: string;
  elapsedMs: number;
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
  const elapsedMs = ["authorizing", "calling"].includes(phase)
    ? Math.max(v.elapsedMs, Math.floor(now - Date.parse(v.startedAt))) : v.elapsedMs;
  const events = (Array.isArray(v.events) ? v.events : []).slice(-3).flatMap((event) => {
    if (!event || typeof event !== "object" || !executionPhases.includes(event.phase) || !timestamp(event.at) ||
        Date.parse(event.at) < Date.parse(v.startedAt as string) || Date.parse(event.at) > Date.parse(v.updatedAt as string)) return [];
    return [{ phase: event.phase as ExecutionPhase, at: event.at }];
  });
  return { id: v.id, phase, startedAt: v.startedAt, updatedAt: v.updatedAt, elapsedMs, events };
}
