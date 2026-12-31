import type {
  BlockContent,
  DefinitionContent,
  Mutable,
  Node,
  Optional,
  Parent,
  PhrasingContent,
  Root,
  RootContent,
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

/** Type representing definition mappings */
export type Definitions = Record<string, string>;

/** Type representing footnote definitions */
export type FootnoteDefinitions = Record<
  string,
  { children: (BlockContent | DefinitionContent)[]; id?: number }
>;

export interface HeaderFooterAstOptions {
  readonly default?: Root;
  readonly first?: Root;
  readonly even?: Root;
}

export type HeaderAst = Root | HeaderFooterAstOptions | false;
export type FooterAst = Root | HeaderFooterAstOptions | false;

export type ThematicBreakMode = "hr" | "pageBreak" | "sectionBreak" | "none";

export type ThematicBreakHrConfig = {
  mode?: "hr";
  /** Optional divider content (`string`, MDAST `PhrasingContent[]`, or `docx` `ParagraphChild[]`). */
  children?: string | PhrasingContent[] | DOCX.ParagraphChild[];
} & Omit<DOCX.IParagraphOptions, "children">;

export type ThematicBreakPageBreakConfig = {
  mode: "pageBreak";
  /** Target page parity (`"odd"` / `"even"` maps to section break type in DOCX; `"next"` emits `PageBreak`). */
  to?: "next" | "odd" | "even";
} & Omit<DOCX.IParagraphOptions, "children">;

export type ThematicBreakSectionBreakConfig = {
  mode: "sectionBreak";
} & ISectionProps;

export type ThematicBreakConfig =
  | ThematicBreakMode
  | ThematicBreakHrConfig
  | ThematicBreakPageBreakConfig
  | ThematicBreakSectionBreakConfig;

export type ResolvedThematicBreak =
  | ({ mode: "hr" } & Omit<ThematicBreakHrConfig, "mode">)
  | ({ mode: "pageBreak" } & Omit<ThematicBreakPageBreakConfig, "mode">)
  | ({ mode: "sectionBreak" } & Omit<ThematicBreakSectionBreakConfig, "mode">)
  | { mode: "none" };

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
  /** Spacing below header (or above footer) in twips. Set to `0` to disable. @default 160 (header) / 120 (footer) */
  spacing?: number;
  /** Border color hex (e.g. `"E2E8F0"` or `"#E2E8F0"`) for header bottom / footer top rule, or `""` to disable. @default "E2E8F0" */
  borderColor?: string;
  /** Border thickness in eighths of a point. Set to `0` to disable. @default 4 */
  borderSize?: number;
  /** Vertical text offset in half-points when a header/footer paragraph contains an inline image. Set to `0` to disable. @default 8 */
  textOffset?: number;
  /** Enable right-to-left (`bidirectional: true`) on compiled header/footer paragraphs. @default false */
  rtl?: boolean;
}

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
   * - `"hr"`: Horizontal rule paragraph (default: `1pt` `#334155` top border)
   * - `"pageBreak"`: Page break paragraph
   * - `"sectionBreak"`: Splits into a new Word section
   * - `"none"`: Ignores/omits the thematic break
   * - Or an object extending `IParagraphOptions` (`mode: "hr" | "pageBreak"`) or `ISectionProps` (`mode: "sectionBreak"`).
   * @default "hr"
   */
  thematicBreak?: ThematicBreakConfig;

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

/**
 * Defines properties for a document section, omitting the "children" property from ISectionOptions.
 * Also defining properties for MDAST to DOCX conversion.
 */
export type ISectionProps = Optional<IDefaultMdastToDocxSectionProps>;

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
  /** Pure `docx.Document` options (`title`, `creator`, `styles`, `numbering`, etc.). Deep-merged over {@link DEFAULT_DOCX_PROPS}. @default DEFAULT_DOCX_PROPS */
  docxProps?: IDocxProps;
  /** Base section properties applied to each section (overridden by `SectionNode.data`). Deep-merged over {@link DEFAULT_SECTION_PROPS}. @default DEFAULT_SECTION_PROPS */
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
  node: RootContent,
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
  node: RootContent,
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
export interface IPlugin<T extends Node = never> {
  /**
   * Processes block-level MDAST nodes and converts them to DOCX elements.
   */
  block?: (
    node: RootContent | T,
    paraProps: MutableParaOptions,
    blockChildrenProcessor: BlockNodeChildrenProcessor,
    inlineChildrenProcessor: InlineChildrenProcessor,
  ) => (Paragraph | Table)[];

  /**
   * Processes inline-level MDAST nodes and converts them to DOCX runs.
   */
  inline?: (
    node: RootContent | T,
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

export type StringMetadataKey =
  | "title"
  | "creator"
  | "description"
  | "subject"
  | "keywords"
  | "lastModifiedBy";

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
  /** Reduce page margins on auto-rotated/resized overflow pages (`true` = `360` twips / `0.25in`, or explicit twips). @default false */
  autoDropMargins?: boolean | number;
  /** Suppress the page header on auto-rotated/resized overflow pages to maximize printable height. @default false */
  autoDropHeader?: boolean;
  /** Suppress the page footer on auto-rotated/resized overflow pages to maximize printable height. @default false */
  autoDropFooter?: boolean;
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
 * Result returned by {@link resolveAutoLayout}.
 */
export interface AutoLayoutResolution {
  /** Recommended font scale factor in `(0, 1]` when `autoScaleFont` applies. */
  fontScale?: number;
  /** New `ISectionProps` to wrap the node in a `SectionNode`, or `undefined` if no wrap is needed. */
  sectionProps?: ISectionProps;
}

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
