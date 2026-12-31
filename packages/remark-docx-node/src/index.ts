import { nodeChartjsPlugin } from "@m2d/chartjs-node";
import { codePlugin } from "@m2d/code";
import {
  type AutoLayoutConfig,
  type IDocxProps,
  type IPlugin,
  type Optional,
  type TocOptions,
  toDocx,
} from "@m2d/core";
import {
  DEFAULT_SECTION_PROPS,
  type FooterMarkdown,
  type HeaderFooterMarkdownOptions,
  type HeaderMarkdown,
  type RemarkSectionProps,
  resolveRemarkSectionProps,
} from "@m2d/core/utils";

export type {
  FooterMarkdown,
  HeaderFooterMarkdownOptions,
  HeaderMarkdown,
  RemarkSectionProps,
};

import { a11yPlugin } from "@m2d/a11y";
import { editorialPlugin } from "@m2d/editorial";
import { emojiPlugin } from "@m2d/emoji";
import { frontmatterPlugin, parseFrontmatter } from "@m2d/frontmatter";
import { nodeHtmlPlugin } from "@m2d/html-node";
import { nodeImagePlugin } from "@m2d/image-node";
import { listPlugin } from "@m2d/list";
import { mathPlugin } from "@m2d/math";
import { mermaidPelePlugin } from "@m2d/mermaid-pele";
import { tablePlugin } from "@m2d/table";
import type { OutputByType, OutputType } from "docx";
import type { Root } from "mdast";
import type { Plugin } from "unified";

export interface Mdast2DocxNodePluginProps {
  chartjs?: Parameters<typeof nodeChartjsPlugin>[0] | false;
  code?: Parameters<typeof codePlugin>[0] | false;
  html?: Parameters<typeof nodeHtmlPlugin>[0] | false;
  mermaid?: Parameters<typeof mermaidPelePlugin>[0] | false;
  list?: Parameters<typeof listPlugin>[0] | false;
  table?: Parameters<typeof tablePlugin>[0] | false;
  emoji?: Parameters<typeof emojiPlugin>[0] | false;
  image?: Parameters<typeof nodeImagePlugin>[0] | false;
  math?: Parameters<typeof mathPlugin>[0] | false;
  frontmatter?: Parameters<typeof frontmatterPlugin>[0] | false;
  editorial?: Parameters<typeof editorialPlugin>[0] | boolean;
  a11y?: Parameters<typeof a11yPlugin>[0] | boolean;
  /** Additional custom plugins appended after the built-in plugins. */
  plugins?: Array<Optional<IPlugin>>;
  /** Adaptive layout / auto-scaling configuration shared across plugins. */
  autoLayout?: AutoLayoutConfig;
  /** Insert a native Word Table of Contents at the beginning of the document. */
  toc?: boolean | TocOptions;
  /** When `true`, YAML/TOML frontmatter metadata and section settings override caller-provided `docxProps` / `sectionProps`. @default false */
  preferFrontmatter?: boolean;
}

/**
 * A unified compiler plugin to convert MDAST to DOCX on Node.js using `mdast2docx/plugins/node`.
 * Automatically configures `codePlugin`, `nodeHtmlPlugin`, `nodeImagePlugin`, and `nodeMermaidPlugin` for server-side rasterization and parsing.
 *
 * @param outputType - The output type for DOCX generation (e.g. "uint8array", "blob", "buffer", "base64").
 *                     Defaults to `"uint8array"`.
 * @param docxProps - Global DOCX document properties passed to `toDocx`. Optional.
 * @param sectionProps - Section-level props including plugin overrides. Optional.
 * @param pluginProps - Configurations for node plugins, or pass `false` to disable any default plugin.
 * @returns A unified plugin that injects a DOCX compiler.
 */
export const remarkDocx: Plugin<
  [
    outputType?: OutputType,
    docxProps?: IDocxProps,
    sectionProps?: RemarkSectionProps,
    pluginProps?: Mdast2DocxNodePluginProps,
  ],
  Root
> = function remarkDocxNodePlugin(
  outputType = "uint8array",
  docxProps = {},
  sectionProps = { ...DEFAULT_SECTION_PROPS },
  pluginProps = {},
) {
  // @ts-expect-error -- compiler type does not support Promise
  this.compiler = (
    node: Root,
    file?: {
      path?: string;
      dirname?: string;
      extname?: string;
      message?: (reason: string, options?: unknown) => void;
    },
  ): Promise<OutputByType[OutputType]> => {
    if (file?.path) {
      file.extname = ".docx";
    }
    const userPlugins = (pluginProps?.plugins ?? []).filter((p): p is IPlugin =>
      Boolean(p),
    );
    const defaultPlugins: IPlugin[] = [];
    const imageProp =
      pluginProps?.image === false
        ? false
        : {
            ...pluginProps?.image,
            ...(file?.dirname && !pluginProps?.image?.pathPrefix
              ? { pathPrefix: file.dirname }
              : {}),
          };

    (
      [
        [pluginProps?.frontmatter, frontmatterPlugin],
        [
          pluginProps?.editorial === true
            ? {}
            : (pluginProps?.editorial ?? false),
          editorialPlugin,
        ],
        [
          pluginProps?.a11y === true ? {} : (pluginProps?.a11y ?? false),
          a11yPlugin,
        ],
        [pluginProps?.code, codePlugin],
        [pluginProps?.html, nodeHtmlPlugin],
        [pluginProps?.mermaid, mermaidPelePlugin],
        [pluginProps?.chartjs, nodeChartjsPlugin],
        [pluginProps?.list, listPlugin],
        [pluginProps?.math, mathPlugin],
        [pluginProps?.table, tablePlugin],
        [pluginProps?.emoji, emojiPlugin],
        [imageProp, nodeImagePlugin],
      ] as [unknown, (arg?: unknown) => IPlugin][]
    ).forEach(([prop, plugin]) => {
      if (prop !== false) defaultPlugins.push(plugin(prop));
    });

    const preferFrontmatter = Boolean(pluginProps?.preferFrontmatter);
    const finalSectionProps = resolveRemarkSectionProps(
      node as Root,
      sectionProps,
      (md: string) => this.parse(md) as Root,
      parseFrontmatter,
      preferFrontmatter,
    );

    return toDocx(node as Root, {
      plugins: [...defaultPlugins, ...userPlugins],
      docxProps,
      sectionProps: finalSectionProps,
      autoLayout: pluginProps?.autoLayout,
      toc: pluginProps?.toc,
      preferFrontmatter,
      onWarn: file?.message
        ? (reason, warnNode) => {
            file.message?.(reason, {
              place: warnNode?.position,
              source: "md2docx",
            });
          }
        : undefined,
      outputType,
    });
  };
  return (node) => node;
};

export const remarkDocxNode = remarkDocx;
