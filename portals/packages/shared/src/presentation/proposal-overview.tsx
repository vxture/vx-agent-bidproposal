"use client";
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type ComponentProps,
} from "react";
import {
  ActionMenu,
  Button,
  Badge,
  ContentWidthContainer,
  DetailList,
  DetailPageTemplate,
  DetailRow,
  Drawer,
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  EmptyState,
  Icon,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsList,
  TabsTrigger,
  ViewHeader,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@vxture/design-system";
import { ProposalSectionHeading } from "./proposal-heading";
import { ResourcePersonLabel } from "./resource-person";
import {
  SUPPLIER_MODE_LABELS,
  supplierMode,
  type CompilationList,
  type CompilationVersion,
} from "../compilations";
import {
  versionBidIdentity,
  type ProposalSnapshot,
  type ProposalVersionOverview,
  type VersionSnapshot,
} from "../proposal-configuration";

/** Uses the published 32px DS control size for overview action groups. */
function OverviewActionMenu({
  label,
  items,
  disabled,
}: ComponentProps<typeof ActionMenu>) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-xl"
          className="jadera-overview-more-action"
          aria-label={label}
          disabled={disabled}
        >
          <Icon name="more-vertical" size="lg" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {items.map((item) => (
          <div key={item.id}>
            {item.separatorBefore && <DropdownMenuSeparator />}
            <DropdownMenuItem
              className="min-h-control-xl"
              disabled={item.disabled}
              onSelect={item.onSelect}
              title={item.hint}
            >
              {item.icon && <Icon name={item.icon} size="sm" />}
              {item.label}
            </DropdownMenuItem>
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export type ProposalDetailTab = "configuration" | "materials" | "results";
const dateText = (value?: string) =>
  value && Number.isFinite(Date.parse(value))
    ? new Date(value).toLocaleString("zh-CN", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
        timeZone: "Asia/Shanghai",
      })
    : "\u6682\u65e0\u6d3b\u52a8\u8bb0\u5f55";
const volumeLabels = {
  combined: "\u7efc\u5408\u6807",
  technical: "\u6280\u672f\u6807",
  commercial: "\u5546\u52a1\u6807",
};
const qualityLabels = {
  low: "\u8f83\u4f4e\u8d28\u91cf",
  normal: "\u6807\u51c6\u8d28\u91cf",
  high: "\u8f83\u9ad8\u8d28\u91cf",
  "very-high": "\u66f4\u9ad8\u8d28\u91cf",
};
const roles: Record<string, string> = {
  tender: "\u62db\u6807\u6587\u4ef6",
  attachment: "\u9644\u4ef6",
  clarification: "\u8865\u9057\uff0f\u6f84\u6e05",
  template: "\u6392\u7248\u6a21\u677f",
};
const versionName = (item: CompilationVersion) => {
  const code = "V" + String(item.number).padStart(2, "0"),
    name = item.label.trim();
  const suffix = name.replace(
    new RegExp(
      "^v0*" + item.number + "(?=$|\\s|[\\u00b7:.-])\\s*[\\u00b7:.-]?\\s*",
      "i",
    ),
    "",
  );
  return suffix ? code + " \u00b7 " + suffix : code;
};

export function ProposalDetailsPage({
  project,
  versions,
  summaries = [],
  sourcesView,
  version,
  selectedId,
  detailOpen = false,
  detailTab = "configuration",
  loadError,
  onEditProject,
  onEditVersion,
  onCreateVersion,
  onSelect,
  onOpen,
  onOpenResults,
  onCancel,
  onCloseVersion,
  onRetry,
  onReloadVersion,
  onArchive,
}: {
  sourcesView?: ReactNode;
  project: ProposalSnapshot;
  versions: CompilationList;
  summaries?: ProposalVersionOverview[];
  version?: VersionSnapshot;
  selectedId?: string;
  detailOpen?: boolean;
  detailTab?: ProposalDetailTab;
  loadError?: string;
  onEditProject(): void;
  onEditVersion(id?: string): void;
  onCreateVersion(sourceId?: string): void;
  onSelect(id: string, tab?: ProposalDetailTab): void;
  onOpen(id: string): void;
  onOpenResults?(id: string): void;
  onCancel(): void;
  onCloseVersion?(): void;
  onRetry?(id: string): Promise<void>;
  onReloadVersion?(): void;
  onArchive?(restore: boolean): Promise<void>;
}) {
  const [infoOpen, setInfoOpen] = useState(false),
    [tab, setTab] = useState<ProposalDetailTab>(detailTab),
    [busy, setBusy] = useState(""),
    [error, setError] = useState(""),
    [now, setNow] = useState(Date.now());
  useEffect(() => {
    setTab(detailTab);
  }, [detailTab, selectedId]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const info = project.value,
    selected = versions.items.find((item) => item.id === selectedId),
    summary = summaries.find((item) => item.id === selectedId);
  const lastSelected = useRef<number | undefined>(undefined);
  if (detailOpen && selected) lastSelected.current = selected.number;
  const focusVersion = (number?: number) =>
    requestAnimationFrame(() => {
      if (number !== undefined)
        document.getElementById("proposal-version-" + number)?.focus();
    });
  const closeDetails = () => {
    if (infoOpen) {
      setInfoOpen(false);
      requestAnimationFrame(() =>
        document.getElementById("proposal-info-trigger")?.focus(),
      );
    } else {
      onCloseVersion?.();
      focusVersion(lastSelected.current);
    }
  };
  const settings = version
    ? {
        ...version.value,
        ...versionBidIdentity(version.value, version.projectSnapshot),
      }
    : undefined;
  const deadline =
    info.deadline && Number.isFinite(Date.parse(info.deadline))
      ? Date.parse(info.deadline)
      : undefined;
  const deadlineHint =
    deadline === undefined
      ? "\u672a\u8bbe\u7f6e"
      : deadline < now
        ? "\u5df2\u622a\u6b62"
        : deadline - now < 86400000
          ? "\u4e0d\u8db3 1 \u5929"
          : "\u5269\u4f59 " +
            Math.ceil((deadline - now) / 86400000) +
            " \u5929";
  const mutate = async (id: string, action: () => Promise<void>) => {
    if (busy) return;
    setBusy(id);
    setError("");
    try {
      await action();
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "\u64cd\u4f5c\u672a\u5b8c\u6210\uff0c\u8bf7\u91cd\u8bd5\u3002",
      );
    } finally {
      setBusy("");
    }
  };
  const configuration = settings
    ? ([
        [
          "\u7248\u672c\u8d1f\u8d23\u4eba",
          <ResourcePersonLabel key="owner" person={version?.owner} />,
        ],
        ["\u6295\u6807\u4e3b\u4f53", settings.bidder],
        ["\u6388\u6743\u4ee3\u8868", settings.authorizedRepresentative],
        [
          "\u54cd\u5e94\u6807\u5305\uff0f\u8303\u56f4",
          settings.lot || "\u5168\u90e8\u6807\u5305",
        ],
        [
          "\u6807\u4e66\u7c7b\u578b",
          volumeLabels[settings.requirements.volume],
        ],
        ["\u76ee\u6807\u9875\u6570", settings.requirements.pages + " \u9875"],
        [
          "\u56fe\u8868\u5bc6\u5ea6",
          {
            none: "\u6587\u5b57\u4e3a\u4e3b",
            selective: "\u9002\u91cf\u56fe\u8868",
            rich: "\u4e30\u5bcc\u56fe\u8868",
          }[settings.requirements.figures],
        ],
        [
          "\u8d28\u91cf\u76ee\u6807",
          {
            low: "\u8f83\u4f4e",
            normal: "\u6807\u51c6",
            high: "\u8f83\u9ad8",
            "very-high": "\u66f4\u9ad8",
          }[settings.requirements.quality],
        ],
        [
          "\u4f9b\u5e94\u5546\u5448\u73b0",
          SUPPLIER_MODE_LABELS[supplierMode(settings.requirements.mode)],
        ],
        ...(settings.requirements.mode === "anonymous"
          ? []
          : [
              [
                "\u4f9b\u5e94\u5546\u8bf4\u660e",
                settings.requirements.providers,
              ],
            ]),
        ["\u7f16\u5236\u8981\u6c42", settings.requirements.brief],
        [
          "\u6210\u679c\u540d\u79f0",
          settings.title || version?.projectSnapshot.name,
        ],
        [
          "\u6587\u4ef6\u540d\u79f0",
          settings.documentName || "\u6295\u6807\u6587\u4ef6",
        ],
        [
          "\u9875\u7709\u9875\u811a",
          settings.pageFurniture?.source === "custom"
            ? "\u672c\u7248\u914d\u7f6e\uff08\u5de6\uff0f\u4e2d\uff0f\u53f3\uff09"
            : "\u6cbf\u7528\u6a21\u677f\u6216\u6807\u51c6\u6837\u5f0f",
        ],
        ...(settings.pageFurniture?.source === "custom"
          ? [
              [
                "\u9875\u7801\u6837\u5f0f",
                {
                  page: "\u7b2c X \u9875",
                  "page-total": "\u7b2c X \u9875 / \u5171 XX \u9875",
                  fraction: "X / XX",
                }[settings.pageFurniture.pageNumberFormat],
              ],
            ]
          : []),
      ] as const)
    : [];
  return (
    <main
      className="jadera-proposal-page jadera-project-overview"
      data-page-scroll
    >
      <ContentWidthContainer className="jadera-proposal-frame">
        <DetailPageTemplate
          className="jadera-project-overview-layout"
          header={
            <ViewHeader
              icon="file-text"
              title={info.shortName || info.name}
              description={[
                info.number,
                info.shortName && info.shortName !== info.name ? info.name : "",
              ]
                .filter(Boolean)
                .join(" \u00b7 ")}
              action={
                <div className="flex items-center gap-sm">
                  {project.archived && (
                    <span className="text-body-small text-muted-foreground">
                      {"\u5df2\u5f52\u6863"}
                    </span>
                  )}
                  <Button size="xl" variant="ghost" onClick={onCancel}>
                    <Icon name="arrow-left" size="sm" />
                    {"\u8fd4\u56de"}
                  </Button>
                  <OverviewActionMenu
                    label={"\u9879\u76ee\u66f4\u591a\u64cd\u4f5c"}
                    disabled={!!busy}
                    items={[
                      {
                        id: "information",
                        label: "\u67e5\u770b\u9879\u76ee\u4fe1\u606f",
                        icon: "info",
                        onSelect: () => setInfoOpen(true),
                      },
                      {
                        id: "edit",
                        label: "\u7f16\u8f91\u9879\u76ee\u4fe1\u606f",
                        icon: "edit",
                        disabled: project.archived,
                        onSelect: onEditProject,
                      },
                      ...(onArchive
                        ? [
                            {
                              id: "archive",
                              label: project.archived
                                ? "\u6062\u590d\u9879\u76ee"
                                : "\u5f52\u6863\u9879\u76ee",
                              icon: "archive" as const,
                              onSelect: () =>
                                void mutate("archive", () =>
                                  onArchive(project.archived),
                                ),
                            },
                          ]
                        : []),
                    ]}
                  />
                </div>
              }
            />
          }
        >
          <section className="jadera-overview-section jadera-overview-project-summary">
            <ProposalSectionHeading
              title={"\u9879\u76ee\u6458\u8981"}
              action={
                <Button
                  id="proposal-info-trigger"
                  variant="ghost"
                  size="xl"
                  onClick={() => setInfoOpen(true)}
                >
                  {"\u67e5\u770b\u9879\u76ee\u4fe1\u606f"}
                  <Icon name="chevron-right" size="sm" />
                </Button>
              }
            />
            <DetailList columns={3} className="jadera-overview-summary-facts">
              <DetailRow label={"\u62db\u6807\u5355\u4f4d"}>
                {info.customer || "\u672a\u586b\u5199"}
              </DetailRow>
              <DetailRow label={"\u603b\u8d1f\u8d23\u4eba"}>
                <ResourcePersonLabel person={project.owner} />
              </DetailRow>
              <DetailRow label={"\u6295\u6807\u65f6\u95f4"}>
                <span className="jadera-overview-deadline">
                  {deadline === undefined
                    ? "\u672a\u8bbe\u7f6e"
                    : dateText(info.deadline)}
                  {deadline !== undefined && (
                    <small data-overdue={deadline < now || undefined}>
                      {deadlineHint}
                    </small>
                  )}
                </span>
              </DetailRow>
            </DetailList>
          </section>
          {sourcesView}
          <section className="jadera-overview-section jadera-overview-versions">
            <ProposalSectionHeading
              title={
                <>
                  {"\u7f16\u5236\u7248\u672c"}
                  <span className="jadera-overview-count">
                    {versions.items.length}
                  </span>
                </>
              }
              action={
                <Button
                  size="xl"
                  disabled={project.archived || !!busy}
                  onClick={() => onCreateVersion()}
                >
                  <Icon name="plus" size="sm" />
                  {"\u65b0\u5efa\u7248\u672c"}
                </Button>
              }
            />
            {(error || (!detailOpen && loadError)) && (
              <div className="jadera-overview-error" role="alert">
                <p>{error || loadError}</p>
                {!error && onReloadVersion && (
                  <Button size="xl" variant="outline" onClick={onReloadVersion}>
                    {"\u91cd\u65b0\u8bfb\u53d6"}
                  </Button>
                )}
              </div>
            )}
            {versions.items.length ? (
              <Table className="jadera-overview-table">
                <TableHeader>
                  <TableRow>
                    <TableHead>{"\u5e8f\u53f7"}</TableHead>
                    <TableHead>{"\u7248\u672c"}</TableHead>
                    <TableHead>{"\u7248\u672c\u8981\u6c42"}</TableHead>
                    <TableHead>{"\u7f16\u5236\u8fdb\u5c55"}</TableHead>
                    <TableHead>{"\u8d44\u6599\u7ba1\u7406"}</TableHead>
                    <TableHead>{"\u6700\u8fd1\u6d3b\u52a8"}</TableHead>
                    <TableHead>{"\u64cd\u4f5c"}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {versions.items.map((item) => {
                    const entry = summaries.find((row) => row.id === item.id),
                      ready = item.state === "ready",
                      name = versionName(item);
                    const scope = entry?.scope || "\u5168\u90e8\u6807\u5305";
                    const shortScope =
                      Array.from(scope).length > 10
                        ? "\u6307\u5b9a\u8303\u56f4"
                        : scope;
                    const stageLabel = !ready
                      ? "\u7248\u672c\u51c6\u5907\u4e2d"
                      : entry?.record?.complete
                        ? "\u6d41\u7a0b\u5df2\u5b8c\u6210"
                        : entry?.record?.stage || "\u6682\u65e0\u8fdb\u5c55";
                    const stateLabel = !ready
                      ? ""
                      : entry?.activity === "running"
                        ? "\u6267\u884c\u4e2d"
                        : entry?.activity === "waiting"
                          ? "\u5f85\u786e\u8ba4"
                          : entry?.activity === "paused"
                            ? "\u5df2\u6682\u505c"
                            : entry?.record?.complete
                              ? "\u6d41\u7a0b\u5df2\u5b8c\u6210"
                              : "";
                    return (
                      <TableRow
                        key={item.id}
                        className="jadera-overview-version-row"
                      >
                        <TableCell className="jadera-overview-sequence">
                          {String(item.number).padStart(2, "0")}
                        </TableCell>
                        <TableCell>
                          <div className="jadera-overview-version-summary">
                            <span
                              className="jadera-overview-version-icon"
                              aria-hidden
                            >
                              <Icon name="file-text" size="md" />
                            </span>
                            <div className="jadera-overview-version-identity">
                              <div className="jadera-overview-version-head">
                                <Button
                                  id={"proposal-version-" + item.number}
                                  variant="ghost"
                                  size="xl"
                                  className="jadera-overview-version-title"
                                  disabled={!ready}
                                  aria-label={
                                    "\u67e5\u770b\u7248\u672c\uff1a" + name
                                  }
                                  title={name}
                                  onClick={() =>
                                    onSelect(item.id, "configuration")
                                  }
                                >
                                  <span>{name}</span>
                                </Button>
                                <span className="jadera-overview-version-tags">
                                  {entry && (
                                    <Badge variant="secondary" size="sm">
                                      {volumeLabels[entry.volume]}
                                    </Badge>
                                  )}
                                  <Badge variant="outline" size="sm">
                                    {stageLabel}
                                  </Badge>
                                </span>
                              </div>

                              <ResourcePersonLabel
                                label={"\u8d1f\u8d23\u4eba"}
                                person={entry?.owner}
                              />
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <span className="jadera-overview-cell-label">
                            {"\u7248\u672c\u8981\u6c42"}
                          </span>
                          {ready && entry ? (
                            <TooltipProvider delayDuration={200}>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <div
                                    className="jadera-overview-requirements"
                                    tabIndex={0}
                                    aria-label={scope}
                                  >
                                    <p>
                                      <span>{shortScope}</span>
                                    </p>
                                    <p>
                                      <span>
                                        {entry.quality
                                          ? qualityLabels[entry.quality]
                                          : "\u8d28\u91cf\u672a\u8bb0\u5f55"}
                                      </span>
                                      <span>{entry.pages + " \u9875"}</span>
                                    </p>
                                  </div>
                                </TooltipTrigger>
                                <TooltipContent
                                  side="top"
                                  className="jadera-overview-scope-tooltip"
                                >
                                  {scope}
                                </TooltipContent>
                              </Tooltip>
                            </TooltipProvider>
                          ) : (
                            "\u2014"
                          )}
                        </TableCell>
                        <TableCell className="jadera-overview-progress-cell">
                          <span className="jadera-overview-cell-label">
                            {"\u7f16\u5236\u8fdb\u5c55"}
                          </span>
                          <div className="jadera-overview-progress-caption">
                            <span>
                              {!ready
                                ? "\u7248\u672c\u51c6\u5907\u4e2d"
                                : entry?.record
                                  ? "\u5b8c\u6210\u8fdb\u5ea6"
                                  : "\u5c1a\u65e0\u6d41\u7a0b\u8bb0\u5f55"}
                            </span>
                            {entry?.record && (
                              <small>{entry.record.completed + "/6"}</small>
                            )}
                          </div>
                          <TooltipProvider delayDuration={200}>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <div
                                  className="jadera-overview-segments"
                                  tabIndex={0}
                                  aria-label={
                                    name +
                                    "\uff1a" +
                                    (!ready
                                      ? "\u7248\u672c\u51c6\u5907\u4e2d"
                                      : entry?.record?.stage ||
                                        "\u5c1a\u65e0\u6d41\u7a0b\u8bb0\u5f55")
                                  }
                                  {...(entry?.record
                                    ? {
                                        role: "progressbar",
                                        "aria-valuemin": 0,
                                        "aria-valuemax": 6,
                                        "aria-valuenow": entry.record.completed,
                                      }
                                    : { role: "img" })}
                                >
                                  {Array.from({ length: 6 }, (_, stage) => (
                                    <span
                                      key={stage}
                                      aria-hidden="true"
                                      data-state={
                                        entry?.record?.completedStages?.includes(
                                          stage,
                                        )
                                          ? "complete"
                                          : stage === entry?.record?.stageIndex
                                            ? "current"
                                            : "pending"
                                      }
                                    />
                                  ))}
                                </div>
                              </TooltipTrigger>
                              <TooltipContent side="top">
                                <span>
                                  {!ready
                                    ? "\u7248\u672c\u51c6\u5907\u4e2d"
                                    : entry?.record?.stage ||
                                      "\u5c1a\u65e0\u6d41\u7a0b\u8bb0\u5f55"}
                                </span>
                                {entry?.record && (
                                  <span>
                                    {" \u00b7 " + entry.record.completed + "/6"}
                                  </span>
                                )}
                                {stateLabel && (
                                  <span>{" \u00b7 " + stateLabel}</span>
                                )}
                              </TooltipContent>
                            </Tooltip>
                          </TooltipProvider>
                          {stateLabel && !entry?.record?.complete && (
                            <small className="jadera-overview-execution-state">
                              {stateLabel}
                            </small>
                          )}
                        </TableCell>
                        <TableCell>
                          <span className="jadera-overview-cell-label">
                            {"\u8d44\u6599\u7ba1\u7406"}
                          </span>
                          <div className="jadera-overview-material-counts">
                            {(
                              [
                                ["\u77e5\u8bc6", entry?.knowledgeCount],
                                ["\u6a21\u677f", entry?.templateCount],
                              ] as const
                            ).map(([label, count]) => (
                              <Button
                                key={label}
                                variant="ghost"
                                size="xl"
                                disabled={!ready || !entry}
                                className="jadera-overview-material-count"
                                onClick={() => onSelect(item.id, "materials")}
                                aria-label={
                                  name + "\u7684" + label + "\u8d44\u6599"
                                }
                              >
                                <span>{label + "\uff1a"}</span>
                                <span>
                                  {ready ? (count ?? "\u2014") : "\u2014"}
                                </span>
                              </Button>
                            ))}
                          </div>
                        </TableCell>
                        <TableCell>
                          <span className="jadera-overview-cell-label">
                            {"\u6700\u8fd1\u6d3b\u52a8"}
                          </span>
                          {entry?.updatedAt ? (
                            <time
                              dateTime={entry.updatedAt}
                              title={dateText(entry.updatedAt)}
                            >
                              {dateText(entry.updatedAt)
                                .split(" ")
                                .map((part, index) => (
                                  <span key={index}>{part}</span>
                                ))}
                            </time>
                          ) : (
                            <span className="text-muted-foreground">
                              {"\u6682\u65e0\u8bb0\u5f55"}
                            </span>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="jadera-overview-row-actions">
                            <Button
                              size="xl"
                              variant="outline"
                              className="jadera-card-open-action"
                              aria-label={
                                (ready
                                  ? project.archived
                                    ? "\u67e5\u770b\u7f16\u5236\uff1a"
                                    : entry?.record
                                      ? "\u7ee7\u7eed\u7f16\u5236\uff1a"
                                      : "\u8fdb\u5165\u7f16\u5236\uff1a"
                                  : "\u91cd\u8bd5\u51c6\u5907\uff1a") + name
                              }
                              disabled={
                                !!busy ||
                                (!ready && (!onRetry || project.archived))
                              }
                              onClick={() =>
                                ready
                                  ? onOpen(item.id)
                                  : onRetry &&
                                    void mutate(item.id, () => onRetry(item.id))
                              }
                            >
                              {!ready
                                ? busy === item.id
                                  ? "\u91cd\u8bd5\u4e2d"
                                  : "\u91cd\u8bd5"
                                : project.archived
                                  ? "\u67e5\u770b"
                                  : entry?.record
                                    ? "\u7ee7\u7eed"
                                    : "\u8fdb\u5165"}
                            </Button>
                            <OverviewActionMenu
                              label={name + "\u7684\u66f4\u591a\u64cd\u4f5c"}
                              disabled={!ready || !!busy}
                              items={[
                                {
                                  id: "configuration",
                                  label: "\u67e5\u770b\u914d\u7f6e",
                                  icon: "settings",
                                  onSelect: () =>
                                    onSelect(item.id, "configuration"),
                                },
                                {
                                  id: "materials",
                                  label: "\u672c\u7248\u8d44\u6599",
                                  icon: "folder",
                                  onSelect: () =>
                                    onSelect(item.id, "materials"),
                                },
                                {
                                  id: "results",
                                  label: "\u67e5\u770b\u6210\u679c",
                                  icon: "file-text",
                                  onSelect: () => onSelect(item.id, "results"),
                                },
                                {
                                  id: "edit",
                                  label: "\u7f16\u8f91\u7248\u672c",
                                  icon: "edit",
                                  disabled: project.archived,
                                  separatorBefore: true,
                                  onSelect: () => onEditVersion(item.id),
                                },
                                {
                                  id: "derive",
                                  label: "\u4ee5\u6b64\u7248\u672c\u65b0\u5efa",
                                  icon: "plus",
                                  disabled: project.archived,
                                  onSelect: () => onCreateVersion(item.id),
                                },
                              ]}
                            />
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            ) : (
              <EmptyState
                icon="git-branch"
                title={"\u6682\u65e0\u7f16\u5236\u7248\u672c"}
                description={
                  "\u65b0\u5efa\u4e00\u4e2a\u7248\u672c\uff0c\u5f00\u59cb\u914d\u7f6e\u672c\u6b21\u7f16\u5236\u3002"
                }
              />
            )}
          </section>
        </DetailPageTemplate>
      </ContentWidthContainer>
      <Drawer
        open={infoOpen || (detailOpen && !!selected)}
        onClose={closeDetails}
        width="lg"
        className="jadera-overview-drawer"
        title={
          infoOpen
            ? "\u9879\u76ee\u4fe1\u606f"
            : selected
              ? versionName(selected)
              : "\u7248\u672c\u8be6\u60c5"
        }
        description={infoOpen ? info.name : info.shortName || info.name}
        closeLabel={"\u5173\u95ed"}
        footer={
          <div className="jadera-overview-drawer-actions">
            {infoOpen ? (
              <>
                <Button size="xl" variant="ghost" onClick={closeDetails}>
                  {"\u5173\u95ed"}
                </Button>
                <Button
                  size="xl"
                  disabled={project.archived}
                  onClick={onEditProject}
                >
                  {"\u7f16\u8f91\u9879\u76ee\u4fe1\u606f"}
                </Button>
              </>
            ) : (
              <>
                <Button size="xl" variant="ghost" onClick={closeDetails}>
                  {"\u5173\u95ed"}
                </Button>
                {tab === "results" ? (
                  <Button
                    size="xl"
                    disabled={!summary?.resultCount || !onOpenResults}
                    onClick={() => selectedId && onOpenResults?.(selectedId)}
                  >
                    {"\u9884\u89c8\u4e0e\u4e0b\u8f7d"}
                  </Button>
                ) : (
                  <Button
                    size="xl"
                    variant="outline"
                    disabled={!version || project.archived}
                    onClick={() => onEditVersion(selectedId)}
                  >
                    {tab === "materials"
                      ? "\u7ba1\u7406\u672c\u7248\u8d44\u6599"
                      : "\u4fee\u6539\u672c\u7248\u914d\u7f6e"}
                  </Button>
                )}
                <Button
                  size="xl"
                  disabled={!version}
                  onClick={() => selectedId && onOpen(selectedId)}
                >
                  {"\u8fdb\u5165\u7f16\u5236"}
                  <Icon name="arrow-right" size="sm" />
                </Button>
              </>
            )}
          </div>
        }
      >
        {infoOpen ? (
          <DetailList columns={2}>
            {(
              [
                ["\u9879\u76ee\u7f16\u53f7", info.number],
                ["\u9879\u76ee\u540d\u79f0", info.name],
                ["\u9879\u76ee\u7b80\u79f0", info.shortName],
                ["\u62db\u6807\u7f16\u53f7", info.tenderNumber],
                ["\u62db\u6807\u5355\u4f4d", info.customer],
                ["\u4ee3\u7406\u673a\u6784", info.agency],
                [
                  "\u603b\u8d1f\u8d23\u4eba",
                  <ResourcePersonLabel
                    key="project-owner"
                    person={project.owner}
                  />,
                ],
                [
                  "\u6295\u6807\u65f6\u95f4",
                  deadline === undefined
                    ? "\u672a\u8bbe\u7f6e"
                    : dateText(info.deadline),
                ],
                ["\u9879\u76ee\u8bf4\u660e", info.description],
              ] as const
            ).map(([label, value]) => (
              <DetailRow key={label} label={label}>
                {value || "\u672a\u586b\u5199"}
              </DetailRow>
            ))}
          </DetailList>
        ) : (
          <div className="jadera-overview-drawer-body">
            {" "}
            <Tabs
              value={tab}
              onValueChange={(value) => setTab(value as ProposalDetailTab)}
            >
              <TabsList aria-label={"\u7248\u672c\u8be6\u60c5"}>
                <TabsTrigger
                  id="overview-configuration-tab"
                  aria-controls="overview-version-panel"
                  value="configuration"
                >
                  {"\u914d\u7f6e"}
                </TabsTrigger>
                <TabsTrigger
                  id="overview-materials-tab"
                  aria-controls="overview-version-panel"
                  value="materials"
                >
                  {"\u672c\u7248\u8d44\u6599"}
                </TabsTrigger>
                <TabsTrigger
                  id="overview-results-tab"
                  aria-controls="overview-version-panel"
                  value="results"
                >
                  {"\u6210\u679c"}
                </TabsTrigger>
              </TabsList>
            </Tabs>
            <div
              role="tabpanel"
              id="overview-version-panel"
              aria-labelledby={"overview-" + tab + "-tab"}
              className="jadera-overview-detail-body"
            >
              {loadError ? (
                <div role="alert">
                  <p>{loadError}</p>
                  <Button size="xl" variant="outline" onClick={onReloadVersion}>
                    {"\u91cd\u65b0\u8bfb\u53d6"}
                  </Button>
                </div>
              ) : !version ? (
                <p role="status">
                  {"\u6b63\u5728\u8bfb\u53d6\u7248\u672c\u8be6\u60c5\u2026"}
                </p>
              ) : tab === "configuration" ? (
                <DetailList columns={2}>
                  {configuration.map(([label, value]) => (
                    <DetailRow key={String(label)} label={String(label)}>
                      {value || "\u672a\u586b\u5199"}
                    </DetailRow>
                  ))}
                </DetailList>
              ) : tab === "materials" ? (
                <>
                  {version.files.length + version.selections.length ? (
                    <ul className="jadera-overview-materials">
                      {version.files.map((file) => (
                        <li key={file.id}>
                          <Icon name="file-text" size="sm" />
                          <span>
                            <strong>{file.name}</strong>
                            <small>
                              {roles[file.role || ""] ||
                                "\u672c\u7248\u539f\u4ef6"}
                            </small>
                          </span>
                          <Button asChild size="icon-xl" variant="ghost">
                            <a
                              aria-label={"\u4e0b\u8f7d\uff1a" + file.name}
                              href={
                                "/api/workbench/host/projects/" +
                                encodeURIComponent(selectedId || "") +
                                "/files/" +
                                encodeURIComponent(file.id)
                              }
                              download
                            >
                              <Icon name="download" size="sm" />
                            </a>
                          </Button>
                        </li>
                      ))}
                      {version.selections.map((pin) => (
                        <li key={pin.id}>
                          <Icon name="file-text" size="sm" />
                          <span>
                            <strong>{pin.name}</strong>
                            <small>
                              {"\u56fa\u5b9a\u7248\u672c v" + pin.version}
                            </small>
                          </span>
                          <Button asChild size="icon-xl" variant="ghost">
                            <a
                              aria-label={"\u4e0b\u8f7d\uff1a" + pin.name}
                              href={
                                "/api/workbench/library/" +
                                encodeURIComponent(pin.id) +
                                "/versions/" +
                                pin.version +
                                "/file"
                              }
                              download
                            >
                              <Icon name="download" size="sm" />
                            </a>
                          </Button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <EmptyState
                      icon="folder"
                      title={"\u6682\u65e0\u672c\u7248\u8d44\u6599"}
                      description={
                        "\u53ef\u5728\u672c\u7248\u914d\u7f6e\u4e2d\u6dfb\u52a0\u539f\u4ef6\u548c\u53c2\u8003\u8d44\u6599\u3002"
                      }
                    />
                  )}
                </>
              ) : (
                <>
                  {summary?.results.length ? (
                    <ul className="jadera-overview-materials">
                      {summary.results.map((result) => (
                        <li key={result.id}>
                          <Icon name="file-text" size="sm" />
                          <span>
                            <strong>{result.title}</strong>
                            <small>
                              {result.formats
                                .map((format) => format.toUpperCase())
                                .join(" / ") +
                                " \u00b7 " +
                                dateText(result.updatedAt)}
                            </small>
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <EmptyState
                      icon="file-text"
                      title={"\u6682\u65e0\u6210\u679c"}
                      description={
                        "\u672c\u7248\u672c\u5b8c\u6210\u5bfc\u51fa\u540e\uff0c\u53ef\u5728\u8fd9\u91cc\u67e5\u770b\u6210\u679c\u3002"
                      }
                    />
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </Drawer>
    </main>
  );
}
