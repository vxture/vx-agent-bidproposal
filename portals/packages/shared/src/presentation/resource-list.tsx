"use client";
import React from "react";
import type { ReactNode } from "react";
import {
  Checkbox,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableTitleCell,
} from "@vxture/design-system";
import {
  resourceCategoryLabel,
  resourceState,
  resourceTitle,
  type ResourceData,
} from "../resources";

export function IndexSelection({
  index,
  checked,
  label,
  onChange,
  disabled=false,
}: {
  index?: number;
  checked: boolean | "indeterminate";
  label: string;
  onChange?(): void;
  disabled?:boolean;
}) {
  return (
    <span className="jadera-index-selection" data-checked={checked !== false}>
      <span className="jadera-index-number" aria-hidden>
        {index === undefined ? "\u5e8f\u53f7" : String(index).padStart(2, "0")}
      </span>
      {onChange?<Checkbox
        className="jadera-index-checkbox"
        aria-label={label}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
      />:null}
    </span>
  );
}

/** Knowledge and template lists share one column/selection contract. */
export function ResourceList({
  rows,
  selected,
  onSelectionChange,
  onDetails,
  actions,
}: {
  rows: ResourceData[];
  selected: readonly string[];
  onSelectionChange(ids: string[]): void;
  onDetails(item: ResourceData): void;
  actions(item: ResourceData): ReactNode;
}) {
  const keys = new Set(selected),
    all = rows.length > 0 && rows.every((row) => keys.has(row.id)),
    some = rows.some((row) => keys.has(row.id));
  const toggle = (ids: string[], remove: boolean) => {
    const next = new Set(selected);
    for (const id of ids) {
      if (remove) next.delete(id);
      else next.add(id);
    }
    onSelectionChange([...next]);
  };
  return (
    <div className="jadera-resource-list">
      <Table>
        <colgroup>
          <col className="jadera-resource-edge-column" />
          <col />
          <col className="jadera-resource-type-column" />
          <col className="jadera-resource-status-column" />
          <col className="jadera-resource-updated-column" />
          <col className="jadera-resource-edge-column" />
        </colgroup>
        <TableHeader>
          <TableRow>
            <TableHead>
              <IndexSelection
                checked={all ? true : some ? "indeterminate" : false}
                label={
                  all
                    ? "\u53d6\u6d88\u9009\u62e9\u5f53\u524d\u5217\u8868"
                    : "\u9009\u62e9\u5f53\u524d\u5217\u8868"
                }
                onChange={() =>
                  toggle(
                    rows.map((row) => row.id),
                    all,
                  )
                }
              />
            </TableHead>
            <TableHead>{"\u540d\u79f0"}</TableHead>
            <TableHead>{"\u7c7b\u578b"}</TableHead>
            <TableHead>{"\u72b6\u6001"}</TableHead>
            <TableHead>{"\u7248\u672c / \u66f4\u65b0"}</TableHead>
            <TableHead>{"\u64cd\u4f5c"}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((item, index) => (
            <TableRow
              key={item.id}
              data-state={keys.has(item.id) ? "selected" : undefined}
              aria-selected={keys.has(item.id)}
            >
              <TableCell>
                <IndexSelection
                  index={index + 1}
                  checked={keys.has(item.id)}
                  label={"\u9009\u62e9\uff1a" + resourceTitle(item)}
                  onChange={() => toggle([item.id], keys.has(item.id))}
                />
              </TableCell>
              <TableCell>
                <TableTitleCell
                  title={resourceTitle(item)}
                  description={item.resourceNumber}
                  tooltip={item.name}
                  icon="file-text"
                  onTitleClick={() => onDetails(item)}
                />
              </TableCell>
              <TableCell>{resourceCategoryLabel(item)}</TableCell>
              <TableCell>{resourceState(item)}</TableCell>
              <TableCell>
                <div className="jadera-resource-list-version">
                  <span>
                    {item.versions.length
                      ? "v" + item.versions.at(-1)?.version
                      : "\u2014"}
                  </span>
                  <time dateTime={item.updatedAt}>
                    {new Date(item.updatedAt).toLocaleDateString("zh-CN")}
                  </time>
                </div>
              </TableCell>
              <TableCell>{actions(item)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
