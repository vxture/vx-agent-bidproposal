"use client";
import React from "react";
import { Badge, Button, Card, Icon, Progress } from "@vxture/design-system";
import { tenderMessage, tenderProgress } from "./tender-progress.mjs";

export function TenderProgress({ session, detailed = false }) {
  const progress = tenderProgress(session.tender), run = session.tender?.run;
  const action = session.snapshot.tenderAction;
  if (!progress && !action) return null;
  const submitting = !!action;
  const busy = !session.tenderError && (submitting || run?.state === "running");
  const status = session.tenderError ? "\u72b6\u6001\u540c\u6b65\u5931\u8d25" : submitting ? "\u6b63\u5728\u63d0\u4ea4\u64cd\u4f5c" : progress.state;
  const content = (
    <>
      <div className="jadera-tender-progress-heading">
        <span className="jadera-tender-progress-mark"><Icon name={busy ? "spinner" : run?.state === "completed" ? "check" : "sparkle"} size="lg" className={busy ? "animate-spin motion-reduce:animate-none" : ""} /></span>
        <div><p role="status" aria-live="polite">{status}</p><h2>{submitting ? "\u7b49\u5f85\u5c0f\u745c\u63a5\u6536\u64cd\u4f5c" : progress.title}</h2></div>
        {!detailed ? <Button variant="secondary" onClick={() => session.runtime.openAssistant?.()}>{"\u67e5\u770b\u8be6\u7ec6\u8fdb\u5c55"}</Button> : null}
      </div>
      {progress ? <>
        <div className="jadera-tender-progress-metric"><strong>{progress.meter.completed}<small> / {progress.meter.total}</small></strong><span>{progress.meter.label}</span>{progress.issues ? <Badge variant="secondary">{progress.issues + " \u9879\u5f85\u5904\u7406"}</Badge> : null}</div>
        {progress.meter.total ? <Progress value={progress.meter.completed / progress.meter.total * 100} aria-label={progress.meter.label} /> : null}
        <ol className="jadera-tender-progress-flow" aria-label={"\u89e3\u8bfb\u6267\u884c\u6d41\u7a0b"}>
          {progress.steps.map((step, index) => <li key={step.id} data-state={step.state} aria-current={step.state === "current" ? "step" : undefined}><span>{step.state === "done" ? <Icon name="check" size="xs" /> : index + 1}</span><div><strong>{step.title}</strong><p>{step.detail}</p></div></li>)}
        </ol>
        {detailed ? <div className="jadera-tender-progress-files">{progress.files.map((file) => <div key={file.id}><strong>{file.name}</strong><p>{file.units ? file.units + " \u4e2a\u539f\u6587\u5355\u5143" : "\u7b49\u5f85\u539f\u6587\u8bfb\u53d6"}</p>{["analysis", "verification"].map((kind) => file.work?.[kind] ? <p key={kind}>{(kind === "analysis" ? "AI \u63d0\u53d6 " : "\u539f\u6587\u6838\u9a8c ") + file.work[kind].completed + "/" + file.work[kind].total + " \u6279\u6b21"}</p> : null)}</div>)}</div> : null}
      </> : null}
      {session.tenderError ? <p role="alert">{session.tenderError}</p> : null}
      {run?.error && ["waiting", "error", "failed"].includes(run.state) ? <p role="alert">{tenderMessage(run.error)}</p> : null}
      <p className="jadera-tender-progress-note">{submitting ? "\u64cd\u4f5c\u786e\u8ba4\u524d\u4e0d\u4f1a\u663e\u793a\u4e3a\u5df2\u5f00\u59cb" : run.state === "waiting" ? "\u53ef\u5904\u7406\u5185\u5bb9\u5df2\u4fdd\u7559\uff0c\u8bf7\u5728\u5c0f\u745c\u4e2d\u6838\u5bf9\u5f85\u529e\u53ca\u539f\u6587\u4f4d\u7f6e" : run.state === "paused" ? "\u5df2\u4fdd\u7559\u5f53\u524d\u7ed3\u679c\uff0c\u7ee7\u7eed\u540e\u4ece\u5df2\u4fdd\u5b58\u8fdb\u5ea6\u63a8\u8fdb" : run.state === "completed" ? "\u7ed3\u679c\u5df2\u4fdd\u5b58\uff0c\u53ef\u524d\u5f80\u9700\u6c42\u786e\u8ba4\u67e5\u770b" : run.state === "cancelled" ? "\u540e\u7eed\u5904\u7406\u5df2\u505c\u6b62\uff0c\u539f\u6587\u548c\u5df2\u4fdd\u5b58\u7ed3\u679c\u4fdd\u7559" : "\u540e\u53f0\u6301\u7eed\u5904\u7406\uff0c\u8fdb\u5c55\u81ea\u52a8\u540c\u6b65\uff1b\u4e0d\u5fc5\u4fdd\u6301\u5c0f\u745c\u5c55\u5f00"}</p>
    </>
  );
  return detailed ? <div className="jadera-tender-progress detailed" data-tender-progress="detail">{content}</div> : <Card className="jadera-tender-progress" data-tender-progress="main" data-state={run?.state || "submitting"}>{content}</Card>;
}
