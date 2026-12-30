import type {
  EmptyNode,
  IPlugin,
  Table as MdTable,
  TableRow as MdTableRow,
  Optional,
  PhrasingContent,
  Root,
  RootContent,
} from "@m2d/core";
import {
  type AutoLayoutConfig,
  type AutoLayoutOptions,
  applyAutoLayout,
  type IDocxProps,
  type MutableParaOptions,
  type MutableRunOptions,
  mergeOptions,
  normalizeAutoLayoutOptions,
} from "@m2d/core/utils";
import {
  AlignmentType,
  BorderStyle,
  convertMillimetersToTwip,
  type ITableCellOptions,
  type ITableOptions,
  type ITableRowOptions,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  VerticalAlignTable,
  WidthType,
} from "docx";

export type RowProps = Omit<ITableRowOptions, "children">;
export type TableProps = Omit<ITableOptions, "rows">;
export type CellProps = Omit<ITableCellOptions, "children">;

export interface ITableAlignments {
  defaultVerticalAlign?: (typeof VerticalAlignTable)[keyof typeof VerticalAlignTable];
  defaultHorizontalAlign?: (typeof AlignmentType)[keyof typeof AlignmentType];
  /**
   * Use MDAST data for horizontal aligning columns
   * @default true
   */
  preferMdData?: boolean;
}

/**
 * Props for the first row cell component.
 */
export interface IFirstRowCellProps extends CellProps {
  /**
   * Text alignment for the cell.
   *
   * @deprecated Use the `data.alignment` property instead.
   */
  alignment?: (typeof AlignmentType)[keyof typeof AlignmentType];

  /**
   * Content and styling options for the cell.
   *
   * Combines mutable paragraph and run options,
   * and optionally supports alignment.
   */
  data?: MutableParaOptions & MutableRunOptions;
}

export interface ICellProps extends CellProps {
  /**
   * Content and styling options for the cell.
   *
   * Combines mutable paragraph and run options,
   * and optionally supports alignment.
   */
  data?: MutableParaOptions & MutableRunOptions;
}

interface IDefaultTablePluginProps {
  tableProps: TableProps;
  rowProps: RowProps;
  cellProps: ICellProps;
  firstRowProps: RowProps;
  firstRowCellProps: IFirstRowCellProps;
  alignments: ITableAlignments;
  /**
   * Adaptive layout options for overflowing tables (`autoScaleFont`, `autoRotate`, `autoResize`,
   * `headerAst`/`footerAst`, and `computeSectionProps`).
   * Overrides global `docxProps.autoLayout` when provided (including `{ enabled: false }`).
   */
  layout?: AutoLayoutConfig<MdTable>;
}

type ITablePluginProps = Optional<IDefaultTablePluginProps>;

const border = { style: BorderStyle.SINGLE, color: "CBD5E1", size: 4 };

/**
 * default table options
 */
export const defaultTableOptions: IDefaultTablePluginProps = {
  tableProps: {
    width: { size: 100, type: WidthType.PERCENTAGE },
    margins: {
      top: convertMillimetersToTwip(2),
      right: convertMillimetersToTwip(4),
      bottom: convertMillimetersToTwip(2),
      left: convertMillimetersToTwip(4),
    },
    borders: {
      top: border,
      right: border,
      bottom: border,
      left: border,
      insideHorizontal: border,
      insideVertical: border,
    },
  },
  rowProps: {},
  cellProps: { width: { size: 100 } },
  firstRowProps: { tableHeader: true },
  firstRowCellProps: {
    shading: { type: ShadingType.CLEAR, fill: "F1F5F9" },
    data: {
      alignment: AlignmentType.CENTER,
      bold: true,
    },
  },
  alignments: {
    defaultVerticalAlign: VerticalAlignTable.CENTER,
    defaultHorizontalAlign: AlignmentType.CENTER,
    preferMdData: true,
  },
};

const blockNodeTypesThatCanComeInCell = [
  "paragraph",
  "heading",
  "code",
  "list",
  "blockquote",
  "thematicBreak",
  "fragment",
  "table",
];

/** Approximate twips per character (~5.5pt average proportional width at 11pt). */
const TWIPS_PER_CHAR_ESTIMATE = 110;
/** Approximate horizontal cell padding + border allowance in twips (~0.17in). */
const CELL_PADDING_TWIPS_ESTIMATE = 240;
/** Minimum effective character floor per column so narrow/empty columns remain readable with borders. */
const MIN_COL_CHARS = 4;
/** Maximum character contribution per column before line wrapping is expected. */
const MAX_COL_CHARS = 40;
/** Default Word font size in half-points (22 = 11pt). */
const DEFAULT_FONT_SIZE_HALF_PTS = 22;
/** Minimum scaled font size floor in half-points (12 = 6pt). */
const MIN_FONT_SIZE_HALF_PTS = 12;

/**
 * Extracts plain text from an MDAST cell subtree to estimate column width.
 * Heuristic: runs in both Node and browser without DOM/Canvas font metrics,
 * so exact proportional glyph widths (e.g. CJK) are approximated.
 */
