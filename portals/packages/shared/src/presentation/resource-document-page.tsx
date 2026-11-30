"use client";
import React from "react";
import { Button, EmptyState, NativeSelect, Icon } from "@vxture/design-system";
import { resourceTitle, type ResourceData } from "../resources";
import { OriginalFile, type FileAccess } from "./original-file";
import { DocumentPage } from "./document-page";
export function ResourceDocumentPage({
  item,
  version,
  access,
  onClose,
  onVersion,
  onSaveFile,
}: {
  item: ResourceData;
  version: number;
  access?: FileAccess;
  onClose(): void;
  onVersion(version: number): void;
  onSaveFile?(file: File, baseVersion: number): Promise<number>;
}) {
  const current = item.versions.find((entry) => entry.version === version);
  return (
    <DocumentPage
      title={resourceTitle(item)}
      onClose={onClose}
      actions={(_controls, locked) => (
        <NativeSelect
          disabled={locked}
          aria-label={"\u6587\u4ef6\u7248\u672c"}
          value={version}
          onChange={(event) => onVersion(Number(event.target.value))}
        >
          {[...item.versions].reverse().map((entry, index) => (
            <option key={entry.version} value={entry.version}>
              v{entry.version}
              {index === 0
                ? " \u00b7 \u6700\u65b0\u7248\u672c"
                : " \u00b7 \u5386\u53f2\u7248\u672c\uff08\u53ea\u8bfb\uff09"}
            </option>
          ))}
        </NativeSelect>
      )}
    >
      {({ renderHeader, toolbarTarget }) =>
        current && access ? (
          <OriginalFile
            key={current.version}
            id={item.id}
            version={current.version}
            name={current.name}
            access={access}
            readOnly={current.version !== item.versions.at(-1)?.version}
            renderHeader={renderHeader}
            toolbarTarget={toolbarTarget}
            onSaveMarkdown={
              onSaveFile
                ? (text) =>
                    onSaveFile(
                      new File([text], current.name, {
                        type: "text/markdown;charset=utf-8",
                      }),
                      current.version,
                    )
                : undefined
            }
            onSaved={onVersion}
          />
        ) : (
          <>
            {renderHeader()}
            <div className="jadera-document-stage">
              <div className="jadera-document-status">
                <EmptyState
                  icon="file-text"
                  title={
                    current
                      ? "\u6587\u4ef6\u8fde\u63a5\u672a\u5c31\u7eea"
                      : "\u672a\u627e\u5230\u6b64\u7248\u672c"
                  }
                  description={
                    "\u8fd4\u56de\u8d44\u6599\u8be6\u60c5\uff0c\u786e\u8ba4\u6587\u4ef6\u7248\u672c\u540e\u91cd\u65b0\u6253\u5f00\u3002"
                  }
                  action={
                    <Button onClick={onClose}>
                      <Icon name="arrow-left" size="sm" />
                      {"\u8fd4\u56de"}
                    </Button>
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
