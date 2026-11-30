"use client";
import { useEffect, useState } from "react";
import { Button, Badge, ShellHeader, Input } from "@vxture/design-system";
import { PdfViewer, MarkdownViewer } from "@bidproposal/shared/presentation";
import type { TenderSource } from "@bidproposal/shared/tender-sources";
import { productFetch } from "../product-fetch";
export function sourceReaderPath(pid: string, id: string) {
  return (
    "/projects/" +
    encodeURIComponent(pid) +
    "/sources/" +
    encodeURIComponent(id)
  );
}
/** Same immutable reader in contextual and expanded layouts. No editor or model execution. */
export function SourceReader({
  pid,
  id,
  onClose,
  expanded = false,
  page,
  quote,
}: {
  pid: string;
  id: string;
  onClose?(): void;
  expanded?: boolean;
  page?: number;
  quote?: string;
}) {
  const [source, setSource] = useState<TenderSource>(),
    [url, setUrl] = useState(""),
    [markdown, setMarkdown] = useState<string>(),
    [error, setError] = useState(""),
    [attempt, setAttempt] = useState(0),
    [search, setSearch] = useState("");
  const base =
    "/api/workbench/projects/" +
    encodeURIComponent(pid) +
    "/sources/" +
    encodeURIComponent(id);
  useEffect(() => {
    let stopped = false,
      objectUrl = "";
    const controller = new AbortController();
    setError("");
    setUrl("");
    setMarkdown(undefined);
    setSource(undefined);
    void (async () => {
      const r = await productFetch(base, {
        signal: controller.signal,
        cache: "no-store",
      });
      if (!r.ok)
        throw Error((await r.json()).message || "Original unavailable");
      const meta = await r.json();
      if (stopped) return;
      setSource(meta);
      const file = await productFetch(base + "/preview", {
        signal: controller.signal,
        cache: "no-store",
      });
      if (!file.ok)
        throw Error((await file.json()).message || "Preview unavailable");
      if (/\.(?:md|markdown)$/i.test(meta.name)) {
        const text = await file.text();
        if (!stopped) setMarkdown(text);
      } else {
        const blob = await file.blob();
        if (stopped) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      }
    })().catch((e) => {
      if (!stopped && !controller.signal.aborted) setError(e.message);
    });
    return () => {
      stopped = true;
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [base, attempt]);
  const visible =
    markdown && search
      ? markdown
          .split(/\n\s*\n/)
          .filter((p) =>
            p.toLocaleLowerCase().includes(search.toLocaleLowerCase()),
          )
          .join("\n\n")
      : markdown;
  return (
    <section
      className={"jadera-source-reader " + (expanded ? "expanded" : "")}
      data-source-reader
    >
      <ShellHeader
        height="md"
        surface="background"
        leading={
          <div className="jadera-source-reader-title">
            <strong>{source?.name || "\u539f\u4ef6\u9605\u8bfb"}</strong>
            <Badge variant="secondary">{"\u53ea\u8bfb"}</Badge>
          </div>
        }
        trailing={
          <div className="flex gap-sm">
            <Button type="button" size="xl" variant="secondary" asChild>
              <a href={base + "/file"} download>
                {"\u4e0b\u8f7d\u539f\u4ef6"}
              </a>
            </Button>
            {!expanded ? (
              <Button type="button" size="xl" variant="ghost" asChild>
                <a
                  href={sourceReaderPath(pid, id)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {"\u5c55\u5f00\u9605\u8bfb"}
                </a>
              </Button>
            ) : null}
            {onClose ? (
              <Button type="button" size="xl" variant="ghost" onClick={onClose}>
                {"\u8fd4\u56de"}
              </Button>
            ) : null}
          </div>
        }
      />
      {quote ? (
        <blockquote className="jadera-source-quote">
          {quote}
          {!page ? (
            <small>
              {
                "\u89e3\u6790\u6587\u672c\u5b9a\u4f4d\uff0c\u672a\u63d0\u4f9b\u53ef\u6838\u9a8c\u7684\u539f\u4ef6\u9875\u7801"
              }
            </small>
          ) : null}
        </blockquote>
      ) : null}
      {source ? (
        <details className="jadera-source-meta">
          <summary>
            {"\u539f\u4ef6\u4fe1\u606f"}
            {/\.docx$/i.test(source.name)
              ? " \u00b7 \u6d3e\u751f\u6392\u7248\u9884\u89c8"
              : ""}
          </summary>
          <dl>
            <dt>{"\u6765\u6e90"}</dt>
            <dd>{source.source || "\u672a\u8bb0\u5f55"}</dd>
            <dt>{"\u53d1\u5e03\u65e5\u671f"}</dt>
            <dd>{source.publishedAt || "\u672a\u77e5"}</dd>
            <dt>{"\u6765\u6e90\u8bb0\u5f55"}</dt>
            <dd>{source.qualifications?.length || 0}</dd>
            <dt>{"\u4e0a\u4f20\u65f6\u95f4"}</dt>
            <dd>{new Date(source.addedAt).toLocaleString()}</dd>
            <dt>{"\u9002\u7528\u8303\u56f4"}</dt>
            <dd>{source.scope || "\u5f85\u786e\u8ba4"}</dd>
            <dt>{"\u91c7\u7528\u7248\u672c"}</dt>
            <dd>{source.adoptedBy.length}</dd>
            <dt>SHA-256</dt>
            <dd className="break-all">{source.hash}</dd>
            <dt>{"\u5173\u8054\u8bf4\u660e"}</dt>
            <dd>{source.relation?.note || "\u65e0"}</dd>
          </dl>
          {source.qualifications?.length ? (
            <ol>
              {source.qualifications.map((entry, i) => (
                <li key={entry.id || i}>
                  <time>
                    {entry.at ? new Date(entry.at).toLocaleString() : ""}
                  </time>
                  <p>
                    {entry.source}
                    {entry.scope ? " \u00b7 " + entry.scope : ""}
                  </p>
                  <p>{entry.reason}</p>
                  {entry.relation ? (
                    <blockquote>{entry.relation.note}</blockquote>
                  ) : null}
                </li>
              ))}
            </ol>
          ) : null}
        </details>
      ) : null}
      {error ? (
        <div role="alert" className="p-xl">
          <p>{error}</p>
          <Button
            type="button"
            variant="secondary"
            onClick={() => setAttempt((n) => n + 1)}
          >
            {"\u91cd\u8bd5\u9884\u89c8"}
          </Button>
        </div>
      ) : url ? (
        <PdfViewer
          src={url}
          initialPage={/\.pdf$/i.test(source?.name || "") ? page : undefined}
          onFailure={setError}
        />
      ) : markdown !== undefined ? (
        <div className="jadera-source-markdown">
          <Input
            aria-label={"\u67e5\u627e\u539f\u6587"}
            placeholder={"\u67e5\u627e\u539f\u6587"}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="jadera-source-markdown-body">
            <MarkdownViewer
              text={visible || "\u672a\u627e\u5230\u5339\u914d\u5185\u5bb9"}
            />
          </div>
        </div>
      ) : (
        <p role="status" className="p-xl">
          {"\u6b63\u5728\u8bfb\u53d6\u539f\u4ef6\u2026"}
        </p>
      )}
    </section>
  );
}
