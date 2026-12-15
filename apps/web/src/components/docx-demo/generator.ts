import { frontmatterPlugin } from "@m2d/frontmatter";
import { wasmImagePlugin } from "@m2d/image-wasm";
import { md2docx } from "@m2d/md2docx";
import { type Mdast2DocxPluginProps, remarkDocx } from "@m2d/remark-docx";
import { remarkSection } from "@m2d/remark-section";
import type { Parent, Root } from "mdast";
import { toDocx } from "mdast2docx";
import {
  chartjsPlugin,
  clearInMemoryCache,
  emojiPlugin,
  htmlPlugin,
  imagePlugin,
  listPlugin,
  mathPlugin,
  mermaidPlugin,
  tablePlugin,
} from "mdast2docx/plugins";
import remarkFrontmatter from "remark-frontmatter";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { resolveCodePlugin } from "./code-plugin";
import type { DocxWorkerRequest, DocxWorkerResponse } from "./docx.worker";
import { buildDocxHeaderFooterSectionProps } from "./header-footer";
import { countCustomPluginOptions } from "./plugin-options-panel";
import type {
  CodeEngine,
  DemoPluginOptions,
  HeaderFooterMode,
  ImageEngine,
  PluginId,
  TargetId,
} from "./types";

export type DemoAutoLayoutOptions = NonNullable<
  Parameters<typeof toDocx>[1]
>["autoLayout"];

export interface GenerateDocxOptions {
  markdown: string;
  target?: TargetId;
  enabledPlugins?: Partial<Record<PluginId, boolean>>;
  coverPage?: boolean;
  infoBox?: boolean;
  codeEngine?: CodeEngine;
  imageEngine?: ImageEngine;
  autoLayout?: DemoAutoLayoutOptions;
  enableIdbCache?: boolean;
  /** Offload CPU-heavy AST compilation and DOCX packing to a Web Worker. @default true */
  useWorker?: boolean;
  title?: string;
  creator?: string;
  headerFooterMode?: HeaderFooterMode;
  headerMarkdown?: string;
  footerMarkdown?: string;
  headerAstJson?: string;
  footerAstJson?: string;
  pluginOptions?: DemoPluginOptions;
}

const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

let docxWorker: Worker | null = null;
let workerDisabled = false;
let nextWorkerReqId = 1;
const pendingWorkerRequests = new Map<
  number,
  { resolve: (buf: ArrayBuffer) => void; reject: (err: Error) => void }
>();

const getDocxWorker = (): Worker | null => {
  if (workerDisabled || typeof Worker === "undefined") return null;
  if (!docxWorker) {
    try {
      docxWorker = new Worker(new URL("./docx.worker.ts", import.meta.url), {
        type: "module",
      });
      docxWorker.onmessage = (event: MessageEvent<DocxWorkerResponse>) => {
        const res = event.data;
        const pending = pendingWorkerRequests.get(res.id);
        if (!pending) return;
        pendingWorkerRequests.delete(res.id);
        if ("error" in res) {
          pending.reject(new Error(res.error));
        } else {
          pending.resolve(res.buffer);
        }
      };
      docxWorker.onerror = (err) => {
        workerDisabled = true;
        docxWorker = null;
        for (const [id, pending] of pendingWorkerRequests.entries()) {
          pendingWorkerRequests.delete(id);
          pending.reject(new Error(err.message || "DOCX Web Worker failed"));
        }
      };
    } catch {
      workerDisabled = true;
      return null;
    }
  }
  return docxWorker;
};

const runInDocxWorker = (
  req: Omit<DocxWorkerRequest, "id">,
  transfer: Transferable[] = [],
): Promise<ArrayBuffer> => {
  const worker = getDocxWorker();
  if (!worker) {
    return Promise.reject(new Error("Web Worker unavailable"));
  }
  const id = nextWorkerReqId++;
  return new Promise<ArrayBuffer>((resolve, reject) => {
    pendingWorkerRequests.set(id, { resolve, reject });
    worker.postMessage({ ...req, id } satisfies DocxWorkerRequest, transfer);
  });
};

