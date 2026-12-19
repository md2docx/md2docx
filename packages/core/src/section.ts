import {
  Bookmark,
  BorderStyle,
  CheckBox,
  ExternalHyperlink,
  Footer,
  FootnoteReferenceRun,
  Header,
  InternalHyperlink,
  type IParagraphOptions,
  type IPropertiesOptions,
  PageBreak,
  PageNumber,
  Paragraph,
  ShadingType,
  Tab,
  Table,
  TableCell,
  TableOfContents,
  TableRow,
  TabStopPosition,
  TabStopType,
  TextDirection,
  TextRun,
  WidthType,
} from "docx";
import GithubSlugger from "github-slugger";
import type { Blockquote, Root, RootContent } from "mdast";
import type {
  BlockNodeChildrenProcessor,
  Definitions,
  DocxSection,
  FooterAst,
  FootnoteDefinitions,
  HeaderAst,
  HeaderFooterStyleOptions,
  IDefaultMdastToDocxSectionProps,
  IDocxProps,
  InlineChildrenProcessor,
  InlineDocxNodes,
  IPlugin,
  ISectionProps,
  MutableRunOptions,
  TemplateStyleMap,
  TemplateStyleRole,
  TocOptions,
  ToDocxOptions,
} from "./utils";
import {
  DEFAULT_DOCX_PROPS,
  DEFAULT_SECTION_PROPS,
  DOCX_METADATA_MAP,
  getDefinitions,
  getTextContent,
  warnOnce,
} from "./utils";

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
 * @param imageResolver - Function to resolve image URLs to IImageOptions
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

/**
 * Parses flat `key: value` metadata from a YAML frontmatter block into `docxProps`
 * when the target property is not already set.
 */
