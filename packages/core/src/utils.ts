import {
  type BlockContent,
  type DefinitionContent,
  type EmptyNode,
  groupAutoLayoutItems,
  type Mutable,
  type Node,
  type Optional,
  type Parent,
  type Root,
  type RootContent,
  type SectionNode,
} from "@m2d/mdast";
import type * as DOCX from "docx";
import type {
  CheckBox,
  Math as DOCXMath,
  ExternalHyperlink,
  FootnoteReferenceRun,
  ImageRun,
  InternalHyperlink,
  IParagraphOptions,
  IPropertiesOptions,
  IRunOptions,
  Paragraph,
  Table,
  TableOfContents,
  TextRun,
} from "docx";

export { convertInchesToTwip, convertMillimetersToTwip } from "docx";

import { PageOrientation, SectionType } from "docx";

/** Type representing definition mappings */
export type Definitions = Record<string, string>;

/** Type representing footnote definitions */
export type FootnoteDefinitions = Record<
  string,
  { children: (BlockContent | DefinitionContent)[]; id?: number }
>;

/**
 * Extracts definitions and footnote definitions from a list of MDAST nodes.
 *
 * @param nodes - Array of MDAST nodes.
 * @returns An object containing `definitions` and `footnoteDefinitions`.
 */
export const getDefinitions = (nodes: RootContent[]) => {
  const definitions: Definitions = {};
  const footnoteDefinitions: FootnoteDefinitions = {};
  nodes.forEach((node) => {
    if (node.type === "definition") {
      definitions[node.identifier.toUpperCase()] = node.url;
    } else if (node.type === "footnoteDefinition") {
      footnoteDefinitions[node.identifier.toUpperCase()] = {
        children: node.children,
      };
    } else if ((node as Parent).children?.length) {
      const childDefs = getDefinitions((node as Parent).children);
      Object.assign(definitions, childDefs.definitions);
      Object.assign(footnoteDefinitions, childDefs.footnoteDefinitions);
    }
  });
  return { definitions, footnoteDefinitions };
};

/** Type representing an extended RootContent node
 * - this type is used to avoid type errors when setting type to empty string (in case you want to avoid reprocessing that node.) in plugins
 */
type ExtendedRootContent<T extends Node = EmptyNode> = RootContent | T;

/**
 * Extracts the textual content from a given MDAST node.
 * Recursively processes child nodes if present.
 *
 * @param node - The MDAST node to extract text from.
 * @returns The combined text content of the node and its children.
 */
export const getTextContent = (node: ExtendedRootContent): string => {
  if ((node as Parent).children?.length)
    return (node as Parent).children.map(getTextContent).join("");

  return (node as { value?: string }).value ?? "";
};

export interface HeaderFooterAstOptions {
  readonly default?: Root;
  readonly first?: Root;
  readonly even?: Root;
}

export type HeaderAst = Root | HeaderFooterAstOptions | false;
export type FooterAst = Root | HeaderFooterAstOptions | false;

export type ThematicBreakMode = "hr" | "pageBreak" | "sectionBreak";
export type TextDirectionMode = "ltr" | "rtl" | "vertical";

export interface TocOptions {
  /** Optional title rendered above the Table of Contents. */
  title?: string;
  /** Maximum heading depth included in the Table of Contents. @default 3 */
  depth?: 1 | 2 | 3 | 4 | 5 | 6;
  /** Whether TOC entries link to headings. @default true */
  hyperlink?: boolean;
}

export type WarnHandler = (message: string, node?: RootContent) => void;

/**
 * Default configuration for converting MDAST to DOCX, including title handling.
 */
