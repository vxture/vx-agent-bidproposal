"use client";
import React, { type ReactNode } from "react";
import { ProposalSectionHeading } from "./proposal-heading";

/** The project tender area has one layout for staged and persisted originals. */
export function TenderSection({
  form = false,
  compact = false,
  action,
  children,
  containerProps,
}: {
  form?: boolean;
  compact?: boolean;
  action?: ReactNode;
  children: ReactNode;
  containerProps?: React.HTMLAttributes<HTMLElement> & {
    [key: `data-${string}`]: unknown;
  };
}) {
  return (
    <section
      {...containerProps}
      className={
        "jadera-source-library " +
        (form
          ? "jadera-project-tender-section jadera-tender-intake"
          : "jadera-overview-section") +
        (compact ? " compact" : "")
      }
    >
      <ProposalSectionHeading
        className={
          form
            ? "jadera-project-source-heading jadera-tender-heading"
            : undefined
        }
        icon={form ? "file-text" : undefined}
        title={"\u62db\u6807\u6587\u4ef6"}
        description={
          form ? "PDF / DOCX / Markdown \u00b7 \u6700\u5927 20 MiB" : undefined
        }
        action={action}
      />
      {children}
    </section>
  );
}
