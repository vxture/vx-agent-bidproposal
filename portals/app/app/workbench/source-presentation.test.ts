import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DocumentPage, OriginalFile } from "@bidproposal/shared/presentation";
import { SourceFiles } from "./sources/source-files";
import type { TenderSource } from "@bidproposal/shared/tender-sources";
const source: TenderSource = {
  id: "source",
  ownerId: "project",
  fileId: "original",
  hash: "a".repeat(64),
  name: "Tender.pdf",
  bytes: 2048,
  mediaType: "application/pdf",
  addedAt: "2026-11-30T00:00:00Z",
  role: "tender",
  source: "Published authority",
  scope: "All lots",
  adoptedBy: ["v1"],
};

test("project source rows use separate DS columns and the existing title cell, without version claims at project level", () => {
  const html = renderToStaticMarkup(
    createElement(SourceFiles, {
      items: [
        source,
        {
          ...source,
          id: "attachment",
          role: "attachment",
          name: "Attachment.md",
          adoptedBy: [],
        },
      ],
      adopted: ["source"],
      projectView: true,
      onOpen() {},
      onToggle() {},
      downloadUrl: () => "/original",
    }),
  );
  assert.match(html, /<table/);
  assert.equal((html.match(/<th /g) || []).length, 6);
  assert.equal((html.match(/<td /g) || []).length, 12);
  assert.match(html, /1 \u7248\u91c7\u7528/);
  assert.match(html, /0 \u7248\u91c7\u7528/);
  assert.doesNotMatch(
    html,
    /\u672c\u7248\u5df2\u91c7\u7528|\u672c\u7248\u672a\u91c7\u7528|<small/,
  );
  assert.equal((html.match(/role="checkbox"/g) || []).length, 0);
});

test("sidebar source table keeps two columns, while adoption selection retains the immutable main as a disabled checkbox", () => {
  const props = {
    items: [source],
    adopted: ["source"],
    onOpen() {},
    onToggle() {},
    downloadUrl: () => "/original",
  };
  const compact = renderToStaticMarkup(
    createElement(SourceFiles, { ...props, compact: true }),
  );
  assert.equal((compact.match(/<td /g) || []).length, 2);
  assert.doesNotMatch(compact, /<thead/);
  assert.match(compact, /\u672c\u7248\u5df2\u91c7\u7528/);
  const adoption = renderToStaticMarkup(
    createElement(SourceFiles, { ...props, editing: true }),
  );
  assert.match(adoption, /role="checkbox"[^>]*disabled/);
});

test("read-only and editable originals share one document page frame and toolbar target", () => {
  const render = () =>
    renderToStaticMarkup(
      createElement(DocumentPage, {
        title: "Original.md",
        onClose() {},
        children: ({ renderHeader, toolbarTarget }) =>
          createElement(OriginalFile, {
            id: "original",
            version: 1,
            name: "Original.md",
            access: {
              async read() {
                return new Blob(["Original"]);
              },
            },
            readOnly: true,
            renderHeader,
            toolbarTarget,
          }),
      }),
    );
  const html = render();
  assert.equal(
    (html.match(/class="jadera-document-heading"/g) || []).length,
    1,
  );
  assert.equal(
    (html.match(/class="jadera-document-viewer-tools"/g) || []).length,
    1,
  );
  assert.match(html, /jadera-document-stage jadera-original-file/);
  assert.match(html, /\u4e13\u6ce8\u6a21\u5f0f/);
  assert.doesNotMatch(html, /\u7f16\u8f91|<iframe|jadera-source-markdown/);
});
