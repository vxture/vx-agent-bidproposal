"use client";
import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button, Input } from "@vxture/design-system";
import type { PDFDocumentProxy, TextLayer } from "pdfjs-dist";
type Display = "single-width" | "single-page" | "double-width" | "double-page";
export function PdfViewer({
  src,
  toolbarTarget,
  onFailure,
  initialPage = 1,
}: {
  src: string;
  toolbarTarget?: HTMLElement | null;
  onFailure?(message: string): void;
  initialPage?: number;
}) {
  const [doc, setDoc] = useState<PDFDocumentProxy>(),
    [error, setError] = useState(""),
    [display, setDisplay] = useState<Display>("single-width"),
    [zoom, setZoom] = useState<number>(),
    [page, setPage] = useState(1),
    [query, setQuery] = useState(""),
    [hits, setHits] = useState<number[]>([]),
    [finding, setFinding] = useState(false),
    [searched, setSearched] = useState(false);
  const area = useRef<HTMLDivElement>(null),
    failure = useRef(onFailure),
    [size, setSize] = useState({ width: 800, height: 700 });
  failure.current = onFailure;
  useEffect(() => {
    let disposed = false;
    let task:
      | ReturnType<(typeof import("pdfjs-dist"))["getDocument"]>
      | undefined;
    setDoc(undefined);
    setError("");
    setSearched(false);
    setHits([]);
    void import("pdfjs-dist")
      .then((pdf) => {
        pdf.GlobalWorkerOptions.workerSrc = "/document/pdf.worker.min.mjs";
        task = pdf.getDocument({
          url: src,
          isEvalSupported: false,
          enableXfa: false,
          cMapUrl: "/document/cmaps/",
          cMapPacked: true,
          standardFontDataUrl: "/document/standard_fonts/",
          wasmUrl: "/document/wasm/",
        });
        return task.promise;
      })
      .then((value) => {
        if (!disposed) setDoc(value);
      })
      .catch(() => {
        if (!disposed) {
          setError("PDF unavailable");
          failure.current?.("PDF unavailable");
        }
      });
    return () => {
      disposed = true;
      void task?.destroy();
    };
  }, [src]);
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    const observer = new ResizeObserver(() =>
      setSize({ width: el.clientWidth, height: el.clientHeight }),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const go = (n: number) => {
    area.current
      ?.querySelector(`[data-page="${n}"]`)
      ?.scrollIntoView({ block: "start" });
    setPage(n);
  };
  useEffect(() => {
    if (doc && initialPage >= 1 && initialPage <= doc.numPages) go(initialPage);
  }, [doc, initialPage]);
  useEffect(() => {
    const el = area.current;
    if (!el || !doc) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const first = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (first) setPage(Number((first.target as HTMLElement).dataset.page));
      },
      { root: el, threshold: [0.1, 0.3, 0.5, 0.7] },
    );
    el.querySelectorAll("[data-page]").forEach((e) => observer.observe(e));
    return () => observer.disconnect();
  }, [doc, display, zoom]);
  useEffect(() => {
    let active = true;
    setSearched(false);
    setHits([]);
    if (!doc || !query.trim()) {
      setFinding(false);
      return;
    }
    setFinding(true);
    const timer = setTimeout(() => {
      void (async () => {
        const found: number[] = [];
        for (let n = 1; n <= doc.numPages && active; n++) {
          const p = await doc.getPage(n),
            text = await p.getTextContent();
          if (
            text.items
              .map((i) => ("str" in i ? i.str : ""))
              .join(" ")
              .toLocaleLowerCase()
              .includes(query.toLocaleLowerCase())
          ) {
            found.push(n);
            if (active) setHits([...found]);
          }
        }
        if (active) {
          setFinding(false);
          setSearched(true);
          if (found.length) go(found[0]);
        }
      })().catch(() => {
        if (active) {
          setFinding(false);
          setError("PDF text search unavailable");
        }
      });
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [doc, query]);
  const dual = display.startsWith("double"),
    whole = display.endsWith("page"),
    scale = Math.max(
      0.1,
      zoom ??
        Math.min(
          (size.width - 64) / (dual ? 2 * 595 + 24 : 595),
          whole ? (size.height - 48) / 842 : 3,
        ),
    );
  const tools = (
    <div className="jadera-document-reading-tools">
      <div className="flex items-center gap-sm">
        <Input
          type="number"
          min={1}
          max={doc?.numPages || 1}
          aria-label={"\u9875\u7801"}
          value={page}
          className="jadera-pdf-page-input"
          onChange={(e) => {
            const n = Number(e.target.value);
            if (doc && n >= 1 && n <= doc.numPages) go(n);
          }}
        />
        <span>/ {doc?.numPages || "-"}</span>
        <Input
          aria-label={"\u67e5\u627e\u539f\u6587"}
          placeholder={"\u67e5\u627e\u539f\u6587"}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="jadera-pdf-find"
        />
        {finding ? (
          <span role="status">{"\u67e5\u627e\u4e2d"}</span>
        ) : searched ? (
          <span role="status">
            {hits.length
              ? hits.length + " \u9875"
              : "\u672a\u627e\u5230\uff1b\u626b\u63cf\u9875\u53ef\u80fd\u65e0\u6587\u5b57\u5c42"}
          </span>
        ) : null}
        {hits.length > 1 ? (
          <Button
            type="button"
            variant="secondary"
            onClick={() => go(hits.find((n) => n > page) || hits[0])}
          >
            {"\u4e0b\u4e00\u5904"}
          </Button>
        ) : null}
      </div>
      <div className="jadera-document-reading-options">
        <Button
          type="button"
          variant="ghost"
          aria-label="Zoom out"
          onClick={() => setZoom(Math.max(0.1, scale - 0.1))}
        >
          -
        </Button>
        <span>{Math.round(scale * 100)}%</span>
        <Button
          type="button"
          variant="ghost"
          aria-label="Zoom in"
          onClick={() => setZoom(Math.min(3, scale + 0.1))}
        >
          +
        </Button>
        <div role="group" aria-label={"\u9875\u9762\u5c55\u793a\u65b9\u5f0f"}>
          {(
            [
              "single-width",
              "single-page",
              "double-width",
              "double-page",
            ] as Display[]
          ).map((value, i) => (
            <Button
              type="button"
              key={value}
              variant={value === display ? "secondary" : "ghost"}
              title={
                [
                  "\u5355\u9875\u5168\u5bbd",
                  "\u5355\u9875\u6574\u9875",
                  "\u53cc\u9875\u5168\u5bbd",
                  "\u53cc\u9875\u6574\u9875",
                ][i]
              }
              aria-label={value}
              aria-pressed={value === display}
              onClick={() => {
                setDisplay(value);
                setZoom(undefined);
              }}
            >
              <PageLayoutIcon dual={i > 1} whole={i % 2 === 1} />
            </Button>
          ))}
        </div>
      </div>
    </div>
  );
  return (
    <section className="jadera-pdf-viewer">
      {toolbarTarget ? createPortal(tools, toolbarTarget) : tools}
      <div className="jadera-pdf-body">
        <nav className="jadera-pdf-pages" aria-label={"\u9875\u5bfc\u822a"}>
          {Array.from({ length: doc?.numPages || 0 }, (_, i) => (
            <button
              type="button"
              key={i}
              aria-current={page === i + 1 ? "page" : undefined}
              onClick={() => go(i + 1)}
            >
              <PageLayoutIcon dual={false} whole />
              <span>{i + 1}</span>
            </button>
          ))}
        </nav>
        <div className="jadera-pdf-scroll" data-page-scroll ref={area}>
          {error && <p role="alert">{error}</p>}
          <div className="jadera-pdf-stack" data-dual={dual}>
            {doc &&
              Array.from({ length: doc.numPages }, (_, i) => (
                <PdfPage
                  key={i}
                  doc={doc}
                  page={i + 1}
                  scale={scale}
                  root={area}
                />
              ))}
          </div>
        </div>
      </div>
    </section>
  );
}
function PageLayoutIcon({ dual, whole }: { dual: boolean; whole: boolean }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <rect x={dual ? 4 : 7} y="5" width={dual ? 7 : 10} height="14" rx="1" />
      {dual && <rect x="13" y="5" width="7" height="14" rx="1" />}
      {whole ? (
        <path d="M6 2H2v4m16-4h4v4M2 18v4h4m16-4v4h-4" />
      ) : (
        <path d="M2 12h20m-17-3-3 3 3 3m14-6 3 3-3 3" />
      )}
    </svg>
  );
}
function PdfPage({
  doc,
  page,
  scale,
  root,
}: {
  doc: PDFDocumentProxy;
  page: number;
  scale: number;
  root: React.RefObject<HTMLDivElement | null>;
}) {
  const wrapper = useRef<HTMLDivElement>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    text = useRef<HTMLDivElement>(null),
    [visible, setVisible] = useState(false),
    [dimensions, setDimensions] = useState({ width: 595, height: 842 });
  useEffect(() => {
    let active = true;
    void doc
      .getPage(page)
      .then((p) => {
        if (active) {
          const v = p.getViewport({ scale: 1 });
          setDimensions({ width: v.width, height: v.height });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [doc, page]);
  useEffect(() => {
    if (!wrapper.current) return;
    const observer = new IntersectionObserver(
      (entries) => setVisible(entries[0].isIntersecting),
      { root: root.current, rootMargin: "600px" },
    );
    observer.observe(wrapper.current);
    return () => observer.disconnect();
  }, [root]);
  useEffect(() => {
    if (!visible) return;
    let disposed = false,
      layer: TextLayer | undefined,
      task:
        | ReturnType<Awaited<ReturnType<PDFDocumentProxy["getPage"]>>["render"]>
        | undefined;
    void (async () => {
      const p = await doc.getPage(page);
      if (disposed || !canvas.current || !text.current) return;
      const c = canvas.current,
        v = p.getViewport({ scale }),
        ratio = Math.min(devicePixelRatio || 1, 2);
      c.width = v.width * ratio;
      c.height = v.height * ratio;
      c.style.width = v.width + "px";
      c.style.height = v.height + "px";
      task = p.render({
        canvas: c,
        viewport: v,
        transform: [ratio, 0, 0, ratio, 0, 0],
      });
      await task.promise;
      if (disposed) return;
      const { TextLayer } = await import("pdfjs-dist"),
        content = await p.getTextContent();
      if (disposed || !text.current) return;
      text.current.replaceChildren();
      layer = new TextLayer({
        textContentSource: content,
        container: text.current,
        viewport: v,
      });
      await layer.render();
    })().catch(() => {});
    return () => {
      disposed = true;
      task?.cancel();
      layer?.cancel();
      if (text.current) text.current.replaceChildren();
      if (canvas.current) {
        canvas.current.width = 0;
        canvas.current.height = 0;
      }
    };
  }, [doc, page, scale, visible]);
  return (
    <div
      ref={wrapper}
      data-page={page}
      className="jadera-pdf-page"
      style={
        {
          width: dimensions.width * scale,
          height: dimensions.height * scale,
          "--total-scale-factor": scale,
        } as React.CSSProperties
      }
    >
      <canvas ref={canvas} aria-label={"Page " + page} />
      <div ref={text} className="jadera-pdf-text-layer" />
    </div>
  );
}
