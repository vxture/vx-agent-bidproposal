"use client";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Button, Icon, EmptyState } from "@vxture/design-system";
import {
  DocumentPage,
  OriginalFile,
  FileTable,
  ProposalSectionHeading,
  usePageRefresh,
  type FileAccess,
} from "@bidproposal/shared/presentation";
import { SourceLibrary } from "./sources/source-library";
import { SourceReader } from "./sources/source-reader";
import { productFetch } from "./product-fetch";
import { fileAccess as libraryAccess } from "./resource-collection";
import { SOURCE_OPEN } from "./sources/source-reference";
import type { TenderSource } from "@bidproposal/shared/tender-sources";
import {
  versionReferences,
  type VersionReference,
} from "./version-material-data";

/** Shared readonly entry for overview drawers and workflow context panels. */
export function VersionMaterials({
  pid,
  onConfigure,
  archived = false,
}: {
  pid: string;
  onConfigure?(): void;
  archived?: boolean;
}) {
  const [data, setData] = useState<VersionReference[]>(),
    [error, setError] = useState(""),
    [openError, setOpenError] = useState(""),
    [attempt, setAttempt] = useState(0),
    [reading, setReading] = useState<VersionReference>(),
    [source, setSource] = useState<{
      id: string;
      page?: number;
      quote?: string;
    }>(),
    [sources, setSources] = useState<TenderSource[]>([]),
    [loadingFile, setLoadingFile] = useState(false);
  const sequence = useRef(0),
    base = "/api/workbench/projects/" + encodeURIComponent(pid);
  const openSource = useCallback(
    (id: string, location?: { page?: number; quote?: string }) => {
      sequence.current++;
      setReading(undefined);
      setLoadingFile(false);
      setSource({ id, ...location });
    },
    [],
  );
  usePageRefresh(() => setAttempt((n) => n + 1));
  useEffect(() => {
    const controller = new AbortController();
    setData(undefined);
    setError("");
    setOpenError("");
    setReading(undefined);
    setSource(undefined);
    setSources([]);
    setLoadingFile(false);
    const request = async (path: string) => {
      const response = await productFetch(base + path, {
        signal: controller.signal,
        cache: "no-store",
      });
      if (!response.ok)
        throw Error(
          (await response.json()).message ||
            "\u8d44\u6599\u8bfb\u53d6\u5931\u8d25",
        );
      return response.json();
    };
    void Promise.all([
      request("/sources"),
      request("/version-configuration"),
      request("/files"),
      request("/library-selection"),
    ])
      .then(([sources, config, files, pins]) => {
        if (!controller.signal.aborted) {
          setSources(sources.items);
          setData(versionReferences(pid, sources, config, files, pins));
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) setError(error.message);
      });
    return () => {
      controller.abort();
      sequence.current++;
    };
  }, [pid, attempt]);
  useEffect(() => {
    if (!source && !reading) return;
    const open = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      if (detail?.pid !== pid) return;
      const original = sources.find((item) =>
        detail.hash ? item.hash === detail.hash : item.fileId === detail.fileId,
      );
      if (original) {
        openSource(original.id, { page: detail.page, quote: detail.quote });
      }
    };
    window.addEventListener(SOURCE_OPEN, open);
    return () => window.removeEventListener(SOURCE_OPEN, open);
  }, [pid, sources, source, reading, openSource]);
  const access = useMemo<FileAccess>(
    () => ({
      async read(_id, _version, signal) {
        const response = await productFetch(reading!.url, {
          signal,
          cache: "no-store",
        });
        if (!response.ok) throw Error("\u539f\u4ef6\u8bfb\u53d6\u5931\u8d25");
        return response.blob();
      },
      async preview(_id, _version, signal) {
        const url = reading!.libraryId ? reading!.url.replace(/\/file$/, "/preview") : reading!.url + "/preview";
        const response = await productFetch(url, { signal, cache: "no-store" });
        if (!response.ok) throw Error("Preview unavailable");
        return response.blob();
      },
      ...(reading?.libraryId
        ? {
            office: (_id: string, _version: number) =>
              libraryAccess.office(reading.libraryId!, reading.version, false),
          }
        : {}),
    }),
    [reading],
  );
  const open = async (row: VersionReference) => {
    const current = ++sequence.current;
    setOpenError("");
    setLoadingFile(false);
    if (!row.libraryId) {
      setReading(row);
      return;
    }
    setLoadingFile(true);
    try {
      const response = await productFetch(
        "/api/workbench/library/" + encodeURIComponent(row.libraryId),
        { cache: "no-store" },
      );
      if (!response.ok) throw Error("\u539f\u4ef6\u8bfb\u53d6\u5931\u8d25");
      const resource = await response.json(),
        file = resource.versions?.find(
          (file: { version: number }) => file.version === row.version,
        );
      if (!file)
        throw Error("\u56fa\u5b9a\u7248\u672c\u539f\u4ef6\u4e0d\u53ef\u7528");
      if (current === sequence.current) setReading({ ...row, name: file.name });
    } catch (error) {
      if (current === sequence.current) setOpenError((error as Error).message);
    } finally {
      if (current === sequence.current) setLoadingFile(false);
    }
  };
  if (source)
    return (
      <SourceReader
        pid={pid}
        id={source.id}
        page={source.page}
        quote={source.quote}
        onClose={() => setSource(undefined)}
      />
    );
  if (reading)
    return (
      <DocumentPage
        title={reading.name}
        onClose={() => setReading(undefined)}
        returnLabel={"\u8fd4\u56de\u672c\u7248\u8d44\u6599"}
        allowFocus={false}
        embedded
        containerProps={{ "data-material-reader": true }}
      >
        {({ renderHeader, toolbarTarget }) => (
          <OriginalFile
            id={reading.id}
            version={reading.version}
            name={reading.name}
            access={access}
            readOnly
            renderHeader={renderHeader}
            toolbarTarget={toolbarTarget}
          />
        )}
      </DocumentPage>
    );
  return (
    <div className="jadera-version-materials">
      <SourceLibrary pid={pid} compact onRead={openSource} />
      <section className="jadera-reference-files">
        <ProposalSectionHeading
          title={"\u5185\u90e8\u8d44\u6599"}
          action={
            onConfigure ? (
              <Button
                type="button"
                size="xl"
                variant="ghost"
                disabled={archived}
                onClick={onConfigure}
              >
                {"\u7ba1\u7406\u8d44\u6599"}
              </Button>
            ) : undefined
          }
        />
        {error ? (
          <p role="alert">
            {error}
            <Button
              type="button"
              variant="ghost"
              onClick={() => setAttempt((n) => n + 1)}
            >
              {"\u91cd\u8bd5"}
            </Button>
          </p>
        ) : !data ? (
          <p role="status">
            {"\u6b63\u5728\u8bfb\u53d6\u5185\u90e8\u8d44\u6599"}
          </p>
        ) : !data.length ? (
          <EmptyState
            icon="folder"
            title={"\u6682\u65e0\u5185\u90e8\u8d44\u6599"}
          />
        ) : (
          <FileTable
            compact
            rows={data}
            onOpen={(row) =>
              void open(data.find((file) => file.id === row.id)!)
            }
            actions={(row) => (
              <Button
                type="button"
                size="icon-xl"
                className="jadera-resource-more"
                variant="ghost"
                asChild
              >
                <a
                  href={data.find((file) => file.id === row.id)!.url}
                  download
                  aria-label={"\u4e0b\u8f7d\uff1a" + row.name}
                >
                  <Icon name="download" size="sm" />
                </a>
              </Button>
            )}
          />
        )}
        {openError ? <p role="alert">{openError}</p> : null}
        {loadingFile ? (
          <p role="status">
            {"\u6b63\u5728\u6253\u5f00\u56fa\u5b9a\u7248\u672c\u539f\u4ef6"}
          </p>
        ) : null}
      </section>
    </div>
  );
}
