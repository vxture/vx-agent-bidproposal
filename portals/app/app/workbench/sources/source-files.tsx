"use client";
import React from "react";
import {
  Button,
  Icon,
  Badge,
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@vxture/design-system";
import { FileTable } from "@bidproposal/shared/presentation";
import type { TenderSource } from "@bidproposal/shared/tender-sources";
const roles: Record<string, string> = {
  tender: "\u4e3b\u62db\u6807\u6587\u4ef6",
  attachment: "\u62db\u6807\u9644\u4ef6",
  clarification: "\u8865\u9057\uff0f\u6f84\u6e05",
  unknown: "\u7528\u9014\u5f85\u786e\u8ba4",
};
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
  const source = (id: string) => items.find((s) => s.id === id)!;
  return (
    <FileTable
      compact={compact}
      className="jadera-source-files"
      rows={items.map((s) => ({
        id: s.id,
        name: s.name,
        historical: s.historical,
        description: compact
          ? roles[s.role] + " \u00b7 " + state(s)
          : (s.bytes / 1024).toFixed(1) + " KB",
        purpose: roles[s.role],
        status: <Badge variant="secondary">{state(s)}</Badge>,
        provenance: (
          <div className="jadera-source-origin">
            <span title={s.source}>{s.source || "\u672a\u8bb0\u5f55"}</span>
            {s.publishedAt ? (
              <time dateTime={s.publishedAt}>{s.publishedAt}</time>
            ) : null}
          </div>
        ),
      }))}
      onOpen={(row) => onOpen(source(row.id))}
      selection={
        editing
          ? {
              ids: adopted,
              onToggle,
              disabled: (row) => source(row.id).role === "tender" || busy,
            }
          : undefined
      }
      actions={(row) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              className="jadera-resource-more"
              size="icon-xl"
              variant="ghost"
              aria-label={row.name + "\u7684\u66f4\u591a\u64cd\u4f5c"}
              title={"\u66f4\u591a\u64cd\u4f5c"}
            >
              <Icon name="more-vertical" size="lg" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => onOpen(source(row.id))}>
              {"\u67e5\u770b\u539f\u4ef6"}
            </DropdownMenuItem>
            {onQualify ? (
              <DropdownMenuItem
                disabled={busy}
                onSelect={() => onQualify(source(row.id))}
              >
                {"\u6765\u6e90\u8bb0\u5f55"}
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuItem asChild>
              <a href={downloadUrl(source(row.id))} download>
                {"\u4e0b\u8f7d\u539f\u4ef6"}
              </a>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    />
  );
}
