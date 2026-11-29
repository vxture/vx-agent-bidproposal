"use client";
import type { ReactNode } from "react";
import {
  Button,
  Checkbox,
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  Field,
  FieldLabel,
  Input,
  NativeSelect,
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@vxture/design-system";
import {
  defaultPageFurniture,
  PAGE_NUMBER_MAX,
  type PageFurniture,
  type PageSlotType,
} from "../page-furniture";
const contentLabels: Record<PageSlotType, string> = {
  none: "\u4e0d\u663e\u793a",
  projectName: "\u9879\u76ee\u540d\u79f0",
  documentName: "\u6587\u4ef6\u540d\u79f0",
  documentNumber: "\u62db\u6807\u7f16\u53f7",
  pageNumber: "\u9875\u7801",
  text: "\u81ea\u5b9a\u4e49\u6587\u5b57",
};
const positions = {
  left: "\u5de6\u4fa7",
  center: "\u5c45\u4e2d",
  right: "\u53f3\u4fa7",
};
export function PageStartInput({
  value,
  onChange,
}: {
  value: number;
  onChange(value: number): void;
}) {
  return (
    <InputGroup className="jadera-page-start-input">
      <InputGroupAddon align="start">
        <label
          htmlFor="furniture-page-start"
          title={
            "\u6574\u6570 1\u201332768\uff1b\u9690\u85cf\u5c01\u9762\u9875\u7801\u4e0d\u5f71\u54cd\u603b\u9875\u6570\u3002"
          }
        >
          {"\u8d77\u59cb\u9875\u7801"}
        </label>
      </InputGroupAddon>
      <InputGroupInput
        id="furniture-page-start"
        aria-label={"\u8d77\u59cb\u9875\u7801"}
        type="number"
        min={1}
        max={PAGE_NUMBER_MAX}
        step={1}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </InputGroup>
  );
}
export function PageFurnitureFields({
  value,
  onChange,
  projectName,
  documentName,
  documentNumber,
  outputProjectName,
  children,
}: {
  value: PageFurniture;
  onChange(value: PageFurniture): void;
  projectName: string;
  documentName: string;
  documentNumber: string;
  outputProjectName?: string;
  children?: ReactNode;
}) {
  const update = (patch: Partial<PageFurniture>) =>
    onChange({ ...value, ...patch });
  const preview = (slot: PageFurniture["header"]["left"]) =>
    ({
      none: "",
      projectName: projectName || "\u9879\u76ee\u540d\u79f0",
      documentName: documentName || "\u6295\u6807\u6587\u4ef6",
      documentNumber: documentNumber || "\u62db\u6807\u7f16\u53f7",
      text: slot.text || "\u81ea\u5b9a\u4e49\u6587\u5b57",
      pageNumber:
        value.pageNumberFormat === "page"
          ? "\u7b2c " + value.startAt + " \u9875"
          : value.pageNumberFormat === "fraction"
            ? value.startAt + " / XX"
            : "\u7b2c " + value.startAt + " \u9875 / \u5171 XX \u9875",
    })[slot.type];
  return (
    <div className="jadera-output-layout">
      <div className="jadera-output-controls">
        <Card className="jadera-output-card">
          <CardHeader className="jadera-output-card-header">
            <CardTitle>{"\u6210\u679c\u4fe1\u606f"}</CardTitle>
          </CardHeader>
          <CardContent className="jadera-output-card-content">
            {children}
          </CardContent>
        </Card>
        <Card className="jadera-output-card jadera-output-template-card">
          <CardHeader className="jadera-output-card-header">
            <CardTitle>{"\u6392\u7248\u6a21\u677f"}</CardTitle>
          </CardHeader>
          <CardContent className="jadera-output-card-content">
            <Field className="jadera-output-template-row">
              <FieldLabel htmlFor="furniture-source">
                {"\u6a21\u677f\u9009\u62e9"}
              </FieldLabel>
              <NativeSelect
                id="furniture-source"
                aria-label={"\u6a21\u677f\u9009\u62e9"}
                wrapperClassName="jadera-output-template-select"
                value={value.source}
                onChange={(e) =>
                  update({ source: e.target.value as PageFurniture["source"] })
                }
              >
                <option value="custom">
                  {"\u4f7f\u7528\u672c\u7248\u914d\u7f6e"}
                </option>
                <option value="template">
                  {"\u6cbf\u7528\u7f16\u5236\u6a21\u677f"}
                </option>
              </NativeSelect>
            </Field>
          </CardContent>
        </Card>
        <Card className="jadera-output-card">
          <CardHeader className="jadera-output-card-header">
            <div className="jadera-output-card-heading">
              <CardTitle>{"\u9875\u7709\u9875\u811a"}</CardTitle>
              <Button
                type="button"
                size="xl"
                variant="secondary"
                disabled={value.source === "template"}
                onClick={() => onChange(defaultPageFurniture())}
              >
                {"\u6062\u590d\u9ed8\u8ba4"}
              </Button>
            </div>
          </CardHeader>
          <CardContent className="jadera-output-card-content">
            <fieldset
              className="jadera-page-furniture-fields"
              disabled={value.source === "template"}
            >
              <legend className="sr-only">
                {"\u9875\u7709\u9875\u811a\u914d\u7f6e"}
              </legend>
              <div
                className="jadera-page-furniture-row jadera-page-furniture-column-row"
                aria-hidden="true"
              >
                <span />
                <div className="jadera-page-furniture-columns">
                  <span>{"\u5de6\u4fa7"}</span>
                  <span>{"\u4e2d\u95f4"}</span>
                  <span>{"\u53f3\u4fa7"}</span>
                </div>
              </div>
              {(["header", "footer"] as const).map((band) => (
                <div
                  key={band}
                  className="jadera-page-furniture-row jadera-page-furniture-band"
                >
                  <span
                    className="jadera-page-furniture-row-label"
                    id={"furniture-" + band + "-label"}
                  >
                    {band === "header"
                      ? "\u9875\u7709\u5185\u5bb9"
                      : "\u9875\u811a\u5185\u5bb9"}
                  </span>
                  <div
                    className="jadera-page-furniture-slots"
                    role="group"
                    aria-labelledby={"furniture-" + band + "-label"}
                  >
                    {(Object.keys(positions) as (keyof typeof positions)[]).map(
                      (position) => {
                        const id = "furniture-" + band + "-" + position,
                          slot = value[band][position],
                          label =
                            (band === "header"
                              ? "\u9875\u7709"
                              : "\u9875\u811a") + positions[position];
                        return (
                          <Field key={position}>
                            <FieldLabel className="sr-only" htmlFor={id}>
                              {label}
                            </FieldLabel>
                            <NativeSelect
                              id={id}
                              aria-label={label}
                              title={label}
                              value={slot.type}
                              onChange={(e) =>
                                update({
                                  [band]: {
                                    ...value[band],
                                    [position]: {
                                      ...slot,
                                      type: e.target.value as PageSlotType,
                                    },
                                  },
                                })
                              }
                            >
                              {(
                                Object.entries(contentLabels) as [
                                  PageSlotType,
                                  string,
                                ][]
                              ).map(([type, text]) => (
                                <option key={type} value={type}>
                                  {text}
                                </option>
                              ))}
                            </NativeSelect>
                            {slot.type === "text" && (
                              <Input
                                aria-label={
                                  label + "\u81ea\u5b9a\u4e49\u6587\u5b57"
                                }
                                maxLength={120}
                                placeholder={
                                  "\u8f93\u5165\u5355\u884c\u6587\u5b57"
                                }
                                value={slot.text}
                                onChange={(e) =>
                                  update({
                                    [band]: {
                                      ...value[band],
                                      [position]: {
                                        ...slot,
                                        text: e.target.value,
                                      },
                                    },
                                  })
                                }
                              />
                            )}
                          </Field>
                        );
                      },
                    )}
                  </div>
                </div>
              ))}
              <div className="jadera-page-furniture-row">
                <FieldLabel
                  htmlFor="furniture-page-format"
                  className="jadera-page-furniture-row-label"
                >
                  {"\u9875\u7801\u683c\u5f0f"}
                </FieldLabel>
                <div className="jadera-page-furniture-options">
                  <NativeSelect
                    wrapperClassName="jadera-page-format-select"
                    id="furniture-page-format"
                    aria-label={"\u9875\u7801\u683c\u5f0f"}
                    value={value.pageNumberFormat}
                    onChange={(e) =>
                      update({
                        pageNumberFormat: e.target
                          .value as PageFurniture["pageNumberFormat"],
                      })
                    }
                  >
                    <option value="page-total">
                      {"\u7b2c X \u9875 / \u5171 XX \u9875"}
                    </option>
                    <option value="page">{"\u7b2c X \u9875"}</option>
                    <option value="fraction">X / XX</option>
                  </NativeSelect>
                  <PageStartInput
                    value={value.startAt}
                    onChange={(startAt) => update({ startAt })}
                  />
                </div>
              </div>
              <div className="jadera-page-furniture-row">
                <span
                  className="jadera-page-furniture-row-label"
                  id="furniture-options-label"
                >
                  {"\u9875\u9762\u9009\u9879"}
                </span>
                <div
                  className="jadera-page-furniture-checks"
                  role="group"
                  aria-labelledby="furniture-options-label"
                >
                  {(
                    [
                      ["showOnCover", "\u5c01\u9762\u663e\u793a"],
                      ["headerLine", "\u9875\u7709\u7ebf\u6761"],
                      ["footerLine", "\u9875\u811a\u7ebf\u6761"],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key}>
                      <Checkbox
                        checked={value[key]}
                        onCheckedChange={(checked) =>
                          update({ [key]: checked === true })
                        }
                      />
                      {label}
                    </label>
                  ))}
                </div>
              </div>
            </fieldset>
          </CardContent>
        </Card>
      </div>
      <figure
        className="jadera-page-furniture-preview"
        aria-label={"\u9875\u7709\u9875\u811a\u4f4d\u7f6e\u793a\u610f"}
      >
        <figcaption>
          <strong>{"\u9875\u9762\u9884\u89c8"}</strong>
          <span>{"A4 \u00b7 \u6b63\u6587\u9875"}</span>
        </figcaption>
        <div className="jadera-a4-paper">
          <div
            className="jadera-a4-header"
            data-line={value.source === "custom" && value.headerLine}
          >
            {value.source === "custom" ? (
              Object.values(value.header).map((slot, index) => (
                <span key={index} data-content={slot.type}>
                  {preview(slot)}
                </span>
              ))
            ) : (
              <span className="jadera-a4-template-label">
                {"\u6a21\u677f\u9875\u7709"}
              </span>
            )}
          </div>
          <div className="jadera-a4-body" aria-hidden="true">
            <strong>
              {outputProjectName || projectName || "\u9879\u76ee\u540d\u79f0"}
            </strong>
            <span>{documentName || "\u6295\u6807\u6587\u4ef6"}</span>
            <div className="jadera-a4-text-lines">
              {Array.from({ length: 12 }, (_, index) => (
                <i key={index} />
              ))}
            </div>
          </div>
          <div
            className="jadera-a4-footer"
            data-line={value.source === "custom" && value.footerLine}
          >
            {value.source === "custom" ? (
              Object.values(value.footer).map((slot, index) => (
                <span key={index} data-content={slot.type}>
                  {preview(slot)}
                </span>
              ))
            ) : (
              <span className="jadera-a4-template-label">
                {"\u6a21\u677f\u9875\u811a"}
              </span>
            )}
          </div>
        </div>
        <p className="jadera-a4-preview-note">
          {value.source === "template"
            ? "\u9875\u7709\u9875\u811a\u6cbf\u7528\u6392\u7248\u6a21\u677f\u3002"
            : "\u4f4d\u7f6e\u793a\u610f\uff1b\u5b9e\u9645\u9875\u6570\u5728\u5bfc\u51fa\u540e\u8ba1\u7b97\u3002"}
        </p>
      </figure>
    </div>
  );
}