const extractCellText = (
  node: RootContent | { children?: RootContent[]; value?: string },
): string => {
  if ("value" in node && typeof node.value === "string") {
    return node.value;
  }
  if ("children" in node && Array.isArray(node.children)) {
    const separator = "type" in node && node.type === "tableCell" ? " " : "";
    return node.children.map((child) => extractCellText(child)).join(separator);
  }
  return "";
};

/**
 * Estimates table width in twips from per-column text length and longest unbreakable word.
 * Returns `{ widthTwips, columns }` for `applyAutoLayout` and custom `computeSectionProps` hooks.
 */
const measureTableWidthTwips = (
  table: MdTable,
): { widthTwips: number; columns: number } => {
  const columns = Math.max(
    0,
    ...table.children.map((row) => row.children.length),
  );
  if (columns === 0) return { widthTwips: 0, columns: 0 };

  const colChars = new Array<number>(columns).fill(MIN_COL_CHARS);
  for (const row of table.children) {
    row.children.forEach((cell, idx) => {
      const text = extractCellText(cell).trim().replace(/\s+/g, " ");
      const longestWord = text
        .split(" ")
        .reduce((max, word) => Math.max(max, word.length), 0);
      const effectiveLen = Math.max(
        longestWord,
        Math.min(text.length, MAX_COL_CHARS),
      );
      if (effectiveLen > colChars[idx]) {
        colChars[idx] = effectiveLen;
      }
    });
  }

  const widthTwips = colChars.reduce(
    (sum, len) =>
      sum + len * TWIPS_PER_CHAR_ESTIMATE + CELL_PADDING_TWIPS_ESTIMATE,
    0,
  );
  return { widthTwips, columns };
};

/**
 * Plugin to convert Markdown tables (MDAST) to DOCX with support for rich formatting and seamless integration into mdast2docx.
 */