export interface IDefaultMdastToDocxSectionProps
  extends Omit<DOCX.ISectionOptions, "children"> {
  /**
   * If true, H1 corresponds to the title, H2 to Heading1, etc.
   * @default true
   */
  useTitle: boolean;

  /**
   * Should trim multiple white spaces in text nodes? 'a    b' will become 'a b'
   */
  trimInnerSpaces: boolean;

  /**
   * How Markdown `thematicBreak` (`---`) is rendered.
   * - `"hr"`: Horizontal rule paragraph (default)
   * - `"pageBreak"`: Page break paragraph
   * - `"sectionBreak"`: Splits into a new Word section
   * @default "hr"
   */
  thematicBreak?: ThematicBreakMode;

  /**
   * Text direction for the section (`"ltr"`, `"rtl"`, or `"vertical"`).
   */
  direction?: TextDirectionMode;

  /**
   * Shorthand to enable right-to-left (`bidirectional: true`) on paragraphs and runs.
   */
  rtl?: boolean;

  /**
   * Number of page columns in the section.
   */
  columns?: number;

  /**
   * Configures paragraph and run styling options specifically for footnote content rendering
   */
  footnoteProps?: MutableParaOptions & MutableRunOptions;

  /**
   * Pre-parsed MDAST Root for section headers.
   */
  headerAst?: HeaderAst;

  /**
   * Pre-parsed MDAST Root for section footers.
   */
  footerAst?: FooterAst;

  /**
   * Styling options for `headerAst`, or `false` to disable default header spacing/border.
   */
  headerStyle?: HeaderFooterStyleOptions | false;

  /**
   * Styling options for `footerAst`, or `false` to disable default footer spacing/border.
   */
  footerStyle?: HeaderFooterStyleOptions | false;

  /**
   * Styling options for standard blockquotes (`borderColor`, `borderSize`, `fill`).
   */
  blockquoteStyle?: BlockquoteStyleOptions;

  /**
   * When `true`, omits hardcoded inline font/color/spacing overrides (e.g. `Consolas` on code)
   * so an external `.docx` template's `styles.xml` takes precedence.
   */
  inheritStyles?: boolean;

  /**
   * Optional semantic role-to-`w:styleId` map resolved from a template's `word/styles.xml`.
   */
  styleMap?: TemplateStyleMap;
}

/** Semantic document roles that can be mapped to template `w:styleId` values. */
export type TemplateStyleRole =
  | "title"
  | "h1"
  | "h2"
  | "h3"
  | "h4"
  | "h5"
  | "h6"
  | "normal"
  | "codeBlock"
  | "code"
  | "quote"
  | "listParagraph"
  | "table";

/** Mapping from semantic document roles to `.docx` template `w:styleId` strings. */
export type TemplateStyleMap = Partial<Record<TemplateStyleRole, string>>;

/**
 * Styling options for standard Markdown blockquotes in DOCX output.
 */
export interface BlockquoteStyleOptions {
  /** Left border color hex (e.g. `"3B82F6"` or `"#3B82F6"`). @default "3B82F6" */
  borderColor?: string;
  /** Left border thickness in eighths of a point. @default 24 */
  borderSize?: number;
  /** Background shading hex color (e.g. `"F8FAFC"` or `"#F8FAFC"`), or `false` to disable shading. @default "F8FAFC" */
  fill?: string | false;
}

/**
 * Styling options for compiled `headerAst` / `footerAst` paragraphs
 * (spacing, bottom/top border, and vertical text alignment when paired with inline images).
 */
export interface HeaderFooterStyleOptions {
  /** Spacing below header (or above footer) in twips. Set to `0` or `false` to disable. @default 160 (header) / 120 (footer) */
  spacing?: number | false;
  /** Border color hex (e.g. `"E2E8F0"` or `"#E2E8F0"`) for header bottom / footer top rule, or `false` to disable. @default "E2E8F0" */
  borderColor?: string | false;
  /** Border thickness in eighths of a point. @default 4 */
  borderSize?: number;
  /** Vertical text offset in half-points when a header/footer paragraph contains an inline image. Set `0` or `false` to disable. @default 8 */
  textOffset?: number | false;
}

/**
 * Defines properties for a document section, omitting the "children" property from ISectionOptions.
 * Also defining properties for MDAST to DOCX conversion
 */
export type ISectionProps = Optional<IDefaultMdastToDocxSectionProps>;

export const DEFAULT_SECTION_PROPS: IDefaultMdastToDocxSectionProps = {
  useTitle: true,
  trimInnerSpaces: true,
};

/**
 * Pure `docx.Document` options, excluding sections and footnotes (which are managed internally).
 */
export type IDocxProps = Omit<
  Mutable<IPropertiesOptions>,
  "sections" | "footnotes"
>;

/** Alias for pure `docx.Document` options. */
export type IDocxDocumentProps = IDocxProps;

/**
 * Configuration options for `toDocx` and `toSections`.
 */