const collectDefinitions = (
  node: Parent | Root,
  defs: Record<string, string> = {},
): Record<string, string> => {
  for (const child of node.children ?? []) {
    if (child.type === "definition") {
      defs[child.identifier.toUpperCase()] = child.url;
    } else if ("children" in child && Array.isArray(child.children)) {
      collectDefinitions(child as Parent, defs);
    }
  }
  return defs;
};

const collectImageBuffers = (
  node: Parent | Root,
  buffers: Set<ArrayBuffer> = new Set(),
): Transferable[] => {
  for (const child of node.children ?? []) {
    if (child.type === "image" || (child.type as string) === "svg") {
      const data = (child as { data?: { data?: unknown } }).data?.data;
      if (data instanceof ArrayBuffer) {
        buffers.add(data);
      } else if (
        ArrayBuffer.isView(data) &&
        data.buffer instanceof ArrayBuffer
      ) {
        buffers.add(data.buffer);
      }
    }
    if ("children" in child && Array.isArray(child.children)) {
      collectImageBuffers(child as Parent, buffers);
    }
  }
  return Array.from(buffers);
};

/**
 * Collects active client-side plugins for mdast2docx AST compilation.
 */
export const getActiveClientPlugins = async (
  enabledPlugins?: Partial<Record<PluginId, boolean>>,
  options?: {
    coverPage?: boolean;
    infoBox?: boolean;
    codeEngine?: CodeEngine;
    imageEngine?: ImageEngine;
    autoLayout?: DemoAutoLayoutOptions;
    enableIdbCache?: boolean;
    pluginOptions?: DemoPluginOptions;
  },
) => {
  const idbDisabled = options?.enableIdbCache === false;
  const cacheModeOverride = idbDisabled
    ? { cacheConfig: { cacheMode: "memory" as const } }
    : {};
  const list = [];
  if (enabledPlugins?.frontmatter !== false) {
    list.push(
      frontmatterPlugin({
        coverPage: options?.coverPage,
        infoBox: options?.infoBox,
      }),
    );
  }
  if (enabledPlugins?.code !== false) {
    list.push(
      await resolveCodePlugin(
        options?.codeEngine,
        options?.pluginOptions?.code,
      ),
    );
  }
  if (enabledPlugins?.mermaid !== false) {
    const mOpts = options?.pluginOptions?.mermaid;
    list.push(
      mermaidPlugin({
        ...(mOpts
          ? { align: mOpts.align, transparent: mOpts.transparent }
          : {}),
        ...(options?.imageEngine === "wasm"
          ? { mermaidConfig: { flowchart: { htmlLabels: false } } }
          : {}),
        ...cacheModeOverride,
      }),
    );
  }
  if (enabledPlugins?.chartjs !== false) {
    const cOpts = options?.pluginOptions?.chartjs;
    list.push(
      chartjsPlugin({
        ...(cOpts
          ? {
              align: cOpts.align,
              dpi: cOpts.dpi,
              denseRotate: cOpts.denseRotate,
              denseResize: cOpts.denseResize,
              backgroundColor: cOpts.backgroundColor,
            }
          : {}),
        ...(options?.autoLayout ? { autoLayout: options.autoLayout } : {}),
        ...cacheModeOverride,
      }),
    );
  }
  if (enabledPlugins?.html !== false) list.push(htmlPlugin());
  if (enabledPlugins?.list !== false) list.push(listPlugin());
  if (enabledPlugins?.math !== false) list.push(mathPlugin());
  if (enabledPlugins?.table !== false) {
    const tOpts = options?.pluginOptions?.table;
    list.push(
      tablePlugin({
        ...(tOpts
          ? {
              headerFill: tOpts.headerFill,
              striped: tOpts.striped,
              ...(tOpts.striped ? { stripeFill: tOpts.stripeFill } : {}),
            }
          : {}),
        ...(options?.autoLayout ? { layout: options.autoLayout } : {}),
      }),
    );
  }
  if (enabledPlugins?.emoji !== false) list.push(emojiPlugin());
  if (enabledPlugins?.image !== false) {
    const iOpts = options?.pluginOptions?.image;
    const imgConfig = {
      ...(iOpts
        ? {
            scale: iOpts.scale,
            maxW: iOpts.maxW,
            fallbackImageType: iOpts.fallbackImageType,
            quality: iOpts.quality,
            errorMode: iOpts.errorMode,
          }
        : {}),
      ...(options?.autoLayout ? { layout: options.autoLayout } : {}),
      ...cacheModeOverride,
    };
    if (options?.imageEngine === "wasm") {
      list.push(wasmImagePlugin(imgConfig));
    } else {
      list.push(
        imagePlugin({
          useWorker: options?.imageEngine !== "main",
          ...imgConfig,
        }),
      );
    }
  }
  return list;
};

