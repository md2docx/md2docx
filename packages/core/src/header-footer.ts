import {
  BorderStyle,
  type Footer,
  Header,
  type IParagraphOptions,
  type Paragraph,
  type Table,
} from "docx";
import type { Root, RootContent } from "mdast";
import type {
  Definitions,
  DocxSection,
  FooterAst,
  HeaderAst,
  HeaderFooterStyleOptions,
  IDocxProps,
  IPlugin,
  ISectionProps,
} from "./types";

/**
 * Resolves default spacing, border, and vertical text-offset options for
 * `headerAst` / `footerAst` paragraphs unless explicitly disabled (`false`).
 */
export const resolveHeaderFooterParaOptions = (
  kind: "header" | "footer" | false,
  sectionProps?: ISectionProps,
): { paraOptions: IParagraphOptions; textOffset: number } => {
  if (!kind) return { paraOptions: {}, textOffset: 0 };
  const isHeader = kind === "header";
  const styleOpt: HeaderFooterStyleOptions | false | undefined = isHeader
    ? sectionProps?.headerStyle
    : sectionProps?.footerStyle;
  if (styleOpt === false) return { paraOptions: {}, textOffset: 0 };

  const spacingTwips = styleOpt?.spacing ?? (isHeader ? 160 : 120);
  const rawBorderColor = (styleOpt?.borderColor ?? "E2E8F0").replace(/^#/, "");
  const borderSize = styleOpt?.borderSize ?? 4;
  const textOffset = styleOpt?.textOffset ?? 8;

  const paraOptions: IParagraphOptions = {
    ...(spacingTwips > 0
      ? {
          spacing: isHeader
            ? { after: spacingTwips }
            : { before: spacingTwips },
        }
      : {}),
    ...(rawBorderColor && borderSize > 0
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

export type HeaderFooterResult<T extends Header | Footer = Header | Footer> = {
  default?: T;
  first?: T;
  even?: T;
};

type PreprocessedAstMap = Partial<Record<"default" | "first" | "even", Root>>;

export type HeaderFooterCache = Map<string, Promise<PreprocessedAstMap>>;

export interface CompileHeaderFooterOptions<T extends Header | Footer> {
  astInput: HeaderAst | FooterAst | undefined;
  Constructor: new (options: { children: (Paragraph | Table)[] }) => T;
  definitions: Definitions;
  sectionProps?: ISectionProps;
  docxProps?: IDocxProps;
  plugins?: IPlugin[];
  cache?: HeaderFooterCache;
  compileContent: (
    children: RootContent[],
    opts: {
      definitions: Definitions;
      sectionProps?: ISectionProps;
      docxProps?: IDocxProps;
      plugins?: IPlugin[];
      headerFooterKind?: "header" | "footer" | false;
    },
  ) => Promise<DocxSection>;
}

const cloneMdastNode = <T extends { children?: unknown[] }>(node: T): T => ({
  ...node,
  ...(Array.isArray(node.children)
    ? { children: node.children.map((c) => cloneMdastNode(c as T)) }
    : {}),
});

const astIds = new WeakMap<object, number>();
let nextAstId = 1;

const getAstCacheKey = (astInput: HeaderAst | FooterAst): string => {
  if (astInput === false) return "false";
  let id = astIds.get(astInput);
  if (!id) {
    id = nextAstId++;
    astIds.set(astInput, id);
  }
  return String(id);
};

/**
 * Compiles `headerAst` / `footerAst` into `docx` `Header` / `Footer` slots.
 * Returns an empty `default` header/footer when `astInput === false` to unlink inheritance.
 * Caches plugin preprocessing per unique `astInput` when `cache` is provided while creating
 * fresh `docx` `Header`/`Footer` instances per section so relationships (e.g. hyperlinks) stay valid.
 */
export const compileHeaderFooter = async <T extends Header | Footer>({
  astInput,
  Constructor,
  definitions,
  sectionProps,
  docxProps,
  plugins = [],
  cache,
  compileContent,
}: CompileHeaderFooterOptions<T>): Promise<
  HeaderFooterResult<T> | undefined
> => {
  if (!astInput && astInput !== false) return undefined;
  if (astInput === false) {
    return { default: new Constructor({ children: [] }) };
  }

  const isHeader = Constructor === Header;
  const styleOpt = isHeader
    ? sectionProps?.headerStyle
    : sectionProps?.footerStyle;
  const cacheKey = cache
    ? `${isHeader ? "h" : "f"}:${getAstCacheKey(astInput)}`
    : undefined;

  let preprocessedPromise = cache && cacheKey ? cache.get(cacheKey) : undefined;
  if (!preprocessedPromise) {
    preprocessedPromise = (async (): Promise<PreprocessedAstMap> => {
      const astMap =
        "type" in astInput ? { default: astInput as Root } : astInput;
      const preprocessed: PreprocessedAstMap = {};
      for (const key of ["default", "first", "even"] as const) {
        const sourceAst = astMap[key];
        if (sourceAst) {
          // Clone before preprocessing so shared headerAst/footerAst objects are never mutated in place.
          const ast = structuredClone(sourceAst);
          (ast as { data?: Record<string, unknown> }).data = {
            ...(ast as { data?: Record<string, unknown> }).data,
            isHeaderFooter: true,
          };
          for (const plugin of plugins) {
            await plugin?.preprocess?.(ast, definitions, docxProps ?? {});
          }
          preprocessed[key] = ast;
        }
      }
      return preprocessed;
    })();
    if (cache && cacheKey) {
      cache.set(cacheKey, preprocessedPromise);
    }
  }

  const preprocessedMap = await preprocessedPromise;
  const result: HeaderFooterResult<T> = {};
  const hfRtl = Boolean(typeof styleOpt === "object" && styleOpt.rtl);

  for (const key of ["default", "first", "even"] as const) {
    const preprocessedAst = preprocessedMap[key];
    if (preprocessedAst) {
      // Shallow-clone AST nodes per section (sharing read-only node.data/ArrayBuffers) so
      // inline/block hooks (node.type = "") don't affect other sections while each Header/Footer
      // instance owns its own docx XML relationships (hyperlinks, images).
      const ast = cloneMdastNode(preprocessedAst);
      const subSection = await compileContent(ast.children, {
        definitions,
        sectionProps: {
          ...sectionProps,
          headerAst: undefined,
          footerAst: undefined,
          rtl: hfRtl,
          direction: hfRtl ? "rtl" : undefined,
        },
        docxProps,
        plugins,
        headerFooterKind: isHeader ? "header" : "footer",
      });
      result[key] = new Constructor({
        children: subSection.children as (Paragraph | Table)[],
      });
    }
  }
  return result;
};
