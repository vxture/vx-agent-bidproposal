"use client";
import React from "react";
import {
  Button,
  Icon,
  Badge,
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
  TableTitleCell,
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@vxture/design-system";
import { IndexSelection } from "@bidproposal/shared/presentation";
import type { TenderSource } from "@bidproposal/shared/tender-sources";
const roles: Record<string, string> = {
  tender: "\u4e3b\u62db\u6807\u6587\u4ef6",
  attachment: "\u62db\u6807\u9644\u4ef6",
  clarification: "\u8865\u9057\uff0f\u6f84\u6e05",
  unknown: "\u7528\u9014\u5f85\u786e\u8ba4",
};
/** Same DS table/title-cell/index contract as the existing resource collections. */
export function SourceFiles({
  items,
  adopted,
  projectView = false,
  compact = false,
  editing = false,
  busy = false,
  onToggle,
  onOpen,
  onQualify,
  downloadUrl,
}: {
  items: TenderSource[];
  adopted: readonly string[];
  projectView?: boolean;
  compact?: boolean;
  editing?: boolean;
  busy?: boolean;
  onToggle(id: string, checked: boolean): void;
  onOpen(source: TenderSource): void;
  onQualify?(source: TenderSource): void;
  downloadUrl(source: TenderSource): string;
}) {
  const state = (s: TenderSource) =>
    s.historical
      ? "\u5386\u53f2\u539f\u4ef6"
      : projectView
        ? s.adoptedBy.length + " \u7248\u91c7\u7528"
        : adopted.includes(s.id)
          ? "\u672c\u7248\u5df2\u91c7\u7528"
          : "\u672c\u7248\u672a\u91c7\u7528";
  return (
    <div
      className="jadera-resource-list jadera-source-files"
      data-compact={compact}
    >
      <Table>
        <colgroup>
          {!compact ? <col className="jadera-resource-edge-column" /> : null}
          <col />
          {!compact ? (
            <>
              <col className="jadera-source-purpose-column" />
              <col className="jadera-source-adoption-column" />
              <col className="jadera-source-origin-column" />
            </>
          ) : null}
          <col className="jadera-resource-edge-column" />
        </colgroup>
        {!compact ? (
          <TableHeader>
            <TableRow>
              {[
                "\u5e8f\u53f7",
                "\u6587\u4ef6",
                "\u7528\u9014",
                "\u91c7\u7528\u60c5\u51b5",
                "\u6765\u6e90 / \u53d1\u5e03",
                "\u64cd\u4f5c",
              ].map((label) => (
                <TableHead key={label}>{label}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
        ) : null}
        <TableBody>
          {items.map((source, index) => (
            <TableRow
              key={source.id}
              data-history={source.historical || undefined}
              data-state={
                editing && adopted.includes(source.id) ? "selected" : undefined
              }
            >
              {!compact ? (
                <TableCell>
                  {editing ? (
                    <IndexSelection
                      index={index + 1}
                      checked={adopted.includes(source.id)}
                      label={"\u9009\u62e9\uff1a" + source.name}
                      disabled={source.role === "tender" || busy}
                      onChange={() =>
                        onToggle(source.id, !adopted.includes(source.id))
                      }
                    />
                  ) : (
                    <IndexSelection
                      index={index + 1}
                      checked={false}
                      label={source.name}
                    />
                  )}
                </TableCell>
              ) : null}
              <TableCell>
                <TableTitleCell
                  title={source.name}
                  description={
                    compact
                      ? roles[source.role] + " \u00b7 " + state(source)
                      : (source.bytes / 1024).toFixed(1) + " KB"
                  }
                  tooltip={source.name}
                  icon="file-text"
                  onTitleClick={() => onOpen(source)}
                />
              </TableCell>
              {!compact ? (
                <>
                  <TableCell>{roles[source.role]}</TableCell>
                  <TableCell>
                    <Badge variant="secondary">{state(source)}</Badge>
                  </TableCell>
                  <TableCell>
                    <div className="jadera-source-origin">
                      <span title={source.source}>
                        {source.source || "\u672a\u8bb0\u5f55"}
                      </span>
                      {source.publishedAt ? (
                        <time dateTime={source.publishedAt}>
                          {source.publishedAt}
                        </time>
                      ) : null}
                    </div>
                  </TableCell>
                </>
              ) : null}
              <TableCell>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      className="jadera-resource-more"
                      size="icon-xl"
                      variant="ghost"
                      aria-label={
                        source.name + "\u7684\u66f4\u591a\u64cd\u4f5c"
                      }
                      title={"\u66f4\u591a\u64cd\u4f5c"}
                    >
                      <Icon name="more-vertical" size="lg" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => onOpen(source)}>
                      {"\u67e5\u770b\u539f\u4ef6"}
                    </DropdownMenuItem>
                    {onQualify ? (
                      <DropdownMenuItem
                        disabled={busy}
                        onSelect={() => onQualify(source)}
                      >
                        {"\u6765\u6e90\u8bb0\u5f55"}
                      </DropdownMenuItem>
                    ) : null}
                    <DropdownMenuItem asChild>
                      <a href={downloadUrl(source)} download>
                        {"\u4e0b\u8f7d\u539f\u4ef6"}
                      </a>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
