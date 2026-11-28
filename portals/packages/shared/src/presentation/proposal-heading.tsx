"use client";
import type { ReactNode } from "react";
import { Stack, SectionHeader, type IconName } from "@vxture/design-system";

export function ProposalSectionHeading({
  icon,
  title,
  description,
  action,
  className = "",
  divider = true,
}: {
  icon: IconName;
  title: ReactNode;
  description: ReactNode;
  action?: ReactNode;
  className?: string;
  divider?: boolean;
}) {
  return (
    <Stack
      align="end"
      gap="md"
      data-proposal-heading
      className={`jadera-proposal-heading flex-row flex-wrap ${divider ? "border-b border-dashed border-border pb-md" : ""} ${className}`}
    >
      <SectionHeader
        className="min-w-0 flex-1 basis-[18rem]"
        divider={false}
        icon={icon}
        title={title}
        description={description}
      />
      {action}
    </Stack>
  );
}