export interface ToDocxOptions {
  /** Plugins to extend MDAST-to-DOCX conversion. */
  plugins?: Array<Optional<IPlugin>>;
  /** Pure `docx.Document` options (`title`, `creator`, `styles`, `numbering`, etc.). */
  docxProps?: IDocxProps;
  /** Base section properties applied to each section (overridden by `SectionNode.data`). */
  sectionProps?: ISectionProps;
  /** Default adaptive layout / auto-scaling configuration shared across plugins. */
  autoLayout?: AutoLayoutConfig;
  /** Desired output format (`"uint8array"`, `"blob"`, `"buffer"`, `"base64"`, etc.). @default "uint8array" */
  outputType?: DOCX.OutputType;
  /** Insert a native Word Table of Contents at the beginning of the document. */
  toc?: boolean | TocOptions;
  /** When `true`, YAML/TOML frontmatter metadata and section settings override caller-provided `docxProps` / `sectionProps`. @default false */
  preferFrontmatter?: boolean;
  /** Optional non-fatal warning callback (used by VFile integrations). */
  onWarn?: WarnHandler;
}

export const DEFAULT_DOCX_PROPS: IDocxProps = {
  styles: {
    default: {
      document: {
        paragraph: {
          spacing: { before: 120, after: 120, line: 300 },
          alignment: "thaiDistribute",
        },
        run: { size: 24 },
      },
      title: { paragraph: { keepNext: true, keepLines: true } },
      heading1: {
        paragraph: {
          spacing: { before: 350 },
          keepNext: true,
          keepLines: true,
        },
      },
      heading2: {
        paragraph: {
          spacing: { before: 350 },
          keepNext: true,
          keepLines: true,
        },
      },
      heading3: {
        paragraph: {
          spacing: { before: 350 },
          keepNext: true,
          keepLines: true,
        },
      },
      heading4: {
        paragraph: {
          spacing: { before: 350 },
          keepNext: true,
          keepLines: true,
        },
      },
      heading5: {
        paragraph: {
          spacing: { before: 350 },
          keepNext: true,
          keepLines: true,
        },
      },
      heading6: {
        paragraph: {
          spacing: { before: 350 },
          keepNext: true,
          keepLines: true,
        },
      },
    },
  },
};

/**
 * Mutable version of IRunOptions where all properties are writable.
 */
export type MutableRunOptions = Mutable<Omit<IRunOptions, "children">> & {
  pre?: boolean;
};

export type InlineDocxNodes =
  | TextRun
  | ImageRun
  | InternalHyperlink
  | ExternalHyperlink
  | DOCXMath
  | CheckBox
  | FootnoteReferenceRun;
export type InlineProcessor = (
  node: ExtendedRootContent,
  runProps: MutableRunOptions,
) => InlineDocxNodes[];

export type InlineChildrenProcessor = (
  node: Parent,
  runProps?: MutableRunOptions,
) => InlineDocxNodes[];

/**
 * Mutable version of IParagraphOptions where all properties are writable.
 */
export type MutableParaOptions = Omit<
  Mutable<IParagraphOptions>,
  "children"
> & {
  checked?: boolean | null;
  pre?: boolean;
};

export type BlockNodeProcessor = (
  node: ExtendedRootContent,
  paraProps: MutableParaOptions,
) => (Paragraph | Table)[];

export type BlockNodeChildrenProcessor = (
  node: Parent | Root,
  paraProps: MutableParaOptions,
) => (Paragraph | Table)[];

export interface DocxSection {
  children: (Paragraph | Table | TableOfContents)[];
  headers?: {
    readonly default?: DOCX.Header;
    readonly first?: DOCX.Header;
    readonly even?: DOCX.Header;
  };
  footers?: {
    readonly default?: DOCX.Footer;
    readonly first?: DOCX.Footer;
    readonly even?: DOCX.Footer;
  };
  properties?: DOCX.ISectionPropertiesOptions;
}

/**
 * Interface for extending MDAST to DOCX conversion using plugins.
 */
export interface IPlugin<T extends Node = EmptyNode> {
  /**
   * Processes block-level MDAST nodes and converts them to DOCX elements.
   */
  block?: (
    node: ExtendedRootContent<T>,
    paraProps: MutableParaOptions,
    blockChildrenProcessor: BlockNodeChildrenProcessor,
    inlineChildrenProcessor: InlineChildrenProcessor,
  ) => (Paragraph | Table)[];

  /**
   * Processes inline-level MDAST nodes and converts them to DOCX runs.
   */
  inline?: (
    node: ExtendedRootContent<T>,
    runProps: MutableRunOptions,
    definitions: Definitions,
    footnoteDefinitions: FootnoteDefinitions,
    inlineChildrenProcessor: InlineChildrenProcessor,
  ) => InlineDocxNodes[];

