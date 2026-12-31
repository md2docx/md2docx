import { frontmatterPlugin } from "@m2d/frontmatter";
import { wasmImagePlugin } from "@m2d/image-wasm";
import { md2docx } from "@m2d/md2docx";
import { mermaidPelePlugin } from "@m2d/mermaid-pele";
import { type Mdast2DocxPluginProps, remarkDocx } from "@m2d/remark-docx";
import { remarkSection } from "@m2d/remark-section";
import type { Parent, Root } from "mdast";
import { type IPlugin, toDocx } from "mdast2docx";
import {
  a11yPlugin,
  chartjsPlugin,
  editorialPlugin,
  emojiPlugin,
  htmlPlugin,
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
import type { DocxWorkerRequest, DocxWorkerResponse } from "./docx.worker";
import { buildDocxHeaderFooterSectionProps } from "./header-footer";
import { countCustomPluginOptions } from "./plugin-options-defaults";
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
  preferFrontmatter?: boolean;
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
      docxWorker.onmessageerror = () => {
        for (const [id, pending] of pendingWorkerRequests.entries()) {
          pendingWorkerRequests.delete(id);
          pending.reject(
            new Error("DOCX Web Worker message serialization error"),
          );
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
    const timer = setTimeout(() => {
      if (pendingWorkerRequests.delete(id)) {
        workerDisabled = true;
        reject(new Error("DOCX Web Worker timed out"));
      }
    }, 10000);
    pendingWorkerRequests.set(id, {
      resolve: (buf) => {
        clearTimeout(timer);
        resolve(buf);
      },
      reject: (err) => {
        clearTimeout(timer);
        reject(err);
      },
    });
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

/** Builds normalized Editorial plugin options from flat demo overrides. */
const buildEditorialConfig = (pluginOptions?: DemoPluginOptions) => {
  const ed = pluginOptions?.editorial;
  if (!ed) return undefined;
  return {
    ...(ed.kicker?.trim() ? { kicker: ed.kicker.trim() } : {}),
    ...(ed.subtitle?.trim() ? { subtitle: ed.subtitle.trim() } : {}),
    ...(ed.byline?.trim() ? { byline: ed.byline.trim() } : {}),
    ...(ed.leadParagraph === false
      ? { leadParagraph: false }
      : ed.leadSize !== undefined || ed.leadColor?.trim()
        ? {
            leadParagraph: {
              ...(ed.leadSize !== undefined ? { size: ed.leadSize } : {}),
              ...(ed.leadColor?.trim() ? { color: ed.leadColor.trim() } : {}),
            },
          }
        : {}),
    ...(ed.caption === false
      ? { caption: false }
      : ed.captionAlignment
        ? { caption: { alignment: ed.captionAlignment } }
        : {}),
    ...(ed.useFrontmatter !== undefined
      ? { useFrontmatter: ed.useFrontmatter }
      : {}),
  };
};

/** Builds normalized Accessibility plugin options from flat demo overrides. */
const buildA11yConfig = (pluginOptions?: DemoPluginOptions) => {
  const a11y = pluginOptions?.a11y;
  if (!a11y) return undefined;
  return {
    ...(a11y.lang?.trim() ? { lang: a11y.lang.trim() } : {}),
    ...(a11y.deriveTitle !== undefined
      ? { deriveTitle: a11y.deriveTitle }
      : {}),
    ...(a11y.normalizeHeadings !== undefined
      ? { normalizeHeadings: a11y.normalizeHeadings }
      : {}),
    ...(a11y.autoAlt !== undefined ? { autoAlt: a11y.autoAlt } : {}),
    ...(a11y.allowBareUrls !== undefined
      ? { allowBareUrls: a11y.allowBareUrls }
      : {}),
    ...(a11y.maxUrlLength !== undefined
      ? { maxUrlLength: a11y.maxUrlLength }
      : {}),
    ...(a11y.checkLinks !== undefined ? { checkLinks: a11y.checkLinks } : {}),
    ...(a11y.checkTables !== undefined
      ? { checkTables: a11y.checkTables }
      : {}),
    ...(a11y.strict !== undefined ? { strict: a11y.strict } : {}),
  };
};

/** Builds normalized Mermaid plugin options. */
const buildMermaidConfig = (
  pluginOptions?: DemoPluginOptions,
  imageEngine?: ImageEngine,
  cacheModeOverride: Record<string, unknown> = {},
) => ({
  ...pluginOptions?.mermaid,
  ...(imageEngine === "wasm"
    ? { mermaidConfig: { flowchart: { htmlLabels: false } } }
    : {}),
  ...cacheModeOverride,
});

/** Builds normalized Chart.js plugin options. */
const buildChartJsConfig = (
  pluginOptions?: DemoPluginOptions,
  autoLayout?: DemoAutoLayoutOptions,
  cacheModeOverride: Record<string, unknown> = {},
) => ({
  ...pluginOptions?.chartjs,
  ...(autoLayout ? { layout: autoLayout } : {}),
  ...cacheModeOverride,
});

/** Builds normalized Table plugin options. */
const buildTableConfig = (
  pluginOptions?: DemoPluginOptions,
  autoLayout?: DemoAutoLayoutOptions,
) => ({
  ...pluginOptions?.table,
  ...(autoLayout ? { layout: autoLayout } : {}),
});

/** Builds normalized Image/WASM-Image plugin options. */
const buildImageConfig = (
  pluginOptions?: DemoPluginOptions,
  autoLayout?: DemoAutoLayoutOptions,
  cacheModeOverride: Record<string, unknown> = {},
) => ({
  ...pluginOptions?.image,
  ...(autoLayout ? { layout: autoLayout } : {}),
  ...cacheModeOverride,
});

/**
 * Collects active client-side plugins for mdast2docx AST compilation.
 */
export const getActiveClientPlugins = async (
  enabledPlugins?: Partial<Record<PluginId, boolean>>,
  options?: {
    coverPage?: boolean;
    infoBox?: boolean;
    preferFrontmatter?: boolean;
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
  if (enabledPlugins?.editorial) {
    list.push(editorialPlugin(buildEditorialConfig(options?.pluginOptions)));
  }
  if (enabledPlugins?.a11y) {
    list.push(a11yPlugin(buildA11yConfig(options?.pluginOptions)));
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
    list.push(
      mermaidPelePlugin(
        buildMermaidConfig(
          options?.pluginOptions,
          options?.imageEngine,
          cacheModeOverride,
        ),
      ),
    );
  }
  if (enabledPlugins?.chartjs !== false) {
    list.push(
      chartjsPlugin(
        buildChartJsConfig(
          options?.pluginOptions,
          options?.autoLayout,
          cacheModeOverride,
        ),
      ),
    );
  }
  if (enabledPlugins?.html !== false) list.push(htmlPlugin());
  if (enabledPlugins?.list !== false) list.push(listPlugin());
  if (enabledPlugins?.math !== false) list.push(mathPlugin());
  if (enabledPlugins?.table !== false) {
    list.push(
      tablePlugin(
        buildTableConfig(options?.pluginOptions, options?.autoLayout),
      ),
    );
  }
  if (enabledPlugins?.emoji !== false) list.push(emojiPlugin());
  if (enabledPlugins?.image !== false) {
    const imgConfig = buildImageConfig(
      options?.pluginOptions,
      options?.autoLayout,
      cacheModeOverride,
    );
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
  preferFrontmatter = true,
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
  const pageNumberStart = pluginOptions?.section?.pageNumberStart;
  const effectiveMarkdown =
    pageNumberStart === "after-toc" && /<!--\s*toc\b[^>]*-->/i.test(markdown)
      ? markdown.replace(
          /(<!--\s*toc\b[^>]*-->)/i,
          '$1\n\n<!-- section: { "properties": { "page": { "pageNumbers": { "start": 1 } } } } -->',
        )
      : markdown;
  const pageNumberProps =
    pageNumberStart === "page2" || pageNumberStart === "after-toc"
      ? { properties: { titlePage: true } }
      : pageNumberStart === "page2-reset"
        ? {
            properties: {
              titlePage: true,
              page: { pageNumbers: { start: 0 } },
            },
          }
        : {};
  const sectionProps = {
    ...baseSectionProps,
    ...pageNumberProps,
    ...(pluginOptions?.section?.useTitle !== undefined
      ? { useTitle: pluginOptions.section.useTitle }
      : {}),
    ...(pluginOptions?.section?.orientation !== undefined
      ? { page: { orientation: pluginOptions.section.orientation } }
      : {}),
  };
  const hasCustomOpts = Boolean(
    pluginOptions && countCustomPluginOptions(pluginOptions) > 0,
  );
  const cacheModeOverride =
    enableIdbCache === false
      ? { cacheConfig: { cacheMode: "memory" as const } }
      : {};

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
      const ast = processor.runSync(processor.parse(effectiveMarkdown)) as Root;
      const definitions = collectDefinitions(ast);

      const domPlugins = [];
      if (enabledPlugins?.html !== false) domPlugins.push(htmlPlugin());
      if (enabledPlugins?.mermaid !== false) {
        domPlugins.push(
          mermaidPelePlugin({
            ...cacheModeOverride,
          }),
        );
      }
      if (enabledPlugins?.chartjs !== false) {
        domPlugins.push(
          chartjsPlugin({
            ...(autoLayout ? { layout: autoLayout } : {}),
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
        await (plugin as IPlugin).preprocess?.(
          ast,
          definitions,
          docxProps,
          autoLayout,
        );
      }

      // Keep cached ArrayBuffers intact in main-thread memory by letting structured clone copy them
      // instead of detaching them via Transferable ownership.
      const buffer = await runInDocxWorker({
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
      });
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
    if (enabledPlugins?.editorial) {
      pluginProps.editorial = buildEditorialConfig(pluginOptions) ?? true;
    }
    if (enabledPlugins?.a11y) {
      pluginProps.a11y = buildA11yConfig(pluginOptions) ?? true;
    }
    pluginProps.preferFrontmatter = preferFrontmatter;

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
      pluginProps.mermaid = buildMermaidConfig(
        pluginOptions,
        imageEngine,
        cacheModeOverride,
      );
    }
    if (enabledPlugins?.chartjs === false) {
      pluginProps.chartjs = false;
    } else {
      pluginProps.chartjs = buildChartJsConfig(
        pluginOptions,
        autoLayout,
        cacheModeOverride,
      );
    }
    const imgConfig = buildImageConfig(
      pluginOptions,
      autoLayout,
      cacheModeOverride,
    );
    if (enabledPlugins?.image === false) {
      pluginProps.image = false;
    } else if (imageEngine === "wasm") {
      pluginProps.image = false;
      pluginProps.plugins = [
        ...(pluginProps.plugins ?? []),
        wasmImagePlugin(imgConfig),
      ];
    } else {
      pluginProps.image = {
        useWorker: imageEngine !== "main",
        ...imgConfig,
      };
    }
    if (enabledPlugins?.html === false) pluginProps.html = false;
    if (enabledPlugins?.table === false) {
      pluginProps.table = false;
    } else if (pluginOptions?.table || autoLayout) {
      pluginProps.table = buildTableConfig(pluginOptions, autoLayout);
    }
    if (enabledPlugins?.list === false) pluginProps.list = false;
    if (enabledPlugins?.math === false) pluginProps.math = false;
    if (enabledPlugins?.emoji === false) pluginProps.emoji = false;
    if (autoLayout) pluginProps.autoLayout = autoLayout;

    if (target === "md2docx") {
      return (await md2docx(
        effectiveMarkdown,
        docxProps,
        sectionProps as Parameters<typeof md2docx>[2],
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
      .use(
        remarkDocx,
        "blob",
        docxProps,
        sectionProps as Parameters<typeof remarkDocx>[2],
        pluginProps,
      );
    const res = await processor.process(effectiveMarkdown);
    return (await res.result) as Blob;
  }

  // target === "mdast2docx"
  const plugins = await getActiveClientPlugins(enabledPlugins, {
    coverPage,
    infoBox,
    preferFrontmatter,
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
  const ast = processor.runSync(processor.parse(effectiveMarkdown)) as Root;
  return (await toDocx(ast, {
    docxProps,
    sectionProps: sectionProps as NonNullable<
      Parameters<typeof toDocx>[1]
    >["sectionProps"],
    plugins: plugins as NonNullable<Parameters<typeof toDocx>[1]>["plugins"],
    autoLayout,
    preferFrontmatter,
    outputType: "blob",
  })) as Blob;
};
