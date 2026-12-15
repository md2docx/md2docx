import type { EmptyNode, IPlugin } from "@m2d/core";
import {
  type AutoLayoutConfig,
  type AutoLayoutOptions,
  applyAutoLayout,
  mergeOptions,
  normalizeAutoLayoutOptions,
} from "@m2d/core/utils";
import {
  AlignmentType,
  BorderStyle,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import type { Code, Root, RootContent } from "mdast";
import { cleanHex, resolveTheme } from "./themes";
import { parseCodeLines } from "./tokenizer";
import type {
  CodeLine,
  CodePluginFactory,
  ICodePluginOptions,
  ICodeTheme,
  TokenType,
} from "./types";

export const defaultCodeOptions: Required<
  Omit<
    ICodePluginOptions,
    | "customThemes"
    | "tokenizer"
    | "gutterWidthPercent"
    | "layout"
    | "langAliases"
  >
> = {
  theme: "github-light",
  lineNumbers: false,
  gutterStart: 1,
  fontFamily: "Consolas",
  fontSize: 19,
  blockType: "table",
  highlightInline: true,
  diffHighlight: true,
  tabSize: 2,
  languageBadge: false,
  excludeLangs: [],
  keepTogetherMaxLines: 25,
};

/**
 * Maps a token type to its respective theme color.
 */
export const getTokenColor = (type: TokenType, theme: ICodeTheme): string => {
  switch (type) {
    case "keyword":
      return theme.keyword;
    case "string":
      return theme.string;
    case "comment":
      return theme.comment;
    case "number":
      return theme.number;
    case "function":
      return theme.function;
    case "operator":
      return theme.operator;
    case "punctuation":
      return theme.punctuation;
    case "boolean":
      return theme.boolean;
    case "builtin":
      return theme.builtin;
    case "variable":
      return theme.variable;
    case "diffAdd":
      return theme.diffAddText;
    case "diffDelete":
      return theme.diffDeleteText;
    case "diffHeader":
      return theme.diffHeader ?? theme.comment;
    default:
      return theme.text;
  }
};

/**
 * Creates styled docx TextRuns from code line tokens with run coalescing
 * to significantly reduce Word OpenXML node overhead and document bloat.
 */
const createRunsForLine = (
  line: CodeLine,
  theme: ICodeTheme,
  fontFamily: string,
  fontSize: number,
  tabSize: number,
  lineBreak = false,
): TextRun[] => {
  interface CoalescedRun {
    text: string;
    color: string;
    italics: boolean;
    bold: boolean;
  }

  const coalesced: CoalescedRun[] = [];

  for (const token of line.tokens) {
    let text = token.value;
    if (tabSize > 0 && text.includes("\t")) {
      text = text.replace(/\t/g, " ".repeat(tabSize));
    }

    let color = getTokenColor(token.type, theme);
    if (line.diffType === "add" && token.type === "diffAdd") {
      color = theme.diffAddText;
    } else if (line.diffType === "delete" && token.type === "diffDelete") {
      color = theme.diffDeleteText;
    }

    const cleanedColor = cleanHex(color);
    const italics = token.type === "comment";
    const bold = token.type === "keyword" && theme.name === "executive-print";

    const last = coalesced[coalesced.length - 1];
    if (
      last &&
      last.color === cleanedColor &&
      last.italics === italics &&
      last.bold === bold
    ) {
      last.text += text;
    } else {
      coalesced.push({
        text,
        color: cleanedColor,
        italics,
        bold,
      });
    }
  }

  return coalesced.map(
    (item, index) =>
      new TextRun({
        text: item.text,
        font: { name: fontFamily },
        size: fontSize,
        style: "code",
        color: item.color,
        ...(lineBreak && index === 0 ? { break: 1 } : {}),
        italics: item.italics,
        bold: item.bold,
      }),
  );
};

/**
 * Resolves theme, font family, and font size configuration with node-level override support.
 */
const resolveNodeStyling = (
  node: unknown,
  defaults: ICodePluginOptions,
  customThemes?: Record<string, Partial<ICodeTheme>>,
) => {
  const nodeData = (node as { data?: Record<string, unknown> }).data ?? {};
  const activeThemeName = (nodeData.theme as string) ?? defaults.theme;
  const theme = resolveTheme(activeThemeName, customThemes);
  const fontFamily = (nodeData.fontFamily as string) ?? defaults.fontFamily;
  const fontSize = (nodeData.fontSize as number) ?? defaults.fontSize;

  return { theme, fontFamily, fontSize };
};

const resolveCodeBlockOptions = (
  node: unknown,
  defaults: typeof defaultCodeOptions,
) => {
  const meta = (node as { meta?: string }).meta ?? "";
  const nodeData = (node as { data?: Record<string, unknown> }).data ?? {};

  const disableMatch =
    /\b(?:noLineNumbers|(?:showLineNumbers|lineNumbers|lines)=false)\b/i.test(
      meta,
    );
  const enableMatch =
    /\b(?:showLineNumbers|lineNumbers|lines)(?:=true)?\b/i.test(meta);

  const lineNumbers =
    typeof nodeData.lineNumbers === "boolean"
      ? nodeData.lineNumbers
      : disableMatch
        ? false
        : enableMatch
          ? true
          : defaults.lineNumbers;

  const startMatch = meta.match(/\b(?:gutterStart|start)=(\d+)\b/i);
  const parsedStart = startMatch
    ? Number.parseInt(startMatch[1], 10)
    : undefined;
  const gutterStart =
    typeof nodeData.gutterStart === "number"
      ? nodeData.gutterStart
      : parsedStart !== undefined && Number.isFinite(parsedStart)
        ? parsedStart
        : defaults.gutterStart;

  const blockTypeMatch = meta.match(/\bblockType=(paragraph|table)\b/i);
  const blockType =
    nodeData.blockType === "paragraph" || nodeData.blockType === "table"
      ? nodeData.blockType
      : blockTypeMatch
        ? (blockTypeMatch[1].toLowerCase() as "paragraph" | "table")
        : defaults.blockType;

  const autoRotate = /\bautoRotate\b/i.test(meta);
  const unbreakable = /\bunbreakable\b/i.test(meta);

  return { lineNumbers, gutterStart, blockType, autoRotate, unbreakable };
};

const measureCodeWidthTwips = (
  node: Code,
  fontSize: number,
  tabSize: number,
  lineNumbers: boolean,
  gutterStart: number,
  gutterWidthPercent?: number,
) => {
  const lines = (node.value ?? "").split(/\r\n|\r|\n/);
  const tabSpaces = tabSize > 0 ? " ".repeat(tabSize) : "\t";
  let maxChars = 0;
  for (const line of lines) {
    const expanded = tabSize > 0 ? line.replace(/\t/g, tabSpaces) : line;
    if (expanded.length > maxChars) maxChars = expanded.length;
  }

  // Monospace character advance is ~0.6 of font height: 0.6 * (fontSize / 2 pt) * 20 twips/pt = fontSize * 6
  const codeWidthTwips = maxChars * fontSize * 6;
  if (!lineNumbers) {
    return { widthTwips: codeWidthTwips + 280 };
  }

  const maxLineNumber = gutterStart + lines.length - 1;
  const gutterPercent =
    gutterWidthPercent ??
    Math.min(18, Math.max(6, String(maxLineNumber).length * 2 + 3));

  return {
    widthTwips: Math.round(
      (codeWidthTwips + 240) / Math.max(0.1, 1 - gutterPercent / 100),
    ),
  };
};

const getLineBackground = (
  line: CodeLine,
  theme: ICodeTheme,
  diffHighlight: boolean,
): string => {
  if (diffHighlight) {
    if (line.diffType === "add") return cleanHex(theme.diffAddBackground);
    if (line.diffType === "delete") return cleanHex(theme.diffDeleteBackground);
  }
  return cleanHex(theme.background);
};

const createTableBorder = (borderColor: string) => ({
  top: { style: BorderStyle.SINGLE, size: 4, color: borderColor },
  bottom: { style: BorderStyle.SINGLE, size: 4, color: borderColor },
  left: { style: BorderStyle.SINGLE, size: 4, color: borderColor },
  right: { style: BorderStyle.SINGLE, size: 4, color: borderColor },
  insideHorizontal: { style: BorderStyle.NONE, size: 0, color: "auto" },
  insideVertical: { style: BorderStyle.NONE, size: 0, color: "auto" },
});

const NO_CELL_BORDERS = {
  top: { style: BorderStyle.NONE, size: 0, color: "auto" },
  bottom: { style: BorderStyle.NONE, size: 0, color: "auto" },
  left: { style: BorderStyle.NONE, size: 0, color: "auto" },
  right: { style: BorderStyle.NONE, size: 0, color: "auto" },
};

const createEmptyLineRun = (
  fontFamily: string,
  fontSize: number,
  lineBreak = false,
) =>
  new TextRun({
    text: " ",
    font: { name: fontFamily },
    size: fontSize,
    style: "code",
    ...(lineBreak ? { break: 1 } : {}),
  });

const buildMultilineRuns = (
  codeLines: CodeLine[],
  theme: ICodeTheme,
  fontFamily: string,
  fontSize: number,
  tabSize: number,
): TextRun[] => {
  const children: TextRun[] = [];
  codeLines.forEach((line, lineIndex) => {
    const lineRuns = createRunsForLine(
      line,
      theme,
      fontFamily,
      fontSize,
      tabSize,
      lineIndex > 0,
    );
    if (lineRuns.length === 0) {
      lineRuns.push(createEmptyLineRun(fontFamily, fontSize, lineIndex > 0));
    }
    children.push(...lineRuns);
  });
  return children;
};

const createLanguageHeaderRow = (
  lang: string,
  theme: ICodeTheme,
  borderHex: string,
  fontSize: number,
  columnSpan?: number,
  langAliases?: Record<string, string>,
): TableRow => {
  const displayLang = langAliases?.[lang.toLowerCase()] ?? lang.toUpperCase();
  return new TableRow({
    cantSplit: true,
    children: [
      new TableCell({
        width: { size: 100, type: WidthType.PERCENTAGE },
        ...(columnSpan && columnSpan > 1 ? { columnSpan } : {}),
        shading: {
          type: ShadingType.CLEAR,
          fill: cleanHex(theme.gutterBackground),
          color: "auto",
        },
        margins: { top: 60, bottom: 60, left: 140, right: 140 },
        borders: {
          top: { style: BorderStyle.NONE, size: 0, color: "auto" },
          left: { style: BorderStyle.NONE, size: 0, color: "auto" },
          right: { style: BorderStyle.NONE, size: 0, color: "auto" },
          bottom: { style: BorderStyle.SINGLE, size: 4, color: borderHex },
        },
        children: [
          new Paragraph({
            alignment: AlignmentType.LEFT,
            spacing: { before: 0, after: 0 },
            keepNext: true,
            children: [
              new TextRun({
                text: displayLang,
                bold: true,
                size: Math.max(14, fontSize - 3),
                color: cleanHex(theme.gutterText),
              }),
            ],
          }),
        ],
      }),
    ],
  });
};

const createCodeParagraph = (
  children: TextRun[],
  paraProps: Record<string, unknown>,
  bgHex?: string,
  borderHex?: string,
) =>
  new Paragraph({
    ...(borderHex
      ? {
          border: {
            bottom: {
              style: BorderStyle.SINGLE,
              space: 5,
              size: 1,
              color: borderHex,
            },
            left: {
              style: BorderStyle.SINGLE,
              space: 10,
              size: 1,
              color: borderHex,
            },
            right: {
              style: BorderStyle.SINGLE,
              space: 5,
              size: 1,
              color: borderHex,
            },
            top: {
              style: BorderStyle.SINGLE,
              space: 6,
              size: 1,
              color: borderHex,
            },
          },
        }
      : {}),
    ...(bgHex
      ? { shading: { type: ShadingType.CLEAR, fill: bgHex, color: "auto" } }
      : {}),
    ...paraProps,
    alignment: AlignmentType.LEFT,
    style: "blockCode",
    keepLines: true,
    children,
  });

/**
 * Code highlighting and formatting plugin for md2docx.
 */
export const codePlugin: CodePluginFactory = (
  options: ICodePluginOptions = {},
): IPlugin<EmptyNode> => {
  const mergedOptions = {
    ...defaultCodeOptions,
    ...options,
  };
  const excludedLangSet = new Set(
    mergedOptions.excludeLangs.map((l) => l.trim().toLowerCase()),
  );
  const autoFontScales = new WeakMap<Code, number>();

  return {
    preprocess: (tree: Root, _definitions, _docxProps, autoLayout) => {
      const clearScales = (node: Root | RootContent) => {
        if (node.type === "code") autoFontScales.delete(node);
        if ("children" in node && Array.isArray(node.children)) {
          for (const child of node.children) clearScales(child as RootContent);
        }
      };
      clearScales(tree);

      const globalOrPluginLayout = mergeOptions<AutoLayoutOptions<Code>>(
        normalizeAutoLayoutOptions(options.layout),
        normalizeAutoLayoutOptions(autoLayout as AutoLayoutConfig<Code>),
      );

      const applyLayoutPass = (
        matchAutoRotate: boolean,
        layoutConfig: AutoLayoutOptions<Code>,
      ) => {
        applyAutoLayout<Code>(
          tree,
          (node) => {
            if (node.type !== "code") return undefined;
            if (excludedLangSet.has((node.lang ?? "").trim().toLowerCase())) {
              return undefined;
            }
            const { lineNumbers, gutterStart, autoRotate } =
              resolveCodeBlockOptions(node, mergedOptions);
            if (autoRotate !== matchAutoRotate) return undefined;
            const { fontSize } = resolveNodeStyling(
              node,
              mergedOptions,
              options.customThemes,
            );
            return {
              node,
              metrics: measureCodeWidthTwips(
                node,
                fontSize,
                mergedOptions.tabSize,
                lineNumbers,
                gutterStart,
                options.gutterWidthPercent,
              ),
            };
          },
          layoutConfig,
          undefined,
          (codeNode, scale) => {
            if (Number.isFinite(scale) && scale > 0 && scale < 1) {
              autoFontScales.set(codeNode, scale);
            }
          },
        );
      };

      const pluginLayout = normalizeAutoLayoutOptions(options.layout);

      // Apply font scaling (and opt-in autoRotate/autoResize) when global/plugin autoLayout is enabled
      if (globalOrPluginLayout?.enabled) {
        applyLayoutPass(false, {
          ...globalOrPluginLayout,
          autoRotate: pluginLayout?.autoRotate ?? false,
          autoResize: pluginLayout?.autoResize ?? false,
        });
      }

      // Handle per-block `autoRotate` meta opt-in even when global autoRotate is false
      applyLayoutPass(true, {
        enabled: true,
        autoScaleFont: globalOrPluginLayout?.autoScaleFont ?? {
          minScale: 0.7,
        },
        autoRotate: true,
        autoResize: pluginLayout?.autoResize ?? false,
      });
    },

    block: (node, paraProps) => {
      if (node.type !== "code") return [];

      const rawLang = (node as unknown as { lang?: string }).lang;
      const normalizedLang = (rawLang ?? "").trim().toLowerCase();
      if (normalizedLang && excludedLangSet.has(normalizedLang)) {
        return [];
      }

      // Mark node as handled so md2docx core skips its default code handler
      (node as unknown as { type: string }).type = "";

      const rawCode = (node as unknown as { value?: string }).value ?? "";

      const {
        theme,
        fontFamily,
        fontSize: baseFontSize,
      } = resolveNodeStyling(node, mergedOptions, options.customThemes);
      const fontScale = autoFontScales.get(node as unknown as Code) ?? 1;
      const fontSize = Math.max(12, Math.round(baseFontSize * fontScale));
      const { lineNumbers, gutterStart, blockType, unbreakable } =
        resolveCodeBlockOptions(node, mergedOptions);
      const tabSize = mergedOptions.tabSize;
      const borderHex = cleanHex(theme.border ?? "#e1e4e8");
      const bgHex = cleanHex(theme.background);

      const codeLines = parseCodeLines(
        rawCode,
        rawLang,
        mergedOptions.diffHighlight,
        options.tokenizer,
      );

      if (!lineNumbers && blockType === "paragraph") {
        const children = buildMultilineRuns(
          codeLines,
          theme,
          fontFamily,
          fontSize,
          tabSize,
        );
        return [createCodeParagraph(children, paraProps, bgHex, borderHex)];
      }

      const hasDiffLines =
        mergedOptions.diffHighlight &&
        codeLines.some((l) => l.diffType === "add" || l.diffType === "delete");

      const langLabel = rawLang?.trim() ?? "";
      const showBadge = Boolean(
        mergedOptions.languageBadge && langLabel.length > 0,
      );

      if (!lineNumbers && !hasDiffLines) {
        const children = buildMultilineRuns(
          codeLines,
          theme,
          fontFamily,
          fontSize,
          tabSize,
        );

        const bodyRow = new TableRow({
          cantSplit: true,
          children: [
            new TableCell({
              width: { size: 100, type: WidthType.PERCENTAGE },
              shading: {
                type: ShadingType.CLEAR,
                fill: bgHex,
                color: "auto",
              },
              margins: { top: 100, bottom: 100, left: 140, right: 140 },
              borders: NO_CELL_BORDERS,
              children: [createCodeParagraph(children, paraProps)],
            }),
          ],
        });

        return [
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            borders: createTableBorder(borderHex),
            rows: showBadge
              ? [
                  createLanguageHeaderRow(
                    langLabel,
                    theme,
                    borderHex,
                    fontSize,
                    1,
                    options.langAliases,
                  ),
                  bodyRow,
                ]
              : [bodyRow],
          }),
        ];
      }

      const maxLineNumber = gutterStart + codeLines.length - 1;
      const gutterWidth =
        options.gutterWidthPercent ??
        Math.min(18, Math.max(6, String(maxLineNumber).length * 2 + 3));
      const codeWidth = 100 - gutterWidth;
      const gutterColor = cleanHex(theme.gutterText);
      const defaultGutterBg = cleanHex(theme.gutterBackground);

      const rows = codeLines.map((line, lineIndex) => {
        const lineRuns = createRunsForLine(
          line,
          theme,
          fontFamily,
          fontSize,
          tabSize,
          false,
        );
        if (lineRuns.length === 0) {
          lineRuns.push(createEmptyLineRun(fontFamily, fontSize, false));
        }

        const rowBg = getLineBackground(
          line,
          theme,
          mergedOptions.diffHighlight,
        );
        const gutterBg =
          line.diffType === "add" || line.diffType === "delete"
            ? rowBg
            : defaultGutterBg;

        const isFirst = lineIndex === 0;
        const isLast = lineIndex === codeLines.length - 1;
        const cellMargins = {
          top: isFirst ? 80 : 20,
          bottom: isLast ? 80 : 20,
          left: 120,
          right: 120,
        };

        const keepTogetherMaxLines = options.keepTogetherMaxLines ?? 25;
        const keepWholeBlock =
          unbreakable || codeLines.length <= keepTogetherMaxLines;
        const shouldKeepNext =
          (keepWholeBlock && !isLast) || (!keepWholeBlock && isFirst);

        const codeCell = new TableCell({
          width: {
            size: lineNumbers ? codeWidth : 100,
            type: WidthType.PERCENTAGE,
          },
          shading: { type: ShadingType.CLEAR, fill: rowBg, color: "auto" },
          margins: cellMargins,
          borders: NO_CELL_BORDERS,
          children: [
            createCodeParagraph(lineRuns, {
              ...paraProps,
              ...(shouldKeepNext && paraProps.keepNext === undefined
                ? { keepNext: true }
                : {}),
              spacing: { before: 0, after: 0 },
            }),
          ],
        });

        if (!lineNumbers) {
          return new TableRow({ cantSplit: true, children: [codeCell] });
        }

        const gutterCell = new TableCell({
          width: { size: gutterWidth, type: WidthType.PERCENTAGE },
          shading: { type: ShadingType.CLEAR, fill: gutterBg, color: "auto" },
          margins: { ...cellMargins, left: 80, right: 100 },
          borders: NO_CELL_BORDERS,
          children: [
            new Paragraph({
              alignment: AlignmentType.RIGHT,
              spacing: { before: 0, after: 0 },
              children: [
                new TextRun({
                  text: String(gutterStart + lineIndex),
                  font: { name: fontFamily },
                  size: fontSize,
                  color: gutterColor,
                }),
              ],
            }),
          ],
        });

        return new TableRow({
          cantSplit: true,
          children: [gutterCell, codeCell],
        });
      });

      return [
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: createTableBorder(borderHex),
          rows: showBadge
            ? [
                createLanguageHeaderRow(
                  langLabel,
                  theme,
                  borderHex,
                  fontSize,
                  lineNumbers ? 2 : 1,
                  options.langAliases,
                ),
                ...rows,
              ]
            : rows,
        }),
      ];
    },

    inline: (node) => {
      if (node.type !== "inlineCode" || !mergedOptions.highlightInline) {
        return [];
      }

      (node as unknown as { type: string }).type = "";
      const rawValue = (node as unknown as { value?: string }).value ?? "";
      const { theme, fontFamily, fontSize } = resolveNodeStyling(
        node,
        mergedOptions,
        options.customThemes,
      );

      return [
        new TextRun({
          text: rawValue,
          font: { name: fontFamily },
          size: fontSize,
          style: "code",
          color: cleanHex(theme.text),
          shading: {
            type: ShadingType.CLEAR,
            fill: cleanHex(theme.background),
            color: "auto",
          },
        }),
      ];
    },
  };
};

/**
 * Default alias export.
 */
export const code = codePlugin;
