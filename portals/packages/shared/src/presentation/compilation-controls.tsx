"use client";
import {
  WorkbenchDialogContent as DialogContent,
  WorkbenchDialogHeader as DialogHeader,
  WorkbenchDialogFooter as DialogFooter,
} from "./dialog-layout";
import { useState, type ReactNode } from "react";
import {
  Button,
  Field,
  FieldLabel,
  Icon,
  Popover,
  PopoverTrigger,
  PopoverContent,
  Dialog,
  DialogTitle,
  DialogDescription,
  Input,
  Label,
  NativeSelect,
  Textarea,
  Checkbox,
} from "@vxture/design-system";
import {
  DEFAULT_REQUIREMENTS,
  COMPILATION_STAGES,
  type CompilationStage,
  requirementsComplete,
  type CompilationList,
  type CompilationBrief,
  type WritingRequirements,
  supplierMode,
} from "../compilations";
import { useRefreshGuard } from "./page-refresh";
import { NameDialog } from "./name-dialog";

export function RequirementsFields({
  value,
  onChange,
  disabled,
  scopeControl,
}: {
  value: WritingRequirements;
  onChange: (value: WritingRequirements) => void;
  disabled?: boolean;
  scopeControl?: ReactNode;
}) {
  const set = (key: keyof WritingRequirements, v: string | number) =>
    onChange({ ...value, [key]: v });
  return (
    <fieldset disabled={disabled} className="jadera-requirements-fields">
      <Field orientation="labeled" labelWidth="sm">
        <FieldLabel htmlFor={"compilation-controls-field-0"}>
          {"\u76ee\u6807\u9875\u6570"}
        </FieldLabel>
        <Input
          id={"compilation-controls-field-0"}
          aria-label={"\u76ee\u6807\u9875\u6570"}
          type="number"
          min={1}
          max={3000}
          value={value.pages}
          onChange={(e) => set("pages", Number(e.target.value))}
        />
      </Field>
      <Field orientation="labeled" labelWidth="sm">
        <FieldLabel htmlFor={"compilation-controls-field-1"}>
          {"\u6807\u4e66\u7c7b\u578b"}
        </FieldLabel>
        <NativeSelect
          id={"compilation-controls-field-1"}
          aria-label={"\u6807\u4e66\u7c7b\u578b"}
          value={value.volume}
          onChange={(e) => set("volume", e.target.value)}
        >
          <option value="combined">{"\u7efc\u5408\u6807"}</option>
          <option value="technical">{"\u6280\u672f\u6807"}</option>
          <option value="commercial">{"\u5546\u52a1\u6807"}</option>
        </NativeSelect>
      </Field>
      {scopeControl}
      <Field orientation="labeled" labelWidth="sm">
        <FieldLabel htmlFor={"compilation-controls-field-2"}>
          {"\u56fe\u8868\u5bc6\u5ea6"}
        </FieldLabel>
        <NativeSelect
          id={"compilation-controls-field-2"}
          aria-label={"\u56fe\u8868\u5bc6\u5ea6"}
          value={value.figures}
          onChange={(e) => set("figures", e.target.value)}
        >
          <option value="none">{"\u6587\u5b57\u4e3a\u4e3b"}</option>
          <option value="selective">{"\u9002\u91cf\u56fe\u8868"}</option>
          <option value="rich">{"\u4e30\u5bcc\u56fe\u8868"}</option>
        </NativeSelect>
      </Field>
      <Field orientation="labeled" labelWidth="sm">
        <FieldLabel htmlFor={"compilation-controls-field-3"}>
          {"\u8d28\u91cf\u76ee\u6807"}
        </FieldLabel>
        <NativeSelect
          id={"compilation-controls-field-3"}
          aria-label={"\u8d28\u91cf\u76ee\u6807"}
          value={value.quality}
          onChange={(e) => set("quality", e.target.value)}
        >
          <option value="low">{"\u8f83\u4f4e"}</option>
          <option value="normal">{"\u6807\u51c6"}</option>
          <option value="high">{"\u8f83\u9ad8"}</option>
          <option value="very-high">{"\u66f4\u9ad8"}</option>
        </NativeSelect>
      </Field>
      <Field orientation="labeled" labelWidth="sm">
        <FieldLabel htmlFor={"compilation-controls-field-4"}>
          {"\u4f9b\u5e94\u5546\u5448\u73b0"}
        </FieldLabel>
        <NativeSelect
          id={"compilation-controls-field-4"}
          aria-label={"\u4f9b\u5e94\u5546\u5448\u73b0"}
          value={supplierMode(value.mode)}
          onChange={(e) =>
            onChange({
              ...value,
              mode: e.target.value as WritingRequirements["mode"],
              providers: e.target.value === "anonymous" ? "" : value.providers,
            })
          }
        >
          <option value="on-demand">
            {"\u6309\u9700 \u00b7 \u4f53\u73b0\u90e8\u5206\u4f9b\u5e94\u5546"}
          </option>
          <option value="named">
            {"\u660e\u6807 \u00b7 \u4f53\u73b0\u5177\u4f53\u4f9b\u5e94\u5546"}
          </option>
          <option value="anonymous">
            {
              "\u6697\u6807 \u00b7 \u4e0d\u4f53\u73b0\u4efb\u4f55\u4f9b\u5e94\u5546"
            }
          </option>
        </NativeSelect>
      </Field>
      {supplierMode(value.mode) !== "anonymous" && (
        <Field
          orientation="labeled"
          labelWidth="sm"
          className="jadera-requirements-wide"
        >
          <FieldLabel htmlFor={"compilation-controls-field-5"}>
            {supplierMode(value.mode) === "on-demand"
              ? "\u5141\u8bb8\u5448\u73b0\u7684\u4f9b\u5e94\u5546"
              : "\u4f9b\u5e94\u5546\u4e0e\u5206\u5de5"}
          </FieldLabel>
          <Textarea
            id={"compilation-controls-field-5"}
            aria-label={
              supplierMode(value.mode) === "on-demand"
                ? "\u5141\u8bb8\u5448\u73b0\u7684\u4f9b\u5e94\u5546"
                : "\u4f9b\u5e94\u5546\u4e0e\u5206\u5de5"
            }
            rows={2}
            placeholder={
              supplierMode(value.mode) === "on-demand"
                ? "\u586b\u5199\u53ef\u4ee5\u5448\u73b0\u7684\u4f9b\u5e94\u5546\uff1b\u672a\u5217\u51fa\u7684\u4f9b\u5e94\u5546\u4f7f\u7528\u4e2d\u6027\u79f0\u547c"
                : "\u586b\u5199\u5177\u4f53\u4f9b\u5e94\u5546\u53ca\u5176\u5206\u5de5"
            }
            maxLength={4000}
            value={value.providers}
            onChange={(e) =>
              onChange({
                ...value,
                mode: supplierMode(value.mode),
                providers: e.target.value,
              })
            }
          />
        </Field>
      )}
      <Field
        orientation="labeled"
        labelWidth="sm"
        className="jadera-requirements-wide"
      >
        <FieldLabel htmlFor={"compilation-controls-field-6"}>
          {"\u7f16\u5236\u8981\u6c42"}
        </FieldLabel>
        <Textarea
          id={"compilation-controls-field-6"}
          aria-label={"\u7f16\u5236\u8981\u6c42"}
          rows={3}
          maxLength={4000}
          value={value.brief}
          placeholder={
            "\u8bf4\u660e\u672c\u7248\u7684\u54cd\u5e94\u91cd\u70b9\u3001\u884c\u6587\u98ce\u683c\u548c\u7279\u522b\u7ea6\u675f"
          }
          onChange={(e) => set("brief", e.target.value)}
        />
      </Field>
    </fieldset>
  );
}
export function CompilationSelector({
  data,
  selectedId,
  collapsed,
  loading,
  failed,
  onReload,
  onSelect,
  onCreate,
  onRetry,
  readOnly = false,
  onRename,
  onNew,
}: {
  data?: CompilationList;
  selectedId: string;
  collapsed: boolean;
  loading: boolean;
  failed: boolean;
  onReload: () => void;
  onSelect: (id: string) => void;
  onCreate: (input: {
    label: string;
    requirements: WritingRequirements;
    reuseLibrary: boolean;
    requestId: string;
    revision: number;
    sourceId: string;
    startStage: CompilationStage;
  }) => Promise<void>;
  onRetry?: (id: string) => Promise<void>;
  readOnly?: boolean;
  onRename?: (name: string) => Promise<void>;
  onNew?: () => void;
}) {
  const [open, setOpen] = useState(false),
    [create, setCreate] = useState(false),
    [label, setLabel] = useState(""),
    [value, setValue] = useState({ ...DEFAULT_REQUIREMENTS }),
    [reuse, setReuse] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [requestId, setRequestId] = useState("");
  const [sourceId, setSourceId] = useState(selectedId),
    [startStage, setStartStage] = useState<CompilationStage>("overview"),
    [confirming, setConfirming] = useState(false);
  const source = data?.items.find((item) => item.id === sourceId);
  const [renaming, setRenaming] = useState(false);
  useRefreshGuard(create || renaming || busy, () =>
    setError(
      "\u8bf7\u5148\u5b8c\u6210\u6216\u5173\u95ed\u7248\u672c\u64cd\u4f5c\uff0c\u518d\u5237\u65b0\u3002",
    ),
  );
  const current = data?.items.find((item) => item.id === selectedId);
  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="ghost"
            className={
              "jadera-version-trigger " + (collapsed ? "collapsed" : "")
            }
            aria-label={"\u9009\u62e9\u7f16\u5236\u7248\u672c"}
          >
            <span className="jadera-version-anchor">
              <Icon name="stack" size="sm" />
            </span>
            {!collapsed && (
              <>
                <span>
                  {loading
                    ? "\u8bfb\u53d6\u7248\u672c\u2026"
                    : current?.label || "\u7f16\u5236\u7248\u672c"}
                </span>
                <Icon name="chevron-down" size="xs" />
              </>
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="jadera-version-popover">
          <Button
            variant="ghost"
            className="jadera-version-create"
            disabled={!data || loading || readOnly}
            onClick={() => {
              if (onNew) {
                setOpen(false);
                onNew();
                return;
              }
              setLabel(
                "V" + String((data?.items.length ?? 0) + 1).padStart(2, "0"),
              );
              setError("");
              setSourceId(selectedId);
              setStartStage("overview");
              setConfirming(false);
              setRequestId(crypto.randomUUID());
              setValue({ ...DEFAULT_REQUIREMENTS });
              setOpen(false);
              setCreate(true);
            }}
          >
            <Icon name="plus" size="sm" />
            {"\u65b0\u5efa\u7f16\u5236\u7248\u672c"}
          </Button>
          {failed && (
            <Button variant="ghost" onClick={onReload}>
              {
                "\u7248\u672c\u672a\u80fd\u8bfb\u53d6\uff0c\u70b9\u51fb\u91cd\u8bd5"
              }
            </Button>
          )}
          <div className="jadera-version-list">
            {[...(data?.items ?? [])].reverse().map((item) => (
              <Button
                key={item.id}
                variant="ghost"
                className="jadera-version-option"
                disabled={
                  busy || (item.state !== "ready" && (!onRetry || readOnly))
                }
                aria-current={item.id === selectedId ? "true" : undefined}
                onClick={async () => {
                  if (item.state === "creating" && onRetry) {
                    setBusy(true);
                    setError("");
                    try {
                      await onRetry(item.id);
                      setOpen(false);
                    } catch (err) {
                      setError(
                        err instanceof Error
                          ? err.message
                          : "\u91cd\u8bd5\u672a\u5b8c\u6210",
                      );
                    } finally {
                      setBusy(false);
                    }
                  } else {
                    onSelect(item.id);
                    setOpen(false);
                  }
                }}
              >
                <Icon
                  name={item.id === selectedId ? "check" : "file-text"}
                  size="sm"
                />
                <span>
                  <strong>{item.label}</strong>
                  <small>
                    {new Date(item.createdAt).toLocaleString("zh-CN", {
                      hour12: false,
                    })}
                  </small>
                </span>
                <small>
                  {item.state === "creating"
                    ? "\u70b9\u51fb\u91cd\u8bd5"
                    : "V" + String(item.number).padStart(2, "0")}
                </small>
              </Button>
            ))}
          </div>
          {onRename && current && (
            <Button
              variant="ghost"
              className="jadera-version-create"
              disabled={readOnly || busy}
              onClick={() => {
                setOpen(false);
                setRenaming(true);
              }}
            >
              <Icon name="edit" size="sm" />
              {"\u91cd\u547d\u540d\u5f53\u524d\u7248\u672c"}
            </Button>
          )}
          {error && <p role="alert">{error}</p>}
        </PopoverContent>
      </Popover>
      {renaming && current && onRename && (
        <NameDialog
          title={"\u91cd\u547d\u540d\u7f16\u5236\u7248\u672c"}
          initialName={current.label}
          maxLength={60}
          onClose={() => setRenaming(false)}
          onSave={onRename}
        />
      )}
      <Dialog
        open={create}
        onOpenChange={(next) => {
          if (!busy) setCreate(next);
        }}
      >
        <DialogContent
          width="lg"
          layout="spacious"
          className="jadera-compilation-dialog"
        >
          <DialogHeader>
            <DialogTitle>{"\u65b0\u5efa\u7f16\u5236\u7248\u672c"}</DialogTitle>
            <DialogDescription>
              {
                "\u9009\u62e9\u6765\u6e90\u4e0e\u8d77\u70b9\uff0c\u524d\u5e8f\u6210\u679c\u5c06\u4fdd\u5b58\u4e3a\u72ec\u7acb\u526f\u672c\u3002\u540e\u7eed\u4fee\u6539\u4e92\u4e0d\u5f71\u54cd\u3002"
              }
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!data || busy) return;
              if (!confirming) {
                setConfirming(true);
                return;
              }
              setBusy(true);
              setError("");
              try {
                await onCreate({
                  label,
                  requirements: value,
                  reuseLibrary: reuse,
                  requestId,
                  revision: data.revision,
                  sourceId,
                  startStage,
                });
                setCreate(false);
              } catch (err) {
                setError(
                  err instanceof Error
                    ? err.message
                    : "\u521b\u5efa\u672a\u5b8c\u6210",
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            {confirming ? (
              <section
                className="jadera-compilation-confirm"
                aria-label={"\u521b\u5efa\u786e\u8ba4"}
              >
                <h3>{"\u786e\u8ba4\u521b\u5efa\u7248\u672c"}</h3>
                <dl>
                  <dt>{"\u7248\u672c\u540d\u79f0"}</dt>
                  <dd>{label}</dd>
                  <dt>{"\u6765\u6e90\u7248\u672c"}</dt>
                  <dd>{source?.label}</dd>
                  <dt>{"\u7248\u672c\u8d77\u70b9"}</dt>
                  <dd>
                    {
                      COMPILATION_STAGES.find((item) => item.id === startStage)
                        ?.label
                    }
                  </dd>
                  <dt>{"\u7ee7\u627f\u8303\u56f4"}</dt>
                  <dd>
                    {startStage === "overview"
                      ? reuse
                        ? "\u5df2\u9009\u77e5\u8bc6\u8d44\u6599\u548c\u6a21\u677f\uff0c\u91cd\u65b0\u7f16\u5236"
                        : "\u7a7a\u767d\u914d\u7f6e\uff0c\u91cd\u65b0\u7f16\u5236"
                      : "\u8d77\u70b9\u4e4b\u524d\u5df2\u4fdd\u5b58\u7684\u6210\u679c\u3001\u62db\u6807\u539f\u4ef6\u53ca\u5df2\u9009\u8d44\u6599\uff1b\u4e0d\u7ee7\u627f\u6267\u884c\u4e2d\u7684\u4efb\u52a1\u6216\u5bfc\u51fa\u6587\u4ef6"}
                  </dd>
                </dl>
                <p>
                  {
                    "\u539f\u7248\u672c\u4fdd\u6301\u4e0d\u53d8\u3002\u521b\u5efa\u540e\u8fdb\u5165\u6240\u9009\u8d77\u70b9\u3002"
                  }
                </p>
              </section>
            ) : (
              <>
                <Field
                  orientation="labeled"
                  labelWidth="sm"
                  className="jadera-compilation-row"
                >
                  <FieldLabel htmlFor={"compilation-controls-field-7"}>
                    {"\u7248\u672c\u540d\u79f0"}
                  </FieldLabel>
                  <Input
                    className="h-control-xl text-label"
                    id={"compilation-controls-field-7"}
                    required
                    maxLength={60}
                    value={label}
                    disabled={busy}
                    onChange={(e) => setLabel(e.target.value)}
                  />
                </Field>
                <Field
                  orientation="labeled"
                  labelWidth="sm"
                  className="jadera-compilation-row"
                >
                  <FieldLabel htmlFor={"compilation-controls-field-8"}>
                    {"\u6765\u6e90\u7248\u672c"}
                  </FieldLabel>
                  <NativeSelect
                    className="h-control-xl text-label"
                    id={"compilation-controls-field-8"}
                    value={sourceId}
                    onChange={(e) => {
                      setSourceId(e.target.value);
                      setStartStage("overview");
                    }}
                  >
                    {data?.items
                      .filter((item) => item.state === "ready")
                      .map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label}
                        </option>
                      ))}
                  </NativeSelect>
                </Field>
                <Field
                  orientation="labeled"
                  labelWidth="sm"
                  className="jadera-compilation-row"
                >
                  <FieldLabel htmlFor={"compilation-controls-field-9"}>
                    {"\u7248\u672c\u8d77\u70b9"}
                  </FieldLabel>
                  <NativeSelect
                    className="h-control-xl text-label"
                    id={"compilation-controls-field-9"}
                    value={startStage}
                    onChange={(e) =>
                      setStartStage(e.target.value as CompilationStage)
                    }
                  >
                    {COMPILATION_STAGES.map((stage) => (
                      <option
                        key={stage.id}
                        value={stage.id}
                        disabled={
                          !(source?.startStages || ["overview"]).includes(
                            stage.id,
                          )
                        }
                      >
                        {stage.label}
                        {!(source?.startStages || ["overview"]).includes(
                          stage.id,
                        )
                          ? " \u00b7 \u524d\u5e8f\u6210\u679c\u672a\u5c31\u7eea"
                          : ""}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
                {startStage !== "overview" ? (
                  <p className="jadera-requirements-note">
                    {
                      "\u7ee7\u627f\u6765\u6e90\u7248\u672c\u7684\u7f16\u5199\u914d\u7f6e\u53ca\u8d77\u70b9\u4e4b\u524d\u7684\u6210\u679c\u3002\u8fdb\u5165\u65b0\u7248\u672c\u540e\u53ef\u5355\u72ec\u8c03\u6574\uff1b\u53d8\u66f4\u914d\u7f6e\u9700\u91cd\u65b0\u786e\u8ba4\u89c4\u5212\u3002"
                    }
                  </p>
                ) : (
                  <RequirementsFields
                    value={value}
                    onChange={setValue}
                    disabled={busy}
                  />
                )}
                {startStage === "overview" && (
                  <Label className="jadera-version-reuse">
                    <Checkbox
                      checked={reuse}
                      disabled={busy}
                      onCheckedChange={(next) => setReuse(next === true)}
                    />
                    {
                      "\u590d\u7528\u5f53\u524d\u7248\u672c\u5df2\u9009\u77e5\u8bc6\u8d44\u6599\u53ca\u6a21\u677f\u7684\u56fa\u5b9a\u7248\u672c"
                    }
                  </Label>
                )}
              </>
            )}
            {error && <p role="alert">{error}</p>}
            <DialogFooter className="jadera-requirements-actions">
              <Button
                size="xl"
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={() =>
                  confirming ? setConfirming(false) : setCreate(false)
                }
              >
                {confirming ? "\u8fd4\u56de\u4fee\u6539" : "\u53d6\u6d88"}
              </Button>
              <Button size="xl" type="submit" disabled={busy || !label.trim()}>
                {busy
                  ? "\u521b\u5efa\u4e2d\u2026"
                  : confirming
                    ? "\u786e\u8ba4\u521b\u5efa"
                    : "\u521b\u5efa\u7248\u672c"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
export function CompilationRequirements({
  snapshot,
  loading,
  failed,
  onReload,
  onSave,
  versionLabel,
  readOnly = false,
}: {
  snapshot?: CompilationBrief;
  loading: boolean;
  failed: boolean;
  versionLabel?: string;
  readOnly?: boolean;
  onReload: () => void;
  onSave: (value: WritingRequirements, revision: number) => Promise<void>;
}) {
  const [value, setValue] = useState<WritingRequirements>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [saved, setSaved] = useState(false);
  useRefreshGuard(!!value || busy, () =>
    setError(
      "\u5f53\u524d\u914d\u7f6e\u5c1a\u672a\u4fdd\u5b58\uff0c\u8bf7\u5148\u4fdd\u5b58\u540e\u518d\u5237\u65b0\u3002",
    ),
  );
  const draft = value ?? snapshot?.value;
  return (
    <section className="jadera-compilation-requirements">
      <div className="jadera-requirements-heading">
        <Icon name="settings" size="lg" />
        <div>
          <h1>{"\u7f16\u5199\u914d\u7f6e"}</h1>
          <p>
            {versionLabel}
            {
              " \u00b7 \u8bbe\u5b9a\u672c\u7248\u7684\u5185\u5bb9\u8303\u56f4\u4e0e\u7f16\u5199\u91cd\u70b9"
            }
          </p>
        </div>
      </div>
      {loading ? (
        <p role="status">{"\u6b63\u5728\u8bfb\u53d6\u2026"}</p>
      ) : failed || !draft || !snapshot ? (
        <Button onClick={onReload}>
          {"\u672a\u80fd\u8bfb\u53d6\uff0c\u91cd\u8bd5"}
        </Button>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (readOnly) return;
            setBusy(true);
            setError("");
            setSaved(false);
            try {
              await onSave(draft, snapshot.revision);
              setValue(undefined);
              setSaved(true);
            } catch (err) {
              setError(
                err instanceof Error
                  ? err.message
                  : "\u4fdd\u5b58\u672a\u5b8c\u6210",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <p className="jadera-requirements-note">
            {"\u5b8c\u6574\u5ea6 " +
              requirementsComplete(draft) +
              "/5 \u00b7 \u4fdd\u5b58\u540e\u5c06\u66f4\u65b0\u672c\u7248\u7f16\u5199\u89c4\u5212\uff0c\u5df2\u6709\u89c4\u5212\u9700\u91cd\u65b0\u786e\u8ba4\u3002"}
          </p>
          {readOnly && (
            <p className="jadera-requirements-note">
              {
                "\u9879\u76ee\u5df2\u5f52\u6863\uff0c\u5f53\u524d\u4e3a\u53ea\u8bfb\u3002\u53ef\u4ece\u9879\u76ee\u64cd\u4f5c\u4e2d\u6062\u590d\u540e\u7ee7\u7eed\u7f16\u5236\u3002"
              }
            </p>
          )}
          <RequirementsFields
            value={draft}
            disabled={busy || readOnly}
            onChange={(next) => {
              setValue(next);
              setSaved(false);
            }}
          />
          {error && <p role="alert">{error}</p>}
          {saved && (
            <p role="status">
              {"\u5df2\u4fdd\u5b58\u672c\u7248\u7f16\u5236\u8981\u6c42"}
            </p>
          )}
          <div className="jadera-requirements-actions">
            <Button type="submit" disabled={busy || readOnly}>
              {busy
                ? "\u4fdd\u5b58\u4e2d\u2026"
                : "\u4fdd\u5b58\u7f16\u5236\u8981\u6c42"}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
