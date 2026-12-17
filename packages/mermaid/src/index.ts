import {
  type CacheConfigType,
  createPersistentCache,
  simpleCleanup,
} from "@m2d/cache";
import type { IPlugin, Root, SVG } from "@m2d/core";
import {
  type AutoLayoutConfig,
  createConcurrencyLimiter,
} from "@m2d/core/utils";
import { parseCodeFenceMeta, visitAst } from "@m2d/mdast";
import type { MermaidConfig, RenderResult } from "mermaid";

let mermaidPromise: Promise<typeof import("mermaid")["default"]> | undefined;

/** Lazily imports `mermaid` on first render so module evaluation is Worker-safe. */
const getMermaid = () => {
  if (!mermaidPromise) {
    mermaidPromise = import("mermaid").then((mod) => mod.default);
  }
  return mermaidPromise;
};

export interface IMermaidPluginOptions {
  /**
   * Options for configuring Mermaid rendering.
   *
   * Pass a partial MermaidConfig object to customize behavior.
   * Refer to the Mermaid documentation for full configuration options:
   * @see https://mermaid.js.org/configuration.html
   */
  mermaidConfig?: MermaidConfig;

  /**
   * Optional fixer function to repair invalid Mermaid code before retrying render.
   */
  fixMermaid?: (mermaidCode: string, error: Error) => string;

  /**
   * Whether to automatically attempt best-effort repair of common Mermaid syntax errors
   * (e.g. unquoted labels containing special characters like @, :, /, parentheses).
   * @default true
   */
  autoFix?: boolean;

  /**
   * In-memory cache object, useful for cache sharing across plugins/tabs.
   */
  cache?: Record<string, Promise<unknown>>;

  /** Configure caching */
  cacheConfig?: CacheConfigType<RenderResult | undefined>;

  /** Clean up the entries that are not used for following minutes. @default 30 * 24 * 60 -- that is 30 days */
  maxAgeMinutes?: number;

  /**
   * Maximum number of Mermaid diagrams rendered concurrently.
   * @default 4
   */
  concurrency?: number;

  /**
   * Enable verbose warning logs during Mermaid syntax recovery attempts.
   * @default false
   */
  debug?: boolean;

  /**
   * Horizontal alignment of the rendered diagram paragraph.
   * @default "center"
   */
  align?: "center" | "left" | "right";

  /**
   * Maximum rendered width (in pixels) forwarded to `@m2d/image` / `@m2d/image-node`.
   */
  maxWidth?: number;

  /**
   * Maximum rendered height (in pixels) forwarded to `@m2d/image` / `@m2d/image-node`.
   */
  maxHeight?: number;

  /**
   * Fallback mode on render failure (`"code" | "warn" | "silent"`), forwarded via `svgNode.data`.
   */
  fallbackMode?: "code" | "warn" | "silent";

  /**
   * Per-plugin adaptive layout / auto-rotation configuration forwarded to `@m2d/image`.
   */
  layout?: AutoLayoutConfig<SVG>;
}

/** Namespace used for persistent cache cleanup */
const NAMESPACE = "mmd";

/**
 * Default configuration for Mermaid rendering.
 *
 * Sets a fixed `fontFamily` ("sans-serif") to avoid inconsistent
 * rendering due to platform font differences.
 *
 * @see https://mermaid.js.org/configuration.html#fontfamily
 */
const defaultMermaidConfig: MermaidConfig = {
  fontFamily: "sans-serif",
  suppressErrorRendering: true,
  // Backward compatibility for Mermaid v10-v12 peerDependencies (removed in v13, which draws SVG text natively)
  htmlLabels: false,
  flowchart: { htmlLabels: false },
  gantt: {
    useWidth: 864,
    fontSize: 13,
    sectionFontSize: 13,
    barHeight: 24,
    barGap: 6,
    topPadding: 52,
    leftPadding: 110,
  },
} as MermaidConfig;

const defaultCacheConfig = {
  cacheMode: "both",
  ignoreKeys: ["type", "lang"],
  parallel: true,
};

