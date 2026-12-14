import {
  type CacheConfigType,
  createPersistentCache,
  simpleCleanup,
} from "@m2d/cache";
import type {
  Image,
  IPlugin,
  Parent,
  PhrasingContent,
  Root,
  RootContent,
} from "@m2d/core";
import {
  type AutoLayoutConfig,
  type AutoLayoutOptions,
  applyAutoLayout,
  createConcurrencyLimiter,
  mergeOptions,
  normalizeAutoLayoutOptions,
} from "@m2d/core/utils";
import Chart from "chart.js/auto";
import type { Code } from "mdast";
import { CHART_LANG_RE, clampScale, prepareChartInput } from "./parser";
import type { IChartJsPluginOptions, IParsedChartInput } from "./types";

const NAMESPACE = "m2d-chartjs";

const defaultCacheConfig = {
  cacheMode: "both",
  ignoreKeys: ["type", "lang"],
  parallel: true,
};

/**
 * Converts PNG bytes to a base64 `data:image/png;base64,...` URL across Node and browser.
 */
const uint8ArrayToDataUrl = (bytes: Uint8Array): string => {
  if (typeof Buffer !== "undefined") {
    return `data:image/png;base64,${Buffer.from(bytes).toString("base64")}`;
  }
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return `data:image/png;base64,${btoa(binary)}`;
};

/**
 * Extracts a human-readable chart title for image `alt` text when available.
 */
const extractChartAlt = (config: IParsedChartInput["config"]): string => {
  const titleObj = (
    config.options as
      | { plugins?: { title?: { text?: string | string[] } } }
      | undefined
  )?.plugins?.title?.text;
  if (typeof titleObj === "string" && titleObj.trim()) {
    return titleObj.trim();
  }
  if (Array.isArray(titleObj) && titleObj.length > 0) {
    return titleObj.join(" ").trim();
  }
  return "Chart";
};

/**
 * Renders a prepared Chart.js config into PNG bytes using the browser DOM Canvas.
 */
const renderChartBrowser = async (
  parsed: IParsedChartInput,
  scale: number,
): Promise<Uint8Array | undefined> => {
  if (typeof document === "undefined") {
    return undefined;
  }

  const canvas = document.createElement("canvas");
  canvas.width = parsed.width;
  canvas.height = parsed.height;
  canvas.style.width = `${parsed.width}px`;
  canvas.style.height = `${parsed.height}px`;

  const config = {
    ...parsed.config,
    options: {
      ...parsed.config.options,
      devicePixelRatio: scale,
    },
  };

  const chart = new Chart(canvas, config);
  try {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/png"),
    );
    if (!blob) return undefined;
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    chart.destroy();
  }
};

/**
 * Resolves the `@m2d/cache` configuration from plugin options.
 */
const resolveChartCacheConfig = (
  cache?: IChartJsPluginOptions["cache"],
  cacheConfig?: CacheConfigType<Uint8Array | undefined>,
): CacheConfigType<Uint8Array | undefined> =>
  ({
    cache: cache instanceof Map ? undefined : cache,
    ...defaultCacheConfig,
    ...cacheConfig,
  }) as CacheConfigType<Uint8Array | undefined>;

/**
 * Creates the `@m2d/chartjs` plugin for compiling Markdown Chart.js JSON/TOML
 * blocks into high-DPI PNG images embedded in DOCX exports.
 */
