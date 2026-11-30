"use client";
import React, { type ReactNode } from "react";
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
  TableTitleCell,
} from "@vxture/design-system";
import { IndexSelection } from "./resource-list";
export interface FileTableRow {
  id: string;
  name: string;
  description?: ReactNode;
  purpose?: ReactNode;
  status?: ReactNode;
  provenance?: ReactNode;
  historical?: boolean;
}
/** File collections keep the same DS columns in project, drawer and context views. */
export function FileTable({
  rows,
  compact = false,
  className = "",
  metadataLabels = [
    "\u7528\u9014",
    "\u91c7\u7528\u60c5\u51b5",
    "\u6765\u6e90 / \u53d1\u5e03",
  ],
  onOpen,
  actions,
  selection,
}: {
  rows: FileTableRow[];
  compact?: boolean;
  className?: string;
  metadataLabels?: readonly [string, string, string];
  onOpen?(row: FileTableRow): void;
  actions?(row: FileTableRow): ReactNode;
  selection?: {
    ids: readonly string[];
    disabled?(row: FileTableRow): boolean;
    onToggle(id: string, checked: boolean): void;
  };
}) {
  return (
    <div
      className={"jadera-resource-list jadera-file-table " + className}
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
                ...metadataLabels,
                "\u64cd\u4f5c",
              ].map((label) => (
                <TableHead key={label}>{label}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
        ) : null}
        <TableBody>
          {rows.map((row, index) => (
            <TableRow
              key={row.id}
              data-history={row.historical || undefined}
              data-state={
                selection?.ids.includes(row.id) ? "selected" : undefined
              }
            >
              {!compact ? (
                <TableCell>
                  <IndexSelection
                    index={index + 1}
                    label={"\u9009\u62e9\uff1a" + row.name}
                    checked={selection?.ids.includes(row.id) || false}
                    disabled={selection?.disabled?.(row)}
                    onChange={
                      selection
                        ? () =>
                            selection.onToggle(
                              row.id,
                              !selection.ids.includes(row.id),
                            )
                        : undefined
                    }
                  />
                </TableCell>
              ) : null}
              <TableCell>
                <TableTitleCell
                  title={row.name}
                  description={row.description}
                  tooltip={row.name}
                  icon="file-text"
                  onTitleClick={onOpen ? () => onOpen(row) : undefined}
                />
              </TableCell>
              {!compact ? (
                <>
                  <TableCell>{row.purpose}</TableCell>
                  <TableCell>{row.status}</TableCell>
                  <TableCell>{row.provenance}</TableCell>
                </>
              ) : null}
              <TableCell>{actions?.(row)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
