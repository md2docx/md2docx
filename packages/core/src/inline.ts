import {
  CheckBox,
  ExternalHyperlink,
  FootnoteReferenceRun,
  InternalHyperlink,
  PageNumber,
  Tab,
  TextRun,
} from "docx";
import type {
  Definitions,
  FootnoteDefinitions,
  InlineChildrenProcessor,
  InlineDocxNodes,
  IPlugin,
  MutableRunOptions,
  TemplateStyleMap,
} from "./types";
import { warnOnce } from "./utils";

/**
 * Splits plain inline text into styled DOCX `TextRun` instances, supporting
 * `==highlight==`, `~subscript~`, and `^superscript^` markdown extensions.
 *
 * @param value - Raw text node content.
 * @param runProps - Inherited run formatting options.
 * @param normalizeText - Text whitespace normalizer.
 * @returns Array of formatted DOCX `TextRun` nodes.
 */
const parseFormattedTextRuns = (
  value: string,
  runProps: MutableRunOptions,
  normalizeText: (text: string) => string,
): TextRun[] => {
  const parts = value.split(/(==[^=\n]+==|~[^~\s\n]+~|\^[^^\s\n]+\^)/g);
  const out: TextRun[] = [];
  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith("==") && part.endsWith("==") && part.length > 4) {
      out.push(
        new TextRun({
          text: normalizeText(part.slice(2, -2)),
          ...runProps,
          highlight: "yellow",
        }),
      );
    } else if (part.startsWith("~") && part.endsWith("~") && part.length > 2) {
      out.push(
        new TextRun({
          text: normalizeText(part.slice(1, -1)),
          ...runProps,
          subScript: true,
        }),
      );
    } else if (part.startsWith("^") && part.endsWith("^") && part.length > 2) {
      out.push(
        new TextRun({
          text: normalizeText(part.slice(1, -1)),
          ...runProps,
          superScript: true,
        }),
      );
    } else {
      out.push(
        new TextRun({
          text: normalizeText(part),
          ...runProps,
        }),
      );
    }
  }
  return out;
};

/**
 * Splits header/footer text on `%page%`, `%pages%`, and `\t`, converting
 * placeholders and tabs into Word `PageNumber` / `Tab` `TextRun`s.
 */
const renderHeaderFooterText = (
  value: string,
  newRunProps: MutableRunOptions,
  normalizeText: (text: string) => string,
): TextRun[] => {
  const parts = value.split(/(%page%|%pages%|\t)/g);
  const runs: TextRun[] = [];
  for (const part of parts) {
    if (!part) continue;
    if (part === "%page%") {
      runs.push(
        new TextRun({ children: [PageNumber.CURRENT], ...newRunProps }),
      );
    } else if (part === "%pages%") {
      runs.push(
        new TextRun({ children: [PageNumber.TOTAL_PAGES], ...newRunProps }),
      );
    } else if (part === "\t") {
      runs.push(new TextRun({ children: [new Tab()], ...newRunProps }));
    } else {
      runs.push(...parseFormattedTextRuns(part, newRunProps, normalizeText));
    }
  }
  return runs;
};

/**
 * Creates an inline content processor that converts MDAST inline elements to DOCX-compatible runs.
 * @param definitions - Map of definitions
 * @param footnoteDefinitions - Map of footnote definitions
 * @param plugins - Active conversion plugins
 * @param trimInnerSpaces - Collapse multiple spaces into one
 * @param isHeaderFooter - Enables `%page%`, `%pages%`, and `\t` expansion
 * @param headingSlugs - Set of heading bookmark slugs for internal `#top` resolution
 * @param inheritStyles - Omit inline font overrides when inheriting template styles
 * @param styleMap - Optional template style ID overrides
 * @returns Function that processes inline node children recursively
 */