  /**
   * Preprocesses the MDAST tree before the DOCX conversion begins.
   */
  preprocess?: (
    tree: Root,
    definitions: Definitions,
    docxProps?: IDocxProps,
    autoLayout?: AutoLayoutConfig,
  ) => void | Promise<void>;

  /**
   * Post-processes the final DOCX document after conversion.
   * Plugins can use this for cleanup or applying final transformations.
   */
  postprocess?: (sections: DocxSection[]) => void | Promise<void>;
}

/**
 * Deeply merges user options over default options.
 * Later values override earlier ones. Arrays are not merged.
 *
 * @param options - User-provided overrides.
 * @param defaultOptions - Default values.
 * @returns A deeply merged object.
 */
export const mergeOptions = <T>(
  options?: Partial<T>,
  defaultOptions?: Partial<T>,
): T => {
  const result: Record<string, unknown> = { ...defaultOptions, ...options };

  if (options) {
    for (const [key, value] of Object.entries(options)) {
      const defaultVal = (defaultOptions as Record<string, unknown>)?.[key];

      if (
        value &&
        typeof value === "object" &&
        !Array.isArray(value) &&
        defaultVal &&
        typeof defaultVal === "object" &&
        !Array.isArray(defaultVal)
      ) {
        result[key] = mergeOptions(value, defaultVal);
      }
    }
  }

  return result as T;
};

export type StringMetadataKey =
  | "title"
  | "creator"
  | "description"
  | "subject"
  | "keywords"
  | "lastModifiedBy";

export const DOCX_METADATA_MAP: Record<string, StringMetadataKey> = {
  title: "title",
  author: "creator",
  creator: "creator",
  description: "description",
  subject: "subject",
  keywords: "keywords",
  tags: "keywords",
  categories: "keywords",
  lastmodifiedby: "lastModifiedBy",
  modifiedby: "lastModifiedBy",
};

const warnedSet = new Set<string>();

let warnHandler: WarnHandler | undefined;

/**
 * Emits a warning to console.warn (or the active `onWarn` handler) only once per unique key.
 *
 * @param key - Unique identifier for deduplication (e.g. `inline:${type}`)
 * @param message - The warning message
 * @param args - Additional contextual arguments
 */
export const warnOnce = (
  key: string,
  message: string,
  ...args: unknown[]
): void => {
  if (warnedSet.has(key)) return;
  warnedSet.add(key);
  if (warnHandler) {
    const maybeNode = args.find(
      (a): a is RootContent =>
        Boolean(a) && typeof a === "object" && "type" in (a as object),
    );
    warnHandler(message, maybeNode);
    return;
  }
  console.warn(`[m2d] ${message}`, ...args);
};

/**
 * Registers or clears a custom warning handler for `warnOnce`.
 */
warnOnce.setHandler = (handler?: WarnHandler): void => {
  warnHandler = handler;
};

/**
 * Resets the deduplication cache (useful for testing).
 */
warnOnce.reset = (): void => {
  warnedSet.clear();
};

/**
 * Converts an array of `{ ast, props }` section inputs into a single multi-section MDAST `Root`
 * containing `type: "section"` container nodes. Useful for migrating from the deprecated array input.
 */
export const mergeSections = (
  inputs: { ast: Root; props?: ISectionProps }[],
): Root => ({
  type: "root",
  children: inputs.map(
    ({ ast, props }) =>
      ({
        type: "section",
        ...(props ? { data: props } : {}),
        children: ast.children,
      }) as unknown as RootContent,
  ),
});

/** Alias for {@link mergeSections}. */
export const toMultiSectionAst = mergeSections;

const DEFAULT_PAGE_WIDTH_TWIPS = 11906; // A4 width
const DEFAULT_PAGE_HEIGHT_TWIPS = 16838; // A4 height
const A3_PAGE_WIDTH_TWIPS = 16838;
const A3_PAGE_HEIGHT_TWIPS = 23811;
const DEFAULT_MARGIN_TWIPS = 1440; // 1 inch

/**
 * Measured geometry of a block node used by {@link resolveAutoLayout}.
 */
export interface ContentLayoutMetrics {
  /** Estimated natural width of the block in twips (1440 twips = 1 inch). */
  widthTwips?: number;
  /** Natural aspect ratio (`width / height`) when applicable. */
  aspectRatio?: number;
  /** Column count for tables. */
  columns?: number;
  /** Maximum line length in characters for code blocks. */
  maxLineLength?: number;
  /** Printable width of the enclosing section in twips. */
  availableWidthTwips: number;
}

export type AutoLayoutPreset = false | "rotate" | "fit" | "full";

