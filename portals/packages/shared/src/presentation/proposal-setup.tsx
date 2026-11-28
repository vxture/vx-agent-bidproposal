"use client";
import {
  WorkbenchDialogContent as DialogContent,
  WorkbenchDialogHeader as DialogHeader,
  WorkbenchDialogFooter as DialogFooter,
} from "./dialog-layout";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Button,
  Field,
  FieldLabel,
  Icon,
  Input,
  Label,
  Textarea,
  NativeSelect,
  ContentWidthContainer,
  Tabs,
  TabsList,
  TabsTrigger,
  ViewHeader,
  Dialog,
  DialogTitle,
  DialogDescription,
  FileTrigger,
  EmptyState,
  Checkbox,
  DatePicker,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@vxture/design-system";
import { ResourcePersonLabel } from "./resource-person";
import { ProposalSectionHeading } from "./proposal-heading";
import { RequirementsFields } from "./compilation-controls";
import { ProposalAutofillDock } from "./proposal-autofill-dock";
import {
  fillEmptyProposalFields,
  type ProposalExtraction,
  type ProposalSuggestion,
} from "../proposal-autofill";
import { useRefreshGuard, useReloadCheckpoint } from "./page-refresh";
import {
  COMPILATION_STAGES,
  type CompilationList,
  type CompilationStage,
  supplierMode,
  SUPPLIER_MODE_LABELS,
} from "../compilations";
import {
  EMPTY_PROPOSAL,
  firstVersion,
  proposalCreationIssues,
  versionBidIdentity,
  PROPOSAL_SCHEMA_VERSION,
  type ProposalDraftValue,
  type ProposalCreation,
  type ProposalInformation,
  type VersionSettings,
  type ProposalFile,
  type ProposalSnapshot,
  type VersionSnapshot,
} from "../proposal-configuration";
import type { ResourceData, ResourcePerson } from "../resources";
const localDateTime = (value: string) => {
  if (!value) return "";
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? new Date(date.getTime() - date.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16)
    : "";
};
type Mode = "project" | "version" | "edit-project" | "edit-version";
const roleLabels = {
  tender: "\u62db\u6807\u6587\u4ef6",
  attachment: "\u9644\u4ef6",
  clarification: "\u8865\u9057\uff0f\u6f84\u6e05",
  template: "\u6392\u7248\u6a21\u677f",
};
const fieldLabels: Record<keyof ProposalInformation, string> = {
  number: "\u9879\u76ee\u7f16\u53f7",
  name: "\u9879\u76ee\u540d\u79f0",
  shortName: "\u9879\u76ee\u7b80\u79f0",
  tenderNumber: "\u62db\u6807\u7f16\u53f7",
  customer: "\u62db\u6807\u5355\u4f4d",
  agency: "\u4ee3\u7406\u673a\u6784",
  bidder: "\u6295\u6807\u4e3b\u4f53",
  ownerId: "\u603b\u8d1f\u8d23\u4eba",
  deadline: "\u6295\u6807\u65f6\u95f4",
  description: "\u9879\u76ee\u8bf4\u660e",
};
const creationSteps = [
  "\u521b\u5efa\u9879\u76ee",
  "\u9996\u7248\u914d\u7f6e",
  "\u672c\u7248\u8d44\u6599",
  "\u6210\u679c\u683c\u5f0f",
  "\u914d\u7f6e\u6458\u8981",
];
export interface SetupSubmission extends ProposalDraftValue {}
export interface SetupDraft {
  revision: number;
  value: SetupSubmission | null;
  automaticNumber?: string;
}
export function ProposalSetupPage({
  mode,
  currentPerson,
  information,
  version,
  versions,
  resources,
  members,
  draft,
  onDraft,
  onSubmit,
  onCancel,
  onSource,
  assistantOpen,
  onAssistantClose,
  onExtract,
  onExtractFile,
  extractionPreview = false,
  existingFiles = [],
  existingSelections = [],
}: {
  assistantOpen?: boolean;
  onAssistantClose?(): void;
  onExtract?(source: string): Promise<ProposalExtraction>;
  onExtractFile?(file: ProposalFile): Promise<ProposalExtraction>;
  extractionPreview?: boolean;
  mode: Mode;
  currentPerson: ResourcePerson;
  information?: ProposalInformation;
  version?: VersionSettings;
  versions?: CompilationList;
  resources: ResourceData[];
  members: ResourcePerson[];
  existingFiles?: VersionSnapshot["files"];
  existingSelections?: VersionSnapshot["selections"];
  draft?: SetupDraft;
  onDraft?(value: SetupSubmission | null): Promise<unknown>;
  onSubmit(value: SetupSubmission, complete: () => void): Promise<void>;
  onCancel(): void;
  onSource?(id: string): Promise<VersionSettings>;
}) {
  const creating = mode === "project",
    projectOnly = mode === "edit-project",
    editing = mode.startsWith("edit-");
  const [localAssistantOpen, setLocalAssistantOpen] = useState(true);
  const [value, setValue] = useState<SetupSubmission>(() =>
    draft?.value
      ? {
          ...draft.value,
          project: {
            ...EMPTY_PROPOSAL,
            ...draft.value.project,
            number: draft.value.project.number || draft.automaticNumber || "",
          },
          version: {
            ...draft.value.version,
            ...versionBidIdentity(draft.value.version, draft.value.project),
          },
        }
      : {
          requestId: crypto.randomUUID(),
          project: information || {
            ...EMPTY_PROPOSAL,
            number: draft?.automaticNumber || "",
            ownerId: currentPerson.id,
          },
          version: version
            ? { ...version, ...versionBidIdentity(version, information) }
            : firstVersion(currentPerson.id),
          inputs: {
            files: [],
            selections: existingSelections.map(({ id, version }) => ({
              id,
              version,
            })),
          },
          sourceId: versions?.items.at(-1)?.id || "",
          startStage: "overview",
          reuseLibrary: false,
        },
  );
  const [step, setStep] = useState(
      creating &&
        Number.isInteger(draft?.value?.step) &&
        draft!.value!.step! >= 1 &&
        draft!.value!.step! <= 5
        ? draft!.value!.step!
        : 1,
    ),
    [busy, setBusy] = useState(false),
    [dirty, setDirty] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [validationAttempted, setValidationAttempted] = useState(false),
    [confirm, setConfirm] = useState(false),
    [filePanel, setFilePanel] = useState(false),
    [resourcePanel, setResourcePanel] = useState(false),
    [role, setRole] = useState<ProposalFile["role"]>("tender"),
    [file, setFile] = useState<File>(),
    [fileError, setFileError] = useState(""),
    [sourceBusy, setSourceBusy] = useState(false),
    [discard, setDiscard] = useState(false),
    [tenderBusy, setTenderBusy] = useState(false),
    [tenderError, setTenderError] = useState(""),
    [tenderResult, setTenderResult] = useState<ProposalExtraction>();
  const alive = useRef(true),
    release = useRef(false),
    sourceSequence = useRef(0),
    descriptionInput = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const input = descriptionInput.current;
    if (!input) return;
    const resize = () => {
      input.style.height = "auto";
      input.style.height = Math.max(32, input.scrollHeight + 2) + "px";
    };
    resize();
    let width = input.getBoundingClientRect().width;
    const observer = new ResizeObserver(([entry]) => {
      if (entry && entry.contentRect.width !== width) {
        width = entry.contentRect.width;
        resize();
      }
    });
    observer.observe(input);
    return () => observer.disconnect();
  }, [value.project.description, step]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useRefreshGuard(dirty || busy || sourceBusy || tenderBusy, () =>
    setError(
      "\u8bf7\u5148\u4fdd\u5b58\u8349\u7a3f\u6216\u5b8c\u6210\u5f53\u524d\u914d\u7f6e\uff0c\u518d\u5237\u65b0\u3002",
    ),
  );
  useReloadCheckpoint(async () => {
    if (busy || sourceBusy || tenderBusy)
      throw Error(
        "\u8bf7\u7b49\u5f85\u5f53\u524d\u4fdd\u5b58\u6216\u6587\u4ef6\u8bfb\u53d6\u5b8c\u6210\uff0c\u518d\u8f7d\u5165\u66f4\u65b0\u3002",
      );
    if (dirty) {
      if (!creating || !onDraft)
        throw Error(
          "\u8bf7\u5148\u4fdd\u5b58\u5f53\u524d\u4fee\u6539\uff0c\u518d\u8f7d\u5165\u66f4\u65b0\u3002",
        );
      await onDraft({ ...value, schemaVersion: PROPOSAL_SCHEMA_VERSION, step });
      setDirty(false);
      setError("");
      setNotice(
        "\u8349\u7a3f\u5df2\u4fdd\u5b58\uff0c\u6b63\u5728\u8f7d\u5165\u66f4\u65b0\u3002",
      );
    }
    // The explicit reload follows a durable checkpoint, so no unload prompt is needed.
    release.current = true;
  });
  useEffect(() => {
    const guard = (event: Event) => {
        if (!release.current && (dirty || busy || tenderBusy)) {
          event.preventDefault();
          setDiscard(true);
        }
      },
      unload = (event: BeforeUnloadEvent) => {
        if (!release.current && (dirty || busy)) {
          event.preventDefault();
          event.returnValue = "";
        }
      };
    window.addEventListener("jadera:before-navigate", guard);
    window.addEventListener("beforeunload", unload);
    return () => {
      window.removeEventListener("jadera:before-navigate", guard);
      window.removeEventListener("beforeunload", unload);
    };
  }, [dirty, busy, tenderBusy]);
  const change = (patch: Partial<SetupSubmission>) => {
    release.current = false;
    setValue((v) => ({ ...v, ...patch }));
    setDirty(true);
    setError("");
    setNotice("");
  };
  const info = (key: keyof ProposalInformation, text: string) =>
    change({ project: { ...value.project, [key]: text } });
  const setup = (patch: Partial<VersionSettings>) =>
    change({ version: { ...value.version, ...patch } });
  const scopeMode =
    value.version.scopeMode || (value.version.lot ? "custom" : "all");
  const creationIssues =
    creating && validationAttempted ? proposalCreationIssues(value) : [];
  const validCreation = () => {
    setValidationAttempted(true);
    if (!proposalCreationIssues(value).length) return true;
    setConfirm(false);
    setStep(5);
    setError("");
    setNotice("");
    requestAnimationFrame(() =>
      document.getElementById("proposal-issues")?.focus(),
    );
    return false;
  };
  const validVersion = () => {
    if (!value.version.label.trim()) {
      setError("\u8bf7\u586b\u5199\u7248\u672c\u540d\u79f0\u3002");
      return false;
    }
    if (scopeMode !== "all" && !value.version.lot.trim()) {
      setError(
        "\u8bf7\u586b\u5199\u54cd\u5e94\u6807\u5305\u6216\u8303\u56f4\u3002",
      );
      return false;
    }
    return true;
  };
  const scopeControl = (
    <Field orientation="labeled" labelWidth="sm">
      <FieldLabel htmlFor="proposal-response-scope">
        {"\u54cd\u5e94\u6807\u5305\uff0f\u8303\u56f4"}
      </FieldLabel>
      <NativeSelect
        id="proposal-response-scope"
        aria-label={"\u54cd\u5e94\u6807\u5305\uff0f\u8303\u56f4"}
        value={scopeMode}
        onChange={(event) =>
          setup({
            scopeMode: event.target.value as VersionSettings["scopeMode"],
            lot: "",
          })
        }
      >
        <option value="all">{"\u5168\u90e8\u6807\u5305"}</option>
        <option value="lots">{"\u6307\u5b9a\u6807\u5305"}</option>
        <option value="custom">{"\u81ea\u5b9a\u4e49\u8303\u56f4"}</option>
      </NativeSelect>
      {scopeMode !== "all" && (
        <Input
          aria-label={
            scopeMode === "lots"
              ? "\u6307\u5b9a\u6807\u5305"
              : "\u81ea\u5b9a\u4e49\u8303\u56f4"
          }
          maxLength={500}
          value={value.version.lot}
          placeholder={
            scopeMode === "lots"
              ? "\u586b\u5199\u6807\u5305\u7f16\u53f7\u6216\u540d\u79f0"
              : "\u586b\u5199\u672c\u7248\u54cd\u5e94\u8303\u56f4"
          }
          onChange={(event) => setup({ lot: event.target.value })}
        />
      )}
    </Field>
  );
  const people = [
    currentPerson,
    ...members.filter((m) => m.id !== currentPerson.id),
  ];
  const ownerSelect = (
    id: string,
    onChange: (id: string) => void,
    label: string,
  ) => (
    <Field>
      <FieldLabel
        htmlFor={`proposal-owner-${label}`}
        hint={
          "\u53ef\u9009\u62e9\u672c\u5de5\u4f5c\u533a\u5df2\u8bb0\u5f55\u7684\u4ea7\u54c1\u6210\u5458"
        }
        hintLabel={label + "\u9009\u62e9\u8303\u56f4"}
      >
        {label}
      </FieldLabel>
      <Select
        value={id}
        required
        onValueChange={onChange}
        disabled={busy || sourceBusy}
      >
        <SelectTrigger
          id={`proposal-owner-${label}`}
          aria-label={label}
          className="jadera-owner-select"
        >
          <SelectValue placeholder={"\u8bf7\u9009\u62e9\u8d1f\u8d23\u4eba"} />
        </SelectTrigger>
        <SelectContent>
          {id && !people.some((p) => p.id === id) && (
            <SelectItem value={id}>
              <ResourcePersonLabel
                person={{
                  id,
                  name: "\u539f\u8d1f\u8d23\u4eba\uff08\u5386\u53f2\u8bb0\u5f55\uff09",
                }}
              />
            </SelectItem>
          )}
          {people.map((person) => (
            <SelectItem
              key={person.id}
              value={person.id}
              textValue={person.name || "\u5df2\u8bb0\u5f55\u6210\u5458"}
            >
              <ResourcePersonLabel
                person={{
                  ...person,
                  name: person.name || "\u5df2\u8bb0\u5f55\u6210\u5458",
                }}
              />
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
  const validProject = () => {
    if (!value.project.name.trim()) {
      setError("\u8bf7\u586b\u5199\u9879\u76ee\u540d\u79f0\u3002");
      return false;
    }
    return true;
  };
  const saveDraft = async () => {
    if (!onDraft) return;
    setBusy(true);
    setError("");
    try {
      await onDraft({ ...value, schemaVersion: PROPOSAL_SCHEMA_VERSION, step });
      setDirty(false);
      setNotice(
        "\u8349\u7a3f\u5df2\u4fdd\u5b58\uff0c\u53ef\u7a0d\u540e\u7ee7\u7eed\u3002\u5c1a\u672a\u521b\u5efa\u6b63\u5f0f\u6807\u4e66\u3002",
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "\u8349\u7a3f\u672a\u80fd\u4fdd\u5b58",
      );
    } finally {
      setBusy(false);
    }
  };
  const cancel = () => {
    if (dirty) {
      setDiscard(true);
      return;
    }
    release.current = true;
    onCancel();
  };
  const applyExtraction = (rows: ProposalSuggestion[], overwrite: boolean) => {
    release.current = false;
    setValue((v) => ({
      ...v,
      project: overwrite
        ? rows.reduce(
            (info, row) => ({ ...info, [row.field]: row.value }),
            v.project,
          )
        : fillEmptyProposalFields(v.project, rows),
    }));
    setDirty(true);
  };
  const submit = async () => {
    if (busy || sourceBusy || tenderBusy) return;
    if (
      creating
        ? !validCreation()
        : projectOnly
          ? !validProject()
          : !validVersion()
    )
      return;
    setBusy(true);
    setError("");
    try {
      await onSubmit(
        { ...value, schemaVersion: PROPOSAL_SCHEMA_VERSION, step },
        () => {
          release.current = true;
        },
      );
    } catch (err) {
      release.current = false;
      setError(
        err instanceof Error
          ? err.message
          : "\u4fdd\u5b58\u672a\u5b8c\u6210\uff0c\u8bf7\u91cd\u8bd5\u3002\u5df2\u586b\u5185\u5bb9\u4fdd\u7559\u3002",
      );
    } finally {
      if (alive.current) setBusy(false);
    }
  };
  const tender = value.inputs.files.find((file) => file.role === "tender");
  const extractTender = async (file: ProposalFile) => {
    if (!onExtractFile) return;
    setTenderBusy(true);
    setTenderError("");
    setTenderResult(undefined);
    try {
      const result = await onExtractFile(file);
      if (!alive.current) return;
      setTenderResult(result);
      applyExtraction(result.suggestions, false);
    } catch (err) {
      if (alive.current)
        setTenderError(
          err instanceof Error
            ? err.message
            : "\u672a\u80fd\u63d0\u53d6\u5efa\u9879\u4fe1\u606f\uff0c\u6587\u4ef6\u5df2\u4fdd\u7559\uff0c\u53ef\u624b\u52a8\u586b\u5199\u6216\u7c98\u8d34\u4fe1\u606f\u3002",
        );
    } finally {
      if (alive.current) setTenderBusy(false);
    }
  };
  const inherited =
    !creating && mode === "version" && value.startStage !== "overview";
  const chooseSource = async (id: string, stage: CompilationStage) => {
    const sequence = ++sourceSequence.current;
    change({ sourceId: id, startStage: stage });
    if (!onSource || stage === "overview") return;
    setSourceBusy(true);
    try {
      const source = await onSource(id);
      if (sequence === sourceSequence.current)
        setValue((v) => ({
          ...v,
          version: {
            ...source,
            label: v.version.label,
            ownerId: v.version.ownerId,
          },
          inputs: { files: [], selections: [] },
        }));
    } catch (err) {
      if (sequence === sourceSequence.current)
        setError(
          err instanceof Error
            ? err.message
            : "\u6765\u6e90\u914d\u7f6e\u672a\u80fd\u8bfb\u53d6",
        );
    } finally {
      if (sequence === sourceSequence.current) setSourceBusy(false);
    }
  };
  const headerActions = projectOnly;
  const setupActions = (
    <div className="jadera-setup-actions flex min-w-0 items-center gap-sm">
      <Button
        size="xl"
        className={headerActions ? undefined : "me-auto"}
        type="button"
        data-setup-action="cancel"
        variant="ghost"
        disabled={busy}
        onClick={cancel}
      >
        {"\u53d6\u6d88"}
      </Button>
      <div
        className="jadera-setup-feedback"
        data-setup-action="feedback"
        aria-live="polite"
        hidden={!error && !notice}
      >
        {error ? (
          <p role="alert" title={error}>
            {error}
          </p>
        ) : notice ? (
          <p role="status" title={notice}>
            {notice}
          </p>
        ) : null}
      </div>
      {creating && onDraft && (
        <Button
          size="xl"
          type="button"
          data-setup-action="draft"
          variant="outline"
          disabled={busy}
          onClick={() => void saveDraft()}
        >
          {"\u4fdd\u5b58\u8349\u7a3f"}
        </Button>
      )}
      {creating && (
        <Button
          size="xl"
          type="button"
          data-setup-action="previous"
          variant="outline"
          disabled={busy || sourceBusy || step === 1}
          onClick={() => setStep(step - 1)}
        >
          {"\u4e0a\u4e00\u6b65"}
        </Button>
      )}
      <Button
        size="xl"
        type="submit"
        data-setup-action="primary"
        form={creating ? `proposal-panel-${step}` : undefined}
        disabled={busy || sourceBusy || (step === 5 && tenderBusy)}
      >
        {busy
          ? "\u6b63\u5728\u4fdd\u5b58\u2026"
          : creating && step === 1
            ? "\u4e0b\u4e00\u6b65\uff1a\u9996\u7248\u914d\u7f6e"
            : creating && step < 5
              ? [
                  "",
                  "",
                  "\u4e0b\u4e00\u6b65\uff1a\u672c\u7248\u8d44\u6599",
                  "\u4e0b\u4e00\u6b65\uff1a\u6210\u679c\u683c\u5f0f",
                  "\u4e0b\u4e00\u6b65\uff1a\u914d\u7f6e\u6458\u8981",
                ][step]
              : creating
                ? "\u521b\u5efa\u6807\u4e66"
                : mode === "version"
                  ? "\u521b\u5efa\u7248\u672c"
                  : "\u4fdd\u5b58\u4fee\u6539"}
      </Button>
    </div>
  );
  return (
    <div className="jadera-proposal-setup-shell">
      <main
        className={`jadera-proposal-page${creating ? " jadera-proposal-creation-page" : ""}`}
        data-page-scroll={creating ? undefined : true}
      >
        <div
          className={creating ? "jadera-proposal-scroll" : undefined}
          data-page-scroll={creating ? true : undefined}
        >
          <ContentWidthContainer className="jadera-proposal-frame">
            <ViewHeader
              title={
                creating
                  ? "\u65b0\u5efa\u6807\u4e66"
                  : mode === "version"
                    ? "\u65b0\u5efa\u7f16\u5236\u7248\u672c"
                    : projectOnly
                      ? "\u7f16\u8f91\u9879\u76ee\u4fe1\u606f"
                      : "\u7f16\u8f91\u7248\u672c\u914d\u7f6e"
              }
              icon="file-text"
              description={
                creating
                  ? "\u4e0a\u4f20\u62db\u6807\u6587\u4ef6\uff0c\u6838\u5bf9\u9879\u76ee\u4fe1\u606f\uff0c\u518d\u914d\u7f6e\u9996\u7248\u3002"
                  : projectOnly
                    ? "\u6b64\u5904\u4fee\u6539\u6574\u4efd\u6807\u4e66\u7684\u5171\u7528\u4fe1\u606f\u3002\u5df2\u6709\u7248\u672c\u7684\u6210\u679c\u4fe1\u606f\u4fdd\u7559\u3002"
                    : "\u672c\u9875\u53ea\u5f71\u54cd\u5f53\u524d\u7f16\u5236\u7248\u672c\u3002"
              }
              action={
                <Button variant="ghost" disabled={busy} onClick={cancel}>
                  <Icon name="arrow-left" size="sm" />
                  {"\u8fd4\u56de"}
                </Button>
              }
            />
            {creating && (
              <Tabs
                value={String(step)}
                onValueChange={(next) => setStep(Number(next))}
                activationMode="manual"
                className="jadera-creation-tabs"
              >
                <TabsList
                  className="h-control-2xl max-w-full justify-start gap-xs bg-transparent p-0"
                  aria-label={"\u65b0\u5efa\u6b65\u9aa4"}
                >
                  {creationSteps.map((label, index) => (
                    <TabsTrigger
                      id={`proposal-tab-${index + 1}`}
                      aria-controls={`proposal-panel-${index + 1}`}
                      key={label}
                      value={String(index + 1)}
                      disabled={busy || sourceBusy}
                      className="flex-none h-control-xl px-md text-label"
                    >
                      <span className="jadera-creation-step-number">
                        {index + 1}
                      </span>
                      {label}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
            )}
            {draft?.value && creating && (
              <p className="jadera-setup-notice">
                {
                  "\u5df2\u6062\u590d\u4f60\u4fdd\u5b58\u7684\u65b0\u5efa\u8349\u7a3f\u3002"
                }
              </p>
            )}
            {projectOnly && (
              <p className="jadera-setup-help">
                {
                  "\u9879\u76ee\u5171\u7528\u4fe1\u606f\u5bf9\u6240\u6709\u7248\u672c\u53ef\u89c1\u3002\u5df2\u6709\u7248\u672c\u7684\u7f16\u5199\u4f9d\u636e\u4e0e\u6210\u679c\u4fdd\u7559\u539f\u8bb0\u5f55\uff0c\u65b0\u7248\u672c\u4f7f\u7528\u66f4\u65b0\u540e\u7684\u4fe1\u606f\u3002"
                }
              </p>
            )}
            <form
              noValidate={creating}
              id={creating ? `proposal-panel-${step}` : undefined}
              role={creating ? "tabpanel" : undefined}
              aria-labelledby={creating ? `proposal-tab-${step}` : undefined}
              className={
                headerActions ? "jadera-setup-header-actions-form" : undefined
              }
              onSubmit={(e) => {
                e.preventDefault();
                if (busy || sourceBusy) return;
                if (creating && step === 1) {
                  setStep(2);
                  setValue((v) => ({
                    ...v,
                    version: {
                      ...v.version,
                      title: v.version.title || v.project.name,
                      ownerId: v.version.ownerId || v.project.ownerId,
                    },
                  }));
                } else if (creating && step < 5) {
                  setStep(step + 1);
                } else if (projectOnly || mode === "edit-version")
                  void submit();
                else if (creating) {
                  if (!tenderBusy && validCreation()) setConfirm(true);
                } else if (!validVersion()) setStep(2);
                else setConfirm(true);
              }}
            >
              <fieldset
                disabled={busy || sourceBusy}
                className="jadera-setup-fieldset"
              >
                <div className="jadera-proposal-layout jadera-proposal-configuration-layout">
                  <div
                    className="jadera-proposal-fields"
                    hidden={creating && step === 5}
                  >
                    {creating && step === 1 && (
                      <section className="jadera-tender-intake">
                        <ProposalSectionHeading
                          divider={false}
                          className="jadera-tender-heading"
                          icon="file-text"
                          title={"\u62db\u6807\u6587\u4ef6"}
                          description={
                            "PDF / DOCX / Markdown \u00b7 \u6700\u5927 20 MiB\uff0c\u4ec5\u63d0\u53d6\u5efa\u9879\u4fe1\u606f\u3002"
                          }
                          action={
                            <Button
                              size="xl"
                              type="button"
                              variant="outline"
                              disabled={tenderBusy || busy}
                              onClick={() => {
                                setRole("tender");
                                setFile(undefined);
                                setFileError("");
                                setFilePanel(true);
                              }}
                            >
                              {tender
                                ? "\u66f4\u6362\u62db\u6807\u6587\u4ef6"
                                : "\u4e0a\u4f20\u62db\u6807\u6587\u4ef6"}
                            </Button>
                          }
                        />
                        {tender && (
                          <div className="jadera-tender-file">
                            <strong>{tender.name}</strong>
                            <small>
                              {(
                                (tender.base64.length * 0.75) /
                                1024 /
                                1024
                              ).toFixed(2)}{" "}
                              MiB
                            </small>
                            {!tenderBusy && (
                              <Button
                                type="button"
                                variant="ghost"
                                onClick={() => void extractTender(tender)}
                              >
                                {"\u91cd\u65b0\u63d0\u53d6\u4fe1\u606f"}
                              </Button>
                            )}
                          </div>
                        )}
                        {tenderBusy && (
                          <p role="status">
                            {
                              "\u6b63\u5728\u8bfb\u53d6\u6587\u4ef6\u5e76\u63d0\u53d6\u5efa\u9879\u4fe1\u606f\u2026"
                            }
                          </p>
                        )}
                        {tenderError && <p role="alert">{tenderError}</p>}
                        {tenderResult && (
                          <p role="status">
                            {"\u5df2\u63d0\u53d6 "}
                            {tenderResult.suggestions.length}
                            {
                              " \u9879\u4fe1\u606f\uff0c\u8bf7\u6838\u5bf9\u4e0b\u65b9\u5185\u5bb9\u3002"
                            }
                            {tenderResult.document &&
                              "\u4ec5\u53d1\u9001 " +
                                tenderResult.document.excerptCharacters +
                                " \u5b57\u5efa\u9879\u76f8\u5173\u539f\u6587\u3002"}
                          </p>
                        )}
                      </section>
                    )}
                    {projectOnly || (creating && step === 1) ? (
                      <section className="jadera-setup-section">
                        <ProposalSectionHeading
                          className="jadera-setup-info-heading"
                          icon="clipboard"
                          title={"\u9879\u76ee\u4fe1\u606f"}
                          description={"\u6574\u4efd\u6807\u4e66\u5171\u7528"}
                          action={projectOnly ? setupActions : undefined}
                        />
                        <div className="jadera-setup-grid">
                          {(
                            [
                              "name",
                              "tenderNumber",
                              "shortName",
                              "number",
                              "customer",
                              "agency",
                            ] as const
                          ).map((key) => (
                            <Field key={key}>
                              <FieldLabel
                                htmlFor={"proposal-project-" + key}
                                hint={
                                  key === "number"
                                    ? "\u81ea\u52a8\u751f\u6210\uff0c\u53ef\u4fee\u6539"
                                    : undefined
                                }
                                hintLabel={
                                  "\u9879\u76ee\u7f16\u53f7\u8bf4\u660e"
                                }
                              >
                                {fieldLabels[key]}
                                {key === "name" && " *"}
                              </FieldLabel>
                              <Input
                                id={"proposal-project-" + key}
                                aria-label={fieldLabels[key]}
                                required={key === "name"}
                                maxLength={
                                  key === "shortName" || key === "number"
                                    ? 60
                                    : key === "name"
                                      ? 120
                                      : key === "tenderNumber"
                                        ? 80
                                        : 160
                                }
                                value={value.project[key] || ""}
                                placeholder={
                                  key === "shortName"
                                    ? "\u7528\u4e8e\u9879\u76ee\u5361\u7247\u548c\u6807\u9898"
                                    : ""
                                }
                                onChange={(e) => info(key, e.target.value)}
                              />
                            </Field>
                          ))}
                          {ownerSelect(
                            value.project.ownerId,
                            (id) => info("ownerId", id),
                            "\u603b\u8d1f\u8d23\u4eba",
                          )}
                          <Field aria-labelledby="proposal-deadline-label">
                            <FieldLabel
                              id="proposal-deadline-label"
                              htmlFor="proposal-deadline-time"
                            >
                              {"\u6295\u6807\u65f6\u95f4"}
                            </FieldLabel>
                            <div className="jadera-deadline-picker">
                              <DatePicker
                                value={
                                  value.project.deadline
                                    ? new Date(value.project.deadline)
                                    : undefined
                                }
                                disabled={busy || sourceBusy}
                                placeholder={"\u9009\u62e9\u65e5\u671f"}
                                className="jadera-deadline-date"
                                onValueChange={(date) => {
                                  if (!date) {
                                    info("deadline", "");
                                    return;
                                  }
                                  const previous =
                                    localDateTime(value.project.deadline).slice(
                                      11,
                                    ) || "00:00";
                                  const [hours, minutes] = previous
                                    .split(":")
                                    .map(Number);
                                  date.setHours(hours!, minutes!, 0, 0);
                                  info("deadline", date.toISOString());
                                }}
                              />
                              <Input
                                id="proposal-deadline-time"
                                aria-label={"\u6295\u6807\u65f6\u5206"}
                                type="time"
                                required={!!value.project.deadline}
                                disabled={!value.project.deadline}
                                value={localDateTime(
                                  value.project.deadline,
                                ).slice(11)}
                                onChange={(e) => {
                                  if (!e.target.value) return;
                                  const date = new Date(value.project.deadline);
                                  const [hours, minutes] = e.target.value
                                    .split(":")
                                    .map(Number);
                                  date.setHours(hours!, minutes!, 0, 0);
                                  info("deadline", date.toISOString());
                                }}
                              />
                            </div>
                          </Field>
                          <Field className="jadera-setup-wide">
                            <FieldLabel htmlFor={"proposal-setup-field-1"}>
                              {"\u9879\u76ee\u8bf4\u660e"}
                            </FieldLabel>
                            <Textarea
                              id={"proposal-setup-field-1"}
                              aria-label={"\u9879\u76ee\u8bf4\u660e"}
                              ref={descriptionInput}
                              className="jadera-project-description"
                              rows={1}
                              maxLength={2000}
                              value={value.project.description}
                              onChange={(e) =>
                                info("description", e.target.value)
                              }
                            />
                          </Field>
                        </div>
                      </section>
                    ) : (
                      <>
                        {!creating && (
                          <section className="jadera-setup-project-context">
                            <span>
                              {information?.number ||
                                "\u6807\u4e66\u9879\u76ee"}
                            </span>
                            <strong>{information?.name}</strong>
                            <small>
                              {
                                "\u9879\u76ee\u603b\u4fe1\u606f\u4e0d\u5728\u672c\u9875\u4fee\u6539"
                              }
                            </small>
                          </section>
                        )}
                        <section
                          hidden={creating && step !== 2}
                          className="jadera-setup-section"
                        >
                          <ProposalSectionHeading
                            className="jadera-setup-section-heading"
                            icon="git-branch"
                            description={
                              "\u8bbe\u7f6e\u7248\u672c\u540d\u79f0\u4e0e\u8d1f\u8d23\u4eba\uff0c\u540e\u7eed\u914d\u7f6e\u72ec\u7acb\u4fdd\u5b58\u3002"
                            }
                            title={
                              creating
                                ? "\u9996\u4e2a\u7f16\u5236\u7248\u672c"
                                : "\u7f16\u5236\u7248\u672c"
                            }
                          />
                          <div className="jadera-setup-grid">
                            <Field>
                              <FieldLabel htmlFor={"proposal-setup-field-2"}>
                                {"\u7248\u672c\u540d\u79f0 *"}
                              </FieldLabel>
                              <Input
                                id={"proposal-setup-field-2"}
                                aria-label={"\u7248\u672c\u540d\u79f0"}
                                required={!creating || step === 2}
                                maxLength={60}
                                value={value.version.label}
                                onChange={(e) =>
                                  setup({ label: e.target.value })
                                }
                              />
                            </Field>
                            {ownerSelect(
                              value.version.ownerId,
                              (id) => setup({ ownerId: id }),
                              "\u7248\u672c\u8d1f\u8d23\u4eba",
                            )}

                            {(
                              [
                                ["bidder", "\u6295\u6807\u4e3b\u4f53", 160],
                                [
                                  "authorizedRepresentative",
                                  "\u6388\u6743\u4ee3\u8868",
                                  80,
                                ],
                              ] as const
                            ).map(([key, label, maxLength]) => (
                              <Field key={key}>
                                <FieldLabel htmlFor={`proposal-version-${key}`}>
                                  {label}
                                </FieldLabel>
                                <Input
                                  id={`proposal-version-${key}`}
                                  aria-label={label}
                                  maxLength={maxLength}
                                  value={value.version[key] || ""}
                                  onChange={(event) =>
                                    setup({ [key]: event.target.value })
                                  }
                                />
                              </Field>
                            ))}

                            {mode === "version" && (
                              <>
                                <Field>
                                  <FieldLabel
                                    htmlFor={"proposal-setup-field-4"}
                                  >
                                    {"\u7248\u672c\u8d77\u70b9"}
                                  </FieldLabel>
                                  <NativeSelect
                                    id={"proposal-setup-field-4"}
                                    aria-label={"\u7248\u672c\u8d77\u70b9"}
                                    value={value.startStage}
                                    onChange={(e) =>
                                      void chooseSource(
                                        value.sourceId,
                                        e.target.value as CompilationStage,
                                      )
                                    }
                                  >
                                    <option value="overview">
                                      {"\u4ece\u5934\u5f00\u59cb"}
                                    </option>
                                    {COMPILATION_STAGES.filter(
                                      (stage) => stage.id !== "overview",
                                    ).map((stage) => (
                                      <option
                                        key={stage.id}
                                        value={stage.id}
                                        disabled={
                                          !versions?.items
                                            .find(
                                              (v) => v.id === value.sourceId,
                                            )
                                            ?.startStages?.includes(stage.id)
                                        }
                                      >
                                        {stage.label}
                                      </option>
                                    ))}
                                  </NativeSelect>
                                </Field>
                                <Field>
                                  <FieldLabel
                                    htmlFor={"proposal-setup-field-5"}
                                  >
                                    {"\u6765\u6e90\u7248\u672c"}
                                  </FieldLabel>
                                  <NativeSelect
                                    id={"proposal-setup-field-5"}
                                    aria-label={"\u6765\u6e90\u7248\u672c"}
                                    value={value.sourceId}
                                    onChange={(e) =>
                                      void chooseSource(
                                        e.target.value,
                                        "overview",
                                      )
                                    }
                                  >
                                    {versions?.items
                                      .filter((v) => v.state === "ready")
                                      .map((v) => (
                                        <option key={v.id} value={v.id}>
                                          {v.label}
                                        </option>
                                      ))}
                                  </NativeSelect>
                                </Field>
                                {value.startStage === "overview" && (
                                  <Label className="jadera-setup-check">
                                    <Checkbox
                                      checked={value.reuseLibrary}
                                      onCheckedChange={(next) =>
                                        change({ reuseLibrary: next === true })
                                      }
                                    />
                                    {
                                      "\u590d\u7528\u6765\u6e90\u7248\u672c\u5df2\u9009\u8d44\u6599\u7684\u56fa\u5b9a\u7248\u672c"
                                    }
                                  </Label>
                                )}
                              </>
                            )}
                          </div>
                          {inherited && (
                            <p className="jadera-setup-help">
                              {
                                "\u7ee7\u627f\u6765\u6e90\u7248\u672c\u7684\u7f16\u5199\u914d\u7f6e\u3001\u62db\u6807\u539f\u4ef6\u3001\u5df2\u9009\u8d44\u6599\u548c\u8d77\u70b9\u4e4b\u524d\u7684\u6210\u679c\u3002\u65b0\u7248\u672c\u72ec\u7acb\u4fdd\u5b58\u3002"
                              }
                            </p>
                          )}
                        </section>
                        <section
                          hidden={creating && step !== 2}
                          className="jadera-setup-section"
                        >
                          <ProposalSectionHeading
                            className="jadera-setup-section-heading"
                            icon="settings"
                            description={
                              "\u9009\u62e9\u54cd\u5e94\u8303\u56f4\u3001\u7f16\u5199\u76ee\u6807\u4e0e\u4f9b\u5e94\u5546\u5448\u73b0\u89c4\u5219\u3002"
                            }
                            title={"\u672c\u7248\u7f16\u5199\u914d\u7f6e"}
                          />
                          <RequirementsFields
                            scopeControl={scopeControl}
                            value={value.version.requirements}
                            disabled={inherited}
                            onChange={(requirements) => setup({ requirements })}
                          />
                        </section>
                        <section
                          hidden={creating && step !== 3}
                          className="jadera-setup-section"
                        >
                          <ProposalSectionHeading
                            className="jadera-setup-section-heading"
                            icon="folder"
                            description={
                              "\u9009\u7528\u539f\u4ef6\u548c\u53c2\u8003\u8d44\u6599\uff0c\u56fa\u5b9a\u672c\u7248\u4f7f\u7528\u7684\u6587\u4ef6\u7248\u672c\u3002"
                            }
                            title={"\u672c\u7248\u8d44\u6599"}
                            action={
                              <div>
                                {!inherited && (
                                  <>
                                    <Button
                                      size="xl"
                                      type="button"
                                      variant="ghost"
                                      onClick={() => setResourcePanel(true)}
                                    >
                                      {"\u9009\u62e9\u8d44\u6599"}
                                    </Button>
                                    <Button
                                      size="xl"
                                      type="button"
                                      variant="ghost"
                                      onClick={() => setFilePanel(true)}
                                    >
                                      <Icon name="plus" size="sm" />
                                      {"\u6dfb\u52a0\u539f\u4ef6"}
                                    </Button>
                                  </>
                                )}
                              </div>
                            }
                          />
                          {inherited ? (
                            <p className="jadera-setup-help">
                              {
                                "\u4f7f\u7528\u6765\u6e90\u7248\u672c\u56fa\u5b9a\u7684\u539f\u4ef6\u548c\u8d44\u6599\uff1b\u4e0d\u4f1a\u968f\u8d44\u6599\u5e93\u66f4\u65b0\u800c\u81ea\u52a8\u66ff\u6362\u3002"
                              }
                            </p>
                          ) : (
                            <>
                              <ul className="jadera-setup-inputs">
                                {existingFiles.map((f) => (
                                  <li key={f.id}>
                                    <Icon name="file-text" size="sm" />
                                    <span>
                                      {f.name}
                                      <small>
                                        {roleLabels[
                                          f.role as keyof typeof roleLabels
                                        ] || "\u5df2\u4fdd\u5b58\u539f\u4ef6"}
                                      </small>
                                    </span>
                                  </li>
                                ))}
                                {value.inputs.files.map((f, index) => (
                                  <li key={index}>
                                    <Icon name="file-text" size="sm" />
                                    <span>
                                      {f.name}
                                      <small>
                                        {roleLabels[f.role]}
                                        {" \u00b7 "}
                                        {(
                                          (f.base64.length * 0.75) /
                                          1024
                                        ).toFixed(1)}{" "}
                                        KB
                                      </small>
                                    </span>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon-md"
                                      aria-label={"\u79fb\u9664 " + f.name}
                                      onClick={() =>
                                        change({
                                          inputs: {
                                            ...value.inputs,
                                            files: value.inputs.files.filter(
                                              (_, i) => i !== index,
                                            ),
                                          },
                                        })
                                      }
                                    >
                                      <Icon name="x" size="sm" />
                                    </Button>
                                  </li>
                                ))}
                                {value.inputs.selections.map((pin) => {
                                  const r =
                                    resources.find((r) => r.id === pin.id) ||
                                    existingSelections.find(
                                      (r) => r.id === pin.id,
                                    );
                                  return (
                                    <li key={pin.id}>
                                      <Icon name="file-text" size="sm" />
                                      <span>
                                        {(r && "shortName" in r
                                          ? r.shortName
                                          : undefined) ||
                                          r?.name ||
                                          "\u5df2\u9009\u8d44\u6599"}
                                        <small>
                                          {"\u56fa\u5b9a\u7248\u672c v"}
                                          {pin.version}
                                        </small>
                                      </span>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon-md"
                                        aria-label={"\u79fb\u9664\u8d44\u6599"}
                                        onClick={() =>
                                          change({
                                            inputs: {
                                              ...value.inputs,
                                              selections:
                                                value.inputs.selections.filter(
                                                  (p) => p.id !== pin.id,
                                                ),
                                            },
                                          })
                                        }
                                      >
                                        <Icon name="x" size="sm" />
                                      </Button>
                                    </li>
                                  );
                                })}
                              </ul>
                              {!existingFiles.length &&
                                !value.inputs.files.length &&
                                !value.inputs.selections.length && (
                                  <p className="jadera-setup-help">
                                    {creating
                                      ? "\u5c1a\u672a\u9009\u62e9\u8d44\u6599\u3002\u521b\u5efa\u6807\u4e66\u524d\u9700\u6dfb\u52a0\u62db\u6807\u6587\u4ef6\uff0c\u5176\u4ed6\u53c2\u8003\u8d44\u6599\u53ef\u540e\u7eed\u8865\u5145\u3002"
                                      : "\u5c1a\u672a\u9009\u62e9\u8d44\u6599\uff0c\u53ef\u4ee5\u521b\u5efa\u540e\u8865\u5145\uff1b\u5f00\u59cb\u89e3\u8bfb\u524d\u9700\u51c6\u5907\u53ef\u7528\u62db\u6807\u539f\u4ef6\u3002"}
                                  </p>
                                )}
                            </>
                          )}
                        </section>
                        <section
                          hidden={creating && step !== 4}
                          className="jadera-setup-section"
                        >
                          <ProposalSectionHeading
                            className="jadera-setup-section-heading"
                            icon="file-text"
                            description={
                              "\u8bbe\u7f6e\u6210\u679c\u540d\u79f0\u4e0e\u9875\u7709\uff0c\u9ed8\u8ba4 A4 \u6392\u7248\u3002"
                            }
                            title={"\u6210\u679c\u683c\u5f0f"}
                          />
                          <div className="jadera-setup-grid">
                            <Field>
                              <FieldLabel htmlFor={"proposal-setup-field-6"}>
                                {"\u6210\u679c\u540d\u79f0"}
                              </FieldLabel>
                              <Input
                                id={"proposal-setup-field-6"}
                                aria-label={"\u6210\u679c\u540d\u79f0"}
                                maxLength={120}
                                value={value.version.title}
                                placeholder={
                                  value.project.name || information?.name
                                }
                                onChange={(e) =>
                                  setup({ title: e.target.value })
                                }
                              />
                            </Field>
                            <Field>
                              <FieldLabel htmlFor={"proposal-setup-field-7"}>
                                {"\u9875\u7709\u6587\u4ef6\u540d\u79f0"}
                              </FieldLabel>
                              <Input
                                id={"proposal-setup-field-7"}
                                aria-label={
                                  "\u9875\u7709\u6587\u4ef6\u540d\u79f0"
                                }
                                maxLength={80}
                                value={value.version.documentName}
                                placeholder={"\u6295\u6807\u6587\u4ef6"}
                                onChange={(e) =>
                                  setup({ documentName: e.target.value })
                                }
                              />
                            </Field>
                          </div>
                          {mode === "edit-version" && (
                            <Field>
                              <FieldLabel htmlFor={"proposal-setup-field-8"}>
                                {"\u6392\u7248\u6a21\u677f"}
                              </FieldLabel>
                              <NativeSelect
                                id={"proposal-setup-field-8"}
                                aria-label={"\u6392\u7248\u6a21\u677f"}
                                value={value.version.templateFileId || ""}
                                onChange={(e) =>
                                  setup({ templateFileId: e.target.value })
                                }
                              >
                                <option value="">
                                  {"\u6807\u51c6 A4 \u6392\u7248"}
                                </option>
                                {existingFiles
                                  .filter((f) => /\.docx$/i.test(f.name))
                                  .map((f) => (
                                    <option key={f.id} value={f.id}>
                                      {f.name}
                                    </option>
                                  ))}
                              </NativeSelect>
                            </Field>
                          )}
                          <p className="jadera-setup-help">
                            {
                              "\u9ed8\u8ba4\u6807\u51c6 A4 \u6392\u7248\u3002\u53ef\u5728\u201c\u6dfb\u52a0\u539f\u4ef6\u201d\u9762\u677f\u9009\u7528 DOCX \u6392\u7248\u6a21\u677f\uff1b\u62db\u6807\u7f16\u53f7\u548c\u9879\u76ee\u540d\u79f0\u81ea\u52a8\u5e26\u5165\u3002"
                            }
                          </p>
                        </section>
                      </>
                    )}
                  </div>
                  <section
                    className="jadera-proposal-summary jadera-proposal-review"
                    hidden={!creating || step !== 5}
                  >
                    <ProposalSectionHeading
                      icon="clipboard"
                      title={"\u914d\u7f6e\u6458\u8981"}
                      description={
                        "\u786e\u8ba4\u9879\u76ee\u3001\u7248\u672c\u8d44\u6599\u548c\u6210\u679c\u914d\u7f6e\uff0c\u518d\u521b\u5efa\u6807\u4e66\u3002"
                      }
                    />
                    {creationIssues.length > 0 && (
                      <div
                        id="proposal-issues"
                        tabIndex={-1}
                        className="jadera-creation-issues"
                        role="alert"
                        aria-labelledby="proposal-issues-title"
                      >
                        <p id="proposal-issues-title">
                          {"\u521b\u5efa\u524d\u8bf7\u5b8c\u5584\u4ee5\u4e0b " +
                            creationIssues.length +
                            " \u9879"}
                        </p>
                        <ul>
                          {creationIssues.map((issue, index) => (
                            <li key={issue.field + index}>
                              <Button
                                type="button"
                                size="xl"
                                variant="ghost"
                                onClick={() => {
                                  setStep(issue.step);
                                  requestAnimationFrame(() =>
                                    document
                                      .getElementById(
                                        `proposal-tab-${issue.step}`,
                                      )
                                      ?.focus(),
                                  );
                                }}
                              >
                                {creationSteps[issue.step - 1] +
                                  "\uff1a" +
                                  issue.message}
                              </Button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <dl>
                      <dt>{"\u6807\u4e66\u9879\u76ee"}</dt>
                      <dd>
                        {value.project.shortName ||
                          value.project.name ||
                          "\u5f85\u586b\u5199"}
                      </dd>
                      <dt>{"\u9879\u76ee\u7f16\u53f7"}</dt>
                      <dd>
                        {value.project.number ||
                          "\u521b\u5efa\u65f6\u751f\u6210"}
                      </dd>
                      <dt>{"\u7f16\u5236\u7248\u672c"}</dt>
                      <dd>{value.version.label}</dd>
                      <dt>{"\u6295\u6807\u4e3b\u4f53"}</dt>
                      <dd>{value.version.bidder || "\u672a\u586b\u5199"}</dd>
                      <dt>{"\u6388\u6743\u4ee3\u8868"}</dt>
                      <dd>
                        {value.version.authorizedRepresentative ||
                          "\u672a\u586b\u5199"}
                      </dd>
                      <dt>{"\u54cd\u5e94\u8303\u56f4"}</dt>
                      <dd>{value.version.lot || "\u5168\u90e8\u6807\u5305"}</dd>
                      <dt>{"\u4f9b\u5e94\u5546\u5448\u73b0"}</dt>
                      <dd>
                        {
                          SUPPLIER_MODE_LABELS[
                            supplierMode(value.version.requirements.mode)
                          ]
                        }
                      </dd>
                      <dt>{"\u672c\u7248\u76ee\u6807"}</dt>
                      <dd>
                        {value.version.requirements.pages}
                        {" \u9875 \u00b7 "}
                        {
                          {
                            technical: "\u6280\u672f\u6807",
                            commercial: "\u5546\u52a1\u6807",
                            combined: "\u7efc\u5408\u6807",
                          }[value.version.requirements.volume]
                        }
                      </dd>
                      <dt>{"\u9009\u7528\u8d44\u6599"}</dt>
                      <dd>
                        {value.inputs.files.length +
                          value.inputs.selections.length}
                        {" \u4efd"}
                        {inherited
                          ? " \u00b7 \u53e6\u7ee7\u627f\u524d\u5e8f\u8d44\u6599"
                          : ""}
                      </dd>
                    </dl>
                    <p>
                      {
                        "\u9879\u76ee\u4fe1\u606f\u7531\u6240\u6709\u7248\u672c\u5171\u7528\uff1b\u7f16\u5199\u914d\u7f6e\u3001\u8d44\u6599\u4f9d\u636e\u548c\u6210\u679c\u5f52\u5f53\u524d\u7248\u672c\u3002"
                      }
                    </p>
                  </section>
                </div>
              </fieldset>
              {!creating && !headerActions && (
                <footer className="jadera-setup-footer">{setupActions}</footer>
              )}
            </form>
            <Dialog
              open={confirm}
              onOpenChange={(next) => {
                if (!busy) setConfirm(next);
              }}
            >
              <DialogContent width="md" className="jadera-proposal-confirm">
                <DialogHeader>
                  <DialogTitle>
                    {creating
                      ? "\u786e\u8ba4\u521b\u5efa\u6807\u4e66"
                      : "\u786e\u8ba4\u521b\u5efa\u7248\u672c"}
                  </DialogTitle>
                  <DialogDescription>
                    {value.project.name || information?.name}
                    {" \u00b7 "}
                    {value.version.label}
                  </DialogDescription>
                </DialogHeader>
                <p>
                  {creating
                    ? "\u5c06\u5efa\u7acb\u4e00\u4efd\u6807\u4e66\u9879\u76ee\u548c\u9996\u4e2a\u7f16\u5236\u7248\u672c\u3002"
                    : "\u65b0\u7248\u672c\u72ec\u7acb\u4fdd\u5b58\uff0c\u6765\u6e90\u7248\u672c\u4fdd\u7559\u3002"}
                  {
                    "\u521b\u5efa\u540e\u8fdb\u5165\u8be6\u60c5\uff0c\u5c1a\u4e0d\u542f\u52a8\u7f16\u5199\u4efb\u52a1\u3002"
                  }
                </p>
                <dl>
                  <dt>{"\u8d77\u70b9"}</dt>
                  <dd>
                    {creating || value.startStage === "overview"
                      ? "\u4ece\u5934\u5f00\u59cb"
                      : COMPILATION_STAGES.find(
                          (s) => s.id === value.startStage,
                        )?.label}
                  </dd>
                  <dt>{"\u7f16\u5199\u76ee\u6807"}</dt>
                  <dd>
                    {value.version.requirements.pages}
                    {" \u9875"}
                  </dd>
                  <dt>{"\u8d44\u6599"}</dt>
                  <dd>
                    {inherited
                      ? "\u7ee7\u627f\u6765\u6e90\u7248\u672c\u56fa\u5b9a\u8d44\u6599"
                      : value.inputs.files.length +
                        value.inputs.selections.length +
                        " \u4efd"}
                  </dd>
                </dl>
                {error && <p role="alert">{error}</p>}
                <DialogFooter>
                  <Button
                    size="xl"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => setConfirm(false)}
                  >
                    {"\u8fd4\u56de\u4fee\u6539"}
                  </Button>
                  <Button
                    size="xl"
                    disabled={busy || sourceBusy || tenderBusy}
                    onClick={() => void submit()}
                  >
                    {busy
                      ? "\u6b63\u5728\u521b\u5efa\u2026"
                      : "\u786e\u8ba4\u521b\u5efa"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
            <Dialog open={filePanel} onOpenChange={setFilePanel}>
              <DialogContent width="lg" layout="spacious">
                <DialogHeader>
                  <DialogTitle>
                    {creating && step === 1
                      ? "\u4e0a\u4f20\u62db\u6807\u6587\u4ef6"
                      : "\u6dfb\u52a0\u672c\u7248\u539f\u4ef6"}
                  </DialogTitle>
                  <DialogDescription>
                    {
                      "\u6587\u4ef6\u968f\u672c\u7248\u63d0\u4ea4\u4fdd\u5b58\uff1b\u672c\u6b21\u603b\u91cf\u4e0d\u8d85\u8fc7 20 MiB\u3002"
                    }
                  </DialogDescription>
                </DialogHeader>
                {!(creating && step === 1) && (
                  <Field orientation="labeled" labelWidth="sm">
                    <FieldLabel htmlFor={"proposal-setup-field-10"}>
                      {"\u6587\u4ef6\u7528\u9014"}
                    </FieldLabel>
                    <NativeSelect
                      id={"proposal-setup-field-10"}
                      className="h-control-xl text-label"
                      aria-label={"\u6587\u4ef6\u7528\u9014"}
                      value={role}
                      onChange={(e) =>
                        setRole(e.target.value as ProposalFile["role"])
                      }
                    >
                      {Object.entries(roleLabels).map(([id, label]) => (
                        <option key={id} value={id}>
                          {label}
                        </option>
                      ))}
                    </NativeSelect>
                  </Field>
                )}
                <EmptyState
                  className="min-w-0 flex-1"
                  icon="file-text"
                  title={
                    <span className="break-all">
                      {file
                        ? file.name
                        : "\u9009\u62e9\u8981\u4e0a\u4f20\u7684\u6587\u4ef6"}
                    </span>
                  }
                  description={
                    file
                      ? (file.size / 1024 / 1024).toFixed(2) + " MiB"
                      : role === "template"
                        ? "DOCX \u6392\u7248\u6a21\u677f \u00b7 \u6700\u5927 20 MiB"
                        : "PDF / DOCX / Markdown \u00b7 \u6700\u5927 20 MiB"
                  }
                  action={
                    <FileTrigger
                      accept={role === "template" ? ".docx" : ".pdf,.docx,.md"}
                      onSelect={(files) => {
                        setFile(files[0]);
                        setFileError("");
                      }}
                      variant="outline"
                      size="action"
                    >
                      {file
                        ? "\u91cd\u65b0\u9009\u62e9"
                        : "\u9009\u62e9\u6587\u4ef6"}
                    </FileTrigger>
                  }
                />
                {fileError && <p role="alert">{fileError}</p>}
                <DialogFooter className="mt-auto pt-lg">
                  <Button
                    size="xl"
                    variant="ghost"
                    onClick={() => setFilePanel(false)}
                  >
                    {"\u53d6\u6d88"}
                  </Button>
                  <Button
                    size="xl"
                    disabled={!file}
                    onClick={async () => {
                      try {
                        if (!file || !file.size || file.size > 20 * 1024 * 1024)
                          throw Error(
                            "\u8bf7\u9009\u62e9\u4e0d\u8d85\u8fc7 20 MiB \u7684\u6587\u4ef6",
                          );
                        if (
                          !/\.(pdf|docx|md)$/i.test(file.name) ||
                          (role === "template" && !/\.docx$/i.test(file.name))
                        )
                          throw Error(
                            "\u6587\u4ef6\u683c\u5f0f\u4e0d\u7b26\u5408\u7528\u9014",
                          );
                        const bytes = new Uint8Array(await file.arrayBuffer());
                        let raw = "";
                        for (let i = 0; i < bytes.length; i += 16384)
                          raw += String.fromCharCode(
                            ...bytes.subarray(i, i + 16384),
                          );
                        const files = [
                          ...(creating && step === 1 && role === "tender"
                            ? value.inputs.files.filter(
                                (f) => f.role !== "tender",
                              )
                            : value.inputs.files),
                          { name: file.name, base64: btoa(raw), role },
                        ];
                        if (
                          files.reduce(
                            (sum, f) => sum + f.base64.length * 0.75,
                            0,
                          ) >
                          20 * 1024 * 1024
                        )
                          throw Error(
                            "\u672c\u6b21\u6587\u4ef6\u603b\u91cf\u4e0d\u80fd\u8d85\u8fc7 20 MiB",
                          );
                        if (
                          files.filter((f) => f.role === "template").length > 1
                        )
                          throw Error(
                            "\u53ea\u9009\u62e9\u4e00\u4e2a\u6392\u7248\u6a21\u677f",
                          );
                        change({ inputs: { ...value.inputs, files } });
                        setFile(undefined);
                        setFilePanel(false);
                        if (creating && step === 1 && role === "tender")
                          void extractTender(files.at(-1)!);
                      } catch (err) {
                        setFileError(
                          err instanceof Error
                            ? err.message
                            : "\u6587\u4ef6\u9009\u62e9\u5931\u8d25",
                        );
                      }
                    }}
                  >
                    {creating && step === 1 && role === "tender"
                      ? "\u4e0a\u4f20\u5e76\u63d0\u53d6\u4fe1\u606f"
                      : "\u52a0\u5165\u672c\u7248"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
            <Dialog open={resourcePanel} onOpenChange={setResourcePanel}>
              <DialogContent
                width="lg"
                layout="spacious"
                className="jadera-setup-resource-dialog"
              >
                <DialogHeader>
                  <DialogTitle>
                    {"\u9009\u62e9\u672c\u7248\u53c2\u8003\u8d44\u6599"}
                  </DialogTitle>
                  <DialogDescription>
                    {
                      "\u6bcf\u4efd\u8d44\u6599\u56fa\u5b9a\u4e00\u4e2a\u7248\u672c\uff1b\u8d44\u6599\u5e93\u66f4\u65b0\u4e0d\u66ff\u6362\u672c\u7248\u4f9d\u636e\u3002"
                    }
                  </DialogDescription>
                </DialogHeader>
                <div className="jadera-setup-resource-list">
                  {resources.map((r) => {
                    const pin = value.inputs.selections.find(
                        (p) => p.id === r.id,
                      ),
                      available = r.versions.filter(
                        (v) => v.reading?.state === "completed",
                      );
                    return (
                      <div key={r.id}>
                        <Label className="jadera-setup-check">
                          <Checkbox
                            disabled={!pin && !available.length}
                            checked={!!pin}
                            onCheckedChange={(checked) =>
                              change({
                                inputs: {
                                  ...value.inputs,
                                  selections: checked
                                    ? [
                                        ...value.inputs.selections,
                                        {
                                          id: r.id,
                                          version: available.at(-1)!.version,
                                        },
                                      ]
                                    : value.inputs.selections.filter(
                                        (p) => p.id !== r.id,
                                      ),
                                },
                              })
                            }
                          />
                          {r.shortName || r.name}
                        </Label>
                        <NativeSelect
                          className="h-control-xl text-label"
                          aria-label={r.name + "\u7684\u7248\u672c"}
                          disabled={!pin}
                          value={
                            pin?.version || available.at(-1)?.version || ""
                          }
                          onChange={(e) =>
                            change({
                              inputs: {
                                ...value.inputs,
                                selections: value.inputs.selections.map((p) =>
                                  p.id === r.id
                                    ? { ...p, version: Number(e.target.value) }
                                    : p,
                                ),
                              },
                            })
                          }
                        >
                          {[...r.versions].reverse().map((v) => (
                            <option
                              key={v.version}
                              value={v.version}
                              disabled={
                                v.reading?.state !== "completed" &&
                                v.version !== pin?.version
                              }
                            >
                              v{v.version}
                            </option>
                          ))}
                        </NativeSelect>
                      </div>
                    );
                  })}
                  {!resources.length && (
                    <EmptyState
                      icon="folder"
                      title={"\u6682\u65e0\u53ef\u9009\u8d44\u6599"}
                      description={
                        "\u53ef\u7a0d\u540e\u4ece\u77e5\u8bc6\u8d44\u6599\u5bfc\u5165\u540e\u9009\u7528\u3002"
                      }
                    />
                  )}
                </div>
                <DialogFooter>
                  <Button size="xl" onClick={() => setResourcePanel(false)}>
                    {"\u5b8c\u6210\u9009\u62e9"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
            <Dialog
              open={discard}
              onOpenChange={(next) => {
                if (!busy) setDiscard(next);
              }}
            >
              <DialogContent width="md">
                <DialogHeader>
                  <DialogTitle>
                    {"\u79bb\u5f00\u5f53\u524d\u914d\u7f6e\uff1f"}
                  </DialogTitle>
                  <DialogDescription>
                    {busy
                      ? "\u6b63\u5728\u4fdd\u5b58\uff0c\u8bf7\u7b49\u5f85\u5b8c\u6210\u3002"
                      : "\u5c1a\u6709\u672a\u4fdd\u5b58\u7684\u4fee\u6539\u3002"}
                  </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <Button
                    size="xl"
                    variant="ghost"
                    onClick={() => setDiscard(false)}
                  >
                    {"\u7ee7\u7eed\u586b\u5199"}
                  </Button>
                  {creating && onDraft && (
                    <Button
                      size="xl"
                      variant="outline"
                      disabled={busy}
                      onClick={async () => {
                        await saveDraft();
                        setDiscard(false);
                      }}
                    >
                      {"\u4fdd\u5b58\u8349\u7a3f"}
                    </Button>
                  )}
                  <Button
                    size="xl"
                    disabled={busy}
                    onClick={() => {
                      release.current = true;
                      onCancel();
                    }}
                  >
                    {"\u653e\u5f03\u4fee\u6539\u5e76\u8fd4\u56de"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </ContentWidthContainer>
        </div>
        {creating && (
          <footer className="jadera-setup-footer jadera-creation-footer">
            <ContentWidthContainer className="jadera-proposal-frame">
              {setupActions}
            </ContentWidthContainer>
          </footer>
        )}
      </main>
      {(creating || projectOnly) && (
        <ProposalAutofillDock
          open={assistantOpen ?? localAssistantOpen}
          onClose={() => {
            setLocalAssistantOpen(false);
            onAssistantClose?.();
          }}
          value={value.project}
          onExtract={onExtract}
          externalResult={tenderResult}
          onApply={applyExtraction}
          disabled={busy || sourceBusy || tenderBusy}
          preview={extractionPreview}
        />
      )}
    </div>
  );
}
export function ProposalDetailsPage({
  project,
  versions,
  version,
  selectedId,
  onEditProject,
  onEditVersion,
  onCreateVersion,
  onSelect,
  onOpen,
  onCancel,
  onRetry,
}: {
  project: ProposalSnapshot;
  onRetry?(id: string): Promise<void>;
  versions: CompilationList;
  version: VersionSnapshot;
  selectedId: string;
  onEditProject(): void;
  onEditVersion(): void;
  onCreateVersion(): void;
  onSelect(id: string): void;
  onOpen(id: string): void;
  onCancel(): void;
}) {
  const [retrying, setRetrying] = useState(""),
    [retryError, setRetryError] = useState("");
  const info = project.value,
    settings = {
      ...version.value,
      ...versionBidIdentity(version.value, version.projectSnapshot),
    };
  return (
    <main className="jadera-proposal-page" data-page-scroll>
      <ContentWidthContainer className="jadera-proposal-frame">
        <ViewHeader
          icon="file-text"
          title={info.shortName || info.name}
          description={[
            info.number || "\u6807\u4e66\u9879\u76ee",
            info.name !== info.shortName && info.shortName ? info.name : "",
          ]
            .filter(Boolean)
            .join(" \u00b7 ")}
          action={
            <Button variant="ghost" onClick={onCancel}>
              <Icon name="arrow-left" size="sm" />
              {"\u8fd4\u56de"}
            </Button>
          }
        />
        <div className="jadera-proposal-layout">
          <div className="jadera-proposal-fields">
            <section className="jadera-setup-section">
              <header>
                <h2>{"\u9879\u76ee\u4fe1\u606f"}</h2>
                <Button
                  variant="ghost"
                  disabled={project.archived}
                  onClick={onEditProject}
                >
                  {"\u7f16\u8f91"}
                </Button>
              </header>
              <dl className="jadera-proposal-readonly">
                {(
                  [
                    "number",
                    "name",
                    "shortName",
                    "tenderNumber",
                    "customer",
                    "deadline",
                    "description",
                  ] as const
                ).map((key) => (
                  <div key={key}>
                    <dt>{fieldLabels[key]}</dt>
                    <dd>
                      {(key === "deadline" && info[key]
                        ? new Date(info[key]).toLocaleString("zh-CN", {
                            hour12: false,
                          })
                        : info[key]) || "\u672a\u586b\u5199"}
                    </dd>
                  </div>
                ))}
                <div>
                  <dt>{"\u603b\u8d1f\u8d23\u4eba"}</dt>
                  <dd>{project.owner?.name || "\u672a\u8bb0\u5f55"}</dd>
                </div>
              </dl>
            </section>
            <section className="jadera-setup-section">
              <header>
                <h2>
                  {"\u7f16\u5236\u7248\u672c "}
                  <small>{versions.items.length}</small>
                </h2>
                <Button
                  variant="ghost"
                  disabled={project.archived}
                  onClick={onCreateVersion}
                >
                  <Icon name="plus" size="sm" />
                  {"\u65b0\u5efa\u7248\u672c"}
                </Button>
              </header>
              {retryError && <p role="alert">{retryError}</p>}
              <div className="jadera-proposal-version-list">
                {versions.items.map((item) => (
                  <div
                    key={item.id}
                    data-selected={item.id === selectedId || undefined}
                  >
                    <Button
                      variant="ghost"
                      onClick={() => onSelect(item.id)}
                      disabled={item.state !== "ready"}
                    >
                      <Icon name="file-text" size="sm" />
                      <span>
                        <strong>{item.label}</strong>
                        <small>
                          V{String(item.number).padStart(2, "0")}
                          {" \u00b7 "}
                          {new Date(item.createdAt).toLocaleString("zh-CN", {
                            hour12: false,
                          })}
                          {item.state !== "ready"
                            ? " \u00b7 \u521d\u59cb\u5316\u5f85\u91cd\u8bd5"
                            : ""}
                        </small>
                      </span>
                    </Button>
                    <Button
                      variant="outline"
                      onClick={async () => {
                        if (item.state === "ready") {
                          onOpen(item.id);
                          return;
                        }
                        if (onRetry) {
                          setRetrying(item.id);
                          setRetryError("");
                          try {
                            await onRetry(item.id);
                          } catch (error) {
                            setRetryError(
                              error instanceof Error
                                ? error.message
                                : "\u91cd\u8bd5\u672a\u5b8c\u6210",
                            );
                          } finally {
                            setRetrying("");
                          }
                        }
                      }}
                      disabled={
                        !!retrying || (item.state !== "ready" && !onRetry)
                      }
                    >
                      {item.state === "ready"
                        ? "\u8fdb\u5165\u7f16\u5236"
                        : retrying === item.id
                          ? "\u6b63\u5728\u91cd\u8bd5"
                          : "\u91cd\u8bd5\u521d\u59cb\u5316"}
                      <Icon name="arrow-right" size="sm" />
                    </Button>
                  </div>
                ))}
              </div>
            </section>
            <section className="jadera-setup-section">
              <header>
                <h2>
                  {"\u7248\u672c\u914d\u7f6e "}
                  <small>{settings.label}</small>
                </h2>
                <Button
                  variant="ghost"
                  disabled={project.archived}
                  onClick={onEditVersion}
                >
                  {"\u7f16\u8f91"}
                </Button>
              </header>
              <dl className="jadera-proposal-readonly">
                {[
                  [
                    "\u7248\u672c\u8d1f\u8d23\u4eba",
                    version.owner?.name || "\u672a\u8bb0\u5f55",
                  ],
                  [
                    "\u6295\u6807\u4e3b\u4f53",
                    settings.bidder || "\u672a\u586b\u5199",
                  ],
                  [
                    "\u6388\u6743\u4ee3\u8868",
                    settings.authorizedRepresentative || "\u672a\u586b\u5199",
                  ],
                  [
                    "\u54cd\u5e94\u6807\u5305\uff0f\u8303\u56f4",
                    settings.lot || "\u5168\u90e8\u6807\u5305",
                  ],
                  [
                    "\u6807\u4e66\u7c7b\u578b",
                    {
                      combined: "\u7efc\u5408\u6807",
                      technical: "\u6280\u672f\u6807",
                      commercial: "\u5546\u52a1\u6807",
                    }[settings.requirements.volume],
                  ],
                  [
                    "\u76ee\u6807\u9875\u6570",
                    settings.requirements.pages + " \u9875",
                  ],
                  [
                    "\u8d28\u91cf\u76ee\u6807",
                    {
                      low: "\u8f83\u4f4e",
                      normal: "\u6807\u51c6",
                      high: "\u8f83\u9ad8",
                      "very-high": "\u66f4\u9ad8",
                    }[settings.requirements.quality],
                  ],
                  [
                    "\u56fe\u8868\u5bc6\u5ea6",
                    {
                      none: "\u6587\u5b57\u4e3a\u4e3b",
                      selective: "\u9002\u91cf\u56fe\u8868",
                      rich: "\u4e30\u5bcc\u56fe\u8868",
                    }[settings.requirements.figures],
                  ],
                  [
                    "\u4f9b\u5e94\u5546\u5448\u73b0",
                    SUPPLIER_MODE_LABELS[
                      supplierMode(settings.requirements.mode)
                    ],
                  ],
                  [
                    "\u4f9b\u5e94\u65b9\u4e0e\u5206\u5de5",
                    settings.requirements.providers,
                  ],
                  ["\u7f16\u5199\u8981\u6c42", settings.requirements.brief],
                  [
                    "\u6210\u679c\u540d\u79f0",
                    settings.title || version.projectSnapshot.name,
                  ],
                  [
                    "\u9875\u7709\u6587\u4ef6\u540d\u79f0",
                    settings.documentName || "\u6295\u6807\u6587\u4ef6",
                  ],
                ].map(([label, text]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{text || "\u672a\u586b\u5199"}</dd>
                  </div>
                ))}
              </dl>
            </section>
          </div>
          <aside className="jadera-proposal-summary">
            <h2>{"\u672c\u7248\u8d44\u6599"}</h2>
            <ul className="jadera-setup-inputs">
              {version.files.map((f) => (
                <li key={f.id}>
                  <Icon name="file-text" size="sm" />
                  <span>
                    {f.name}
                    <small>
                      {roleLabels[f.role as keyof typeof roleLabels] ||
                        "\u672c\u7248\u539f\u4ef6"}
                    </small>
                  </span>
                </li>
              ))}
              {version.selections.map((r) => (
                <li key={r.id}>
                  <Icon name="file-text" size="sm" />
                  <span>
                    {r.name}
                    <small>
                      {"\u56fa\u5b9a\u7248\u672c v"}
                      {r.version}
                    </small>
                  </span>
                </li>
              ))}
            </ul>
            {!version.files.length && !version.selections.length && (
              <p>{"\u5c1a\u672a\u9009\u7528\u8d44\u6599"}</p>
            )}
            <Button variant="outline" onClick={() => onOpen(selectedId)}>
              {"\u8fdb\u5165\u5f53\u524d\u7248\u672c"}
            </Button>
            <p>
              {
                "\u6bcf\u4e2a\u7248\u672c\u72ec\u7acb\u4fdd\u5b58\u7f16\u5199\u914d\u7f6e\u3001\u8d44\u6599\u4f9d\u636e\u3001\u6b63\u6587\u548c\u6210\u679c\u3002"
              }
            </p>
          </aside>
        </div>
      </ContentWidthContainer>
    </main>
  );
}