export const createInlineProcessor = (
  definitions: Definitions,
  footnoteDefinitions: FootnoteDefinitions,
  plugins: IPlugin[],
  trimInnerSpaces: boolean,
  isHeaderFooter = false,
  headingSlugs?: Set<string>,
  inheritStyles = false,
  styleMap?: TemplateStyleMap,
) => {
  const normalizeText = (text: string) =>
    trimInnerSpaces ? text.replace(/ +/g, " ") : text;

  /** inline node children processor */
  const processInlineNodeChildren: InlineChildrenProcessor = (
    node,
    runProps = {},
  ) =>
    (
      node.children?.map((node) => {
        const docxNodes: InlineDocxNodes[] = plugins.flatMap(
          (plugin) =>
            plugin.inline?.(
              node,
              runProps,
              definitions,
              footnoteDefinitions,
              processInlineNodeChildren,
            ) ?? [],
        );

        const newRunProps = Object.assign({}, runProps, node.data);
        // @ts-expect-error - node might not have url or identifier, but we are already handling those cases.
        const url = node.url ?? definitions[node.identifier?.toUpperCase()];

        switch (node.type) {
          case "text":
            return [
              ...docxNodes,
              ...(newRunProps.pre
                ? node.value.split("\n").map(
                    (text) =>
                      new TextRun({
                        text: normalizeText(text),
                        ...newRunProps,
                        break: 1,
                      }),
                  )
                : isHeaderFooter && /%page%|%pages%|\t/.test(node.value)
                  ? renderHeaderFooterText(
                      node.value,
                      newRunProps,
                      normalizeText,
                    )
                  : parseFormattedTextRuns(
                      node.value,
                      newRunProps,
                      normalizeText,
                    )),
            ];
          case "checkbox":
            // skipcq: JS-0066
            return [...docxNodes, new CheckBox({ checked: !!node.checked })];
          case "break":
            return [...docxNodes, new TextRun({ break: 1 })];
          case "inlineCode":
            return [
              ...docxNodes,
              new TextRun({
                text: normalizeText(node.value),
                ...newRunProps,
                style: styleMap?.code ?? "code",
                ...(inheritStyles ? {} : { font: { name: "Consolas" } }),
              }),
            ];
          case "emphasis":
            newRunProps.italics = true;
            return [
              ...docxNodes,
              ...processInlineNodeChildren(node, newRunProps),
            ];
          case "strong":
            newRunProps.bold = true;
            return [
              ...docxNodes,
              ...processInlineNodeChildren(node, newRunProps),
            ];
          case "delete":
            newRunProps.strike = true;
            return [
              ...docxNodes,
              ...processInlineNodeChildren(node, newRunProps),
            ];
          case "link":
          case "linkReference": {
            if (!url) {
              return [
                ...docxNodes,
                ...processInlineNodeChildren(node, newRunProps),
              ];
            }
            newRunProps.underline = {};
            const anchor = url.startsWith("#")
              ? (() => {
                  const fragment = url.slice(1);
                  return fragment === "" ||
                    (fragment.toLowerCase() === "top" &&
                      !headingSlugs?.has("top"))
                    ? "_top"
                    : fragment;
                })()
              : "";
            return [
              ...docxNodes,
              url.startsWith("#")
                ? new InternalHyperlink({
                    anchor,
                    children: processInlineNodeChildren(node, newRunProps),
                  })
                : new ExternalHyperlink({
                    link: url,
                    children: processInlineNodeChildren(node, newRunProps),
                  }),
            ];
          }
          case "footnoteReference":
            return [
              ...docxNodes,
              new FootnoteReferenceRun(
                footnoteDefinitions[node.identifier?.toUpperCase()]?.id ?? 0,
              ),
            ];
          case "fragment":
            return [
              ...docxNodes,
              ...processInlineNodeChildren(node, newRunProps),
            ];
          // Already handled by a plugin
          case "":
            return [...docxNodes];
          default:
            warnOnce(
              `inline:${node.type}`,
              `Unsupported inline node type: ${node.type}`,
            );
            return [...docxNodes];
        }
      }) ?? []
    ).flat();

  return processInlineNodeChildren;
};