export type AutoLayoutConfig<TNode extends RootContent = RootContent> =
  AutoLayoutPreset | boolean | AutoLayoutOptions<TNode>;

/**
 * Uniform adaptive layout & scaling configuration supported by `@m2d/*` plugins.
 */
export interface AutoLayoutOptions<TNode extends RootContent = RootContent> {
  /** Optional base preset (`"fit" | "rotate" | "full" | false`) merged beneath explicit overrides. */
  preset?: AutoLayoutPreset;
  /** Master toggle (default: `false` to prevent unexpected page breaks). */
  enabled?: boolean;
  /** Scale font sizes down (default `minScale: 0.75`) when content overflows before rotating. */
  autoScaleFont?: boolean | { minScale?: number };
  /** Wrap overflowing content in a Landscape `SectionNode`. */
  autoRotate?: boolean;
  /** Step up page dimensions (e.g. A4 → A3) if Landscape still overflows. */
  autoResize?: boolean;
  /** Keep preceding heading (and optional short intro paragraph/blockquote) on the same page as the rotated/resized element. @default true */
  keepWithPrevious?: boolean | { maxChars?: number };
  /** Merge adjacent compatible auto-rotated sections and attach short trailing notes/captions (`maxCaptionChars` default `280`). @default true */
  mergeAdjacent?: boolean | { maxCaptionChars?: number };
  /** Override or suppress (`false`) the header on any generated `SectionNode`. */
  headerAst?: HeaderAst;
  /** Override or suppress (`false`) the footer on any generated `SectionNode`. */
  footerAst?: FooterAst;
  /** Custom hook to compute or override `ISectionProps` for the wrapped `SectionNode`. */
  computeSectionProps?: (
    ctx: ContentLayoutMetrics & {
      node: TNode;
      currentSectionProps: ISectionProps;
      suggestedProps?: ISectionProps;
    },
  ) => ISectionProps | undefined;
}

/**
 * Normalizes a preset string, boolean, or options object into a concrete {@link AutoLayoutOptions} object.
 */
export const normalizeAutoLayoutOptions = <TNode extends RootContent>(
  config?: AutoLayoutConfig<TNode>,
): AutoLayoutOptions<TNode> | undefined => {
  if (config === false) return undefined;
  if (config === undefined || config === true || config === "fit") {
    return {
      enabled: true,
      autoScaleFont: true,
      autoRotate: true,
      autoResize: false,
      keepWithPrevious: true,
      mergeAdjacent: true,
    };
  }
  if (config === "rotate") {
    return {
      enabled: true,
      autoScaleFont: false,
      autoRotate: true,
      autoResize: false,
      keepWithPrevious: true,
      mergeAdjacent: true,
    };
  }
  if (config === "full") {
    return {
      enabled: true,
      autoScaleFont: true,
      autoRotate: true,
      autoResize: true,
      keepWithPrevious: true,
      mergeAdjacent: true,
    };
  }
  if (
    typeof config === "object" &&
    config !== null &&
    config.preset !== undefined
  ) {
    if (config.preset === false) return undefined;
    const base = normalizeAutoLayoutOptions<TNode>(config.preset);
    return base ? { ...base, ...config } : config;
  }
  return config;
};

/**
 * Result returned by {@link resolveAutoLayout}.
 */
export interface AutoLayoutResolution {
  /** Recommended font scale factor in `(0, 1]` when `autoScaleFont` applies. */
  fontScale?: number;
  /** New `ISectionProps` to wrap the node in a `SectionNode`, or `undefined` if no wrap is needed. */
  sectionProps?: ISectionProps;
}

/** Returns `val` when it is a finite number, otherwise `fallback` twips. */
const toMarginTwips = (val: unknown, fallback: number): number =>
  typeof val === "number" && Number.isFinite(val) ? val : fallback;

/**
 * Computes the printable content width (in twips) for a section's page geometry.
 */
export const getSectionPrintableWidth = (
  sectionProps?: ISectionProps,
): number => {
  const page = sectionProps?.properties?.page;
  const rawW =
    typeof page?.size?.width === "number"
      ? page.size.width
      : DEFAULT_PAGE_WIDTH_TWIPS;
  const rawH =
    typeof page?.size?.height === "number"
      ? page.size.height
      : DEFAULT_PAGE_HEIGHT_TWIPS;
  const isLandscape = page?.size?.orientation === PageOrientation.LANDSCAPE;
  const pageW = isLandscape ? Math.max(rawW, rawH) : rawW;
  const left = toMarginTwips(page?.margin?.left, DEFAULT_MARGIN_TWIPS);
  const right = toMarginTwips(page?.margin?.right, DEFAULT_MARGIN_TWIPS);
  return Math.max(1440, pageW - left - right);
};

