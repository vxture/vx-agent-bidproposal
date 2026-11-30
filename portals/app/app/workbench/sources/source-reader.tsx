"use client";
import { useEffect, useMemo, useState } from "react";
import {
  Button,
  Icon,
  EmptyState,
  Popover,
  PopoverTrigger,
  PopoverContent,
  DetailList,
  DetailRow,
} from "@vxture/design-system";
import {
  DocumentPage,
  OriginalFile,
  type FileAccess,
} from "@bidproposal/shared/presentation";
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
function SourceInformation({ source }: { source: TenderSource }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          className="jadera-document-icon-button"
          size="icon-md"
          variant="ghost"
          aria-label={"\u539f\u4ef6\u4fe1\u606f"}
          title={"\u539f\u4ef6\u4fe1\u606f"}
        >
          <Icon name="info" size="sm" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="jadera-source-information">
        <h2 className="text-heading-3">{"\u539f\u4ef6\u4fe1\u606f"}</h2>
        <DetailList columns={1}>
          <DetailRow label={"\u6587\u4ef6\u540d\u79f0"}>
            {source.name}
          </DetailRow>
          <DetailRow label={"\u53d1\u5e03\u6765\u6e90"}>
            {source.source || "\u672a\u8bb0\u5f55"}
          </DetailRow>
          <DetailRow label={"\u53d1\u5e03\u65e5\u671f"}>
            {source.publishedAt || "\u672a\u77e5"}
          </DetailRow>
          <DetailRow label={"\u4e0a\u4f20\u65f6\u95f4"}>
            {new Date(source.addedAt).toLocaleString("zh-CN")}
          </DetailRow>
          <DetailRow label={"\u9002\u7528\u8303\u56f4"}>
            {source.scope || "\u5f85\u786e\u8ba4"}
          </DetailRow>
          <DetailRow label={"\u91c7\u7528\u7248\u672c"}>
            {source.adoptedBy.length}
          </DetailRow>
          <DetailRow label="SHA-256">
            <span className="break-all">{source.hash}</span>
          </DetailRow>
          <DetailRow label={"\u5173\u8054\u8bf4\u660e"}>
            {source.relation?.note || "\u65e0"}
          </DetailRow>
        </DetailList>
        {source.qualifications?.length ? (
          <ol className="jadera-source-records">
            {source.qualifications.map((entry, i) => (
              <li key={entry.id || i}>
                <time>
                  {entry.at ? new Date(entry.at).toLocaleString("zh-CN") : ""}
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
      </PopoverContent>
    </Popover>
  );
}
/** Source authorization only; file presentation belongs to the common file page. */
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
    [error, setError] = useState(""),
    [attempt, setAttempt] = useState(0);
  const base =
    "/api/workbench/projects/" +
    encodeURIComponent(pid) +
    "/sources/" +
    encodeURIComponent(id);
  const access = useMemo<FileAccess>(() => {
    const read = async (suffix: string, signal: AbortSignal) => {
      const response = await productFetch(base + suffix, {
        signal,
        cache: "no-store",
      });
      if (!response.ok)
        throw Error((await response.json()).message || "Original unavailable");
      return response.blob();
    };
    return {
      read: (_id, _version, signal) => read("/file", signal),
      preview: (_id, _version, signal) => read("/preview", signal),
    };
  }, [base]);
  useEffect(() => {
    let stopped = false;
    const controller = new AbortController();
    setSource(undefined);
    setError("");
    void productFetch(base, { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok)
          throw Error(
            (await response.json()).message || "Original unavailable",
          );
        const value = await response.json();
        if (!stopped) setSource(value);
      })
      .catch((e) => {
        if (!stopped && !controller.signal.aborted) setError(e.message);
      });
    return () => {
      stopped = true;
      controller.abort();
    };
  }, [base, attempt]);
  return (
    <DocumentPage
      title={source?.name || "\u539f\u4ef6\u9605\u8bfb"}
      onClose={onClose}
      returnLabel={"\u8fd4\u56de\u62db\u6807\u8d44\u6599"}
      allowFocus={expanded}
      embedded={!expanded}
      className={"jadera-source-reader " + (expanded ? "expanded" : "")}
      containerProps={{ "data-source-reader": true }}
      actions={() => (
        <>
          {source ? <SourceInformation source={source} /> : null}
          {!expanded ? (
            <Button
              type="button"
              size="icon-md"
              variant="ghost"
              className="jadera-document-icon-button"
              asChild
            >
              <a
                href={sourceReaderPath(pid, id)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={"\u5c55\u5f00\u9605\u8bfb"}
                title={"\u5c55\u5f00\u9605\u8bfb"}
              >
                <Icon name="arrow-right" size="sm" />
              </a>
            </Button>
          ) : null}
        </>
      )}
    >
      {({ renderHeader, toolbarTarget }) =>
        source ? (
          <OriginalFile
            key={id}
            id={id}
            version={1}
            name={source.name}
            access={access}
            readOnly
            toolbarTarget={toolbarTarget}
            initialPage={/\.pdf$/i.test(source.name) ? page : undefined}
            renderHeader={(controls, locked) => (
              <>
                {renderHeader(controls, locked)}
                {/\.docx$/i.test(source.name) ? (
                  <p className="jadera-document-notice" role="note">
                    {
                      "\u5f53\u524d\u4e3a\u539f\u4ef6\u7684\u6d3e\u751f\u6392\u7248\u9884\u89c8\uff0c\u4e0b\u8f7d\u4fdd\u7559\u539f\u59cb Word \u6587\u4ef6\u3002"
                    }
                  </p>
                ) : null}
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
              </>
            )}
          />
        ) : (
          <>
            {renderHeader()}
            <div className="jadera-document-stage">
              <div className="jadera-document-status">
                <EmptyState
                  icon={error ? "warning" : "file-text"}
                  title={
                    error
                      ? "\u6682\u65f6\u65e0\u6cd5\u6d4f\u89c8\u6b64\u6587\u4ef6"
                      : "\u6b63\u5728\u6253\u5f00\u6587\u4ef6"
                  }
                  description={
                    error || "\u6b63\u5728\u8bfb\u53d6\u539f\u4ef6\u4fe1\u606f"
                  }
                  action={
                    error ? (
                      <Button onClick={() => setAttempt((n) => n + 1)}>
                        {"\u91cd\u8bd5"}
                      </Button>
                    ) : undefined
                  }
                />
              </div>
            </div>
          </>
        )
      }
    </DocumentPage>
  );
}