const applyYamlMetadata = (
  value: string,
  docxProps?: IDocxProps,
  preferFrontmatter = false,
): void => {
  if (!docxProps) return;
  for (const line of value.split(/\r?\n/)) {
    const colonIdx = line.indexOf(":");
    if (colonIdx === -1) continue;

    const key = line.slice(0, colonIdx).trim().toLowerCase();
    const rawValue = line
      .slice(colonIdx + 1)
      .trim()
      .replace(/^(['"])(.*)\1$/, "$2");

    if (!key || !rawValue) continue;
    const prop = DOCX_METADATA_MAP[key];
    if (prop && (preferFrontmatter || docxProps[prop] === undefined)) {
      docxProps[prop] = rawValue;
    }
  }
};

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

const CALLOUT_STYLES: Record<
  string,
  { label: string; color: string; fill: string }
> = {
  NOTE: { label: "Note", color: "2f81f7", fill: "f0f7ff" },
  TIP: { label: "Tip", color: "1a7f37", fill: "f0fdf4" },
  IMPORTANT: { label: "Important", color: "8250df", fill: "f5f3ff" },
  WARNING: { label: "Warning", color: "9a6700", fill: "fffbeb" },
  CAUTION: { label: "Caution", color: "cf222e", fill: "fef2f2" },
};

/**
 * Extracts GitHub-style alert metadata (`[!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]`,
 * `[!CAUTION]`) from a blockquote node and returns a shallow clone with the marker stripped.
 *
 * @param blockquoteNode - MDAST node to inspect.
 * @returns Callout style and cloned blockquote without the `[!TYPE]` prefix, or `null`.
 */
const extractCallout = (
  blockquoteNode: RootContent,
): {
  style: { label: string; color: string; fill: string };
  clonedNode: Blockquote;
} | null => {
  if (blockquoteNode.type !== "blockquote" || !blockquoteNode.children.length) {
    return null;
  }
  const first = blockquoteNode.children[0];
  if (first.type !== "paragraph" || !first.children.length) return null;
  const firstInline = first.children[0];
  if (firstInline.type !== "text") return null;
  const match =
    /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:\s*\r?\n|\s+)?/i.exec(
      firstInline.value,
    );
  if (!match) return null;
  const key = match[1].toUpperCase();
  const style = CALLOUT_STYLES[key];
  if (!style) return null;

  const remainingText = firstInline.value.slice(match[0].length);
  const updatedFirstInline = remainingText
    ? [{ ...firstInline, value: remainingText }, ...first.children.slice(1)]
    : first.children.slice(1);
  const updatedChildren = updatedFirstInline.length
    ? [
        { ...first, children: updatedFirstInline },
        ...blockquoteNode.children.slice(1),
      ]
    : blockquoteNode.children.slice(1);

  return {
    style,
    clonedNode: {
      ...blockquoteNode,
      children: updatedChildren,
    },
  };
};

/**
 * Resolves default spacing, border, and vertical text-offset options for
 * `headerAst` / `footerAst` paragraphs unless explicitly disabled (`false`).
 */
const resolveHeaderFooterParaOptions = (
  kind: "header" | "footer" | false,
  sectionProps?: ISectionProps,
): { paraOptions: IParagraphOptions; textOffset: number } => {
  if (!kind) return { paraOptions: {}, textOffset: 0 };
  const isHeader = kind === "header";
  const styleOpt: HeaderFooterStyleOptions | false | undefined = isHeader
    ? sectionProps?.headerStyle
    : sectionProps?.footerStyle;
  if (styleOpt === false) return { paraOptions: {}, textOffset: 0 };

  const spacingTwips =
    styleOpt?.spacing === false
      ? 0
      : (styleOpt?.spacing ?? (isHeader ? 160 : 120));
  const rawBorderColor =
    styleOpt?.borderColor === false
      ? undefined
      : (styleOpt?.borderColor ?? "E2E8F0").replace(/^#/, "");
  const borderSize = styleOpt?.borderSize ?? 4;
  const textOffset =
    styleOpt?.textOffset === false ? 0 : (styleOpt?.textOffset ?? 8);

  const paraOptions: IParagraphOptions = {
    ...(spacingTwips > 0
      ? {
          spacing: isHeader
            ? { after: spacingTwips }
            : { before: spacingTwips },
        }
      : {}),
    ...(rawBorderColor
      ? {
          border: isHeader
            ? {
                bottom: {
                  style: BorderStyle.SINGLE,
                  size: borderSize,
                  color: rawBorderColor,
                  space: 6,
                },
              }
            : {
                top: {
                  style: BorderStyle.SINGLE,
                  size: borderSize,
                  color: rawBorderColor,
                  space: 6,
                },
              },
        }
      : {}),
  };

  return { paraOptions, textOffset };
};

/**
 * Creates a block-level MDAST children processor for a section.
 */
/** Builds native Word `TableOfContents` nodes (with optional heading). */
const buildTocNodes = (
  toc: true | TocOptions,
  tocIsRtl = false,
): (Paragraph | TableOfContents)[] => {
  const tocOpts = toc === true ? {} : toc;
  const tocTitle = tocOpts.title;
  const tocDepth = tocOpts.depth ?? 3;
  const tocHyperlink = tocOpts.hyperlink ?? true;
  return [
    ...(tocTitle
      ? [
          new Paragraph({
            style: "TOCHeading",
            heading: "Heading1",
            ...(tocIsRtl ? { bidirectional: true } : {}),
            children: [new TextRun(tocTitle)],
          }),
        ]
      : []),
    new TableOfContents(tocTitle ?? "Table of Contents", {
      headingStyleRange: `1-${tocDepth}`,
      hyperlink: tocHyperlink,
    }),
  ];
};

// @promptshield-ignore next 4
/** Parses `<!-- toc -->` or `<!-- toc: {...} -->` HTML comment directives. */
const parseTocDirective = (rawHtml: string): true | TocOptions | null => {
  const match = /^<!--\s*toc(?:\s*:\s*(\{[\s\S]*\}))?\s*-->$/i.exec(
    rawHtml.trim(),
  );
  if (!match) return null;
  if (!match[1]) return true;
  try {
    return JSON.parse(match[1]) as TocOptions;
  } catch {
    return true;
  }
};

/** Creates the block-level MDAST-to-DOCX node processor for a section. */
const createBlockProcessor = (
  definitions: Definitions,
  footnoteDefinitions: FootnoteDefinitions,
  plugins: IPlugin[],
  trimInnerSpaces: boolean,
  useTitle: boolean,
  docxProps?: IDocxProps,
  slugger = new GithubSlugger(),
  headingSlugs = new Set<string>(),
  headerFooterKind: "header" | "footer" | false = false,
  sectionProps?: ISectionProps,
  preferFrontmatter = false,
): BlockNodeChildrenProcessor => {
  const inheritStyles = Boolean(sectionProps?.inheritStyles);
  const styleMap = sectionProps?.styleMap;
  const processInlineNodeChildren = createInlineProcessor(
    definitions,
    footnoteDefinitions,
    plugins,
    trimInnerSpaces,
    Boolean(headerFooterKind),
    headingSlugs,
    inheritStyles,
    styleMap,
  );
  const isRtl = Boolean(sectionProps?.rtl || sectionProps?.direction === "rtl");
  const thematicBreakMode = sectionProps?.thematicBreak ?? "hr";
  const { paraOptions: hfParaOptions, textOffset: hfTextOffset } =
    resolveHeaderFooterParaOptions(headerFooterKind, sectionProps);

  const processBlockNodeChildren: BlockNodeChildrenProcessor = (
    parent,
    paraProps,
  ) =>
    parent.children?.flatMap((node) => {
      const newParaProps = { ...paraProps };
      const docxNodes = plugins.flatMap(
        (plugin) =>
          plugin.block?.(
            node,
            newParaProps,
            processBlockNodeChildren,
            processInlineNodeChildren,
          ) ?? [],
      );
      Object.assign(newParaProps, node.data);
      switch (node.type) {
        case "paragraph": {
          const preStyles: IParagraphOptions = newParaProps.pre
            ? { alignment: "left" }
            : {};
          const checkbox =
            typeof newParaProps.checked === "boolean"
              ? [
                  new CheckBox({
                    checked: newParaProps.checked,
                    checkedState: { value: "2611" },
                    uncheckedState: { value: "2610" },
                  }),
                  new TextRun(" "),
                ]
              : [];
          const tabCount = headerFooterKind
            ? (getTextContent(node).match(/\t/g)?.length ?? 0)
            : 0;
          const autoTabStops =
            tabCount > 0 && !newParaProps.tabStops
              ? {
                  tabStops:
                    tabCount >= 2
                      ? [
                          {
                            type: TabStopType.CENTER,
                            position: Math.round(TabStopPosition.MAX / 2),
                          },
                          {
                            type: TabStopType.RIGHT,
                            position: TabStopPosition.MAX,
                          },
                        ]
                      : [
                          {
                            type: TabStopType.RIGHT,
                            position: TabStopPosition.MAX,
                          },
                        ],
                }
              : {};
          const hasInlineImage =
            Boolean(headerFooterKind) &&
            hfTextOffset > 0 &&
            Array.isArray(node.children) &&
            node.children.some((c) => {
              const t =
                (c as { type?: string; _type?: string })._type ?? c.type;
              return t === "image" || t === "svg" || t === "imageReference";
            });
          const inlineRunProps = hasInlineImage
            ? { position: hfTextOffset, ...newParaProps }
            : newParaProps;
          const templateParaStyle = !preStyles.style
            ? newParaProps.bullet
              ? styleMap?.listParagraph
              : !headerFooterKind
                ? styleMap?.normal
                : undefined
            : undefined;
          return [
            ...docxNodes,
            new Paragraph({
              ...(templateParaStyle ? { style: templateParaStyle } : {}),
              ...preStyles,
              ...hfParaOptions,
              ...autoTabStops,
              ...newParaProps,
              ...(isRtl && newParaProps.bidirectional === undefined
                ? { bidirectional: true }
                : {}),
              children: [
                ...checkbox,
                // @ts-expect-error -- passing all data
                ...processInlineNodeChildren(node, inlineRunProps),
              ],
            }),
          ];
        }
        case "heading": {
          const bookmarkId = slugger.slug(getTextContent(node)) || "section";
          headingSlugs.add(bookmarkId);
          const headingRole: TemplateStyleRole =
            useTitle && node.depth === 1
              ? "title"
              : (`h${useTitle ? node.depth - 1 : node.depth}` as TemplateStyleRole);
          const templateHeadingStyle = styleMap?.[headingRole];
          return [
            new Paragraph({
              ...(templateHeadingStyle ? { style: templateHeadingStyle } : {}),
              ...newParaProps,
              ...docxNodes,
              keepNext: newParaProps.keepNext ?? true,
              ...(isRtl && newParaProps.bidirectional === undefined
                ? { bidirectional: true }
                : {}),
              // @ts-expect-error - TypeScript does not infer depth to always be between 1 and 6, but it is ensured by MDAST specs
              heading: useTitle
                ? node.depth === 1
                  ? "Title"
                  : `Heading${node.depth - 1}`
                : `Heading${node.depth}`,
              children: [
                new Bookmark({
                  id: bookmarkId,
                  // @ts-expect-error -- passing all data
                  children: processInlineNodeChildren(node, newParaProps),
                }),
              ],
            }),
          ];
        }
        case "code": {
          const codeBlockStyle = styleMap?.codeBlock ?? "blockCode";
          const codeInlineStyle = styleMap?.code ?? "code";
          return [
            ...docxNodes,
            new Paragraph({
              ...(inheritStyles && styleMap?.codeBlock
                ? {}
                : {
                    border: {
                      bottom: { style: BorderStyle.SINGLE, space: 5, size: 1 },
                      left: { style: BorderStyle.SINGLE, space: 10, size: 1 },
                      right: { style: BorderStyle.SINGLE, space: 5, size: 1 },
                      top: { style: BorderStyle.SINGLE, space: 6, size: 1 },
                    },
                    alignment: "left",
                  }),
              ...newParaProps,
              style: codeBlockStyle,
              keepLines: true,
              children: node.value.split("\n").map(
                (line, i) =>
                  // @ts-expect-error -- ok to pass extra data
                  new TextRun({
                    ...newParaProps,
                    text: line,
                    break: i === 0 ? 0 : 1,
                    style: codeInlineStyle,
                    ...(inheritStyles ? {} : { font: { name: "Consolas" } }),
                  }),
              ),
            }),
          ];
        }
        case "list":
          newParaProps.bullet = {
            level: (newParaProps.bullet?.level ?? -1) + 1,
          };
          if (node.ordered) {
            warnOnce(
              "ordered-list-numbering",
              "Please add numbering plugin to support ordered lists. For now, we use only bullets for both the ordered and the unordered list.",
            );
          }
          return [
            ...docxNodes,
            ...processBlockNodeChildren(node, newParaProps),
          ];
        case "blockquote": {
          const callout = extractCallout(node);
          if (callout) {
            const { style, clonedNode } = callout;
            const prevLeft =
              typeof newParaProps.indent?.left === "number"
                ? newParaProps.indent.left
                : 0;
            newParaProps.indent = { left: prevLeft + 480 };
            newParaProps.shading = {
              type: ShadingType.CLEAR,
              fill: style.fill,
            };
            newParaProps.border = {
              ...newParaProps.border,
              left: {
                style: BorderStyle.SINGLE,
                size: 24,
                space: 12,
                color: style.color,
              },
            };
            const titleParagraph = new Paragraph({
              ...newParaProps,
              spacing: { before: 120, after: 60 },
              children: [
                new TextRun({
                  text: style.label,
                  bold: true,
                  color: style.color,
                }),
              ],
            });
            return [
              ...docxNodes,
              titleParagraph,
              ...processBlockNodeChildren(clonedNode, newParaProps),
            ];
          }
          const bqStyle = sectionProps?.blockquoteStyle;
          const bqBorderColor = (bqStyle?.borderColor ?? "3B82F6").replace(
            /^#/,
            "",
          );
          const bqBorderSize = bqStyle?.borderSize ?? 24;
          const bqFill =
            bqStyle?.fill === false
              ? undefined
              : (bqStyle?.fill ?? "F8FAFC").replace(/^#/, "");
          const innerChildren = processBlockNodeChildren(node, {
            ...newParaProps,
            spacing: { before: 40, after: 40 },
          });
          return [
            ...docxNodes,
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              borders: {
                top: { style: BorderStyle.NONE, size: 0, color: "auto" },
                right: { style: BorderStyle.NONE, size: 0, color: "auto" },
                bottom: { style: BorderStyle.NONE, size: 0, color: "auto" },
                left: { style: BorderStyle.NONE, size: 0, color: "auto" },
                insideHorizontal: {
                  style: BorderStyle.NONE,
                  size: 0,
                  color: "auto",
                },
                insideVertical: {
                  style: BorderStyle.NONE,
                  size: 0,
                  color: "auto",
                },
              },
              rows: [
                new TableRow({
                  children: [
                    new TableCell({
                      width: { size: 100, type: WidthType.PERCENTAGE },
                      ...(bqFill
                        ? {
                            shading: {
                              type: ShadingType.CLEAR,
                              fill: bqFill,
                            },
                          }
                        : {}),
                      margins: { top: 80, bottom: 80, left: 180, right: 120 },
                      borders: {
                        top: {
                          style: BorderStyle.NONE,
                          size: 0,
                          color: "auto",
                        },
                        right: {
                          style: BorderStyle.NONE,
                          size: 0,
                          color: "auto",
                        },
                        bottom: {
                          style: BorderStyle.NONE,
                          size: 0,
                          color: "auto",
                        },
                        left: {
                          style: BorderStyle.SINGLE,
                          size: bqBorderSize,
                          color: bqBorderColor,
                        },
                      },
                      children:
                        innerChildren.length > 0
                          ? innerChildren[innerChildren.length - 1] instanceof
                            Table
                            ? [
                                ...innerChildren,
                                new Paragraph({
                                  spacing: { before: 0, after: 0, line: 20 },
                                }),
                              ]
                            : innerChildren
                          : [new Paragraph({})],
                    }),
                  ],
                }),
              ],
            }),
          ];
        }
        case "listItem": {
          newParaProps.checked = node.checked;
          const hasNestedList = node.children.some((c) => c.type === "list");
          if (hasNestedList) {
            const childResults: (Paragraph | Table)[] = [];
            for (const child of node.children) {
              const childProps = {
                ...newParaProps,
                ...(child.type !== "list" && newParaProps.keepNext === undefined
                  ? { keepNext: true }
                  : {}),
              };
              childResults.push(
                ...processBlockNodeChildren(
                  {
                    type: "fragment",
                    children: [child],
                  } as unknown as Parameters<
                    typeof processBlockNodeChildren
                  >[0],
                  childProps,
                ),
              );
            }
            return [...docxNodes, ...childResults];
          }
          return [
            ...docxNodes,
            ...processBlockNodeChildren(node, newParaProps),
          ];
        }
        case "thematicBreak":
          if (thematicBreakMode === "pageBreak") {
            return [
              ...docxNodes,
              new Paragraph({
                ...(node.data as IParagraphOptions),
                children: [new PageBreak()],
              }),
            ];
          }
          return [
            ...docxNodes,
            new Paragraph({
              ...node.data,
              border: {
                top: { style: BorderStyle.SINGLE, size: 8, color: "334155" },
              },
            }),
          ];
        case "definition":
        case "footnoteDefinition":
          return docxNodes;
        case "table":
          warnOnce("table", "Please add table plugin to support tables.");
          return docxNodes;
        case "fragment":
          return [
            ...docxNodes,
            ...processBlockNodeChildren(node, newParaProps),
          ];
        case "":
          return docxNodes;
        case "html":
          if (docxNodes.length === 0 && typeof node.value === "string") {
            const trimmedHtml = node.value.trim();
            if (/^<!--\s*page-?break\s*-->$/i.test(trimmedHtml)) {
              return [new Paragraph({ children: [new PageBreak()] })];
            }
            const tocDirective = parseTocDirective(trimmedHtml);
            if (tocDirective) {
              return buildTocNodes(tocDirective, isRtl) as (
                | Paragraph
                | Table
              )[];
            }
          }
          if (docxNodes.length > 0) return docxNodes;
          warnOnce("block:html", "May be an unsupported node type: html", node);
          return docxNodes;
        case "yaml":
          if (typeof (node as { value?: unknown }).value === "string") {
            applyYamlMetadata(
              (node as { value: string }).value,
              docxProps,
              preferFrontmatter,
            );
          }
          return docxNodes;
        default:
          warnOnce(
            `block:${node.type}`,
            `May be an unsupported node type: ${node.type}`,
            node,
          );
          return docxNodes;
      }
    });

  return processBlockNodeChildren;
};

interface CompileHeaderFooterOptions<T extends Header | Footer> {
  astInput: HeaderAst | FooterAst | undefined;
  Constructor: new (options: { children: (Paragraph | Table)[] }) => T;
  definitions: Definitions;
  sectionProps?: ISectionProps;
  docxProps?: IDocxProps;
  plugins?: IPlugin[];
}

/**
 * Compiles `headerAst` / `footerAst` into `docx` `Header` / `Footer` slots.
 * Returns an empty `default` header/footer when `astInput === false` to unlink inheritance.
 */
const compileHeaderFooter = async <T extends Header | Footer>({
  astInput,
  Constructor,
  definitions,
  sectionProps,
  docxProps,
  plugins = [],
}: CompileHeaderFooterOptions<T>): Promise<
  { default?: T; first?: T; even?: T } | undefined
> => {
  if (astInput === false) {
    return { default: new Constructor({ children: [] }) };
  }
  if (!astInput) return undefined;

  const astMap = "type" in astInput ? { default: astInput as Root } : astInput;
  const result: { default?: T; first?: T; even?: T } = {};

  for (const key of ["default", "first", "even"] as const) {
    const ast = astMap[key];
    if (ast) {
      (ast as { data?: Record<string, unknown> }).data = {
        ...(ast as { data?: Record<string, unknown> }).data,
        isHeaderFooter: true,
      };
      for (const plugin of plugins) {
        await plugin?.preprocess?.(
          ast,
          definitions,
          docxProps ?? DEFAULT_DOCX_PROPS,
        );
      }
      const subSection = await compileSectionContent(ast.children, {
        definitions,
        sectionProps: {
          ...sectionProps,
          headerAst: undefined,
          footerAst: undefined,
        },
        docxProps,
        plugins,
        headerFooterKind: Constructor === Header ? "header" : "footer",
      });
      result[key] = new Constructor({
        children: subSection.children as (Paragraph | Table)[],
      });
    }
  }
  return result;
};

interface CompileSectionContentOptions {
  definitions: Definitions;
  footnoteDefinitions?: FootnoteDefinitions;
  sectionProps?: ISectionProps;
  docxProps?: IDocxProps;
  plugins?: IPlugin[];
  slugger?: GithubSlugger;
  headingSlugs?: Set<string>;
  headerFooterKind?: "header" | "footer" | false;
  preferFrontmatter?: boolean;
}

/**
 * Compiles a flat list of MDAST block nodes (within a single section) into a DOCX section.
 *
 * @param children - Block-level MDAST children belonging to this section
 * @param options - Compilation context (`definitions`, `footnoteDefinitions`, `sectionProps`, `docxProps`, `plugins`)
 * @returns A compiled DOCX section object
 */
/**
 * Inserts a zero-height spacer paragraph between consecutive `Table` nodes so
 * Microsoft Word does not merge adjacent tables (e.g. a data table followed
 * by a `@m2d/code` 1x1 code-block table) into a single table.
 */
const separateAdjacentTables = (
  nodes: (Paragraph | Table | TableOfContents)[],
): (Paragraph | Table | TableOfContents)[] => {
  const separated: (Paragraph | Table | TableOfContents)[] = [];
  for (const node of nodes) {
    const prev = separated[separated.length - 1];
    if (prev instanceof Table && node instanceof Table) {
      separated.push(new Paragraph({ spacing: { before: 0, after: 0 } }));
    }
    separated.push(node);
  }
  return separated;
};

/** Compiles a single section's MDAST children, headers, footers, and page properties into a DOCX section. */
const compileSectionContent = async (
  children: RootContent[],
  {
    definitions,
    footnoteDefinitions = {},
    sectionProps: rawSectionProps,
    docxProps,
    plugins = [],
    slugger,
    headingSlugs,
    headerFooterKind = false,
    preferFrontmatter = false,
  }: CompileSectionContentOptions,
): Promise<DocxSection> => {
  const {
    useTitle,
    trimInnerSpaces,
    headerAst,
    footerAst,
    thematicBreak: _thematicBreak,
    direction,
    rtl,
    columns,
    ...sectionProps
  } = {
    ...DEFAULT_SECTION_PROPS,
    ...rawSectionProps,
  } as IDefaultMdastToDocxSectionProps;

  const isRtl = Boolean(rtl || direction === "rtl");
  const processBlockNodeChildren = createBlockProcessor(
    definitions,
    footnoteDefinitions,
    plugins,
    trimInnerSpaces,
    useTitle,
    docxProps,
    slugger,
    headingSlugs,
    headerFooterKind,
    rawSectionProps,
    preferFrontmatter,
  );

  const commonHeaderFooterOptions = {
    definitions,
    sectionProps: rawSectionProps,
    docxProps,
    plugins,
  };
  const [generatedHeaders, generatedFooters] = await Promise.all([
    compileHeaderFooter({
      astInput: headerAst,
      Constructor: Header,
      ...commonHeaderFooterOptions,
    }),
    compileHeaderFooter({
      astInput: footerAst,
      Constructor: Footer,
      ...commonHeaderFooterOptions,
    }),
  ]);

  const headers = { ...sectionProps.headers, ...generatedHeaders };
  const footers = { ...sectionProps.footers, ...generatedFooters };
  const properties =
    direction === "vertical" || (columns !== undefined && columns > 0)
      ? {
          ...sectionProps.properties,
          ...(columns !== undefined &&
          columns > 0 &&
          !sectionProps.properties?.column
            ? { column: { count: columns } }
            : {}),
          ...(direction === "vertical"
            ? {
                page: {
                  ...sectionProps.properties?.page,
                  textDirection:
                    sectionProps.properties?.page?.textDirection ??
                    TextDirection.TOP_TO_BOTTOM_RIGHT_TO_LEFT,
                },
              }
            : {}),
        }
      : sectionProps.properties;

  const initialParaProps = {
    ...(isRtl ? { bidirectional: true, rightToLeft: true } : {}),
    ...rawSectionProps?.footnoteProps,
  };

  return {
    ...sectionProps,
    ...(properties ? { properties } : {}),
    ...(Object.keys(headers).length ? { headers } : {}),
    ...(Object.keys(footers).length ? { footers } : {}),
    children: separateAdjacentTables(
      processBlockNodeChildren({ type: "root", children }, initialParaProps),
    ),
  };
};

/**
 * Converts a single MDAST `Root` tree (which may contain `type: "section"` container nodes,
 * including nodes wrapped by plugins during `preprocess`) into `IPropertiesOptions`
 * ready to be passed directly to `new Document(...)`.
 *
 * @param root - The root MDAST tree
 * @param options - Conversion options (`plugins`, `docxProps`, `sectionProps`, `autoLayout`)
 * @param footnotes - Optional shared footnotes registry for collision-free merging across calls
 * @returns Document properties object (`{ ...docProps, footnotes, sections }`)
 */
export const toSections = async (
  root: Root,
  options: ToDocxOptions = {},
  footnotes: Record<number, { children: Paragraph[] }> = {},
): Promise<IPropertiesOptions> => {
  const {
    plugins = [],
    docxProps = {},
    sectionProps = DEFAULT_SECTION_PROPS,
    autoLayout,
    toc,
    preferFrontmatter = false,
    onWarn,
  } = options;
  const docDefaultSectionProps = (
    root.data as { defaultSectionProps?: ISectionProps } | undefined
  )?.defaultSectionProps;
  const effectiveSectionProps: ISectionProps = preferFrontmatter
    ? { ...sectionProps, ...docDefaultSectionProps }
    : { ...docDefaultSectionProps, ...sectionProps };
  const activePlugins = plugins.filter((p): p is IPlugin => Boolean(p));
  const finalDocxProps: IDocxProps = {
    ...DEFAULT_DOCX_PROPS,
    ...docxProps,
  };
  const { definitions, footnoteDefinitions } = getDefinitions(root.children);
  warnOnce.reset();
  if (onWarn) {
    warnOnce.setHandler(onWarn);
  }

  try {
    for (const plugin of activePlugins) {
      await plugin?.preprocess?.(root, definitions, finalDocxProps, autoLayout);
    }

    const baseCompileOptions = {
      definitions,
      docxProps: finalDocxProps,
      plugins: activePlugins,
      slugger: new GithubSlugger(),
      headingSlugs: new Set<string>(),
    };
    const sectionCompileOptions: CompileSectionContentOptions = {
      ...baseCompileOptions,
      footnoteDefinitions,
      sectionProps: effectiveSectionProps,
      preferFrontmatter,
    };

    const footnoteOffset = Object.keys(footnotes).length;
    await Promise.all(
      Object.values(footnoteDefinitions).map(async (footnote, index) => {
        const footnoteId = footnoteOffset + index + 1;
        footnote.id = footnoteId;
        footnotes[footnoteId] = (await compileSectionContent(
          footnote.children as RootContent[],
          {
            ...baseCompileOptions,
            sectionProps: { footnoteProps: sectionProps.footnoteProps },
          },
        )) as { children: Paragraph[] };
      }),
    );

    const sectionPromises: Promise<DocxSection>[] = [];
    let looseNodes: RootContent[] = [];

    /** Splits nodes on thematic breaks when `thematicBreak: "sectionBreak"` and queues section compilations. */
    const pushNodesWithSectionBreaks = (
      nodes: RootContent[],
      secOpts: CompileSectionContentOptions,
    ) => {
      if (secOpts.sectionProps?.thematicBreak !== "sectionBreak") {
        sectionPromises.push(compileSectionContent(nodes, secOpts));
        return;
      }
      let chunk: RootContent[] = [];
      for (const n of nodes) {
        if (n.type === "thematicBreak") {
          sectionPromises.push(compileSectionContent(chunk, secOpts));
          chunk = [];
        } else {
          chunk.push(n);
        }
      }
      sectionPromises.push(compileSectionContent(chunk, secOpts));
    };

    /** Flushes accumulated top-level non-section nodes into section compilation. */
    const flushLoose = () => {
      if (looseNodes.length === 0) return;
      pushNodesWithSectionBreaks(looseNodes, sectionCompileOptions);
      looseNodes = [];
    };

    for (const child of root.children) {
      if (child.type === "section") {
        flushLoose();
        pushNodesWithSectionBreaks(child.children ?? [], {
          ...sectionCompileOptions,
          sectionProps: {
            ...effectiveSectionProps,
            ...(child.data as ISectionProps),
          },
        });
      } else {
        looseNodes.push(child);
      }
    }

    flushLoose();

    if (sectionPromises.length === 0) {
      sectionPromises.push(compileSectionContent([], sectionCompileOptions));
    }

    const sections = await Promise.all(sectionPromises);

    if (toc) {
      const firstSection = sections[0];
      const hasContent = firstSection.children.length > 0;
      const isRtlFirst = Boolean(
        sectionProps.rtl || sectionProps.direction === "rtl",
      );
      firstSection.children.unshift(
        ...buildTocNodes(toc, isRtlFirst),
        ...(hasContent ? [new Paragraph({ children: [new PageBreak()] })] : []),
      );
    }

    for (const plugin of activePlugins) {
      await plugin?.postprocess?.(sections);
    }

    return {
      ...finalDocxProps,
      footnotes,
      sections: sections as unknown as IPropertiesOptions["sections"],
    };
  } finally {
    if (onWarn) {
      warnOnce.setHandler();
    }
  }
};
