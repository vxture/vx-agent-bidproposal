"use client";
import React, { useEffect, useState, useRef } from "react";
import {
  Button,
  Badge,
  Icon,
  Field,
  FieldLabel,
  Input,
  DatePicker,
  Textarea,
  NativeSelect,
  Card,
  FileTrigger,
} from "@vxture/design-system";
import type {
  TenderSourcesView,
  SourceRole,
} from "@bidproposal/shared/tender-sources";
import { ProposalSectionHeading } from "@bidproposal/shared/presentation";
import { SourceFiles } from "./source-files";
import { SourceReader, sourceReaderPath } from "./source-reader";
import { SOURCE_OPEN } from "./source-reference";
import { productFetch } from "../product-fetch";
const labels: Record<string, string> = {
  unknown: "\u7528\u9014\u5f85\u786e\u8ba4",
  tender: "\u4e3b\u62db\u6807\u6587\u4ef6",
  attachment: "\u62db\u6807\u9644\u4ef6",
  clarification: "\u8865\u9057\uff0f\u6f84\u6e05",
};
export function SourceLibrary({
  pid,
  manage = false,
  compact = false,
  configurationHref,
  onRead,
  scope: level = "version",
}: {
  pid: string;
  manage?: boolean;
  compact?: boolean;
  configurationHref?: string;
  scope?: "project" | "version";
  onRead?(id: string, location?: { page?: number; quote?: string }): void;
}) {
  const [data, setData] = useState<TenderSourcesView>(),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [reader, setReader] = useState<string>(),
    [editing, setEditing] = useState(false),
    [upload, setUpload] = useState(false),
    [ids, setIds] = useState<string[]>([]),
    [impact, setImpact] = useState<any>(),
    [reason, setReason] = useState("");
  const [file, setFile] = useState<File>(),
    [role, setRole] = useState<SourceRole | "replacement">("attachment"),
    [origin, setOrigin] = useState(""),
    [date, setDate] = useState(""),
    [scope, setScope] = useState(""),
    [relation, setRelation] = useState("supplements"),
    [target, setTarget] = useState(""),
    [note, setNote] = useState(""),
    [qualifying, setQualifying] = useState<string>(),
    [history, setHistory] = useState(false);
  const pending = useRef<{ serialized: string; id: string } | undefined>(
    undefined,
  );
  const base =
    "/api/workbench/projects/" + encodeURIComponent(pid) + "/sources";
  const projectView = level === "project";
  const canUpload = manage && projectView;
  const request = async (path = "", body?: unknown) => {
    const r = await productFetch(base + path, {
      method: body ? "POST" : "GET",
      cache: "no-store",
      headers: body ? { "content-type": "application/json" } : {},
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const v = await r.json();
    if (!r.ok) throw Error(v.message || "Source request failed");
    return v;
  };
  const sequence = useRef(0);
  const load = async () => {
    const current = ++sequence.current;
    setError("");
    try {
      const v = await request();
      if (current !== sequence.current) return;
      setData(v);
      setIds(v.adoption.sourceIds);
    } catch (e) {
      if (current === sequence.current) setError((e as Error).message);
    }
  };
  useEffect(() => {
    setData(undefined);
    setReader(undefined);
    pending.current = undefined;
    void load();
    return () => {
      sequence.current++;
    };
  }, [pid]);
  const command = async (payload: Record<string, unknown>) => {
    if (!data) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const v = await request("", {
        requestId:
          pending.current?.serialized === JSON.stringify(payload)
            ? pending.current.id
            : (pending.current = {
                serialized: JSON.stringify(payload),
                id: crypto.randomUUID(),
              }).id,
        revision: data.revision,
        adoptionRevision: data.adoptionRevision,
        ...payload,
      });
      pending.current = undefined;
      setData(v);
      setIds(v.adoption.sourceIds);
      setEditing(false);
      setUpload(false);
      setImpact(undefined);
      setNotice(
        payload.action === "replace-main"
          ? "\u62db\u6807\u6587\u4ef6\u5df2\u66f4\u65b0\uff0c\u6240\u6709\u7248\u672c\u5171\u7528\u65b0\u4e3b\u6587\u4ef6\u3002"
          : payload.action === "upload"
            ? "\u6750\u6599\u5df2\u4fdd\u5b58\u5230\u9879\u76ee\uff0c\u8bf7\u5728\u7248\u672c\u914d\u7f6e\u4e2d\u786e\u8ba4\u91c7\u7528\u3002"
            : "\u53d8\u66f4\u5df2\u4fdd\u5b58\u3002",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    const open = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      if (detail?.pid !== pid || !data) return;
      const source = data.items.find((s) =>
        detail.hash ? s.hash === detail.hash : s.fileId === detail.fileId,
      );
      if (source) {
        if (onRead)
          onRead(source.id, { page: detail.page, quote: detail.quote });
        else setReader(source.id);
      } else setError("Original identity unavailable");
    };
    window.addEventListener(SOURCE_OPEN, open);
    return () => window.removeEventListener(SOURCE_OPEN, open);
  }, [pid, data, onRead]);
  if (reader)
    return (
      <SourceReader
        pid={pid}
        id={reader}
        onClose={() => setReader(undefined)}
      />
    );
  return (
    <section
      className={
        "jadera-source-library jadera-overview-section " +
        (compact ? "compact" : "")
      }
      data-source-library
      data-source-scope={level}
    >
      <ProposalSectionHeading
        className={canUpload ? "jadera-project-source-heading" : undefined}
        icon={canUpload ? "file-text" : undefined}
        description={
          canUpload
            ? "PDF / DOCX / Markdown \u00b7 \u6700\u5927 20 MiB"
            : undefined
        }
        title={"\u62db\u6807\u6587\u4ef6"}
        action={
          <div className="flex flex-wrap items-center justify-end gap-sm">
            {configurationHref ? (
              <Button type="button" size="xl" variant="secondary" asChild>
                <a href={configurationHref}>
                  {projectView
                    ? "\u7ba1\u7406\u8d44\u6599"
                    : "\u7ba1\u7406\u9879\u76ee\u8d44\u6599"}
                </a>
              </Button>
            ) : null}
            {data?.locked ? (
              <Badge variant="secondary">
                {"\u4e3b\u6587\u4ef6\u5df2\u9501\u5b9a"}
              </Badge>
            ) : null}
            {manage ? (
              <>
                {canUpload ? (
                  <Button
                    type="button"
                    size="xl"
                    variant="secondary"
                    disabled={
                      busy ||
                      !data ||
                      data.locked ||
                      data.frozen ||
                      !!data.conflicts.length
                    }
                    title={
                      data?.locked
                        ? "\u9700\u6c42\u5df2\u786e\u8ba4\uff0c\u66f4\u6362\u4e3b\u6587\u4ef6\u9700\u65b0\u5efa\u6807\u4e66"
                        : undefined
                    }
                    onClick={() => {
                      setQualifying(undefined);
                      setFile(undefined);
                      setNote("");
                      setRole("tender");
                      setUpload(true);
                      setEditing(false);
                    }}
                  >
                    {"\u91cd\u65b0\u4e0a\u4f20\u62db\u6807\u6587\u4ef6"}
                  </Button>
                ) : null}
                {canUpload ? (
                  <Button
                    type="button"
                    size="xl"
                    variant="secondary"
                    disabled={busy || !data}
                    onClick={() => {
                      setQualifying(undefined);
                      setFile(undefined);
                      setNote("");
                      setRole("attachment");
                      setUpload(true);
                      setEditing(false);
                    }}
                  >
                    {"\u8865\u5145\u6750\u6599"}
                  </Button>
                ) : null}
                {!projectView ? (
                  <Button
                    type="button"
                    size="xl"
                    disabled={
                      busy || !data || data.frozen || !!data.conflicts.length
                    }
                    onClick={() => {
                      setEditing((v) => !v);
                      setUpload(false);
                    }}
                  >
                    {"\u672c\u7248\u91c7\u7528"}
                  </Button>
                ) : null}
              </>
            ) : (
              <Button
                type="button"
                size="xl"
                variant="ghost"
                onClick={() => void load()}
              >
                {"\u5237\u65b0"}
              </Button>
            )}
          </div>
        }
      />
      {error ? <p role="alert">{error}</p> : null}
      {notice ? <p role="status">{notice}</p> : null}
      {data?.conflicts.map((c, i) => (
        <p role="alert" key={i}>
          {c}
        </p>
      ))}
      {!projectView && data?.adoption.requiresReview ? (
        <p role="status">
          {
            "\u672c\u7248\u5df2\u66f4\u65b0\u4f9d\u636e\uff0c\u8bf7\u7531\u5c0f\u745c\u7ee7\u7eed\u89e3\u8bfb\u4e0e\u9700\u6c42\u590d\u6838\u3002"
          }
        </p>
      ) : null}
      {!projectView && data?.frozen ? (
        <p>
          {
            "\u672c\u7248\u5df2\u786e\u8ba4\u4ea4\u4ed8\uff0c\u91c7\u7528\u8303\u56f4\u53ea\u8bfb\uff1b\u65b0\u6750\u6599\u8bf7\u5728\u65b0\u7248\u672c\u91c7\u7528\u3002"
          }
        </p>
      ) : null}
      {!data && !error ? (
        <p role="status">
          {"\u6b63\u5728\u8bfb\u53d6\u62db\u6807\u8d44\u6599"}
        </p>
      ) : data && !data.items.length ? (
        <p>{"\u5c1a\u65e0\u53ef\u6d4f\u89c8\u7684\u62db\u6807\u539f\u4ef6"}</p>
      ) : null}
      <SourceFiles
        items={
          data?.items
            .filter((s) => history || !s.historical)
            .sort(
              (a, b) =>
                Number(b.id === data.mainSourceId) -
                  Number(a.id === data.mainSourceId) ||
                Number(!!a.historical) - Number(!!b.historical),
            ) || []
        }
        adopted={editing ? ids : data?.adoption.sourceIds || []}
        projectView={projectView}
        compact={compact}
        editing={editing}
        busy={busy}
        onToggle={(id, checked) => {
          setImpact(undefined);
          setIds((old) =>
            checked ? [...old, id] : old.filter((value) => value !== id),
          );
        }}
        onOpen={(source) => {
          if (onRead) onRead(source.id);
          else if (projectView && configurationHref)
            window.open(
              sourceReaderPath(pid, source.id),
              "_blank",
              "noopener,noreferrer",
            );
          else setReader(source.id);
        }}
        downloadUrl={(source) => base + "/" + source.id + "/file"}
        onQualify={
          canUpload
            ? (source) => {
                const q = source.qualifications?.at(-1) || source;
                setQualifying(source.id);
                setRole(source.role);
                setOrigin(q.source);
                setDate(q.publishedAt || "");
                setScope(q.scope);
                setRelation(q.relation?.kind || "supplements");
                setTarget(q.relation?.targetId || "");
                setNote("");
                setUpload(true);
                setEditing(false);
              }
            : undefined
        }
      />
      {data?.items.some((s) => s.historical) ? (
        <Button
          type="button"
          size="xl"
          variant="ghost"
          onClick={() => setHistory((v) => !v)}
        >
          {history
            ? "\u6536\u8d77\u5386\u53f2\u539f\u4ef6"
            : "\u67e5\u770b\u5386\u53f2\u539f\u4ef6"}
        </Button>
      ) : null}
      {canUpload && data?.locked ? (
        <p role="status">
          {
            "\u9700\u6c42\u5df2\u786e\u8ba4\uff0c\u4e3b\u62db\u6807\u6587\u4ef6\u5df2\u9501\u5b9a\u3002\u4ecd\u53ef\u8865\u5145\u9644\u4ef6\u548c\u6f84\u6e05\u6750\u6599\uff1b\u66f4\u6362\u4e3b\u6587\u4ef6\u9700\u65b0\u5efa\u6807\u4e66\u3002"
          }
          <Button type="button" size="xl" variant="secondary" asChild>
            <a href="/#projects/new">{"\u65b0\u5efa\u6807\u4e66"}</a>
          </Button>
        </p>
      ) : null}
      {upload ? (
        <Card className="jadera-source-management">
          <h3>
            {qualifying
              ? "\u8865\u5145\u6765\u6e90\u8bb0\u5f55"
              : role === "tender"
                ? "\u91cd\u65b0\u4e0a\u4f20\u62db\u6807\u6587\u4ef6"
                : "\u8ffd\u52a0\u5916\u90e8\u539f\u4ef6"}
          </h3>
          <p>
            {role === "tender" && !qualifying
              ? "\u66f4\u65b0\u540e\u6240\u6709\u7248\u672c\u5171\u7528\u65b0\u4e3b\u6587\u4ef6\uff0c\u9700\u91cd\u65b0\u89e3\u8bfb\u5e76\u6838\u5bf9\u9700\u6c42\u3002\u65e7\u539f\u4ef6\u53ca\u7f16\u5199\u8bb0\u5f55\u4fdd\u7559\u3002"
              : "\u539f\u4ef6\u5165\u5e93\u540e\u53ea\u8bfb\u3002\u8865\u5145\u6750\u6599\u9700\u5728\u5404\u7248\u672c\u4e2d\u786e\u8ba4\u91c7\u7528\uff0c\u4e0d\u4f1a\u81ea\u52a8\u6539\u53d8\u4f9d\u636e\u3002"}
          </p>
          {role === "replacement" ? (
            <p role="status">
              {
                "\u6574\u4efd\u62db\u6807\u6587\u4ef6\u66ff\u6362\u9700\u65b0\u5efa\u6807\u4e66\uff0c\u4e0d\u80fd\u4f5c\u4e3a\u9644\u4ef6\u6216\u65b0\u7248\u672c\u6dfb\u52a0\u3002"
              }
              <Button type="button" variant="secondary" asChild>
                <a href="/#projects/new">{"\u65b0\u5efa\u6807\u4e66"}</a>
              </Button>
            </p>
          ) : null}
          <fieldset disabled={busy}>
            <div className="jadera-source-management-grid">
              {role !== "tender" && !qualifying ? (
                <Field>
                  <FieldLabel>{"\u6750\u6599\u7c7b\u522b"}</FieldLabel>
                  <NativeSelect
                    value={role}
                    onChange={(e) =>
                      setRole(e.target.value as SourceRole | "replacement")
                    }
                  >
                    <option value="replacement">
                      {
                        "\u6574\u4efd\u62db\u6807\u66ff\u6362\uff08\u65b0\u5efa\u6807\u4e66\uff09"
                      }
                    </option>
                    <option value="attachment">{labels.attachment}</option>
                    <option value="clarification">
                      {labels.clarification}
                    </option>
                  </NativeSelect>
                </Field>
              ) : null}
              <Field>
                <FieldLabel>{"\u53d1\u5e03\u6765\u6e90"}</FieldLabel>
                <Input
                  maxLength={500}
                  value={origin}
                  onChange={(e) => setOrigin(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel>{"\u53d1\u5e03\u65e5\u671f"}</FieldLabel>
                <DatePicker
                  value={date ? new Date(date + "T00:00:00") : undefined}
                  placeholder={"\u9009\u62e9\u65e5\u671f"}
                  onValueChange={(value) =>
                    setDate(
                      value
                        ? String(value.getFullYear()) +
                            "-" +
                            String(value.getMonth() + 1).padStart(2, "0") +
                            "-" +
                            String(value.getDate()).padStart(2, "0")
                        : "",
                    )
                  }
                />
              </Field>
              <Field>
                <FieldLabel>{"\u9002\u7528\u8303\u56f4"}</FieldLabel>
                <Input
                  maxLength={500}
                  value={scope}
                  onChange={(e) => setScope(e.target.value)}
                />
              </Field>
              {role === "clarification" ? (
                <>
                  <Field>
                    <FieldLabel>{"\u6761\u6b3e\u5173\u7cfb"}</FieldLabel>
                    <NativeSelect
                      value={relation}
                      onChange={(e) => setRelation(e.target.value)}
                    >
                      <option value="supplements">{"\u8865\u5145"}</option>
                      <option value="explains">{"\u89e3\u91ca"}</option>
                      <option value="replaces">
                        {"\u66ff\u4ee3\u6307\u5b9a\u6761\u6b3e"}
                      </option>
                    </NativeSelect>
                  </Field>
                  <Field>
                    <FieldLabel>{"\u5173\u8054\u539f\u4ef6"}</FieldLabel>
                    <NativeSelect
                      value={target}
                      onChange={(e) => setTarget(e.target.value)}
                    >
                      <option value="">{"\u8bf7\u9009\u62e9"}</option>
                      {data?.items
                        .filter((s) => !s.historical)
                        .map((s) => (
                          <option value={s.id} key={s.id}>
                            {s.name}
                          </option>
                        ))}
                    </NativeSelect>
                  </Field>
                  <Field>
                    <FieldLabel>{"\u5173\u7cfb\u8bf4\u660e"}</FieldLabel>
                    <Textarea
                      maxLength={1600}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                    />
                  </Field>
                </>
              ) : null}
              {!qualifying ? (
                <Field>
                  <FieldLabel>{"\u9009\u62e9\u539f\u4ef6"}</FieldLabel>
                  <FileTrigger
                    accept=".pdf,.docx,.md,.markdown"
                    variant="outline"
                    size="xl"
                    onSelect={(files) => setFile(files[0])}
                  >
                    {file?.name || "\u9009\u62e9\u6587\u4ef6"}
                  </FileTrigger>
                </Field>
              ) : null}
              {qualifying || role === "tender" ? (
                <Field>
                  <FieldLabel>{"\u64cd\u4f5c\u8bf4\u660e"}</FieldLabel>
                  <Textarea
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    maxLength={1600}
                  />
                </Field>
              ) : null}
            </div>
            <div className="flex gap-md">
              <Button
                type="button"
                disabled={
                  role === "replacement" || (!qualifying && !file) || busy
                }
                onClick={async () => {
                  if (role === "replacement") return;
                  if (qualifying) {
                    await command({
                      action: "qualify",
                      sourceId: qualifying,
                      source: origin,
                      publishedAt: date,
                      scope,
                      reason: note,
                      ...(role === "clarification" && target
                        ? {
                            relation: {
                              kind: relation,
                              targetId: target,
                              note,
                            },
                          }
                        : {}),
                    });
                    return;
                  }
                  if (!file) return;
                  if (file.size > 20 * 1024 * 1024) {
                    setError("20 MiB");
                    return;
                  }
                  const bytes = new Uint8Array(await file.arrayBuffer());
                  let raw = "";
                  for (let i = 0; i < bytes.length; i += 16384)
                    raw += String.fromCharCode(...bytes.subarray(i, i + 16384));
                  await command({
                    action: role === "tender" ? "replace-main" : "upload",
                    file: { name: file.name, base64: btoa(raw), role },
                    source: origin,
                    publishedAt: date,
                    scope,
                    reason: note,
                    ...(role === "clarification" && target
                      ? { relation: { kind: relation, targetId: target, note } }
                      : {}),
                  });
                }}
              >
                {qualifying
                  ? "\u8ffd\u52a0\u8bb0\u5f55"
                  : "\u4e0a\u4f20\u539f\u4ef6"}
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setUpload(false)}
              >
                {"\u53d6\u6d88"}
              </Button>
            </div>
          </fieldset>
        </Card>
      ) : null}
      {editing ? (
        <Card className="jadera-source-management">
          <p>
            {
              "\u4e3b\u6587\u4ef6\u4e3a\u9879\u76ee\u7edf\u4e00\u4f9d\u636e\uff0c\u4e0d\u80fd\u5728\u7248\u672c\u4e2d\u66f4\u6362\u3002"
            }
          </p>
          <Field>
            <FieldLabel>{"\u91c7\u7528\u8bf4\u660e"}</FieldLabel>
            <Textarea
              maxLength={1600}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
          {impact ? (
            <p role="status">
              {"\u65b0\u589e " +
                impact.added.length +
                " \u4efd\uff0c\u79fb\u51fa " +
                impact.removed.length +
                " \u4efd\uff0c\u6765\u6e90\u5173\u7cfb\u53d8\u5316 " +
                impact.changed.length +
                " \u4efd\uff1b\u5df2\u8bc6\u522b\u9700\u6c42 " +
                impact.requirementIds.length +
                " \u9879\u3001\u7ae0\u8282 " +
                impact.chapters.length +
                " \u7ae0\u3002\u65b0\u6750\u6599\u9700\u589e\u91cf\u89e3\u8bfb\u5e76\u590d\u6838\u5173\u8054\u5f71\u54cd\u3002"}
            </p>
          ) : null}
          <div className="flex gap-md">
            <Button
              type="button"
              disabled={busy}
              variant="secondary"
              onClick={async () => {
                try {
                  setImpact(await request("/impact", { sourceIds: ids }));
                } catch (e) {
                  setError((e as Error).message);
                }
              }}
            >
              {"\u68c0\u67e5\u53d8\u66f4\u5f71\u54cd"}
            </Button>
            <Button
              type="button"
              disabled={busy || !impact || !reason.trim()}
              onClick={() =>
                command({
                  action: "adopt",
                  sourceIds: ids,
                  confirm: true,
                  reason,
                })
              }
            >
              {"\u786e\u8ba4\u672c\u7248\u91c7\u7528"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setEditing(false)}
            >
              {"\u53d6\u6d88"}
            </Button>
          </div>
        </Card>
      ) : null}
    </section>
  );
}
