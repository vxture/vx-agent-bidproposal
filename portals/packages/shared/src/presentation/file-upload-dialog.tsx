"use client";
import React, { useEffect, useState, type ReactNode } from "react";
import {
  Button,
  Dialog,
  DialogTitle,
  DialogDescription,
  EmptyState,
  FileTrigger,
} from "@vxture/design-system";
import {
  WorkbenchDialogContent,
  WorkbenchDialogHeader,
  WorkbenchDialogFooter,
} from "./dialog-layout";

/** One file-selection and submission surface for project creation and editing. */
export function FileUploadDialog({
  open,
  onOpenChange,
  title,
  description,
  file,
  onFile,
  accept = ".pdf,.docx,.md,.markdown",
  submitLabel,
  onSubmit,
  busy = false,
  disabled = false,
  error,
  metadata,
  withoutFile = false,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
  title: ReactNode;
  description: ReactNode;
  file?: File;
  onFile(file: File | undefined): void;
  accept?: string;
  submitLabel: ReactNode;
  onSubmit(): Promise<void> | void;
  busy?: boolean;
  disabled?: boolean;
  error?: string;
  metadata?: ReactNode;
  withoutFile?: boolean;
}) {
  const [pending, setPending] = useState(false),
    [failure, setFailure] = useState("");
  const locked = busy || pending;
  useEffect(() => {
    if (open) setFailure("");
  }, [open]);
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!locked) onOpenChange(value);
      }}
    >
      <WorkbenchDialogContent
        width="lg"
        layout="spacious"
        data-file-upload-dialog
      >
        <WorkbenchDialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </WorkbenchDialogHeader>
        {!withoutFile ? (
          <EmptyState
            className="min-w-0 flex-1"
            icon="file-text"
            title={
              <span className="break-all">
                {file?.name ||
                  "\u9009\u62e9\u8981\u4e0a\u4f20\u7684\u6587\u4ef6"}
              </span>
            }
            description={
              file
                ? (file.size / 1024 / 1024).toFixed(2) + " MiB"
                : accept === ".docx"
                  ? "DOCX \u6392\u7248\u6a21\u677f \u00b7 \u6700\u5927 20 MiB"
                  : "PDF / DOCX / Markdown \u00b7 \u6700\u5927 20 MiB"
            }
            action={
              <FileTrigger
                accept={accept}
                disabled={locked}
                variant="outline"
                size="action"
                onSelect={(files) => {
                  setFailure("");
                  onFile(files[0]);
                }}
              >
                {file ? "\u91cd\u65b0\u9009\u62e9" : "\u9009\u62e9\u6587\u4ef6"}
              </FileTrigger>
            }
          />
        ) : null}
        {metadata ? (
          <fieldset className="jadera-upload-metadata" disabled={locked}>
            {metadata}
          </fieldset>
        ) : null}
        {error || failure ? <p role="alert">{error || failure}</p> : null}
        <WorkbenchDialogFooter className="mt-auto pt-lg">
          <Button
            type="button"
            size="xl"
            variant="ghost"
            disabled={locked}
            onClick={() => onOpenChange(false)}
          >
            {"\u53d6\u6d88"}
          </Button>
          <Button
            type="button"
            size="xl"
            disabled={locked || disabled || (!withoutFile && !file)}
            onClick={async () => {
              if (locked) return;
              setPending(true);
              setFailure("");
              try {
                if (!withoutFile) {
                  if (!file || !file.size || file.size > 20 * 1024 * 1024)
                    throw Error(
                      "\u8bf7\u9009\u62e9\u4e0d\u8d85\u8fc7 20 MiB \u7684\u6587\u4ef6",
                    );
                  if (
                    !accept
                      .split(",")
                      .some((extension) =>
                        file.name
                          .toLowerCase()
                          .endsWith(extension.trim().toLowerCase()),
                      )
                  )
                    throw Error(
                      "\u6587\u4ef6\u683c\u5f0f\u4e0d\u7b26\u5408\u7528\u9014",
                    );
                }
                await onSubmit();
              } catch (error) {
                setFailure(
                  error instanceof Error
                    ? error.message
                    : "\u6587\u4ef6\u4e0a\u4f20\u5931\u8d25",
                );
              } finally {
                setPending(false);
              }
            }}
          >
            {locked ? "\u6b63\u5728\u5904\u7406\u2026" : submitLabel}
          </Button>
        </WorkbenchDialogFooter>
      </WorkbenchDialogContent>
    </Dialog>
  );
}
