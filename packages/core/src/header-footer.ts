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

export interface CompileHeaderFooterOptions<T extends Header | Footer> {
  astInput: HeaderAst | FooterAst | undefined;
  Constructor: new (options: { children: (Paragraph | Table)[] }) => T;
  definitions: Definitions;
  sectionProps?: ISectionProps;
  docxProps?: IDocxProps;
  plugins?: IPlugin[];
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

/**
 * Compiles `headerAst` / `footerAst` into `docx` `Header` / `Footer` slots.
 * Returns an empty `default` header/footer when `astInput === false` to unlink inheritance.
 */
export const compileHeaderFooter = async <T extends Header | Footer>({
  astInput,
  Constructor,
  definitions,
  sectionProps,
  docxProps,
  plugins = [],
  compileContent,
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
        await plugin?.preprocess?.(ast, definitions, docxProps ?? {});
      }
      const subSection = await compileContent(ast.children, {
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