export const chartjsPlugin = (
  pluginOptions?: IChartJsPluginOptions,
): IPlugin => {
  const options: IChartJsPluginOptions = {
    width: 800,
    height: 450,
    scale: 2,
    dpi: 96,
    backgroundColor: "#ffffff",
    autoLayout: "fit",
    fallbackMode: "code",
    ...pluginOptions,
  };

  const scale = clampScale(options.scale, 2);
  const dpi = options.dpi ?? 96;
  const cacheConfig = resolveChartCacheConfig(
    options.cache,
    options.cacheConfig,
  );

  const maxAgeMinutes = options.maxAgeMinutes ?? 30 * 24 * 60;
  let cleanupDone = false;

  const chartMetaMap = new WeakMap<Image, IParsedChartInput>();

  /** Renders a Chart.js spec via custom renderer or browser Canvas, checking memory Map cache first. */
  const rawRenderPng = async (
    cacheKey: string,
    parsed: IParsedChartInput,
  ): Promise<Uint8Array | undefined> => {
    if (options.cache instanceof Map && options.cache.has(cacheKey)) {
      return options.cache.get(cacheKey);
    }

    const bytes = options.renderer
      ? await options.renderer(parsed, options)
      : await renderChartBrowser(parsed, scale);

    if (bytes?.length && options.cache instanceof Map) {
      options.cache.set(cacheKey, bytes);
    }
    return bytes;
  };

  const cachedRenderPng = createPersistentCache(
    async (payload: string) => {
      const { source, lang, meta } = JSON.parse(payload) as {
        source: string;
        lang?: string | null;
        meta?: string | null;
      };
      const parsed = prepareChartInput(source, lang, meta, options);
      return rawRenderPng(payload, parsed);
    },
    NAMESPACE,
    {
      ...cacheConfig,
      shouldCache: (res) => Boolean(res && res.length > 0),
    },
  );

  const limit = createConcurrencyLimiter(options.concurrency ?? 4);

  /** Pre-renders all Chart.js code blocks into centered `image` paragraphs and applies auto-layout. */
  const preprocess = async (
    root: Root,
    _definitions?: unknown,
    _docxProps?: unknown,
    autoLayout?: AutoLayoutConfig,
  ): Promise<void> => {
    const tasks: Array<{
      node: Code;
      parent?: Parent;
    }> = [];

    const walk = (
      node: Root | RootContent | PhrasingContent,
      parent?: Parent,
    ) => {
      (node as Parent).children?.forEach((child) => {
        walk(child, node as Parent);
      });
      if (node.type === "code" && CHART_LANG_RE.test(node.lang ?? "")) {
        tasks.push({ node, parent });
      }
    };

    walk(root);
    if (tasks.length === 0) return;

    await Promise.all(
      tasks.map(({ node, parent }) =>
        limit(async () => {
          try {
            const parsed = prepareChartInput(
              node.value,
              node.lang,
              node.meta,
              options,
            );
            const payload = JSON.stringify({
              source: node.value,
              lang: node.lang ?? null,
              meta: node.meta ?? null,
              width: parsed.width,
              height: parsed.height,
              scale,
              bg: options.backgroundColor ?? "#ffffff",
            });

            const bytes = await cachedRenderPng(payload);
            if (!bytes || bytes.length === 0) {
              throw new Error("Chart renderer returned empty PNG bytes");
            }

            const imageNode: Image = {
              type: "image",
              url: uint8ArrayToDataUrl(bytes),
              alt: extractChartAlt(parsed.config),
              data: {
                ...(node.data as Record<string, unknown> | undefined),
                naturalTransformation: {
                  width: parsed.width,
                  height: parsed.height,
                },
                denseRotate: parsed.denseRotate,
                denseResize: parsed.denseResize,
              } as Image["data"],
            };

            chartMetaMap.set(imageNode, parsed);

            Object.assign(node, {
              type: "paragraph",
              children: [imageNode],
              data: { alignment: "center" },
            });
          } catch (error) {
            const mode = options.fallbackMode ?? "code";
            if (mode === "silent") {
              if (parent && Array.isArray(parent.children)) {
                const idx = parent.children.indexOf(node);
                if (idx !== -1) parent.children.splice(idx, 1);
              }
            } else if (mode === "warn") {
              const reason =
                error instanceof Error ? error.message : String(error);
              Object.assign(node, {
                type: "paragraph",
                children: [
                  {
                    type: "text",
                    value: `[Chart.js error: ${reason}]`,
                  },
                ],
              });
            }
            // mode === "code": leave code node intact
          }
        }),
      ),
    );

    const layoutOptions = mergeOptions<AutoLayoutOptions<RootContent>>(
      normalizeAutoLayoutOptions(
        options.autoLayout as AutoLayoutConfig<RootContent>,
      ),
      normalizeAutoLayoutOptions(autoLayout),
    );

    if (layoutOptions?.enabled && options.autoRotate !== false) {
      applyAutoLayout<RootContent>(
        root,
        (node) => {
          const imgNode =
            node.type === "paragraph" &&
            node.children.length === 1 &&
            node.children[0].type === "image" &&
            chartMetaMap.has(node.children[0])
              ? node.children[0]
              : undefined;
          if (!imgNode) return undefined;

          const meta = chartMetaMap.get(imgNode);
          if (!meta) return undefined;

          const aspectRatio = meta.height ? meta.width / meta.height : 0;
          const isWide =
            meta.width >= 900 && aspectRatio > 0 && 1 / aspectRatio <= 0.5;
          if (!meta.denseRotate && !meta.denseResize && !isWide) {
            return undefined;
          }

          const baseTwips = (meta.width / dpi) * 1440;
          const widthTwips = meta.denseResize
            ? Math.max(baseTwips, 14000)
            : Math.max(baseTwips, 10000);

          return {
            node: node as RootContent,
            metrics: {
              widthTwips,
              aspectRatio,
            },
          };
        },
        {
          ...layoutOptions,
          autoScaleFont: false,
        },
      );
    }
  };

  return {
    preprocess,
    postprocess: () => {
      if (
        (options?.cacheConfig?.cacheMode
          ? options?.cacheConfig?.cacheMode !== "memory"
          : true) &&
        !cleanupDone
      ) {
        cleanupDone = true;
        simpleCleanup(maxAgeMinutes, NAMESPACE);
      }
    },
  };
};