/**
 * Wraps a diagram node or edge label safely in double quotes.
 *
 * @param text - The raw label text.
 * @returns Double-quoted string with inner double quotes sanitized.
 */
const quoteLabel = (text: string): string => {
  const trimmed = text.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed;
  }
  return `"${trimmed.replace(/"/g, "'")}"`;
};

/**
 * Best-effort auto-fixer for Mermaid diagrams.
 *
 * Quotes unquoted flowchart node labels and connection texts containing special characters.
 *
 * @param value - Original Mermaid diagram source code.
 * @param _error - Optional parse error from Mermaid.
 * @returns Repaired Mermaid source code.
 */
export const defaultMermaidFixer = (value: string, _error?: Error): string => {
  return (
    value
      // Stadium shape: ID([ ... ])
      .replace(
        /\b([a-zA-Z0-9_-]+)\(\[([^"\r\n\]]+?)\]\)/g,
        (_match, id, text) => `${id}([${quoteLabel(text)}])`,
      )
      // Cylinder shape: ID[( ... )]
      .replace(
        /\b([a-zA-Z0-9_-]+)\[\(([^"\r\n)]+?)\)\]/g,
        (_match, id, text) => `${id}[(${quoteLabel(text)})]`,
      )
      // Subroutine shape: ID[[ ... ]]
      .replace(
        /\b([a-zA-Z0-9_-]+)\[\[([^"\r\n\]]+?)\]\]/g,
        (_match, id, text) => `${id}[[${quoteLabel(text)}]]`,
      )
      // Circle shape: ID(( ... ))
      .replace(
        /\b([a-zA-Z0-9_-]+)\(\(([^"\r\n)]+?)\)\)/g,
        (_match, id, text) => `${id}((${quoteLabel(text)}))`,
      )
      // Rhombus / Decision shape: ID{ ... }
      .replace(
        /\b([a-zA-Z0-9_-]+)\{([^"\r\n}]+?)\}/g,
        (_match, id, text) => `${id}{${quoteLabel(text)}}`,
      )
      // Rectangle shape: ID[ ... ]
      .replace(
        /\b([a-zA-Z0-9_-]+)\[([^"\r\n\]]+?)\]/g,
        (_match, id, text) => `${id}[${quoteLabel(text)}]`,
      )
      // Rounded shape: ID( ... )
      .replace(
        /\b([a-zA-Z0-9_-]+)\(([^"\r\n)]+?)\)/g,
        (_match, id, text) => `${id}(${quoteLabel(text)})`,
      )
      // Pipe edge labels: -->| ... |
      .replace(/\|([^"\r\n|]+?)\|/g, (_match, text) => `|${quoteLabel(text)}|`)
  );
};

/** Renders a Mermaid diagram lazily loading `mermaid` with syntax auto-healing fallback. */
const renderMermaidDiagram = async (
  value: string,
  options?: IMermaidPluginOptions,
  config?: MermaidConfig,
): Promise<RenderResult | undefined> => {
  const mId = `m${crypto.randomUUID()}`; // Must not start with a number
  const mermaid = await getMermaid();
  if (config) mermaid.initialize(config);

  try {
    return await mermaid.render(mId, value);
  } catch (error) {
    if (options?.debug) {
      console.warn(
        "[m2d/mermaid] Initial render failed, attempting recovery:",
        error,
      );
    }

    if (options?.fixMermaid) {
      try {
        return await mermaid.render(
          mId,
          options.fixMermaid(value, error as Error),
        );
      } catch (error1) {
        if (options.debug) {
          console.warn(
            "[m2d/mermaid] Custom fixMermaid attempt failed:",
            error1,
          );
        }
      }
    }

    const autoFixEnabled = options?.autoFix ?? true;
    if (autoFixEnabled) {
      try {
        const autoFixed = defaultMermaidFixer(value, error as Error);
        if (autoFixed !== value) {
          return await mermaid.render(mId, autoFixed);
        }
      } catch (error2) {
        if (options?.debug) {
          console.warn(
            "[m2d/mermaid] Built-in auto-fixer attempt failed:",
            error2,
          );
        }
      }
    }

    if (options?.debug) {
      console.warn("[m2d/mermaid] Failed to render diagram:", error);
    }

    return undefined;
  }
};

/**
 * Mermaid plugin for @m2d/core.
 * Detects `mermaid`, `mmd`, and `mindmap` code blocks and converts them to SVG.
 * The resulting SVGs are later rendered as images in DOCX exports.
 */
export const mermaidPlugin: (options?: IMermaidPluginOptions) => IPlugin = (
  options,
) => {
  // Merge user config with defaults (applied lazily inside renderMermaidDiagram)
  const finalConfig: MermaidConfig = {
    ...defaultMermaidConfig,
    ...options?.mermaidConfig,
    flowchart: {
      ...defaultMermaidConfig.flowchart,
      ...options?.mermaidConfig?.flowchart,
    },
    gantt: {
      ...defaultMermaidConfig.gantt,
      ...options?.mermaidConfig?.gantt,
    },
  };

  const cacheConfig = {
    cache: options?.cache ?? undefined,
    ...defaultCacheConfig,
    ...options?.cacheConfig,
  } as CacheConfigType<RenderResult | undefined>;

  const maxAgeMinutes = options?.maxAgeMinutes ?? 30 * 24 * 60;
  let cleanupDone = false;

  const mermaidProcessor = (value: string, config?: MermaidConfig) =>
    renderMermaidDiagram(value, options, config ?? finalConfig);

  const cachedRenderer = createPersistentCache(mermaidProcessor, NAMESPACE, {
    ...cacheConfig,
    shouldCache: (res) => Boolean(res?.svg?.length),
  });
  const limit = createConcurrencyLimiter(options?.concurrency ?? 4);

  /** Converts Mermaid/mindmap code blocks in the AST to resolved SVG nodes. */
  const preprocess = (root: Root) => {
    visitAst(
      root as unknown as { type: string; children?: unknown[] },
      (rawNode: { type: string; children?: unknown[] }) => {
        const node = rawNode as unknown as Root["children"][number];
        if (
          node.type === "code" &&
          /(mindmap|mermaid|mmd)/.test(node.lang ?? "")
        ) {
          let value = node.value;

          // Add missing "mindmap" prefix if needed
          if (node.lang === "mindmap" && !value.startsWith("mindmap")) {
            value = `mindmap\n${value}`;
          }

          // Normalize whitespace unless the diagram type is known to be sensitive
          if (!/^mindmap|gantt|gitGraph|timeline/i.test(value)) {
            value = value
              .split("\n")
              .map((line) => line.trim())
              .join("\n");
          }

          const meta = parseCodeFenceMeta(node.meta);
          const { align: metaAlign, theme: _metaTheme, ...metaData } = meta;
          const effectiveTheme = _metaTheme ?? options?.mermaidConfig?.theme;
          const svgNode: SVG = {
            type: "svg",
            value: limit(() => cachedRenderer(value, finalConfig)),
            data: {
              ...node.data,
              ...(options?.maxWidth !== undefined
                ? { maxWidth: options.maxWidth }
                : {}),
              ...(options?.maxHeight !== undefined
                ? { maxHeight: options.maxHeight }
                : {}),
              ...(options?.fallbackMode
                ? { fallbackMode: options.fallbackMode }
                : {}),
              ...(options?.layout !== undefined
                ? { layout: options.layout }
                : {}),
              ...(effectiveTheme ? { theme: effectiveTheme } : {}),
              ...metaData,
              mermaid: value,
            },
          };

          Object.assign(node, {
            type: "paragraph",
            children: [svgNode],
            data: { alignment: metaAlign ?? options?.align ?? "center" },
          });
          return false;
        }
        return undefined;
      },
    );
  };

  return {
    /**
     * Transforms supported code blocks into centered SVGs for DOCX output.
     */
    preprocess,
    /** clean up IndexedDB once the document is packed */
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
