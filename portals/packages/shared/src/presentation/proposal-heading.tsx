"use client";
import React, { type ReactNode } from "react";
import { Stack, SectionHeader, type IconName } from "@vxture/design-system";

export function ProposalSectionHeading({
  icon,
  title,
  description,
  action,
  className = "",
  divider = true,
}: {
  icon?: IconName;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  divider?: boolean;
}) {
  return (
    <Stack
      align={description ? "end" : "center"}
      gap="md"
      data-proposal-heading
      className={`jadera-proposal-heading flex-row ${description ? "flex-wrap" : "jadera-proposal-heading-compact"} ${divider ? "border-b border-dashed border-border pb-md" : ""} ${className}`}
    >
      <SectionHeader
        className={
          description ? "min-w-0 flex-1 basis-[18rem]" : "min-w-0 flex-1"
        }
        divider={false}
        icon={icon}
        title={title}
        description={description}
      />
      {action}
    </Stack>
  );
}
