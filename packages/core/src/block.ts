import {
  AlignmentType,
  Bookmark,
  BorderStyle,
  CheckBox,
  type IParagraphOptions,
  PageBreak,
  Paragraph,
  type ParagraphChild,
  ShadingType,
  Table,
  TableCell,
  TableOfContents,
  TableRow,
  TabStopType,
  TextRun,
  WidthType,
} from "docx";
import GithubSlugger from "github-slugger";
import type {
  Blockquote,
  Paragraph as MdastParagraph,
  PhrasingContent,
  RootContent,
} from "mdast";
import { resolveHeaderFooterParaOptions } from "./header-footer";
import { createInlineProcessor } from "./inline";
import type {
  BlockNodeChildrenProcessor,
  Definitions,
  FootnoteDefinitions,
  IDocxProps,
  IPlugin,
  ISectionProps,
  TemplateStyleRole,
  TocOptions,
} from "./types";
import {
  DEFAULT_HR_BORDER,
  DOCX_METADATA_MAP,
  getSectionPrintableWidth,
  getTextContent,
  resolveThematicBreakConfig,
  warnOnce,
} from "./utils";

/**
 * Parses flat `key: value` metadata from a YAML frontmatter block into `docxProps`
 * when the target property is not already set (or `preferFrontmatter` is `true`).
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

/** Builds native Word `TableOfContents` nodes (with optional heading). */
export const buildTocNodes = (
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
export const createBlockProcessor = (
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
  const thematicBreak = resolveThematicBreakConfig(sectionProps?.thematicBreak);
  const { paraOptions: hfParaOptions, textOffset: hfTextOffset } =
    resolveHeaderFooterParaOptions(headerFooterKind, sectionProps);
  const rawDocRunSize = docxProps?.styles?.default?.document?.run?.size;
  const hfBaseSize =
    typeof rawDocRunSize === "number" && Number.isFinite(rawDocRunSize)
      ? rawDocRunSize
      : 24;
  const hfDefaultFontSize = headerFooterKind
    ? Math.round(hfBaseSize * 0.6)
    : undefined;

  const processBlockNodeChildren: BlockNodeChildrenProcessor = (
    parent,
    paraProps,
  ) =>
    parent.children?.flatMap((node) => {
      const newParaProps = {
        ...paraProps,
        ...(headerFooterKind ? { headerFooterKind } : {}),
      };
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
          const hfPrintableWidth =
            tabCount > 0 ? getSectionPrintableWidth(sectionProps) : 0;
          const autoTabStops =
            tabCount > 0 && !newParaProps.tabStops
              ? {
                  tabStops:
                    tabCount >= 2
                      ? [
                          {
                            type: TabStopType.CENTER,
                            position: Math.round(hfPrintableWidth / 2),
                          },
                          {
                            type: TabStopType.RIGHT,
                            position: hfPrintableWidth,
                          },
                        ]
                      : [
                          {
                            type: TabStopType.RIGHT,
                            position: hfPrintableWidth,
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
          const inlineRunProps = {
            ...(hfDefaultFontSize ? { size: hfDefaultFontSize } : {}),
            ...(hasInlineImage ? { position: hfTextOffset } : {}),
            ...newParaProps,
          };
          const templateParaStyle = !preStyles.style
            ? newParaProps.bullet
              ? styleMap?.listParagraph
              : !headerFooterKind
                ? styleMap?.normal
                : undefined
            : undefined;
          const inHfTable = Boolean(
            (newParaProps as { inHeaderFooterTable?: boolean })
              .inHeaderFooterTable,
          );
          return [
            ...docxNodes,
            new Paragraph({
              ...(templateParaStyle ? { style: templateParaStyle } : {}),
              ...preStyles,
              ...(inHfTable ? {} : hfParaOptions),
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
        case "thematicBreak": {
          if (thematicBreak.mode === "none") {
            return docxNodes;
          }
          if (thematicBreak.mode === "pageBreak") {
            const { mode: _m, to: _to, ...paraOverrides } = thematicBreak;
            return [
              ...docxNodes,
              new Paragraph({
                ...(node.data as IParagraphOptions),
                ...paraOverrides,
                children: [new PageBreak()],
              }),
            ];
          }
          const {
            mode: _m,
            children: tbChildren,
            ...hrParaOverrides
          } = thematicBreak.mode === "hr"
            ? thematicBreak
            : { mode: "hr" as const };
          let resolvedChildren: ParagraphChild[] | undefined;
          if (typeof tbChildren === "string") {
            resolvedChildren = [new TextRun({ text: tbChildren })];
          } else if (Array.isArray(tbChildren) && tbChildren.length > 0) {
            const first = tbChildren[0] as { type?: unknown };
            if (typeof first?.type === "string") {
              resolvedChildren = processInlineNodeChildren(
                {
                  type: "paragraph",
                  children: tbChildren as PhrasingContent[],
                } as MdastParagraph,
                { ...newParaProps, border: undefined, revision: undefined },
              );
            } else {
              resolvedChildren = tbChildren as ParagraphChild[];
            }
          }
          return [
            ...docxNodes,
            new Paragraph({
              ...(node.data as IParagraphOptions),
              ...hrParaOverrides,
              alignment:
                hrParaOverrides.alignment ??
                (resolvedChildren ? AlignmentType.CENTER : undefined),
              border:
                hrParaOverrides.border ??
                (resolvedChildren ? undefined : DEFAULT_HR_BORDER),
              ...(resolvedChildren ? { children: resolvedChildren } : {}),
            }),
          ];
        }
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
