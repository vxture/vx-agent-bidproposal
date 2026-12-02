"use client";
import React from "react";
import { Badge, Button, Card, Icon, Progress } from "@vxture/design-system";
import { tenderMessage, tenderProgress, tenderPrimaryAction } from "./tender-progress.mjs";
import { TaskDiagnostics, StreamActivity } from "./task-diagnostics";

export function TenderProgress({ session, detailed = false }) {
  const progress = tenderProgress(session.tender), run = session.tender?.run;
  const inspectTask = progress?.timeout?.taskId || progress?.current?.taskInstanceId;
  const action = session.snapshot.tenderAction;
  if (!progress && !action) return null;
  const submitting = !!action;
  const busy = !session.tenderError && (submitting || progress?.processing);
  const streaming = busy && progress?.current?.trace?.phase === "streaming";
  const status = session.tenderError ? "\u72b6\u6001\u540c\u6b65\u5931\u8d25" : submitting ? "\u6b63\u5728\u63d0\u4ea4\u64cd\u4f5c" : progress.state;
  const content = (
    <>
      <div className="jadera-tender-progress-heading">
        <span className="jadera-tender-progress-mark"><Icon name={busy && !streaming ? "spinner" : run?.state === "completed" ? "check" : "sparkle"} size="lg" className={busy && !streaming ? "animate-spin motion-reduce:animate-none" : ""} /></span>
        <div><p role="status" aria-live="polite">{status}</p><h2>{submitting ? "\u7b49\u5f85\u5c0f\u745c\u63a5\u6536\u64cd\u4f5c" : progress.title}</h2></div>
        {!detailed ? <Button variant="secondary" onClick={() => session.runtime.openAssistant?.()}>{"\u67e5\u770b\u8be6\u7ec6\u8fdb\u5c55"}</Button> : null}
      </div>
      {progress ? <>
        {progress.recovery && progress.recovery.state!=='running' && !['running','queued'].includes(progress.current?.driver) ? <div role="status" data-scoped-review-result className="rounded-md border border-border p-lg">
          <strong>{'\u672c\u6b21\u590d\u6838\u5df2\u7ed3\u675f\uff0c\u6d41\u7a0b\u5df2\u505c\u4e0b'}</strong>
          <p>{'\u6240\u9009 '+progress.recovery.total+' \u9879\uff1a\u5df2\u81ea\u52a8\u89e3\u51b3 '+progress.recovery.resolved+' \u9879\uff0c\u9700\u4f60\u51b3\u5b9a '+progress.recovery.human+' \u9879\uff0c\u672a\u5b8c\u6210 '+progress.recovery.blocked+' \u9879'}</p>
          <p>{'\u5176\u4ed6\u4e8b\u9879\u4fdd\u7559\uff1b\u7ee7\u7eed\u6574\u4efd\u6807\u4e66\u8bf7\u4f7f\u7528\u603b\u6d41\u7a0b\u64cd\u4f5c'}</p>
        </div>:null}
        <StreamActivity current={progress.current} />
        <div className="jadera-tender-progress-metric"><strong>{progress.meter.completed}<small> / {progress.meter.total}</small></strong><span>{progress.meter.label}</span>{progress.queue?.groups.length ? <Badge variant="secondary">{progress.queue.groups.length + " \u7ec4\u9700\u8981\u4f60\u51b3\u5b9a"}</Badge> : null}</div>
        {progress.meter.total ? <Progress value={progress.meter.completed / progress.meter.total * 100} aria-label={progress.meter.label} /> : null}
        {progress.current ? <div className="jadera-tender-task-evidence" data-task-evidence>
          <strong>{progress.current.operationId ? '\u6b63\u5728\u590d\u6838 '+progress.current.issues+' \u9879\u539f\u6587\u7591\u70b9' : "\u5f53\u524d\u7b2c " + progress.current.batch + "/" + progress.currentTotal + " \u6279"}</strong>
          <p>{progress.timeout?.detail || progress.current.reason || (progress.current.driver === "queued"
            ? "\u7b49\u5f85\u6267\u884c\u540d\u989d\uff0c\u6392\u961f\u4f4d\u7f6e " + progress.current.queuePosition
            : progress.current.driver === "running" ? "\u540e\u53f0\u6b63\u5728\u6267\u884c\u672c\u6279\u4efb\u52a1\uff0c\u7b49\u5f85\u6a21\u578b\u7ed3\u679c\u6216\u6838\u9a8c"
              : "\u6682\u65e0\u6267\u884c\u4e2d\u7684\u8bb0\u5f55\uff0c\u4e0d\u80fd\u786e\u8ba4\u8be5\u6279\u6b21\u4ecd\u5728\u63a8\u8fdb")}</p>
          {progress.current.failure ? <p>{"\u9519\u8bef\u4ee3\u7801\uff1a" + progress.current.failure.code + (progress.current.failure.status ? " (HTTP " + progress.current.failure.status + ")" : "")}</p> : null}
          {detailed && progress.current.failure?.requestId ? <p>{"\u8bf7\u6c42\u7f16\u53f7\uff1a" + progress.current.failure.requestId}</p> : null}
          {progress.current.updatedAt ? <p>{"\u4efb\u52a1\u6700\u8fd1\u6d3b\u52a8\uff1a"}<time dateTime={progress.current.updatedAt}>{new Date(progress.current.updatedAt).toLocaleString("zh-CN", { hour12: false })}</time></p> : null}
          {progress.lastCompletedAt ? <p>{"\u6700\u8fd1\u6279\u6b21\u5b8c\u6210\uff1a"}<time dateTime={progress.lastCompletedAt}>{new Date(progress.lastCompletedAt).toLocaleString("zh-CN", { hour12: false })}</time></p> : null}
          {progress.watch && !progress.timeout ? <p>{progress.watch.kind === "queue"
            ? "\u6392\u961f\u6700\u591a\u7b49\u5f85 15 \u5206\u949f"
            : "\u672c\u6279 10 \u5206\u949f\u65e0\u72b6\u6001\u6216\u7ed3\u679c\u53d8\u5316\u5c06\u81ea\u52a8\u505c\u6b62"}</p> : null}
          {progress.current.outputs ? <p>{"\u672c\u6279\u5df2\u4fdd\u5b58 " + progress.current.outputs + " \u9879\u6a21\u578b\u8f93\u51fa\uff0c\u4ecd\u9700\u4ee5\u6700\u7ec8\u6838\u9a8c\u4e3a\u51c6"}</p> : null}
          {detailed ? <TaskDiagnostics key={progress.current.taskInstanceId || progress.current.operationId} current={progress.current} /> : null}
        </div> : null}
        {progress.timeout?.timeout?.batch ? <p>{"\u8d85\u65f6\u53d1\u751f\u5728\u7b2c " + progress.timeout.timeout.batch + " \u6279\uff0c\u540e\u7eed\u6279\u6b21\u4fdd\u6301\u6682\u505c"}</p> : null}
        {inspectTask ? <Button variant="secondary" onClick={() => session.runtime.inspectTask?.(inspectTask)}>{"\u67e5\u770b\u5f53\u524d\u4efb\u52a1"}</Button> : null}
        <ol className="jadera-tender-progress-flow" aria-label={"\u89e3\u8bfb\u6267\u884c\u6d41\u7a0b"}>
          {progress.steps.map((step, index) => <li key={step.id} data-state={step.state} aria-current={step.state === "current" ? "step" : undefined}><span>{step.state === "done" ? <Icon name="check" size="xs" /> : index + 1}</span><div><strong>{step.title}</strong><p>{step.detail}</p></div></li>)}
        </ol>
        {detailed ? <div className="jadera-tender-progress-files">{progress.files.map((file) => <div key={file.id}><strong>{file.name}</strong><p>{file.units ? file.units + " \u4e2a\u539f\u6587\u5355\u5143" : "\u7b49\u5f85\u539f\u6587\u8bfb\u53d6"}</p>{["analysis", "verification"].map((kind) => file.work?.[kind] ? <p key={kind}>{(kind === "analysis" ? "AI \u63d0\u53d6 " : "\u539f\u6587\u6838\u9a8c ") + file.work[kind].completed + "/" + file.work[kind].total + " \u6279\u6b21"}</p> : null)}</div>)}</div> : null}
      </> : null}
      {session.tenderError ? <p role="alert">{session.tenderError}</p> : null}
      {run?.error && ["waiting", "error", "failed"].includes(run.state) ? <p role="alert">{tenderMessage(run.error)}</p> : null}
      {detailed && run?.failure ? <details><summary>{"\u6267\u884c\u8bca\u65ad"}</summary><p>{"\u9636\u6bb5\uff1a" + (progress.title || '')}</p><p>{"\u9519\u8bef\u4ee3\u7801\uff1a" + run.failure.code}</p>{Object.entries(run.failure.counts || {}).map(([key,value]) => <p key={key}>{({items:'\u9700\u6c42\u6761\u6570',groups:'\u8d44\u6599\u5206\u7ec4',batches:'\u6838\u5bf9\u6279\u6b21',itemBytes:'\u5355\u9879\u5b57\u8282',planBytes:'\u8ba1\u5212\u5b57\u8282',limitBytes:'\u5bb9\u91cf\u4e0a\u9650'}[key] || key) + '\uff1a' + value}</p>)}</details> : null}
      {progress?.timeout ? <p role="alert">{(!progress.current ? progress.timeout.detail + "\u3002" : "") + "\u4e0d\u4f1a\u81ea\u52a8\u91cd\u8bd5\uff1b\u91cd\u8bd5\u672a\u5b8c\u6210\u6279\u6b21\u53ef\u80fd\u4ea7\u751f\u6a21\u578b\u7528\u91cf"}</p> : null}
      {tenderPrimaryAction(session.tender).action === "recover" ? <p>{"\u91cd\u8bd5\u4ec5\u5904\u7406\u672a\u5b8c\u6210\u6279\u6b21\uff0c\u53ef\u80fd\u4ea7\u751f AI \u7528\u91cf\uff1b\u5df2\u4fdd\u5b58\u7ed3\u679c\u4fdd\u7559"}</p> : null}
      <p className="jadera-tender-progress-note">{submitting ? "\u64cd\u4f5c\u786e\u8ba4\u524d\u4e0d\u4f1a\u663e\u793a\u4e3a\u5df2\u5f00\u59cb" : progress.blocked ? "\u5df2\u5b8c\u6210\u6279\u6b21\u4fdd\u7559\uff0c\u8bf7\u5148\u6838\u5bf9\u5f53\u524d\u4efb\u52a1\u3002\u672c\u9875\u4e0d\u4f1a\u81ea\u52a8\u91cd\u65b0\u63d0\u4ea4\u8be5\u6279\u6b21" : run.state === "waiting" ? "\u53ef\u5904\u7406\u5185\u5bb9\u5df2\u4fdd\u7559\uff0c\u8bf7\u5728\u5c0f\u745c\u4e2d\u6838\u5bf9\u5f85\u529e\u53ca\u539f\u6587\u4f4d\u7f6e" : run.state === "paused" ? "\u5df2\u4fdd\u7559\u5f53\u524d\u7ed3\u679c\uff0c\u7ee7\u7eed\u540e\u4ece\u5df2\u4fdd\u5b58\u8fdb\u5ea6\u63a8\u8fdb" : run.state === "completed" ? "\u7ed3\u679c\u5df2\u4fdd\u5b58\uff0c\u53ef\u524d\u5f80\u9700\u6c42\u786e\u8ba4\u67e5\u770b" : run.state === "cancelled" ? "\u540e\u7eed\u5904\u7406\u5df2\u505c\u6b62\uff0c\u539f\u6587\u548c\u5df2\u4fdd\u5b58\u7ed3\u679c\u4fdd\u7559" : "\u540e\u53f0\u72b6\u6001\u81ea\u52a8\u540c\u6b65\uff1b\u6279\u6b21\u5b8c\u6210\u4ee5\u5df2\u4fdd\u5b58\u7ed3\u679c\u4e3a\u51c6"}</p>
    </>
  );
  return detailed ? <div className="jadera-tender-progress detailed" data-tender-progress="detail">{content}</div> : <Card className="jadera-tender-progress" data-tender-progress="main" data-state={run?.state || "submitting"}>{content}</Card>;
}
