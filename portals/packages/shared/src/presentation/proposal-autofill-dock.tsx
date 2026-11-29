"use client";
import { useEffect, useRef, useState } from "react";
import {
  Button,
  Textarea,
  Checkbox,
  ShellDock,
  ShellHeader,
  ShellIconButton,
} from "@vxture/design-system";
import { XiaoyuAvatar } from "./xiaoyu-identity";
import type {
  ProposalExtraction,
  ProposalSuggestion,
} from "../proposal-autofill";
import type { ProposalInformation } from "../proposal-configuration";
export const extractLabels = {
  name: "\u9879\u76ee\u540d\u79f0",
  tenderNumber: "\u62db\u6807\u7f16\u53f7",
  shortName: "\u9879\u76ee\u7b80\u79f0",
  customer: "\u62db\u6807\u5355\u4f4d",
  agency: "\u4ee3\u7406\u673a\u6784",
  deadline: "\u6295\u6807\u65f6\u95f4",
  description: "\u9879\u76ee\u8bf4\u660e",
};
export function ProposalAutofillDock({
  open,
  onClose,
  value,
  onExtract,
  onApply,
  disabled = false,
  preview = false,
  externalResult,
}: {
  open: boolean;
  onClose(): void;
  value: ProposalInformation;
  onExtract?(source: string): Promise<ProposalExtraction>;
  onApply(rows: ProposalSuggestion[], overwrite: boolean): void;
  disabled?: boolean;
  preview?: boolean;
  externalResult?: ProposalExtraction;
}) {
  const [source, setSource] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [rows, setRows] = useState<ProposalSuggestion[]>([]),
    [selected, setSelected] = useState<string[]>([]),
    [notice, setNotice] = useState("");
  const sequence = useRef(0),
    alive = useRef(true);
  useEffect(() => {
    if (externalResult) {
      setRows(externalResult.suggestions);
      setSelected([]);
      setNotice(
        "\u62db\u6807\u6587\u4ef6\u4e2d\u7684\u5efa\u9879\u4fe1\u606f\u5df2\u586b\u5165\u7a7a\u9879\u3002\u5df2\u6709\u5185\u5bb9\u4fdd\u7559\uff0c\u8bf7\u6838\u5bf9\u3002",
      );
    }
  }, [externalResult]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      sequence.current++;
    };
  }, []);
  useEffect(() => {
    const unload = (event: BeforeUnloadEvent) => {
      if (busy) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", unload);
    return () => window.removeEventListener("beforeunload", unload);
  }, [busy]);
  const run = async () => {
    if (!onExtract || !source.trim() || busy || disabled) return;
    const n = ++sequence.current;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await onExtract(source);
      if (!alive.current || n !== sequence.current) return;
      setRows(result.suggestions);
      setSelected([]);
      onApply(result.suggestions, false);
      setNotice(
        result.suggestions.length
          ? "\u8bc6\u522b\u7ed3\u679c\u5df2\u586b\u5165\u7a7a\u9879\u3002\u5df2\u6709\u5185\u5bb9\u4fdd\u7559\uff0c\u53ef\u9009\u62e9\u66ff\u6362\u3002"
          : "\u672a\u627e\u5230\u660e\u786e\u7684\u9879\u76ee\u4fe1\u606f\uff0c\u8bf7\u8865\u5145\u5185\u5bb9\u540e\u91cd\u8bd5\u3002",
      );
    } catch (err) {
      if (alive.current && n === sequence.current)
        setError(
          err instanceof Error
            ? err.message
            : "\u63d0\u53d6\u672a\u5b8c\u6210\uff0c\u7c98\u8d34\u5185\u5bb9\u5df2\u4fdd\u7559\u3002",
        );
    } finally {
      if (alive.current && n === sequence.current) setBusy(false);
    }
  };
  return (
    <aside
      className="jadera-proposal-autofill"
      hidden={!open}
      aria-label={"AI \u586b\u5199\u9879\u76ee\u4fe1\u606f"}
    >
      <ShellDock mode="narrow" className="jadera-assistant-dock">
        <ShellHeader
          height="md"
          className="jadera-dock-header"
          leading={
            <div className="jadera-ai-title">
              <XiaoyuAvatar running={busy} />
              <strong>{"\u5c0f\u745c"}</strong>
              <span>{"\u586b\u5199\u9879\u76ee"}</span>
            </div>
          }
          trailing={
            <ShellIconButton
              icon="x"
              label={"\u5173\u95ed AI \u9762\u677f"}
              onClick={onClose}
            />
          }
        />
        <div className="jadera-proposal-autofill-body">
          <h2>{"\u7c98\u8d34\u4fe1\u606f\uff0c\u81ea\u52a8\u586b\u5199"}</h2>
          <p>
            {
              "\u590d\u5236\u62db\u6807\u516c\u544a\u6216\u9879\u76ee\u8d44\u6599\u5230\u8fd9\u91cc\uff0c\u6211\u6765\u63d0\u53d6\u57fa\u7840\u4fe1\u606f\u3002"
            }
          </p>
          {preview && (
            <p className="jadera-setup-help">
              {
                "\u672c\u5730\u9884\u89c8\u4f7f\u7528\u5b57\u6bb5\u8bc6\u522b\u6f14\u793a\uff0c\u6b63\u5f0f\u73af\u5883\u901a\u8fc7 AI \u63d0\u53d6\u3002"
              }
            </p>
          )}
          <Textarea
            aria-label={"\u7c98\u8d34\u9879\u76ee\u4fe1\u606f"}
            value={source}
            rows={9}
            maxLength={12000}
            disabled={busy || disabled}
            placeholder={
              "\u9879\u76ee\u540d\u79f0\uff1a\u2026\n\u62db\u6807\u7f16\u53f7\uff1a\u2026\n\u62db\u6807\u5355\u4f4d\uff1a\u2026\n\u4ee3\u7406\u673a\u6784\uff1a\u2026\n\u6295\u6807\u65f6\u95f4\uff1a\u2026"
            }
            onChange={(e) => setSource(e.target.value)}
          />
          <Button
            className="jadera-autofill-submit"
            disabled={busy || disabled || !source.trim() || !onExtract}
            onClick={() => void run()}
          >
            {busy
              ? "\u6b63\u5728\u63d0\u53d6\u2026"
              : "\u63d0\u53d6\u5e76\u586b\u5199"}
          </Button>
          <div aria-live="polite">
            {error && <p role="alert">{error}</p>}
            {notice && <p role="status">{notice}</p>}
          </div>
          {!!rows.length && (
            <div className="jadera-autofill-results">
              <h3>{"\u8bc6\u522b\u7ed3\u679c"}</h3>
              {rows.map((row) => {
                const conflict =
                  !!value[row.field] && value[row.field] !== row.value;
                return (
                  <section key={row.field}>
                    <label>
                      {conflict && (
                        <Checkbox
                          checked={selected.includes(row.field)}
                          disabled={disabled}
                          onCheckedChange={(checked) =>
                            setSelected((current) =>
                              checked
                                ? [...current, row.field]
                                : current.filter((key) => key !== row.field),
                            )
                          }
                        />
                      )}
                      <strong>{extractLabels[row.field]}</strong>
                      <small>
                        {conflict
                          ? "\u5df2\u6709\u5185\u5bb9"
                          : "\u5df2\u586b\u5199"}
                      </small>
                    </label>
                    <p>
                      {row.field === "deadline"
                        ? new Date(row.value).toLocaleString("zh-CN", {
                            hour12: false,
                          })
                        : row.value}
                    </p>
                    <details>
                      <summary>{"\u539f\u6587\u4f9d\u636e"}</summary>
                      <blockquote>{row.quote}</blockquote>
                    </details>
                  </section>
                );
              })}
              {!!selected.length && (
                <Button
                  variant="outline"
                  disabled={disabled}
                  onClick={() => {
                    onApply(
                      rows.filter((row) => selected.includes(row.field)),
                      true,
                    );
                    setSelected([]);
                    setNotice(
                      "\u5df2\u66ff\u6362\u6240\u9009\u5b57\u6bb5\uff0c\u8bf7\u6838\u5bf9\u3002",
                    );
                  }}
                >
                  {"\u66ff\u6362\u6240\u9009\u5b57\u6bb5"}
                </Button>
              )}
            </div>
          )}
        </div>
      </ShellDock>
    </aside>
  );
}
