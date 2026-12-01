"use client";
import React, { useState } from "react";
import { Button } from "@vxture/design-system";

const phases = { authorizing: "\u6838\u5bf9\u767b\u5f55\u4e0e\u6743\u9650", calling: "\u51c6\u5907 AI \u8c03\u7528", exchanging: "\u6362\u53d6 AI \u670d\u52a1\u4ee4\u724c", requesting: "\u7b49\u5f85 Atlas \u54cd\u5e94", receiving: "\u8bfb\u53d6 Atlas \u54cd\u5e94\u5185\u5bb9", returned: "AI \u8c03\u7528\u5df2\u8fd4\u56de", failed: "\u8c03\u7528\u5931\u8d25" };
const stops = { inactivity_timeout: "\u6279\u6b21\u65e0\u8fdb\u5c55\u81ea\u52a8\u505c\u6b62", explicit_retry: "\u660e\u786e\u91cd\u8bd5\u524d\u505c\u6b62\u65e7\u4efb\u52a1", startup_paused: "\u91cd\u542f\u65f6\u4fdd\u6301\u539f\u6682\u505c", production_failure: "\u81ea\u52a8\u7f16\u5236\u6545\u969c\u6536\u5c3e", production_pause: "\u81ea\u52a8\u7f16\u5236\u6682\u505c", production_cancel: "\u81ea\u52a8\u7f16\u5236\u53d6\u6d88", user_cancel: "\u7528\u6237\u53d6\u6d88" };
const states = { not_started: "\u672a\u5f00\u59cb", created: "\u5f85\u542f\u52a8", selecting: "\u51c6\u5907\u4e2d", executing: "\u6267\u884c\u4e2d", verifying: "\u6838\u9a8c\u4e2d", finalizing: "\u4fdd\u5b58\u4e2d", waiting_human: "\u7b49\u5f85\u786e\u8ba4", suspended: "\u5df2\u6302\u8d77", failed: "\u6267\u884c\u5931\u8d25", cancelled: "\u5df2\u53d6\u6d88", completed: "\u5df2\u5b8c\u6210" };
const drivers = { running: "\u8fd0\u884c\u4e2d", queued: "\u6392\u961f", idle: "\u7a7a\u95f2", unknown: "\u672a\u8bb0\u5f55" };
stops.startup_interrupted = "\u670d\u52a1\u91cd\u542f\u4e2d\u65ad\uff0c\u4e0a\u6e38\u7ed3\u679c\u672a\u77e5\uff0c\u8bf7\u6838\u5bf9\u540e\u660e\u786e\u91cd\u8bd5";
phases.streaming = "\u6b63\u5728\u63a5\u6536\u6a21\u578b\u8f93\u51fa";
const time = (value) => new Date(value).toLocaleString("zh-CN", { hour12: false });

/** Explicit fields only: never copy the session, original material or raw response. */
export function taskDebugText(current) {
  const lines = [
    current.operationId ? '\u539f\u6587\u7591\u70b9\u590d\u6838\uff1a'+current.issues+' \u9879' : "\u5f53\u524d\u6279\u6b21\uff1a" + current.batch,
    current.operationId ? '\u590d\u6838\u64cd\u4f5c\u7f16\u53f7\uff1a'+current.operationId : "\u4efb\u52a1\u7f16\u53f7\uff1a" + (current.taskInstanceId || "\u672a\u8bb0\u5f55"),
    "\u4efb\u52a1\u72b6\u6001\uff1a" + (states[current.taskState] || "\u672a\u8bb0\u5f55"),
    "\u540e\u53f0\u9a71\u52a8\uff1a" + (drivers[current.driver] || drivers.unknown),
  ];
  const trace = current.trace;
  if (trace) {
    lines.push("\u8c03\u7528\u7f16\u53f7\uff1a" + trace.id,
      "\u8c03\u7528\u9636\u6bb5\uff1a" + phases[trace.phase],
      "\u5f00\u59cb\u65f6\u95f4\uff1a" + time(trace.startedAt),
      "\u9636\u6bb5\u66f4\u65b0\uff1a" + time(trace.updatedAt),
      "\u672c\u6b21\u8017\u65f6\uff1a" + (trace.elapsedMs / 1000).toFixed(1) + " \u79d2");
    for (const event of trace.events) lines.push(time(event.at) + "  " + phases[event.phase]);
    if (trace.requestId) lines.push("Atlas \u8bf7\u6c42\u7f16\u53f7\uff1a" + trace.requestId);
    if (trace.httpStatus) lines.push("Atlas HTTP\uff1a" + trace.httpStatus);
    if (trace.transportAttempt) lines.push("\u4f20\u8f93\u6b21\u6570\uff1a" + trace.transportAttempt);
    if (trace.capability) lines.push("\u8c03\u7528\u80fd\u529b\uff1a" + trace.capability);
    if (trace.endpointCode) lines.push("\u6a21\u578b\u8def\u7531\uff1a" + trace.endpointCode);
    if (trace.requestBytes !== undefined) lines.push("\u8bf7\u6c42\u5927\u5c0f\uff1a" + trace.requestBytes + " B");
    if (trace.stream) lines.push("\u5df2\u6536\u5230\u6b63\u6587\uff1a" + trace.stream.textChars + " \u5b57",
      "\u601d\u8003\u8f93\u51fa\uff1a" + trace.stream.reasoningChars + " \u5b57",
      "\u6700\u8fd1\u6536\u5230\u6570\u636e\uff1a" + time(trace.stream.lastDataAt));
  } else lines.push("\u8be5\u4efb\u52a1\u5c1a\u65e0\u53ef\u7528\u7684\u8c03\u7528\u8c03\u8bd5\u8bb0\u5f55");
  if (current.failure) {
    lines.push("\u9519\u8bef\u4ee3\u7801\uff1a" + current.failure.code);
    if (current.failure.status) lines.push("HTTP\uff1a" + current.failure.status);
    if (current.failure.requestId) lines.push("\u8bf7\u6c42\u7f16\u53f7\uff1a" + current.failure.requestId);
  }
  if (current.stop) lines.push("\u505c\u6b62\u539f\u56e0\uff1a" + stops[current.stop.reason], "\u505c\u6b62\u65f6\u95f4\uff1a" + time(current.stop.at));
  return lines.join("\n");
}