/**
 * Resolves font scaling and/or `SectionNode` rotation/resize props for overflowing content.
 */
export const resolveAutoLayout = <TNode extends RootContent>(
  node: TNode,
  metrics: ContentLayoutMetrics,
  options?: AutoLayoutConfig<TNode>,
  currentSectionProps: ISectionProps = {},
): AutoLayoutResolution => {
  const effective = normalizeAutoLayoutOptions(options);
  if (!effective?.enabled) return {};

  const { widthTwips, availableWidthTwips } = metrics;
  const overflows =
    typeof widthTwips === "number" && widthTwips > availableWidthTwips;

  let fontScale: number | undefined;
  let remainingWidth = widthTwips ?? availableWidthTwips;

  if (overflows && effective.autoScaleFont) {
    const minScale =
      typeof effective.autoScaleFont === "object" &&
      typeof effective.autoScaleFont.minScale === "number"
        ? Math.max(0.4, Math.min(1, effective.autoScaleFont.minScale))
        : 0.75;
    const neededScale = availableWidthTwips / remainingWidth;
    fontScale = Math.max(minScale, neededScale);
    remainingWidth = remainingWidth * fontScale;
  }

  let suggestedProps: ISectionProps | undefined;
  const stillOverflows = remainingWidth > availableWidthTwips;
  const alreadyLandscape =
    currentSectionProps.properties?.page?.size?.orientation ===
    PageOrientation.LANDSCAPE;

  if (stillOverflows && (effective.autoRotate || effective.autoResize)) {
    const page = currentSectionProps.properties?.page;
    const baseW =
      typeof page?.size?.width === "number"
        ? page.size.width
        : DEFAULT_PAGE_WIDTH_TWIPS;
    const baseH =
      typeof page?.size?.height === "number"
        ? page.size.height
        : DEFAULT_PAGE_HEIGHT_TWIPS;
    const left = toMarginTwips(page?.margin?.left, DEFAULT_MARGIN_TWIPS);
    const right = toMarginTwips(page?.margin?.right, DEFAULT_MARGIN_TWIPS);

    let targetW = Math.min(baseW, baseH);
    let targetH = Math.max(baseW, baseH);
    let orientation = page?.size?.orientation;

    if (effective.autoRotate && !alreadyLandscape) {
      orientation = PageOrientation.LANDSCAPE;
    }

    const rotatedPrintable =
      (orientation === PageOrientation.LANDSCAPE ? targetH : targetW) -
      left -
      right;

    if (effective.autoResize && remainingWidth > rotatedPrintable) {
      targetW = Math.max(targetW, A3_PAGE_WIDTH_TWIPS);
      targetH = Math.max(targetH, A3_PAGE_HEIGHT_TWIPS);
    }

    const orientationChanged =
      Boolean(orientation) && orientation !== page?.size?.orientation;

    suggestedProps = {
      ...(effective.headerAst !== undefined
        ? { headerAst: effective.headerAst }
        : {}),
      ...(effective.footerAst !== undefined
        ? { footerAst: effective.footerAst }
        : {}),
      properties: {
        ...currentSectionProps.properties,
        ...(orientationChanged &&
        currentSectionProps.properties?.type === SectionType.CONTINUOUS
          ? { type: SectionType.NEXT_PAGE }
          : {}),
        page: {
          ...page,
          size: {
            width: targetW,
            height: targetH,
            ...(orientation ? { orientation } : {}),
          },
        },
      },
    };
  }

  const finalSectionProps = effective.computeSectionProps
    ? effective.computeSectionProps({
        ...metrics,
        node,
        currentSectionProps,
        suggestedProps,
      })
    : suggestedProps;

  return {
    ...(fontScale !== undefined ? { fontScale } : {}),
    ...(finalSectionProps ? { sectionProps: finalSectionProps } : {}),
  };
};

/**
 * Computes a stable geometry key for a section's page size and orientation.
 */
const getSectionSignature = (props: ISectionProps): string => {
  const page = props.properties?.page;
  return JSON.stringify({
    w: page?.size?.width,
    h: page?.size?.height,
    o: page?.size?.orientation,
  });
};

/**
 * Groups overflowing nodes with preceding headings/intros and merges adjacent rotated sections.
 */
