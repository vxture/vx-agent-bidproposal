import type { TaskInstanceRecord } from "@vxture/ruyin-core";

export function taskFailureKey(taskId: string) { return "runtime_auth_execution_failure_" + taskId; }
/** Allowlisted metadata only; never display the raw provider error or task transcript. */
export function safeTaskFailure(task: Pick<TaskInstanceRecord, "error" | "suspendedReason">, recorded?: unknown) {
  const raw = recorded && typeof recorded === "object" ? recorded as Record<string, unknown> : {};
  if (raw.cleared === true) return undefined;
  const bracket = /\[(atlas|identity|access|runtime):([A-Za-z][A-Za-z0-9_]{0,79})\](?: HTTP ([1-5][0-9]{2}))?(?: request ([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}))?/i.exec(task.suspendedReason || "");
  const legacyAtlas = /^atlas ([A-Za-z][A-Za-z0-9_]{0,79}):/.exec(task.error || "");
  const legacyInterrupted = task.error?.trim() === "terminated";
  const code = typeof raw.code === "string" && raw.code !== "UNCLASSIFIED" ? raw.code : bracket?.[2] || legacyAtlas?.[1] || (legacyInterrupted ? "RESPONSE_INTERRUPTED" : undefined);
  if (!code || !/^[A-Za-z][A-Za-z0-9_]{0,79}$/.test(code) || code === "UNCLASSIFIED") return undefined;
  const plane = legacyInterrupted && (!raw.code || raw.code === "UNCLASSIFIED") ? "runtime" : typeof raw.plane === "string" ? raw.plane : bracket?.[1] || (legacyAtlas ? "atlas" : undefined);
  if (!plane || !["atlas", "identity", "access", "runtime"].includes(plane)) return undefined;
  const status = raw.status ?? (bracket?.[3] ? Number(bracket[3]) : undefined), requestId = raw.requestId ?? bracket?.[4];
  const message = ["AUTH_REQUIRED", "invalid_grant", "invalid_token", "SESSION_EXPIRED"].includes(code)
    ? "\u672c\u6279\u4efb\u52a1\u7684\u767b\u5f55\u4f1a\u8bdd\u5df2\u5931\u6548\uff0c\u8bf7\u91cd\u65b0\u767b\u5f55\u540e\u660e\u786e\u91cd\u8bd5"
    : ["NOT_ENTITLED", "QUOTA_EXCEEDED"].includes(code)
      ? "\u8c03\u7528\u56e0\u6743\u76ca\u6216\u914d\u989d\u88ab\u62d2\u7edd\uff0c\u8bf7\u5148\u6838\u5bf9\u5de5\u4f5c\u533a\u6743\u76ca"
      : ["SCOPE_CHANGED", "TASK_SCOPE_REQUIRED", "JOB_SCOPE_CHANGED"].includes(code)
        ? "\u672c\u6279\u4efb\u52a1\u7684\u6210\u5458\u6216\u5de5\u4f5c\u533a\u8eab\u4efd\u4e0d\u5339\u914d\uff0c\u8bf7\u6838\u5bf9\u539f\u6388\u6743\u8303\u56f4"
        : ["INCOMPLETE_COMPLETION", "INVALID_COMPLETION", "EMPTY_COMPLETION", "INVALID_STREAM", "STREAM_RESULT_TOO_LARGE"].includes(code)
          ? "AI \u8fd4\u56de\u7684\u5185\u5bb9\u4e0d\u5b8c\u6574\u6216\u683c\u5f0f\u65e0\u6548\uff0c\u672c\u6279\u672a\u91c7\u7eb3"
          : ["TOKEN_EXCHANGE_TIMEOUT", "TOKEN_EXCHANGE_ABORTED"].includes(code)
            ? "\u6362\u53d6 AI \u670d\u52a1\u4ee4\u724c\u8d85\u65f6\u6216\u8fde\u63a5\u4e2d\u65ad\uff0c\u672c\u6b21\u5c1a\u672a\u53d1\u9001\u6a21\u578b\u8bf7\u6c42"
          : ["CALL_TIMEOUT", "CALL_ABORTED", "CALL_CONNECTION_LOST", "RESPONSE_INTERRUPTED"].includes(code)
            ? "\u672c\u6b21\u7b49\u5f85\u8d85\u65f6\u6216\u8fde\u63a5\u4e2d\u65ad\uff0c\u4e0a\u6e38\u7ed3\u679c\u5c1a\u4e0d\u786e\u5b9a\uff1b\u5df2\u505c\u6b62\u81ea\u52a8\u91cd\u53d1\uff0c\u8bf7\u6838\u5bf9\u8bf7\u6c42\u8bb0\u5f55\u540e\u660e\u786e\u91cd\u8bd5"
            : code === "RATE_LIMITED" ? "AI \u670d\u52a1\u9650\u6d41\uff0c\u8bf7\u7a0d\u540e\u660e\u786e\u91cd\u8bd5"
              : ["PROVIDER_UNAVAILABLE", "temporarily_unavailable", "MODEL_RUNTIME_STREAM_FAILED", "UPSTREAM_FRAME_UNPARSEABLE"].includes(code)
                ? "AI \u8c03\u7528\u670d\u52a1\u4e0d\u53ef\u7528\u6216\u8fde\u63a5\u672a\u5b8c\u6210\uff0c\u672c\u6279\u5df2\u505c\u6b62"
                : "\u672c\u6279\u6267\u884c\u5931\u8d25\uff0c\u8bf7\u6839\u636e\u4efb\u52a1\u9519\u8bef\u4ee3\u7801\u6838\u5bf9\u539f\u56e0";
  return { plane, code, message,
    ...(typeof status === "number" && Number.isInteger(status) && status >= 100 && status <= 599 ? { status } : {}),
    ...(typeof requestId === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(requestId) ? { requestId } : {}) };
}

/** Presentation only: leave persisted history and source evidence unchanged. */
export function presentTaskFailure<T extends Pick<TaskInstanceRecord, "error" | "suspendedReason">>(task: T, recorded?: unknown): T {
  if (!task.error && !task.suspendedReason) return task;
  const message = safeTaskFailure(task, recorded)?.message || "\u672c\u6279\u4efb\u52a1\u672a\u5b8c\u6210\uff0c\u8bf7\u67e5\u770b\u5c0f\u745c\u7684\u8be6\u7ec6\u8fdb\u5c55\u540e\u5904\u7406";
  return { ...task, ...(task.error ? { error: message } : {}), ...(task.suspendedReason ? { suspendedReason: message } : {}) };
}
