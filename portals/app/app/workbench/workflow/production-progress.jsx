"use client";
import React from "react";
import { Badge, Button, Card, Icon, Progress } from "@vxture/design-system";
import { checked } from "@bidproposal/workbench/models";
import { useWritingWorkspace } from "./provider";
import { StreamActivity } from "./task-diagnostics";
import { tenderProgress } from "./tender-progress.mjs";
const stages = [["analysis", "\u4f9d\u636e\u89e3\u8bfb"], ["planning", "\u76ee\u5f55\u89c4\u5212"], ["evidence", "\u8d44\u6599\u5339\u914d"], ["writing", "\u6b63\u6587\u7f16\u5199"], ["review", "\u5ba1\u6838\u4fee\u8ba2"], ["output", "\u751f\u6210\u6210\u679c"]];
const stateNames = { running: "\u6b63\u5728\u63a8\u8fdb", waiting: "\u7b49\u5f85\u4f60\u5904\u7406", error: "\u9700\u8981\u5904\u7406", paused: "\u5df2\u6682\u505c", cancelled: "\u5df2\u53d6\u6d88", completed: "\u6210\u679c\u5df2\u751f\u6210" };
export function ProductionProgress({ detailed = false }) {
  const context = useWritingWorkspace();
  if (!context) return null;
  const { session, snapshot } = context;
  return <ProductionProgressContent session={session} snapshot={snapshot} detailed={detailed}/>;
}
export function ProductionProgressContent({ session, snapshot, detailed = false }) {
  const data = session.production, run = data?.run;
  if (!run) return null;
  const blocked = snapshot.busy || snapshot.dirty, index = stages.findIndex(([id]) => id === run?.phase);
  const current = data.phaseProgress || data.progress?.find((entry) => entry.current);
  const scoped=session.tender?.run?.reviewRetry?.state==='running';
  const childActive=run.state==='paused' && (scoped || tenderProgress(session.tender)?.processing);
  const command = (action) => session.productionCommand(action);
  const download = (file) => session.perform(async () => {
    const ticket = checked(await session.runtime.request("POST", file.requestPath, {}));
    const link = document.createElement("a"); link.href = session.runtime.downloadUrl(ticket.path); document.body.append(link); link.click(); link.remove();
  });
  return <Card className={"jadera-tender-progress" + (detailed ? " detailed" : "")} data-production-progress>
    <div className="jadera-tender-progress-heading"><Icon name="sparkle" size="md"/><div><strong>{"\u5c0f\u745c\u00b7\u81ea\u52a8\u7f16\u5236\u5230\u6210\u679c"}</strong></div>{run ? <Badge variant="secondary">{childActive ? scoped ? '\u603b\u6d41\u7a0b\u5df2\u6682\u505c\uff0c\u6240\u9009\u7591\u70b9\u590d\u6838\u4e2d' : '\u603b\u6d41\u7a0b\u5df2\u6682\u505c\uff0c\u9636\u6bb5\u4efb\u52a1\u5904\u7406\u4e2d' : stateNames[run.state]}</Badge> : null}</div>
    <>
      <ol className="jadera-tender-progress-flow">{stages.map(([id, title], n) => <li key={id} data-state={run.state === "completed" || n < index ? "done" : n === index ? "current" : "pending"}><span>{n + 1}</span><strong>{title}</strong></li>)}</ol>
      <p role="status">{run.message || data.title}</p>
      {data.recovery?.reason ? <p>{data.recovery.reason}</p> : null}
      {current ? <><Progress value={current.completed / Math.max(current.total, 1) * 100} aria-label={data.title}/><p>{current.completed + " / " + current.total + " " + (current.label || "\u4e2a\u4efb\u52a1\u5df2\u4fdd\u5b58")}</p>{current.current && run.state === "running" ? <p>{current.current.reason || (current.current.driver === "running" ? "AI \u8c03\u7528\u6b63\u5728\u6267\u884c" : current.current.driver === "queued" ? "\u7b49\u5f85\u8c03\u5ea6" : "\u6b63\u5728\u6838\u5bf9\u4efb\u52a1\u72b6\u6001")}</p> : null}</> : null}
      <div className="jadera-tender-controls">
        {run.state === "running" || childActive ? <Button variant="secondary" disabled={blocked} onClick={() => command("pause")}>{"\u6682\u505c"}</Button> : null}
        {data.recovery && !scoped ? <Button disabled={blocked} onClick={() => command(data.recovery.action)}>{data.recovery.label}</Button> : null}
        {!data.recovery && !scoped && ["paused", "waiting"].includes(run.state) ? <Button disabled={blocked} onClick={() => command("resume")}>{"\u5904\u7406\u540e\u7ee7\u7eed"}</Button> : null}
        {!data.recovery && run.state === "error" ? <Button disabled={blocked} onClick={() => command("retry")}>{"\u6838\u5bf9\u540e\u91cd\u8bd5"}</Button> : null}
        {data.files.map((file) => <Button key={file.format} disabled={blocked} onClick={() => download(file)}><Icon name="download" size="sm"/>{file.format.toUpperCase()}</Button>)}
        {!detailed ? <Button variant="ghost" onClick={() => session.runtime.openAssistant?.()}>{"\u67e5\u770b\u8be6\u7ec6\u8fdb\u5c55"}</Button> : null}
      </div>
    </>
    {run.phase !== "analysis" ? <StreamActivity current={data.progress?.find(item => item?.current?.driver === "running" && item.current.trace?.stream)?.current || data.progress?.find(item => item?.current?.trace?.stream)?.current} /> : null}
    {session.productionError ? <p role="alert">{session.productionError}</p> : null}
  </Card>;
}
