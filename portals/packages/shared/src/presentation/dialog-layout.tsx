"use client";
import React, {
  forwardRef,
  type ComponentPropsWithoutRef,
  type ElementRef,
} from "react";
import {
  DialogContent as Content,
  DialogHeader as Header,
  DialogFooter as Footer,
  cn,
} from "@vxture/design-system";

/** Shared product dialog geometry; DS retains focus, keyboard and visual primitives. */
export const WorkbenchDialogContent = forwardRef<
  ElementRef<typeof Content>,
  ComponentPropsWithoutRef<typeof Content> & {
    layout?: "standard" | "spacious";
  }
>(function WorkbenchDialogContent(
  { layout = "standard", className, ...props },
  ref,
) {
  return (
    <Content
      {...props}
      ref={ref}
      data-dialog-layout={layout}
      className={cn("jadera-dialog", className)}
    />
  );
});

export function WorkbenchDialogHeader({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof Header>) {
  return (
    <Header {...props} className={cn("jadera-dialog-header", className)} />
  );
}

export function WorkbenchDialogFooter({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof Footer>) {
  return (
    <Footer
      {...props}
      className={cn("jadera-dialog-footer sm:space-x-0", className)}
    />
  );
}
