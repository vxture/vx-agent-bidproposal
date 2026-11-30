"use client";
import React, {
  Children,
  cloneElement,
  createContext,
  isValidElement,
  useContext,
  type AnchorHTMLAttributes,
  type ReactElement,
  type ReactNode,
} from "react";
import {
  Icon,
  Progress,
  ShellSidebarNav,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@vxture/design-system";
import { workflowStageIcons } from "./workflow-icons";
export interface WorkflowStep {
  id: string;
  label: string;
  state?: "pending" | "active" | "complete" | "blocked";
  startedAt?: string;
  completedAt?: string;
}
const labels = {
  pending: "\u672a\u5f00\u59cb",
  active: "\u8fdb\u884c\u4e2d",
  complete: "\u5df2\u5b8c\u6210",
  blocked: "\u5f85\u5904\u7406",
};
const Context = createContext<{
  steps: WorkflowStep[];
  collapsed: boolean;
  versionSelector?: ReactNode;
  completeness?: number;
  onNavigate?: (href: string) => void;
}>({
  steps: [],
  collapsed: false,
});
const time = (value?: string) =>
  value
    ? new Date(value).toLocaleTimeString("zh-CN", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      })
    : "\u2014";
const duration = (start?: string, end?: string) => {
  if (!start || !end) return "\u2014";
  const seconds = Math.max(0, Math.round((Date.parse(end) - Date.parse(start)) / 1000));
  return seconds < 60 ? seconds + " \u79d2" : Math.round(seconds / 60) + " \u5206\u949f";
};
const fullTime = (value?: string) => {
  if (!value || !Number.isFinite(Date.parse(value))) return "\u2014";
  const date = new Date(value);
  return (
    date.toLocaleDateString("zh-CN", {
      year: "numeric",
      month: "long",
      day: "numeric",
    }) +
    " - " +
    date.toLocaleTimeString("zh-CN", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    })
  );
};
const fullDuration = (start?: string, end?: string) => {
  if (!start || !end) return "\u2014";
  const seconds = Math.max(0, Math.round((Date.parse(end) - Date.parse(start)) / 1000));
  if (!Number.isFinite(seconds)) return "\u2014";
  return (
    Math.floor(seconds / 3600) +
    " \u5c0f\u65f6 " +
    Math.floor((seconds % 3600) / 60) +
    " \u5206\u949f " +
    (seconds % 60) +
    " \u79d2"
  );
};
function WorkflowLink({ href, children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement>) {
  const { steps, collapsed, versionSelector, completeness, onNavigate } = useContext(Context),
    index = steps.findIndex((step) => href?.endsWith("/" + step.id)),
    step = steps[index];
  const click: AnchorHTMLAttributes<HTMLAnchorElement>["onClick"] = (event) => {
    props.onClick?.(event);
    if (
      !event.defaultPrevented &&
      onNavigate &&
      href &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.shiftKey &&
      !event.altKey &&
      event.button === 0
    ) {
      event.preventDefault();
      onNavigate(href);
    }
  };
  if (href?.endsWith("/versions") && versionSelector) return <>{versionSelector}</>;
  if (!step)
    return (
      <a href={href} {...props} onClick={click}>
        {children}
        {href?.endsWith("/overview") && !collapsed && completeness !== undefined && (
          <span
            className="jadera-settings-complete"
            data-complete={completeness === 5}
            title={"\u57fa\u672c\u7f16\u5236\u8981\u6c42 " + completeness + "/5"}
          >
            <span
              style={{
                background: `conic-gradient(var(--bidproposal-completeness-color, var(--primary)) ${completeness * 72}deg, var(--muted) 0)`,
              }}
            />
            {Math.round((completeness / 5) * 100)}%
          </span>
        )}
      </a>
    );
  const parts = Children.map(children, (child, childIndex) => {
    if (!isValidElement(child)) return child;
    const element = child as ReactElement<Record<string, unknown>>;
    if (childIndex !== 0) return child;
    return cloneElement(
      element,
      {},
      <span className={"jadera-flow-symbol " + (props["aria-current"] ? "selected" : "")}>
        {collapsed ? (
          step.state === "complete" ? (
            <Icon name="check" size="sm" />
          ) : (
            index + 1
          )
        ) : (
          (element.props.children as ReactNode)
        )}
      </span>,
    );
  });
  return (
    <div
      className={
        "jadera-flow-item " +
        (collapsed ? "collapsed " : "") +
        (step.state || "pending")
      }
    >
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <a
              href={href}
              {...props}
              onClick={click}
              aria-label={
                step.label + " \u00b7 " + labels[step.state || "pending"]
              }
            >
              <span className="jadera-flow-entry">
                {parts}
                {!collapsed && (
                  <span className="jadera-flow-status">
                    {labels[step.state || "pending"]}
                  </span>
                )}
              </span>
              <span
                className="jadera-step-time"
                aria-label={step.label + "\u7684\u73af\u8282\u65f6\u95f4"}
              >
                <span className="jadera-step-range">
                  <span>
                    <Icon name="play" size="xs" />
                    <time dateTime={step.startedAt}>
                      {time(step.startedAt)}
                    </time>
                  </span>
                  <span>
                    <Icon name="stop" size="xs" />
                    <time dateTime={step.completedAt}>
                      {time(step.completedAt)}
                    </time>
                  </span>
                </span>
                <span className="jadera-step-duration" title={"\u8017\u65f6"}>
                  <Icon name="timer" size="xs" />
                  {duration(step.startedAt, step.completedAt)}
                </span>
              </span>
            </a>
          </TooltipTrigger>
          <TooltipContent side="right" className="jadera-step-time-tooltip">
            <div>{"\u5f00\u59cb\uff1a" + fullTime(step.startedAt)}</div>
            <div>{"\u5b8c\u6210\uff1a" + fullTime(step.completedAt)}</div>
            <div>
              {"\u8017\u65f6\uff1a" +
                fullDuration(step.startedAt, step.completedAt)}
            </div>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    </div>
  );
}
export function WorkflowNavigation({
  steps,
  projectId,
  activeId,
  collapsed,
  onToggle,
  pending,
  versionSelector,
  completeness,
  onNavigate,
  stageHref,
}: {
  steps: WorkflowStep[];
  projectId: string;
  activeId: string;
  collapsed: boolean;
  onToggle: () => void;
  pending: number;
  versionSelector?: ReactNode;
  completeness?: number;
  onNavigate?: (href: string) => void;
  stageHref?: (stage: string) => string;
}) {
  const completed = steps.filter((step) => step.state === "complete").length,
    current = steps.find((step) => step.id === activeId);
  const total = steps.reduce(
    (sum, step) =>
      sum +
      (step.startedAt && step.completedAt
        ? Math.max(0, Date.parse(step.completedAt) - Date.parse(step.startedAt))
        : 0),
    0,
  );
  return (
    <Context.Provider value={{ steps, collapsed, versionSelector, completeness, onNavigate }}>
      <div
        className={"jadera-workflow-navigation " + (versionSelector ? "with-versions" : "")}
        data-collapsed={collapsed}
      >
        <ShellSidebarNav
          domainName=""
          sections={[
            {
              title: "\u7f16\u5236\u7248\u672c",
              items: [
                ...(versionSelector
                  ? [
                      {
                        href: "#ws/" + projectId + "/versions",
                        label: "\u7f16\u5236\u7248\u672c",
                        icon: "stack" as const,
                      },
                    ]
                  : []),
                {
                  href: "#ws/" + projectId + "/overview",
                  label: "\u7248\u672c\u8be6\u60c5",
                  icon: "settings",
                },
              ],
            },
            {
              title: "\u7f16\u5236\u6d41\u7a0b",
              items: steps.map((step, i) => ({
                href: stageHref?.(step.id) || "#ws/" + projectId + "/product/" + step.id,
                label: step.label,
                icon: workflowStageIcons[i]!,
              })),
            },
          ]}
          collapsed={collapsed}
          onToggleCollapsed={onToggle}
          isActive={(href) => href.endsWith("/" + activeId)}
          linkComponent={WorkflowLink}
          storageKeyPrefix="jadera-workflow"
          labels={{
            collapseNav: "\u6536\u8d77\u6d41\u7a0b\u5bfc\u822a",
            expandNav: "\u5c55\u5f00\u6d41\u7a0b\u5bfc\u822a",
            collapseAllGroups: "\u6536\u8d77\u5168\u90e8\u5206\u7ec4",
            expandAllGroups: "\u5c55\u5f00\u5168\u90e8\u5206\u7ec4",
          }}
          footer={
            !collapsed ? (
              <div className="jadera-flow-footer">
                <div>
                  <span>
                    {"\u9879\u76ee\u8fdb\u5c55 "}
                    <strong>{completed} / 6</strong>
                  </span>
                  <span title={"\u5df2\u5b8c\u6210\u73af\u8282\u7d2f\u8ba1\u8017\u65f6"}>
                    <Icon name="timer" size="xs" />
                    {total ? Math.round(total / 60000) + " \u5206\u949f" : "\u2014"}
                  </span>
                </div>
                <Progress value={(completed / 6) * 100} />
                <p>
                  {current?.label || "\u7f16\u5199\u914d\u7f6e"}
                  {pending
                    ? " \u00b7 " + pending + " \u9879\u5f85\u786e\u8ba4"
                    : " \u00b7 \u6309\u73af\u8282\u7ee7\u7eed\u7f16\u5236"}
                </p>
              </div>
            ) : (
              <span
                className="jadera-collapsed-progress"
                title={"\u9879\u76ee\u8fdb\u5c55 " + completed + " / 6"}
              >
                {completed}/6
              </span>
            )
          }
        />
      </div>
    </Context.Provider>
  );
}
