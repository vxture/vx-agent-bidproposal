"use client";
import { useEffect, useState } from "react";
import { SourceReader } from "./source-reader";
import { productFetch } from "../product-fetch";
import type { TenderSourcesView } from "@bidproposal/shared/tender-sources";
export const SOURCE_OPEN = "jadera:source-open";
export function openOriginal(
  pid: string,
  reference: { hash?: string; fileId?: string; quote?: string; page?: number },
) {
  window.dispatchEvent(
    new CustomEvent(SOURCE_OPEN, { detail: { pid, ...reference } }),
  );
}
export function SourceReferenceReader({
  pid,
  hash,
  fileId,
  page,
  quote,
}: {
  pid: string;
  hash?: string;
  fileId?: string;
  page?: number;
  quote?: string;
}) {
  const [id, setId] = useState<string>(),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setId(undefined);
    setError("");
    void productFetch("/api/workbench/projects/" + pid + "/sources")
      .then(async (r) => {
        if (!r.ok) throw Error("Original unavailable");
        const data: TenderSourcesView = await r.json();
        const source = data.items.find((s) =>
          hash ? s.hash === hash : s.fileId === fileId,
        );
        if (!source)
          throw Error(
            "Original identity unavailable; use the project source list to check historical ownership",
          );
        if (active) setId(source.id);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [pid, hash, fileId]);
  return id ? (
    <SourceReader pid={pid} id={id} page={page} quote={quote} />
  ) : (
    <p role={error ? "alert" : "status"}>
      {error || "\u6b63\u5728\u5b9a\u4f4d\u539f\u4ef6"}
    </p>
  );
}
