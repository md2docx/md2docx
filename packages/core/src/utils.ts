import {
  groupAutoLayoutItems,
  type Parent,
  type Root,
  type RootContent,
  type SectionNode,
} from "@m2d/mdast";
import type * as DOCX from "docx";
import { BorderStyle, PageOrientation, SectionType } from "docx";
import type {
  AutoLayoutConfig,
  AutoLayoutOptions,
  AutoLayoutResolution,
  ContentLayoutMetrics,
  Definitions,
  FootnoteDefinitions,
  IDefaultMdastToDocxSectionProps,
  IDocxProps,
  ISectionProps,
  RemarkSectionProps,
  ResolvedThematicBreak,
  StringMetadataKey,
  ThematicBreakConfig,
  ToDocxOptions,
  WarnHandler,
} from "./types";

export { convertInchesToTwip, convertMillimetersToTwip } from "docx";
export type * from "./types";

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

/**
 * Extracts the textual content from a given MDAST node.
 * Recursively processes child nodes if present.
 *
 * @param node - The MDAST node to extract text from.
 * @returns The combined text content of the node and its children.
 */
export const getTextContent = (node: RootContent): string => {
  if ((node as Parent).children?.length)
    return (node as Parent).children.map(getTextContent).join("");

  return (node as { value?: string }).value ?? "";
};

export const DEFAULT_HR_BORDER: NonNullable<DOCX.IParagraphOptions["border"]> =
  {
    top: { style: BorderStyle.SINGLE, size: 8, color: "334155" },
  };

/**
 * Normalizes a string or object `ThematicBreakConfig` into a discriminated object.
 */
export const resolveThematicBreakConfig = (
  config?: ThematicBreakConfig,
): ResolvedThematicBreak => {
  if (!config || typeof config === "string") {
    return { mode: config ?? "hr" };
  }

  if (config.mode === "pageBreak" || config.mode === "sectionBreak") {
    return config;
  }

  const { mode: _, ...rest } = config;
  return { mode: "hr", ...rest };
};

/** Default section conversion options (`useTitle: true`, `trimInnerSpaces: true`, `thematicBreak: "hr"` with `1pt` `#334155` top border). */
export const DEFAULT_SECTION_PROPS: IDefaultMdastToDocxSectionProps = {
  useTitle: true,
  trimInnerSpaces: true,
  thematicBreak: "hr",
};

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

/**
 * Default `toDocx` / `toSections` options deep-merged with caller-provided `options`.
 */
export const DEFAULT_TO_DOCX_OPTIONS: ToDocxOptions &
  Required<
    Pick<
      ToDocxOptions,
      "plugins" | "docxProps" | "preferFrontmatter" | "outputType"
    >
  > = {
  plugins: [],
  docxProps: DEFAULT_DOCX_PROPS,
  preferFrontmatter: false,
  outputType: "uint8array",
};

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

    const dropMarginTwips =
      typeof effective.autoDropMargins === "number"
        ? effective.autoDropMargins
        : effective.autoDropMargins
          ? 360
          : undefined;
    const effectiveHeaderAst =
      effective.headerAst !== undefined
        ? effective.headerAst
        : effective.autoDropHeader
          ? false
          : undefined;
    const effectiveFooterAst =
      effective.footerAst !== undefined
        ? effective.footerAst
        : effective.autoDropFooter
          ? false
          : undefined;

    suggestedProps = {
      ...(effectiveHeaderAst !== undefined
        ? { headerAst: effectiveHeaderAst }
        : {}),
      ...(effectiveFooterAst !== undefined
        ? { footerAst: effectiveFooterAst }
        : {}),
      properties: {
        ...currentSectionProps.properties,
        ...(orientationChanged &&
        currentSectionProps.properties?.type === SectionType.CONTINUOUS
          ? { type: SectionType.NEXT_PAGE }
          : {}),
        page: {
          ...page,
          ...(dropMarginTwips !== undefined
            ? {
                margin: {
                  top: dropMarginTwips,
                  right: dropMarginTwips,
                  bottom: dropMarginTwips,
                  left: dropMarginTwips,
                },
              }
            : {}),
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