const wrapListWithAutoLayout = <TNode extends RootContent>(
  nodes: Exclude<RootContent, { type: "section" }>[],
  measure: (
    node: RootContent,
    availableWidthTwips: number,
  ) =>
    | {
        node: TNode;
        metrics: Omit<ContentLayoutMetrics, "availableWidthTwips">;
      }
    | undefined,
  mergedOptions: AutoLayoutOptions<TNode>,
  baseSectionProps?: ISectionProps,
  onScaleFont?: (node: TNode, scale: number) => void,
): RootContent[] => {
  const printableW = getSectionPrintableWidth(baseSectionProps);
  const sectionPropsByKey = new Map<string, ISectionProps>();

  const items = nodes.map((inner) => {
    const measured = measure(inner, printableW);
    if (!measured) {
      return { node: inner, groupKey: null, payload: inner };
    }
    const { fontScale, sectionProps } = resolveAutoLayout(
      measured.node,
      { ...measured.metrics, availableWidthTwips: printableW },
      mergedOptions,
      baseSectionProps,
    );
    if (fontScale !== undefined) onScaleFont?.(measured.node, fontScale);
    if (!sectionProps) {
      return { node: inner, groupKey: null, payload: inner };
    }
    const sig = getSectionSignature(sectionProps);
    if (!sectionPropsByKey.has(sig)) {
      sectionPropsByKey.set(sig, sectionProps);
    }
    return { node: inner, groupKey: sig, payload: inner };
  });

  const grouped = groupAutoLayoutItems(items, {
    keepWithPrevious: mergedOptions.keepWithPrevious,
    mergeAdjacent: mergedOptions.mergeAdjacent,
  });

  const out: RootContent[] = [];
  let pending: Exclude<RootContent, { type: "section" }>[] = [];

  /** Flushes buffered non-rotated nodes into the output list. */
  const flushPending = () => {
    if (pending.length === 0) return;
    if (baseSectionProps) {
      out.push({
        type: "section",
        data: baseSectionProps,
        children: pending,
      });
    } else {
      out.push(...pending);
    }
    pending = [];
  };

  for (const chunk of grouped) {
    if (chunk.kind === "plain") {
      pending.push(chunk.item.payload);
      continue;
    }
    flushPending();
    out.push({
      type: "section",
      data: sectionPropsByKey.get(chunk.key),
      children: chunk.items.map((it) => it.payload),
    } as SectionNode);
  }

  flushPending();
  return out;
};

/**
 * Applies adaptive layout across a `Root` tree (skipping `SectionNode` nesting
 * when a node is already inside a `SectionNode`).
 */
export const applyAutoLayout = <TNode extends RootContent>(
  tree: Root,
  measure: (
    node: RootContent,
    availableWidthTwips: number,
  ) =>
    | {
        node: TNode;
        metrics: Omit<ContentLayoutMetrics, "availableWidthTwips">;
      }
    | undefined,
  options?: AutoLayoutConfig<TNode>,
  _docxProps?: IDocxProps,
  onScaleFont?: (node: TNode, scale: number) => void,
): void => {
  const mergedOptions = normalizeAutoLayoutOptions(options);
  if (!mergedOptions?.enabled) return;

  const nextChildren: RootContent[] = [];
  let plainRun: Exclude<RootContent, { type: "section" }>[] = [];

  /** Flushes a contiguous run of top-level non-section nodes through auto-layout. */
  const flushPlainRun = () => {
    if (plainRun.length === 0) return;
    nextChildren.push(
      ...wrapListWithAutoLayout(
        plainRun,
        measure,
        mergedOptions,
        undefined,
        onScaleFont,
      ),
    );
    plainRun = [];
  };

  for (const child of tree.children) {
    if (child.type === "section") {
      flushPlainRun();
      const secProps = child.data as ISectionProps | undefined;
      nextChildren.push(
        ...wrapListWithAutoLayout(
          child.children as Exclude<RootContent, { type: "section" }>[],
          measure,
          mergedOptions,
          secProps,
          onScaleFont,
        ),
      );
    } else {
      plainRun.push(child as Exclude<RootContent, { type: "section" }>);
    }
  }
  flushPlainRun();

  tree.children = nextChildren;
};

/**
 * Creates a concurrency limiter that bounds the number of simultaneously
 * executing async tasks.
 *
 * @param concurrency - Maximum number of concurrent tasks (values < 1 are clamped to 1).
 * @returns A wrapper function that schedules an async task within the concurrency limit.
 */