/** Counts come from validated model events, never elapsed time or a fake percentage. */
export function StreamActivity({ current }) {
  const trace = current?.trace, stream = trace?.stream;
  if (!stream && current?.driver === "running" && ["requesting", "receiving"].includes(trace?.phase)) return <div className="rounded-md border border-border bg-muted/40 p-lg" data-stream-activity aria-live="polite">
    <strong>{trace.phase === "receiving" ? "\u6a21\u578b\u8fde\u63a5\u5df2\u5efa\u7acb" : "\u6b63\u5728\u8fde\u63a5\u6a21\u578b"}</strong>
    <p className="mt-sm text-body-sm text-muted-foreground">{"\u7b49\u5f85\u9996\u6279\u8f93\u51fa\uff0c\u5c1a\u672a\u6536\u5230\u6b63\u6587"}</p>
  </div>;
  if (!stream) return null;
  const active = current.driver === "running" && trace.phase === "streaming";
  const quietSeconds = Math.max(0, Math.floor((Date.now() - Date.parse(stream.lastDataAt)) / 1000));
  const fresh = quietSeconds < 15;
  const verifying = trace.capability?.startsWith("verify:");
  const title = !active ? "\u672c\u6b21\u5df2\u63a5\u6536\u8f93\u51fa" : !fresh ? "\u7b49\u5f85\u540e\u7eed\u8f93\u51fa" : stream.kind === "reasoning" ? "\u5c0f\u745c\u6b63\u5728\u601d\u8003"
    : verifying ? "\u5c0f\u745c\u6b63\u5728\u6838\u9a8c" : "\u5c0f\u745c\u6b63\u5728\u751f\u6210";
  return <div className="rounded-md border border-border bg-muted/40 p-lg" data-stream-activity aria-live="polite" aria-atomic="true">
    <div className="flex flex-wrap items-center justify-between gap-md"><strong>{title}</strong>
      <span className="text-muted-foreground text-body-sm">{active ? fresh ? "\u6b63\u5728\u6301\u7eed\u63a5\u6536" : quietSeconds + " \u79d2\u672a\u6536\u5230\u65b0\u6570\u636e" : "\u4ee5\u672c\u6279\u6838\u9a8c\u7ed3\u679c\u4e3a\u51c6"}</span></div>
    <div className="mt-md flex flex-wrap items-baseline gap-xl">
      <span className="text-body-sm">{"\u5df2\u6536\u5230\u6b63\u6587 "}<strong className="font-mono text-xl tabular-nums">{stream.textChars.toLocaleString("zh-CN")}</strong>{" \u5b57"}</span>
      {stream.reasoningChars ? <span className="text-body-sm text-muted-foreground">{"\u601d\u8003\u8f93\u51fa " + stream.reasoningChars.toLocaleString("zh-CN") + " \u5b57"}</span> : null}
    </div>
    <p className="mt-sm text-body-sm text-muted-foreground">{"\u6700\u8fd1\u6536\u5230\uff1a"}<time dateTime={stream.lastDataAt}>{time(stream.lastDataAt)}</time></p>
  </div>;
}

export function TaskDiagnostics({ current }) {
  const [copyStatus, setCopyStatus] = useState("");
  const text = taskDebugText(current);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopyStatus("\u5df2\u590d\u5236");
    } catch { setCopyStatus("\u590d\u5236\u5931\u8d25\uff0c\u53ef\u76f4\u63a5\u9009\u53d6\u4e0b\u65b9\u6587\u5b57"); }
  };
  return <details className="mt-sm border-t border-border pt-sm" data-task-diagnostics>
    <summary className="cursor-pointer rounded-sm p-sm text-body-sm font-medium hover:bg-muted">{"\u8c03\u8bd5\u4fe1\u606f"}</summary>
    <div className="flex flex-col gap-sm pt-sm">
      <pre className="whitespace-pre-wrap break-all rounded-sm bg-muted p-md font-mono text-body-sm">{text}</pre>
      <p className="text-body-sm text-muted-foreground">{"\u8017\u65f6\u4ec5\u8868\u793a\u672c\u6b21\u7b49\u5f85\u65f6\u957f\uff0c\u4e0d\u4ee3\u8868\u6a21\u578b\u4ecd\u5728\u5de5\u4f5c\uff1b\u8c03\u7528\u8fd4\u56de\u540e\u4ecd\u9700\u4efb\u52a1\u6838\u9a8c"}</p>
      <div className="flex items-center gap-sm"><Button variant="secondary" onClick={copy}>{"\u590d\u5236\u8c03\u8bd5\u4fe1\u606f"}</Button><span role="status">{copyStatus}</span></div>
    </div>
  </details>;
}
