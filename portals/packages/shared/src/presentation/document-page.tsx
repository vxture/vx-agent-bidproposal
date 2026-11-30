"use client";
import React, { useEffect, useState, type ReactNode } from "react";
import { Button, Icon } from "@vxture/design-system";
import type { DocumentControls } from "./original-file";
export interface DocumentPageContext {
  toolbarTarget: HTMLDivElement | null;
  renderHeader(controls?: DocumentControls, locked?: boolean): ReactNode;
}
/** The existing file-view frame shared by library and project originals. */
export function DocumentPage({
  title,
  onClose,
  returnLabel = "\u8fd4\u56de\u8d44\u6599\u8be6\u60c5",
  actions,
  allowFocus = true,
  embedded = false,
  className = "",
  containerProps,
  children,
}: {
  title: string;
  onClose?(): void;
  returnLabel?: string;
  allowFocus?: boolean;
  embedded?: boolean;
  className?: string;
  containerProps?: React.HTMLAttributes<HTMLElement> & {
    [key: `data-${string}`]: unknown;
  };
  actions?(controls: DocumentControls, locked: boolean): ReactNode;
  children(context: DocumentPageContext): ReactNode;
}) {
  const [focused, setFocused] = useState(false),
    [toolbarTarget, setToolbarTarget] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFocused(false);
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, []);
  const renderHeader = (controls: DocumentControls = {}, locked = false) => (
    <header className="jadera-document-heading">
      {onClose ? (
        <Button
          type="button"
          variant="ghost"
          disabled={locked}
          onClick={onClose}
          className="jadera-document-back"
          title={returnLabel}
        >
          <Icon name="arrow-left" size="sm" />
          {"\u8fd4\u56de"}
        </Button>
      ) : null}
      <div className="jadera-document-identity">
        <h1 title={title}>{title}</h1>
        {controls.mode}
      </div>
      <div className="jadera-document-viewer-tools" ref={setToolbarTarget} />
      <div className="jadera-document-actions">
        <div className="jadera-document-icon-actions">
          {controls.download}
          {allowFocus ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-md"
              className="jadera-document-focus jadera-document-icon-button"
              aria-label={
                focused
                  ? "\u9000\u51fa\u4e13\u6ce8\u6a21\u5f0f"
                  : "\u4e13\u6ce8\u6a21\u5f0f"
              }
              title={
                focused
                  ? "\u9000\u51fa\u4e13\u6ce8\u6a21\u5f0f\uff08Esc\uff09"
                  : "\u4e13\u6ce8\u6a21\u5f0f\uff1a\u4f7f\u7528\u5168\u90e8\u7a7a\u95f4"
              }
              aria-pressed={focused}
              onClick={() => setFocused((v) => !v)}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                aria-hidden="true"
              >
                <path
                  d={
                    focused
                      ? "M9 3v6H3m12-6v6h6M9 21v-6H3m12 6v-6h6"
                      : "M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6"
                  }
                />
              </svg>
            </Button>
          ) : null}
        </div>
        {controls.edit}
        {actions?.(controls, locked)}
      </div>
    </header>
  );
  const Surface = embedded ? "section" : "main";
  return (
    <Surface
      {...containerProps}
      className={"jadera-document-page " + className}
      data-focused={focused}
      aria-label={"\u6587\u6863\uff1a" + title}
    >
      {children({ toolbarTarget, renderHeader })}
    </Surface>
  );
}
