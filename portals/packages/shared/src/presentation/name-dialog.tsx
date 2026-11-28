"use client";
import {
  WorkbenchDialogContent as DialogContent,
  WorkbenchDialogHeader as DialogHeader,
  WorkbenchDialogFooter as DialogFooter,
} from "./dialog-layout";
import { useState } from "react";
import {
  Button,
  Field,
  FieldLabel,
  Dialog,
  DialogTitle,
  DialogDescription,
  Input,
} from "@vxture/design-system";
export function NameDialog({
  title,
  initialName,
  maxLength,
  onClose,
  onSave,
}: {
  title: string;
  initialName: string;
  maxLength: number;
  onClose: () => void;
  onSave: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState(initialName),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {
              "\u4ec5\u4fee\u6539\u663e\u793a\u540d\u79f0\uff0c\u5df2\u4fdd\u5b58\u7684\u6587\u7a3f\u548c\u5386\u53f2\u6210\u679c\u4fdd\u6301\u539f\u6837\u3002"
            }
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            if (busy || !name.trim()) return;
            setBusy(true);
            setError("");
            try {
              await onSave(name.trim());
              onClose();
            } catch (error) {
              setError(
                error instanceof Error
                  ? error.message
                  : "\u91cd\u547d\u540d\u672a\u5b8c\u6210",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field>
            <FieldLabel htmlFor={"name-dialog-field-0"}>
              {"\u540d\u79f0"}
            </FieldLabel>
            <Input
              className="h-control-xl text-label"
              id={"name-dialog-field-0"}
              aria-label={"\u540d\u79f0"}
              required
              maxLength={maxLength}
              value={name}
              disabled={busy}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          {error && <p role="alert">{error}</p>}
          <DialogFooter className="jadera-requirements-actions">
            <Button
              size="xl"
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={onClose}
            >
              {"\u53d6\u6d88"}
            </Button>
            <Button size="xl" type="submit" disabled={busy || !name.trim()}>
              {busy ? "\u4fdd\u5b58\u4e2d\u2026" : "\u4fdd\u5b58\u540d\u79f0"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