export const createConcurrencyLimiter = (concurrency: number) => {
  const limit = Math.max(1, Math.floor(concurrency));
  let active = 0;
  const queue: Array<() => void> = [];

  const next = () => {
    active--;
    const run = queue.shift();
    if (run) run();
  };

  return <T>(fn: () => Promise<T>): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const execute = () => {
        active++;
        Promise.resolve().then(fn).then(resolve, reject).finally(next);
      };
      if (active < limit) {
        execute();
      } else {
        queue.push(execute);
      }
    });
};

export interface HeaderFooterMarkdownOptions {
  readonly default?: string;
  readonly first?: string;
  readonly even?: string;
}

export type HeaderMarkdown = string | HeaderFooterMarkdownOptions;
export type FooterMarkdown = string | HeaderFooterMarkdownOptions;

export interface RemarkSectionProps extends ISectionProps {
  headerMarkdown?: HeaderMarkdown;
  footerMarkdown?: FooterMarkdown;
}

/**
 * Parses markdown header or footer options into MDAST `Root` structures.
 */
const parseMarkdownToHeaderFooterAst = (
  parser: (md: string) => Root,
  input: unknown,
): ISectionProps["headerAst"] => {
  if (!input) return undefined;
  if (typeof input === "string") {
    return parser(input);
  }
  if (typeof input === "object" && input !== null) {
    const obj = input as Record<string, unknown>;
    return {
      default:
        typeof obj.default === "string" ? parser(obj.default) : undefined,
      first: typeof obj.first === "string" ? parser(obj.first) : undefined,
      even: typeof obj.even === "string" ? parser(obj.even) : undefined,
    };
  }
  return undefined;
};

/**
 * Resolves final `ISectionProps` for unified/remark DOCX compilers, merging caller
 * `headerMarkdown`/`footerMarkdown` and YAML/TOML frontmatter `header`/`footer` fields
 * according to `preferFrontmatter`.
 */
export const resolveRemarkSectionProps = (
  node: Root,
  sectionProps: RemarkSectionProps,
  parseFn: (md: string) => Root,
  parseFrontmatterFn: (
    value: string,
    format: "yaml" | "toml",
  ) => Record<string, unknown>,
  preferFrontmatter = false,
): ISectionProps => {
  let frontmatterHeader: unknown;
  let frontmatterFooter: unknown;
  const needsHeader =
    preferFrontmatter ||
    (!sectionProps.headerAst && !sectionProps.headerMarkdown);
  const needsFooter =
    preferFrontmatter ||
    (!sectionProps.footerAst && !sectionProps.footerMarkdown);

  if (needsHeader || needsFooter) {
    const rawFirst = node.children?.[0];
    const firstNode =
      (rawFirst as { type?: string })?.type === "section"
        ? (rawFirst as { children?: Root["children"] })?.children?.[0]
        : rawFirst;
    if (
      firstNode &&
      (firstNode.type === "yaml" || (firstNode.type as string) === "toml") &&
      typeof (firstNode as { value?: unknown }).value === "string"
    ) {
      const parsed = parseFrontmatterFn(
        (firstNode as { value: string }).value,
        firstNode.type as "yaml" | "toml",
      );
      frontmatterHeader = parsed.header;
      frontmatterFooter = parsed.footer;
    }
  }

  const parsedFrontmatterHeader =
    frontmatterHeader !== undefined
      ? parseMarkdownToHeaderFooterAst(parseFn, frontmatterHeader)
      : undefined;
  const parsedFrontmatterFooter =
    frontmatterFooter !== undefined
      ? parseMarkdownToHeaderFooterAst(parseFn, frontmatterFooter)
      : undefined;
  const callerHeaderAst =
    sectionProps.headerAst ??
    parseMarkdownToHeaderFooterAst(parseFn, sectionProps.headerMarkdown);
  const callerFooterAst =
    sectionProps.footerAst ??
    parseMarkdownToHeaderFooterAst(parseFn, sectionProps.footerMarkdown);

  const {
    headerMarkdown: _,
    footerMarkdown: __,
    ...restSectionProps
  } = sectionProps;

  return {
    ...restSectionProps,
    headerAst: preferFrontmatter
      ? (parsedFrontmatterHeader ?? callerHeaderAst)
      : (callerHeaderAst ?? parsedFrontmatterHeader),
    footerAst: preferFrontmatter
      ? (parsedFrontmatterFooter ?? callerFooterAst)
      : (callerFooterAst ?? parsedFrontmatterFooter),
  };
};
