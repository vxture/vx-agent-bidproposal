"use client";
import React, { useState } from "react";
import { Button } from "@vxture/design-system";

const phases = { authorizing: "\u6838\u5bf9\u767b\u5f55\u4e0e\u6743\u9650", calling: "\u7b49\u5f85 AI \u8c03\u7528\u8fd4\u56de", returned: "AI \u8c03\u7528\u5df2\u8fd4\u56de", failed: "\u8c03\u7528\u5931\u8d25" };
const states = { not_started: "\u672a\u5f00\u59cb", created: "\u5f85\u542f\u52a8", selecting: "\u51c6\u5907\u4e2d", executing: "\u6267\u884c\u4e2d", verifying: "\u6838\u9a8c\u4e2d", finalizing: "\u4fdd\u5b58\u4e2d", waiting_human: "\u7b49\u5f85\u786e\u8ba4", suspended: "\u5df2\u6302\u8d77", failed: "\u6267\u884c\u5931\u8d25", cancelled: "\u5df2\u53d6\u6d88", completed: "\u5df2\u5b8c\u6210" };
const drivers = { running: "\u8fd0\u884c\u4e2d", queued: "\u6392\u961f", idle: "\u7a7a\u95f2", unknown: "\u672a\u8bb0\u5f55" };
const time = (value) => new Date(value).toLocaleString("zh-CN", { hour12: false });

/** Explicit fields only: never copy the session, original material or raw response. */
export function taskDebugText(current) {
  const lines = [
    "\u5f53\u524d\u6279\u6b21\uff1a" + current.batch,
    "\u4efb\u52a1\u7f16\u53f7\uff1a" + (current.taskInstanceId || "\u672a\u8bb0\u5f55"),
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
  } else lines.push("\u8be5\u4efb\u52a1\u5c1a\u65e0\u53ef\u7528\u7684\u8c03\u7528\u8c03\u8bd5\u8bb0\u5f55");
  if (current.failure) {
    lines.push("\u9519\u8bef\u4ee3\u7801\uff1a" + current.failure.code);
    if (current.failure.status) lines.push("HTTP\uff1a" + current.failure.status);
    if (current.failure.requestId) lines.push("\u8bf7\u6c42\u7f16\u53f7\uff1a" + current.failure.requestId);
  }
  return lines.join("\n");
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