export const tablePlugin: (options?: ITablePluginProps) => IPlugin = (
  options,
) => {
  /** Per-plugin-instance map storing computed font scales without mutating AST `node.data`. */
  const autoFontScales = new WeakMap<MdTable, number>();

  return {
    preprocess: (
      tree: Root,
      _definitions,
      _docxProps?: IDocxProps,
      autoLayout?: AutoLayoutConfig,
    ) => {
      /** Recursively clears cached auto-layout font scale entries for table nodes in the subtree. */
      const clearScales = (node: Root | RootContent) => {
        if (node.type === "table") autoFontScales.delete(node);
        if ("children" in node && Array.isArray(node.children)) {
          for (const child of node.children) clearScales(child as RootContent);
        }
      };
      clearScales(tree);

      const layoutOptions = mergeOptions<AutoLayoutOptions<MdTable>>(
        normalizeAutoLayoutOptions(options?.layout),
        normalizeAutoLayoutOptions(autoLayout as AutoLayoutConfig<MdTable>),
      );
      if (!layoutOptions?.enabled) return;

      applyAutoLayout<MdTable>(
        tree,
        (node) => {
          if (node.type !== "table") return undefined;
          return {
            node,
            metrics: measureTableWidthTwips(node),
          };
        },
        layoutOptions,
        undefined,
        (tableNode, scale) => {
          if (Number.isFinite(scale) && scale > 0 && scale < 1) {
            autoFontScales.set(tableNode, scale);
          }
        },
      );
    },
    block: (node, _paraProps, blockChildrenProcessor) => {
      if (node.type !== "table") return [];

      const {
        tableProps,
        firstRowProps,
        firstRowCellProps: { data, alignment, ...firstRowCellProps },
        rowProps,
        cellProps: { data: cellData, ...cellProps },
        alignments,
      } = mergeOptions(options, defaultTableOptions);

      /**
       * Prefer data.alignment if present - alignment is for backward compatibility and will be removed in next major release
       */
      const alignment1 = data?.alignment ?? alignment;

      const align = (node.align as (string | null)[] | null)?.map((a) => {
        switch (a) {
          case "left":
            return AlignmentType.LEFT;
          case "right":
            return AlignmentType.RIGHT;
          case "center":
            return AlignmentType.CENTER;
          default:
            return undefined;
        }
      });

      const wrapInBlockNodeIfNeeded = (cell: { children: RootContent[] }) => {
        const children: RootContent[] = [];
        const tmp: PhrasingContent[] = [];
        for (const cellNode of cell.children) {
          if (blockNodeTypesThatCanComeInCell.includes(cellNode.type)) {
            if (tmp.length > 0) {
              /* v8 ignore start - we will never reach here as html table cell is wrapped in fragment and markdown table can not contain block elements. Just want to put more thought before removing this */
              children.push({
                type: "paragraph",
                children: [...tmp],
              });
              tmp.length = 0;
            }
            /* v8 ignore stop */
            children.push(cellNode);
          } else {
            tmp.push(cellNode as PhrasingContent);
          }
        }
        if (tmp.length > 0) {
          children.push({
            type: "paragraph",
            children: tmp,
          });
        }
        cell.children = children;
      };
      const tData =
        (node.data as
          | (Record<string, unknown> & {
              alignment?: (typeof AlignmentType)[keyof typeof AlignmentType];
              border?: ITableOptions["borders"];
              borders?: ITableOptions["borders"];
              margins?: ITableOptions["margins"];
              margin?: ITableOptions["margins"];
              noHeaderStyle?: boolean;
              isLayout?: boolean;
            })
          | undefined) ?? {};
      const rawScale = autoFontScales.get(node);
      const autoFontScale =
        typeof rawScale === "number" &&
        Number.isFinite(rawScale) &&
        rawScale > 0 &&
        rawScale < 1
          ? rawScale
          : 1;
      /** Scales paragraph/run `size` by `autoFontScale`, clamped to `MIN_FONT_SIZE_HALF_PTS`. */
      const scaleFontSize = <T extends MutableParaOptions & MutableRunOptions>(
        opts: T,
      ): T => {
        if (autoFontScale >= 1) return opts;
        const baseSize =
          typeof opts.size === "number"
            ? opts.size
            : DEFAULT_FONT_SIZE_HALF_PTS;
        return {
          ...opts,
          size: Math.max(
            MIN_FONT_SIZE_HALF_PTS,
            Math.round(baseSize * autoFontScale),
          ),
        };
      };
      const isLayoutTable = Boolean(
        tData.noHeaderStyle ||
          tData.isLayout ||
          (_paraProps as { headerFooterKind?: string } | undefined)
            ?.headerFooterKind,
      );
      const tableBorders =
        tData.border ??
        tData.borders ??
        (isLayoutTable
          ? {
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
            }
          : tableProps.borders);
      const tableMargins =
        tData.margins ??
        tData.margin ??
        (isLayoutTable
          ? { top: 0, right: 0, bottom: 0, left: 0 }
          : tableProps.margins);

      /**
       * Create table row
       */
      const createRow = (row: MdTableRow, rowIndex: number) =>
        new TableRow({
          ...rowProps,
          ...(rowIndex === 0 && !isLayoutTable ? firstRowProps : {}),
          children: row.children.map((cell, cellIndex) => {
            wrapInBlockNodeIfNeeded(cell);
            const cData =
              (cell.data as
                | (Record<string, unknown> & {
                    alignment?: (typeof AlignmentType)[keyof typeof AlignmentType];
                    border?: ITableOptions["borders"];
                    borders?: ITableOptions["borders"];
                    shading?: ITableCellOptions["shading"];
                    margins?: ITableCellOptions["margins"];
                    margin?: ITableCellOptions["margins"];
                  })
                | undefined) ?? {};
            const useHeaderCellStyle = rowIndex === 0 && !isLayoutTable;
            const cellShading =
              cData.shading ??
              (useHeaderCellStyle
                ? firstRowCellProps.shading
                : isLayoutTable
                  ? undefined
                  : cellProps.shading);
            const cellBorders =
              cData.border ??
              cData.borders ??
              (useHeaderCellStyle
                ? firstRowCellProps.borders
                : cellProps.borders);
            const cellMargins =
              cData.margins ??
              cData.margin ??
              (isLayoutTable
                ? { top: 0, right: 0, bottom: 0, left: 0 }
                : cellProps.margins);

            const {
              border: _cellBorder,
              borders: _cellBorders,
              margins: _cellMargins,
              margin: _cellMargin,
              shading: _cellShading,
              ...cellParaData
            } = cData;

            const effectiveCellBorders =
              cellBorders ??
              (!isLayoutTable &&
              rowIndex === node.children.length - 1 &&
              tableBorders?.bottom
                ? { bottom: tableBorders.bottom }
                : undefined);

            const {
              data: _firstRowCellData,
              shading: _firstRowCellShading,
              borders: _firstRowCellBorders,
              ...restFirstRowCellProps
            } = firstRowCellProps;

            return new TableCell({
              verticalAlign: alignments.defaultVerticalAlign,
              ...cellProps,
              ...(useHeaderCellStyle ? restFirstRowCellProps : {}),
              ...(effectiveCellBorders
                ? { borders: effectiveCellBorders }
                : {}),
              ...(cellShading ? { shading: cellShading } : {}),
              ...(cellMargins ? { margins: cellMargins } : {}),
              children: blockChildrenProcessor(
                cell,
                scaleFontSize({
                  alignment:
                    cData.alignment ??
                    (useHeaderCellStyle && alignment1
                      ? alignment1
                      : alignments.preferMdData
                        ? align?.[cellIndex]
                        : alignments.defaultHorizontalAlign),
                  ...(useHeaderCellStyle ? data : cellData),
                  ...(isLayoutTable ? { inHeaderFooterTable: true } : {}),
                  ...cellParaData,
                }),
              ),
            });
          }),
        });

      const rows = node.children.map(createRow);
      (node as unknown as EmptyNode)._type = node.type;
      // @ts-expect-error - Setting type to empty string to avoid re-processing the node.
      node.type = "";
      return [
        new Table({
          ...tableProps,
          ...(tableMargins ? { margins: tableMargins } : {}),
          ...(tableBorders ? { borders: tableBorders } : {}),
          rows,
        }),
      ];
    },
  };
};
