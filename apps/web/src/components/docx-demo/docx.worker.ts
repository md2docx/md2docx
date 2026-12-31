import { frontmatterPlugin } from "@m2d/frontmatter";
import { wasmImagePlugin } from "@m2d/image-wasm";
import { remarkSection } from "@m2d/remark-section";
import type { Parent, Root } from "mdast";
import { toDocx } from "mdast2docx";
import {
  a11yPlugin,
  editorialPlugin,
  emojiPlugin,
  imagePlugin,
  listPlugin,
  mathPlugin,
  tablePlugin,
} from "mdast2docx/plugins";
import remarkFrontmatter from "remark-frontmatter";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { resolveCodePlugin } from "./code-plugin";
import type { DemoAutoLayoutOptions } from "./generator";
import { buildDocxHeaderFooterSectionProps } from "./header-footer";
import type {
  CodeEngine,
  HeaderFooterMode,
  ImageEngine,
  PluginId,
} from "./types";

export interface DocxWorkerRequest {
  id: number;
  mode: "markdown" | "ast";
  markdown?: string;
  ast?: Root;
  docxProps: {
    title: string;
    creator: string;
  };
  enabledPlugins?: Partial<Record<PluginId, boolean>>;
  coverPage?: boolean;
  infoBox?: boolean;
  codeEngine?: CodeEngine;
  imageEngine?: ImageEngine;
  autoLayout?: DemoAutoLayoutOptions;
  enableIdbCache?: boolean;
  headerFooterMode?: HeaderFooterMode;
  headerMarkdown?: string;
  footerMarkdown?: string;
  headerAstJson?: string;
  footerAstJson?: string;
}

export type DocxWorkerResponse =
  { id: number; buffer: ArrayBuffer } | { id: number; error: string };

const mdProcessor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkMath)
  .use(remarkFrontmatter)
  .use(remarkSection);

/**
 * Rehydrates ArrayBuffers if structured clone wrapped them or ensures image inline hook works cleanly.
 */
const buildWorkerPlugins = async (req: DocxWorkerRequest) => {
  const {
    enabledPlugins,
    coverPage,
    infoBox,
    codeEngine,
    imageEngine,
    autoLayout,
    enableIdbCache,
    mode,
  } = req;

  const cacheModeOverride =
    enableIdbCache === false
      ? { cacheConfig: { cacheMode: "memory" as const } }
      : {};

  const plugins = [];
  if (enabledPlugins?.frontmatter !== false) {
    plugins.push(frontmatterPlugin({ coverPage, infoBox }));
  }
  if (enabledPlugins?.editorial) {
    plugins.push(editorialPlugin());
  }
  if (enabledPlugins?.a11y) {
    plugins.push(a11yPlugin());
  }
  if (enabledPlugins?.code !== false) {
    plugins.push(await resolveCodePlugin(codeEngine));
  }
  if (enabledPlugins?.list !== false) plugins.push(listPlugin());
  if (enabledPlugins?.math !== false) plugins.push(mathPlugin());
  if (enabledPlugins?.table !== false) {
    plugins.push(tablePlugin(autoLayout ? { layout: autoLayout } : undefined));
  }
  if (enabledPlugins?.emoji !== false) plugins.push(emojiPlugin());

  if (enabledPlugins?.image !== false) {
    if (imageEngine === "wasm" && mode === "markdown") {
      plugins.push(
        wasmImagePlugin({
          ...(autoLayout ? { layout: autoLayout } : {}),
          ...cacheModeOverride,
        }),
      );
    } else {
      // Main-thread DOM preprocess already resolved SVG/body images; keep full plugin
      // with useWorker: false so raster images in headerAst/footerAst resolve in-worker.
      const img = imagePlugin({
        useWorker: false,
        ...(autoLayout ? { layout: autoLayout } : {}),
        ...cacheModeOverride,
      });
      plugins.push(img);
    }
  }

  return plugins;
};

const postWorkerMessage = (
  msg: DocxWorkerResponse,
  transfer?: Transferable[],
) => {
  (
    self as unknown as {
      postMessage: (message: unknown, transfer?: Transferable[]) => void;
    }
  ).postMessage(msg, transfer);
};

self.onmessage = async (event: MessageEvent<DocxWorkerRequest>) => {
  const req = event.data;
  try {
    let ast: Root;
    if (req.mode === "markdown") {
      ast = mdProcessor.runSync(mdProcessor.parse(req.markdown ?? "")) as Root;
    } else {
      ast = (req.ast ?? { type: "root", children: [] }) as Root & Parent;
    }

    const plugins = await buildWorkerPlugins(req);
    const sectionProps = buildDocxHeaderFooterSectionProps({
      mode: req.headerFooterMode === "markdown" ? "docx" : req.headerFooterMode,
      headerMarkdown: req.headerMarkdown,
      footerMarkdown: req.footerMarkdown,
      headerAstJson: req.headerAstJson,
      footerAstJson: req.footerAstJson,
    });
    const result = await toDocx(ast, {
      docxProps: req.docxProps,
      // biome-ignore lint/suspicious/noExplicitAny: sectionProps header/footer compatibility
      sectionProps: sectionProps as any,
      // biome-ignore lint/suspicious/noExplicitAny: generic AST plugin compatibility
      plugins: plugins as any,
      autoLayout: req.autoLayout,
      outputType: "arraybuffer",
    });

    const buffer =
      result instanceof ArrayBuffer
        ? result
        : ArrayBuffer.isView(result)
          ? (result.buffer as ArrayBuffer)
          : await new Blob([result as BlobPart]).arrayBuffer();

    postWorkerMessage({ id: req.id, buffer }, [buffer]);
  } catch (err) {
    postWorkerMessage({
      id: req.id,
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