/**
 * Compiles Markdown to a DOCX Blob in the browser using the specified compilation target.
 */
export const generateDocxBlob = async ({
  markdown,
  target = "md2docx",
  enabledPlugins,
  coverPage = false,
  infoBox = true,
  codeEngine = "code",
  imageEngine = "worker",
  autoLayout,
  enableIdbCache = true,
  useWorker = true,
  title = "Md2Docx Document",
  creator,
  headerFooterMode = "docx",
  headerMarkdown,
  footerMarkdown,
  headerAstJson,
  footerAstJson,
  pluginOptions,
}: GenerateDocxOptions): Promise<Blob> => {
  const docxProps = {
    title,
    creator: creator ?? `${target} Browser Engine`,
  };
  const baseSectionProps = buildDocxHeaderFooterSectionProps({
    mode:
      headerFooterMode === "markdown" && target === "mdast2docx"
        ? "docx"
        : headerFooterMode,
    headerMarkdown,
    footerMarkdown,
    headerAstJson,
    footerAstJson,
  });
  const sectionProps = {
    ...baseSectionProps,
    ...(pluginOptions
      ? {
          useTitle: pluginOptions.section.useTitle,
          page: {
            orientation: pluginOptions.section.orientation,
          },
        }
      : {}),
  };
  const hasCustomOpts = Boolean(
    pluginOptions && countCustomPluginOptions(pluginOptions) > 0,
  );
  const cacheModeOverride =
    enableIdbCache === false
      ? { cacheConfig: { cacheMode: "memory" as const } }
      : {};

  try {
    if (
      useWorker &&
      !hasCustomOpts &&
      typeof Worker !== "undefined" &&
      !workerDisabled
    ) {
      try {
        const needsDomPreprocess =
          enabledPlugins?.html !== false ||
          enabledPlugins?.mermaid !== false ||
          enabledPlugins?.chartjs !== false ||
          (enabledPlugins?.image !== false && imageEngine !== "wasm");

        if (!needsDomPreprocess) {
          const buffer = await runInDocxWorker({
            mode: "markdown",
            markdown,
            docxProps,
            enabledPlugins,
            coverPage,
            infoBox,
            codeEngine,
            imageEngine,
            autoLayout,
            enableIdbCache,
            headerFooterMode,
            headerMarkdown,
            footerMarkdown,
            headerAstJson,
            footerAstJson,
          });
          return new Blob([buffer], { type: DOCX_MIME });
        }

        // Run only DOM-dependent preprocessing (HTML, Mermaid, Canvas image rasterization) on the main thread,
        // then transfer the resolved AST + image ArrayBuffers to the Worker for compilation & ZIP packing.
        const processor = unified()
          .use(remarkParse)
          .use(remarkGfm)
          .use(remarkMath)
          .use(remarkFrontmatter)
          .use(remarkSection);
        const ast = processor.runSync(processor.parse(markdown)) as Root;
        const definitions = collectDefinitions(ast);

        const domPlugins = [];
        if (enabledPlugins?.html !== false) domPlugins.push(htmlPlugin());
        if (enabledPlugins?.mermaid !== false) {
          domPlugins.push(
            mermaidPlugin({
              ...(imageEngine === "wasm"
                ? { mermaidConfig: { flowchart: { htmlLabels: false } } }
                : {}),
              ...cacheModeOverride,
            }),
          );
        }
        if (enabledPlugins?.chartjs !== false) {
          domPlugins.push(
            chartjsPlugin({
              ...(autoLayout ? { autoLayout } : {}),
              ...cacheModeOverride,
            }),
          );
        }
        if (enabledPlugins?.image !== false) {
          domPlugins.push(
            imageEngine === "wasm"
              ? wasmImagePlugin({
                  ...(autoLayout ? { layout: autoLayout } : {}),
                  ...cacheModeOverride,
                })
              : imagePlugin({
                  useWorker: imageEngine !== "main",
                  ...(autoLayout ? { layout: autoLayout } : {}),
                  ...cacheModeOverride,
                }),
          );
        }

        for (const plugin of domPlugins) {
          // biome-ignore lint/suspicious/noExplicitAny: plugin preprocess compatibility
          await (plugin as any).preprocess?.(
            ast,
            definitions,
            docxProps,
            autoLayout,
          );
        }

        const transfer = collectImageBuffers(ast);
        const buffer = await runInDocxWorker(
          {
            mode: "ast",
            ast,
            docxProps,
            enabledPlugins,
            coverPage,
            infoBox,
            codeEngine,
            imageEngine,
            autoLayout,
            enableIdbCache,
            headerFooterMode,
            headerMarkdown,
            footerMarkdown,
            headerAstJson,
            footerAstJson,
          },
          transfer,
        );
        return new Blob([buffer], { type: DOCX_MIME });
      } catch {
        // Fall back to main-thread compilation if Worker execution fails
      }
    }

    if (target === "md2docx" || target === "remark-docx") {
      const pluginProps: Mdast2DocxPluginProps = {};
      if (enabledPlugins?.frontmatter === false) {
        pluginProps.frontmatter = false;
      } else {
        pluginProps.frontmatter = { coverPage, infoBox };
      }

      // Handle code engine:
      // If code is disabled, pass false in pluginProps.
      // If non-default engine (lowlight or shiki), disable built-in code and pass the engine via pluginProps.plugins
      if (enabledPlugins?.code === false) {
        pluginProps.code = false;
      } else if (codeEngine !== "code") {
        pluginProps.code = false;
        const activeCodePlugin = await resolveCodePlugin(
          codeEngine,
          pluginOptions?.code,
        );
        pluginProps.plugins = [activeCodePlugin];
      } else if (pluginOptions?.code) {
        pluginProps.code = pluginOptions.code;
      }

      if (enabledPlugins?.mermaid === false) {
        pluginProps.mermaid = false;
      } else {
        pluginProps.mermaid = {
          ...(pluginOptions?.mermaid
            ? {
                align: pluginOptions.mermaid.align,
                transparent: pluginOptions.mermaid.transparent,
              }
            : {}),
          ...(imageEngine === "wasm"
            ? { mermaidConfig: { flowchart: { htmlLabels: false } } }
            : {}),
          ...cacheModeOverride,
        };
      }
      if (enabledPlugins?.chartjs === false) {
        pluginProps.chartjs = false;
      } else {
        pluginProps.chartjs = {
          ...(pluginOptions?.chartjs
            ? {
                align: pluginOptions.chartjs.align,
                dpi: pluginOptions.chartjs.dpi,
                denseRotate: pluginOptions.chartjs.denseRotate,
                denseResize: pluginOptions.chartjs.denseResize,
                backgroundColor: pluginOptions.chartjs.backgroundColor,
              }
            : {}),
          ...(autoLayout ? { autoLayout } : {}),
          ...cacheModeOverride,
        };
      }
      if (enabledPlugins?.image === false) {
        pluginProps.image = false;
      } else if (imageEngine === "wasm") {
        pluginProps.image = false;
        pluginProps.plugins = [
          ...(pluginProps.plugins ?? []),
          wasmImagePlugin({
            ...(pluginOptions?.image
              ? {
                  scale: pluginOptions.image.scale,
                  maxW: pluginOptions.image.maxW,
                  fallbackImageType: pluginOptions.image.fallbackImageType,
                  quality: pluginOptions.image.quality,
                  errorMode: pluginOptions.image.errorMode,
                }
              : {}),
            ...(autoLayout ? { layout: autoLayout } : {}),
            ...cacheModeOverride,
          }),
        ];
      } else {
        pluginProps.image = {
          useWorker: imageEngine !== "main",
          ...(pluginOptions?.image
            ? {
                scale: pluginOptions.image.scale,
                maxW: pluginOptions.image.maxW,
                fallbackImageType: pluginOptions.image.fallbackImageType,
                quality: pluginOptions.image.quality,
                errorMode: pluginOptions.image.errorMode,
              }
            : {}),
          ...(autoLayout ? { layout: autoLayout } : {}),
          ...cacheModeOverride,
        };
      }
      if (enabledPlugins?.html === false) pluginProps.html = false;
      if (enabledPlugins?.table === false) {
        pluginProps.table = false;
      } else if (pluginOptions?.table || autoLayout) {
        pluginProps.table = {
          ...(pluginOptions?.table
            ? {
                headerFill: pluginOptions.table.headerFill,
                striped: pluginOptions.table.striped,
                ...(pluginOptions.table.striped
                  ? { stripeFill: pluginOptions.table.stripeFill }
                  : {}),
              }
            : {}),
          ...(autoLayout ? { layout: autoLayout } : {}),
        };
      }
      if (enabledPlugins?.list === false) pluginProps.list = false;
      if (enabledPlugins?.math === false) pluginProps.math = false;
      if (enabledPlugins?.emoji === false) pluginProps.emoji = false;
      if (autoLayout) pluginProps.autoLayout = autoLayout;

      if (target === "md2docx") {
        return (await md2docx(
          markdown,
          docxProps,
          // biome-ignore lint/suspicious/noExplicitAny: sectionProps header/footer compatibility
          sectionProps as any,
          "blob",
          pluginProps,
        )) as Blob;
      }

      const processor = unified()
        .use(remarkParse)
        .use(remarkGfm)
        .use(remarkMath)
        .use(remarkFrontmatter)
        .use(remarkSection)
        // biome-ignore lint/suspicious/noExplicitAny: sectionProps header/footer compatibility
        .use(remarkDocx, "blob", docxProps, sectionProps as any, pluginProps);
      const res = await processor.process(markdown);
      return (await res.result) as Blob;
    }

    // target === "mdast2docx"
    const plugins = await getActiveClientPlugins(enabledPlugins, {
      coverPage,
      infoBox,
      codeEngine,
      imageEngine,
      autoLayout,
      enableIdbCache,
      pluginOptions,
    });
    const processor = unified()
      .use(remarkParse)
      .use(remarkGfm)
      .use(remarkMath)
      .use(remarkFrontmatter)
      .use(remarkSection);
    const ast = processor.runSync(processor.parse(markdown)) as Root;
    return (await toDocx(ast, {
      docxProps,
      // biome-ignore lint/suspicious/noExplicitAny: sectionProps header/footer compatibility
      sectionProps: sectionProps as any,
      // biome-ignore lint/suspicious/noExplicitAny: generic AST plugin compatibility
      plugins: plugins as any,
      autoLayout,
      outputType: "blob",
    })) as Blob;
  } finally {
    clearInMemoryCache();
  }
};
