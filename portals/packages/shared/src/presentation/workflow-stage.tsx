"use client";
import React, { type ReactNode } from "react";
import { Badge, Button, Icon } from "@vxture/design-system";
import { WORKFLOW_STAGES, type WorkflowStatus } from "@bidproposal/workbench/workflow-status";
import { ProposalSectionHeading } from "./proposal-heading";
import { workflowStageIcons } from "./workflow-icons";

export interface WorkflowPresentation {
  section: string;
  status?: WorkflowStatus;
  controls: { id: string; label: string; disabled: boolean; primary: boolean }[];
  saveState?: 'saved' | 'pending' | 'saving' | 'error';
  unsaved?: boolean;
}
export function readWorkflowPresentation(value: unknown): WorkflowPresentation | undefined {
  if (!value || typeof value !== "object") return;
  const v = value as WorkflowPresentation;
  const ids = WORKFLOW_STAGES.map((s) => s.id);
  if (!ids.includes(v.section) || !Array.isArray(v.controls) || v.controls.length > 6 || v.controls.some((c) => !c || typeof c.id !== "string" || c.id.length > 80 || typeof c.label !== "string" || c.label.length > 160 || typeof c.disabled !== "boolean" || typeof c.primary !== "boolean")) return;
  if (v.status && (v.status.schemaVersion !== 1 || !ids.includes(v.status.recommended) || !Array.isArray(v.status.items) || v.status.items.length !== 6 || v.status.items.some((s, i) => !s || s.id !== ids[i] || !ids.includes(s.target) || !["pending", "active", "blocked", "complete"].includes(s.state) || typeof s.valid !== "boolean" || typeof s.reason !== "string" || s.reason.length > 240 || !Number.isSafeInteger(s.count) || s.count < 0 || (s.execution !== undefined && !["idle", "running", "waiting", "paused", "error"].includes(s.execution))))) return;
  if (v.saveState && !['saved', 'pending', 'saving', 'error'].includes(v.saveState)) return;
  return { section: v.section, status: v.status, controls: v.controls, saveState: v.saveState, unsaved: v.unsaved === true };
}
const stateLabels = {
  pending: "\u5f85\u5f00\u59cb", active: "\u5f85\u5904\u7406", blocked: "\u9700\u5904\u7406", complete: "\u5df2\u5b8c\u6210",
};
const executionLabels = { idle: '', running: '\u540e\u53f0\u8fd0\u884c\u4e2d', waiting: '\u4efb\u52a1\u7b49\u5f85\u786e\u8ba4', paused: '\u4efb\u52a1\u5df2\u6682\u505c', error: '\u4efb\u52a1\u9700\u91cd\u8bd5' };
export function WorkflowStage({ section, presentation, children, onAction, onStage }: {
  section: string; presentation?: WorkflowPresentation; children: ReactNode;
  onAction(id: string): void; onStage(id: string): void;
}) {
  const index = WORKFLOW_STAGES.findIndex((s) => s.id === section), stage = WORKFLOW_STAGES[Math.max(0, index)]!;
  const current = presentation?.status?.items.find((s) => s.id === section);
  const controls = presentation?.section === section ? presentation.controls : [];
  const next = current?.valid ? WORKFLOW_STAGES[index + 1]?.id : current?.target !== section ? current?.target : undefined;
  const recommended = presentation?.status?.recommended;
  const target = current?.valid && recommended !== section ? recommended : next || (recommended !== section ? recommended : undefined);
  const targetLabel = WORKFLOW_STAGES.find((s) => s.id === target)?.label;
  const primary = current?.valid && target ? undefined : controls.filter((c) => c.primary && !c.disabled).at(-1)?.id;
  return <section className="jadera-workflow-stage" data-workflow-stage={stage.id}>
    <ProposalSectionHeading icon={workflowStageIcons[Math.max(0, index)]} title={stage.label} description={stage.description} action={
      <div className="flex items-center gap-xs"><Badge variant="secondary" title={current?.historicalCompletedAt ? "\u4e0a\u6b21\u5b8c\u6210\uff1a" + new Date(current.historicalCompletedAt).toLocaleString('zh-CN') : undefined}>{current ? stateLabels[current.state] : "\u6b63\u5728\u6838\u5bf9\u72b6\u6001"}</Badge>{current?.execution && current.execution !== 'idle' ? <Badge variant="secondary">{executionLabels[current.execution]}</Badge> : null}</div>
    } />
    <div className="jadera-workflow-notice" role="status" data-stale={current?.stale || undefined}>
      <span>{current?.reason || "\u6b63\u5728\u8bfb\u53d6\u672c\u7248\u8fdb\u5c55\uff0c\u5df2\u6709\u5185\u5bb9\u4fdd\u6301\u53ef\u67e5\u770b\u3002"}{current && current.count > 0 ? " \u00b7 " + current.count + " \u9879\u5f85\u5904\u7406" : ""}</span>
      {current?.unavailable || !presentation?.status ? <Button size="xl" variant="secondary" onClick={() => onAction("workflow-status-refresh")}>{"\u91cd\u8bd5"}</Button> : null}
    </div>
    {children}
    <footer className="jadera-workflow-actions">
      <span className="jadera-workflow-preservation">{presentation?.saveState === 'error' ? "\u4fdd\u5b58\u5931\u8d25\uff0c\u672c\u5730\u4fee\u6539\u5df2\u4fdd\u7559" : presentation?.unsaved ? "\u6b63\u6587\u4fee\u6539\u5c1a\u672a\u4fdd\u5b58" : presentation?.saveState === 'pending' || presentation?.saveState === 'saving' ? "\u6b63\u5728\u4fdd\u5b58\u2026" : current?.stale ? "\u5df2\u6709\u6b63\u6587\u4e0e\u5386\u53f2\u6210\u679c\u4fdd\u7559" : "\u5f53\u524d\u7f16\u5236\u7248\u672c"}</span>
      {presentation?.saveState === 'error' ? <Button size="xl" variant="secondary" onClick={() => onAction('workflow-save-retry')}>{"\u91cd\u8bd5\u4fdd\u5b58"}</Button> : null}
      <div>{controls.map((c) => <Button key={c.id} size="xl" variant={c.id === primary ? "default" : "secondary"} disabled={c.disabled} onClick={() => onAction(c.id)}>{c.label}</Button>)}
        {target && targetLabel ? <Button size="xl" variant={current?.valid ? "default" : "secondary"} onClick={() => onStage(target)}>{current?.valid ? "\u7ee7\u7eed\uff1a" : "\u524d\u5f80\uff1a"}{targetLabel}<Icon name="arrow-right" size="xs" /></Button> : null}
      </div>
    </footer>
  </section>;
}
