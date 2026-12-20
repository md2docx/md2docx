import {
  Footer,
  Header,
  type IPropertiesOptions,
  PageBreak,
  Paragraph,
  SectionType,
  Table,
  type TableOfContents,
  TextDirection,
} from "docx";
import GithubSlugger from "github-slugger";
import type { Root, RootContent } from "mdast";
import { buildTocNodes, createBlockProcessor } from "./block";
import { compileHeaderFooter, type HeaderFooterCache } from "./header-footer";
import type {
  Definitions,
  DocxSection,
  FootnoteDefinitions,
  IDefaultMdastToDocxSectionProps,
  IDocxProps,
  IPlugin,
  ISectionProps,
  ToDocxOptions,
} from "./types";
import {
  DEFAULT_SECTION_PROPS,
  DEFAULT_TO_DOCX_OPTIONS,
  getDefinitions,
  mergeOptions,
  resolveThematicBreakConfig,
  warnOnce,
} from "./utils";

export { createInlineProcessor } from "./inline";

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
  headerFooterCache?: HeaderFooterCache;
}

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
    headerFooterCache,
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
  } = rawSectionProps as IDefaultMdastToDocxSectionProps;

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
    cache: headerFooterCache,
    compileContent: compileSectionContent,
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

/** Splits nodes on thematic breaks when `thematicBreak` is `"sectionBreak"` or `pageBreak` with `to: "odd" | "even"`. */
const pushNodesWithSectionBreaks = (
  nodes: RootContent[],
  secOpts: CompileSectionContentOptions,
  sectionPromises: Promise<DocxSection>[],
) => {
  const thematicBreakConfig = resolveThematicBreakConfig(
    secOpts.sectionProps?.thematicBreak,
  );
  const isParityBreak =
    thematicBreakConfig.mode === "pageBreak" &&
    (thematicBreakConfig.to === "odd" || thematicBreakConfig.to === "even");
  if (thematicBreakConfig.mode !== "sectionBreak" && !isParityBreak) {
    sectionPromises.push(compileSectionContent(nodes, secOpts));
    return;
  }
  const nextSecOpts: CompileSectionContentOptions =
    thematicBreakConfig.mode === "sectionBreak"
      ? (() => {
          const { mode: _m, ...secOverrides } = thematicBreakConfig;
          return {
            ...secOpts,
            sectionProps: mergeOptions(secOverrides, secOpts.sectionProps),
          };
        })()
      : {
          ...secOpts,
          sectionProps: mergeOptions<ISectionProps>(
            {
              properties: {
                type:
                  thematicBreakConfig.to === "odd"
                    ? SectionType.ODD_PAGE
                    : SectionType.EVEN_PAGE,
              },
            },
            secOpts.sectionProps,
          ),
        };

  let chunk: RootContent[] = [];
  let isFirstChunk = true;
  for (const node of nodes) {
    if (node.type === "thematicBreak") {
      sectionPromises.push(
        compileSectionContent(chunk, isFirstChunk ? secOpts : nextSecOpts),
      );
      chunk = [];
      isFirstChunk = false;
    } else {
      chunk.push(node);
    }
  }
  sectionPromises.push(
    compileSectionContent(chunk, isFirstChunk ? secOpts : nextSecOpts),
  );
};

/**
 * Compiles top-level loose nodes and `SectionNode` containers into DOCX sections,
 * splitting on `thematicBreak` when `sectionBreak` or odd/even `pageBreak` parity is enabled.
 */
const splitAndCompileSections = async (
  root: Root,
  effectiveSectionProps: ISectionProps,
  sectionCompileOptions: CompileSectionContentOptions,
): Promise<DocxSection[]> => {
  const sectionPromises: Promise<DocxSection>[] = [];
  let looseNodes: RootContent[] = [];

  /** Flushes accumulated top-level non-section nodes into section compilation. */
  const flushLoose = () => {
    if (looseNodes.length === 0) return;
    pushNodesWithSectionBreaks(
      looseNodes,
      sectionCompileOptions,
      sectionPromises,
    );
    looseNodes = [];
  };

  for (const child of root.children) {
    if (child.type === "section") {
      flushLoose();
      pushNodesWithSectionBreaks(
        child.children ?? [],
        {
          ...sectionCompileOptions,
          sectionProps: mergeOptions(
            child.data as ISectionProps,
            effectiveSectionProps,
          ),
        },
        sectionPromises,
      );
    } else {
      looseNodes.push(child);
    }
  }

  flushLoose();

  if (sectionPromises.length === 0) {
    sectionPromises.push(compileSectionContent([], sectionCompileOptions));
  }
  return Promise.all(sectionPromises);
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
    plugins,
    docxProps,
    sectionProps,
    autoLayout,
    toc,
    preferFrontmatter,
    onWarn,
  } = mergeOptions<typeof DEFAULT_TO_DOCX_OPTIONS>(
    options,
    DEFAULT_TO_DOCX_OPTIONS,
  );

  const activePlugins = plugins.filter((p): p is IPlugin => Boolean(p));
  const { definitions, footnoteDefinitions } = getDefinitions(root.children);

  warnOnce.reset();
  if (onWarn) {
    warnOnce.setHandler(onWarn);
  }

  try {
    for (const plugin of activePlugins) {
      await plugin?.preprocess?.(root, definitions, docxProps, autoLayout);
    }

    const frontmatterSectionProps = (
      root.data as { defaultSectionProps?: ISectionProps } | undefined
    )?.defaultSectionProps;

    const effectiveSectionProps: ISectionProps = mergeOptions(
      preferFrontmatter
        ? mergeOptions(frontmatterSectionProps, sectionProps)
        : mergeOptions(sectionProps, frontmatterSectionProps),
      DEFAULT_SECTION_PROPS,
    );

    const baseCompileOptions = {
      definitions,
      docxProps,
      plugins: activePlugins,
      slugger: new GithubSlugger(),
      headingSlugs: new Set<string>(),
    };

    const footnoteCompileOptions = {
      ...baseCompileOptions,
      sectionProps: {
        footnoteProps: effectiveSectionProps.footnoteProps,
      },
    };

    const sectionCompileOptions: CompileSectionContentOptions = {
      ...baseCompileOptions,
      footnoteDefinitions,
      sectionProps: effectiveSectionProps,
      preferFrontmatter,
      headerFooterCache: new Map(),
    };

    const footnoteOffset = Object.keys(footnotes).length;

    /** compile footnote to docx nodes */
    const compileFootnote = async (
      footnote: FootnoteDefinitions[string],
      index: number,
    ) => {
      const footnoteId = footnoteOffset + index + 1;
      footnote.id = footnoteId;
      footnotes[footnoteId] = (await compileSectionContent(
        footnote.children as RootContent[],
        footnoteCompileOptions,
      )) as { children: Paragraph[] };
    };

    await Promise.all(Object.values(footnoteDefinitions).map(compileFootnote));

    const sections = await splitAndCompileSections(
      root,
      effectiveSectionProps,
      sectionCompileOptions,
    );

    if (toc) {
      const firstSection = sections[0];
      const hasContent = firstSection.children.length > 0;
      const isRtlFirst = Boolean(
        effectiveSectionProps.rtl || effectiveSectionProps.direction === "rtl",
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
      ...docxProps,
      footnotes,
      sections: sections as unknown as IPropertiesOptions["sections"],
    };
  } finally {
    if (onWarn) {
      warnOnce.setHandler();
    }
  }
};
