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
  saveState?: "saved" | "pending" | "saving" | "error";
  unsaved?: boolean;
}
const stateLabels = {
  pending: "\u5f85\u5f00\u59cb",
  active: "\u8fdb\u884c\u4e2d",
  blocked: "\u9700\u5904\u7406",
  complete: "\u5df2\u5b8c\u6210",
};
const executionLabels = {
  idle: "",
  running: "\u5904\u7406\u4e2d",
  waiting: "\u5f85\u4f60\u5904\u7406",
  paused: "\u5df2\u6682\u505c",
  error: "\u9700\u91cd\u8bd5",
};
type CurrentStage = WorkflowStatus["items"][number];
function StageState({ current, label }: { current?: CurrentStage; label?: string }) {
  const state = current?.unavailable
    ? "\u72b6\u6001\u5f85\u6838\u5bf9"
    : current?.stale
      ? "\u9700\u66f4\u65b0"
      : label ||
        (current?.execution && current.execution !== "idle"
          ? executionLabels[current.execution]
          : current
            ? stateLabels[current.state]
            : "\u6b63\u5728\u6838\u5bf9");
  return (
    <span className="jadera-workflow-state">
      <Badge
        variant="secondary"
        data-workflow-state
        title={[
          current?.reason,
          current?.historicalCompletedAt
            ? "\u4e0a\u6b21\u5b8c\u6210\uff1a" +
              new Date(current.historicalCompletedAt).toLocaleString("zh-CN")
            : "",
        ]
          .filter(Boolean)
          .join("\n")}
      >
        {state}
      </Badge>
    </span>
  );
}

/** The persistent version shell owns this header; only its facts change by stage. */
export function WorkflowContext({
  section,
  name,
  shortName,
  versionLabel,
  versionNumber,
  status,
  statusLabel,
  summary,
  requests,
  onProjects,
}: {
  section: string;
  name: string;
  shortName?: string;
  versionLabel?: string;
  versionNumber?: number;
  status?: WorkflowStatus;
  statusLabel?: string;
  summary?: ReactNode;
  requests?: ReactNode;
  onProjects(): void;
}) {
  const index = Math.max(
    0,
    WORKFLOW_STAGES.findIndex((s) => s.id === section),
  );
  const stage = WORKFLOW_STAGES[index]!;
  const current = status?.items.find((s) => s.id === section);
  const version = [versionNumber ? "V" + String(versionNumber).padStart(2, "0") : "", versionLabel]
    .filter(Boolean)
    .join(" \u00b7 ");
  return (
    <div className="jadera-workflow-context" data-workflow-context={stage.id}>
      <div className="jadera-workflow-context-identity">
        <div className="jadera-workflow-context-title" title={stage.label}>
          <Icon name={workflowStageIcons[index]} size="sm" />
          <h1 title={stage.description}>{stage.label}</h1>
        </div>
        <div className="jadera-workflow-context-project">
          <button type="button" onClick={onProjects} title={name}>
            {shortName || name}
          </button>
        </div>
        {version ? (
          <span className="jadera-workflow-context-version" title={name + "\n" + version}>
            {version}
          </span>
        ) : null}
      </div>
      <div className="jadera-workflow-context-progress" aria-live="polite">
        <StageState current={current} label={statusLabel} />
        {summary ? <span className="jadera-workflow-context-summary">{summary}</span> : null}
      </div>
      {requests ? <div className="jadera-workflow-context-requests">{requests}</div> : null}
    </div>
  );
}
export function WorkflowStage({
  section,
  presentation,
  children,
  onAction,
  onStage,
  embedded = false,
}: {
  section: string;
  presentation?: WorkflowPresentation;
  children: ReactNode;
  onAction(id: string): void;
  onStage(id: string): void;
  embedded?: boolean;
}) {
  const index = WORKFLOW_STAGES.findIndex((s) => s.id === section),
    stage = WORKFLOW_STAGES[Math.max(0, index)]!;
  const current = presentation?.status?.items.find((s) => s.id === section);
  const controls = presentation?.section === section ? presentation.controls : [];
  const next = current?.valid
    ? WORKFLOW_STAGES[index + 1]?.id
    : current?.target !== section
      ? current?.target
      : undefined;
  const recommended = presentation?.status?.recommended;
  const target =
    current?.valid && recommended !== section
      ? recommended
      : next || (recommended !== section ? recommended : undefined);
  const targetLabel = WORKFLOW_STAGES.find((s) => s.id === target)?.label;
  const primary =
    current?.valid && target
      ? undefined
      : controls.filter((c) => c.primary && !c.disabled).at(-1)?.id;
  return (
    <section
      className="jadera-workflow-stage"
      data-workflow-stage={stage.id}
      data-embedded={embedded || undefined}
    >
      {!embedded ? (
        <ProposalSectionHeading
          icon={workflowStageIcons[Math.max(0, index)]}
          title={stage.label}
          description={stage.description}
          action={<StageState current={current} />}
        />
      ) : null}
      {!embedded || current?.stale || current?.unavailable ? (
        <div
          className="jadera-workflow-notice"
          role="status"
          data-stale={current?.stale || undefined}
        >
          <span>
            {current?.reason ||
              "\u6b63\u5728\u8bfb\u53d6\u672c\u7248\u8fdb\u5c55\uff0c\u5df2\u6709\u5185\u5bb9\u4fdd\u6301\u53ef\u67e5\u770b\u3002"}
            {current && current.count > 0
              ? " \u00b7 " + current.count + " \u9879\u5f85\u5904\u7406"
              : ""}
          </span>
          {current?.unavailable || !presentation?.status ? (
            <Button
              size="xl"
              variant="secondary"
              onClick={() => onAction("workflow-status-refresh")}
            >
              {"\u91cd\u8bd5"}
            </Button>
          ) : null}
        </div>
      ) : null}
      {children}
      <footer className="jadera-workflow-actions">
        <span className="jadera-workflow-preservation">
          {presentation?.saveState === "error"
            ? "\u4fdd\u5b58\u5931\u8d25\uff0c\u672c\u5730\u4fee\u6539\u5df2\u4fdd\u7559"
            : presentation?.unsaved
              ? "\u6b63\u6587\u4fee\u6539\u5c1a\u672a\u4fdd\u5b58"
              : presentation?.saveState === "pending" || presentation?.saveState === "saving"
                ? "\u6b63\u5728\u4fdd\u5b58\u2026"
                : current?.stale
                  ? "\u5df2\u6709\u6b63\u6587\u4e0e\u5386\u53f2\u6210\u679c\u4fdd\u7559"
                  : ""}
        </span>
        {presentation?.saveState === "error" ? (
          <Button size="xl" variant="secondary" onClick={() => onAction("workflow-save-retry")}>
            {"\u91cd\u8bd5\u4fdd\u5b58"}
          </Button>
        ) : null}
        <div>
          {controls.map((c) => (
            <Button
              key={c.id}
              size="xl"
              variant={c.id === primary ? "default" : "secondary"}
              disabled={c.disabled}
              onClick={() => onAction(c.id)}
            >
              {c.label}
            </Button>
          ))}
          {target && targetLabel ? (
            <Button
              size="xl"
              variant={current?.valid ? "default" : "secondary"}
              onClick={() => onStage(target)}
            >
              {current?.valid ? "\u7ee7\u7eed\uff1a" : "\u524d\u5f80\uff1a"}
              {targetLabel}
              <Icon name="arrow-right" size="xs" />
            </Button>
          ) : null}
        </div>
      </footer>
    </section>
  );
}
