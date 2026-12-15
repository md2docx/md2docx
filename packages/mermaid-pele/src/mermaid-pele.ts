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
import { render as renderPele } from "pele";

export interface PeleRenderResult {
  svg: string;
  diagramType: string;
}

export interface IMermaidPelePluginOptions {
  /**
   * Optional fixer function to repair invalid Mermaid code before retrying render.
   */
  fixMermaid?: (mermaidCode: string, error: Error) => string;

  /**
   * Whether to automatically attempt best-effort repair of common Mermaid syntax errors.
   * @default true
   */
  autoFix?: boolean;

  /**
   * In-memory cache object, useful for cache sharing across plugins/tabs.
   */
  cache?: Record<string, Promise<unknown>>;

  /** Configure caching */
  cacheConfig?: CacheConfigType<PeleRenderResult | undefined>;

  /** Clean up entries older than `maxAgeMinutes`. @default 43200 (30 days) */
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

const NAMESPACE = "mmd-pele";

const defaultCacheConfig = {
  cacheMode: "both",
  ignoreKeys: ["type", "lang"],
  parallel: true,
};

const quoteLabel = (text: string): string => {
  const trimmed = text.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed;
  }
  return `"${trimmed.replace(/"/g, "'")}"`;
};

/**
 * Best-effort auto-fixer for Mermaid diagrams.
 * Quotes unquoted flowchart node labels and edge labels containing special characters.
 */
export const defaultMermaidFixer = (value: string, _error?: Error): string =>
  value
    .replace(
      /\b([a-zA-Z0-9_-]+)\(\[([^"\r\n\]]+?)\]\)/g,
      (_match, id, text) => `${id}([${quoteLabel(text)}])`,
    )
    .replace(
      /\b([a-zA-Z0-9_-]+)\[\(([^"\r\n)]+?)\)\]/g,
      (_match, id, text) => `${id}[(${quoteLabel(text)})]`,
    )
    .replace(
      /\b([a-zA-Z0-9_-]+)\[\[([^"\r\n\]]+?)\]\]/g,
      (_match, id, text) => `${id}[[${quoteLabel(text)}]]`,
    )
    .replace(
      /\b([a-zA-Z0-9_-]+)\(\(([^"\r\n)]+?)\)\)/g,
      (_match, id, text) => `${id}((${quoteLabel(text)}))`,
    )
    .replace(
      /\b([a-zA-Z0-9_-]+)\{([^"\r\n}]+?)\}/g,
      (_match, id, text) => `${id}{${quoteLabel(text)}}`,
    )
    .replace(
      /\b([a-zA-Z0-9_-]+)\(([^"\r\n()]+?)\)/g,
      (_match, id, text) => `${id}(${quoteLabel(text)})`,
    )
    .replace(
      /\b([a-zA-Z0-9_-]+)\[([^"\r\n[\]]+?)\]/g,
      (_match, id, text) => `${id}[${quoteLabel(text)}]`,
    )
    .replace(/\|([^"\r\n|]+?)\|/g, (_match, text) => `|${quoteLabel(text)}|`);

/**
 * Resolves CSS custom properties (`var(--name, fallback)`) inside SVG tag attributes
 * for `pele` output so `sharp`, `OffscreenCanvas`, and Word render colors accurately.
 * Technique adapted from `inokawa/remark-docx`.
 */
export const resolvePeleCssVariables = (svg: string): string => {
  const properties = new Map<string, string>();
  const substitute = (text: string): string =>
    text.replace(
      /var\((--[\w-]+)(?:,([^()]*))?\)/g,
      (match, name: string, fallback?: string) =>
        properties.get(name) ?? fallback ?? match,
    );

  for (const [, style] of svg.matchAll(/\sstyle="([^"]*)"/g)) {
    if (!style) continue;
    for (const [, name, value] of style.matchAll(/(--[\w-]+):([^;]*)/g)) {
      if (name && value !== undefined) {
        properties.set(name, substitute(value));
      }
    }
  }

  return svg.replace(/<[^<>]*>/g, substitute);
};

const renderWithPele = (code: string): PeleRenderResult => {
  const rawSvg = renderPele(code).svg;
  if (!rawSvg || /viewBox="0\s+0\s+0\s+0"/.test(rawSvg)) {
    throw new Error("Empty diagram rendered by pele");
  }
  return {
    svg: resolvePeleCssVariables(rawSvg),
    diagramType: "mermaid",
  };
};

const renderPeleDiagram = async (
  value: string,
  options?: IMermaidPelePluginOptions,
): Promise<PeleRenderResult | undefined> => {
  try {
    return renderWithPele(value);
  } catch (error) {
    if (options?.debug) {
      console.warn(
        "[m2d/mermaid-pele] Initial render failed, attempting recovery:",
        error,
      );
    }

    if (options?.fixMermaid) {
      try {
        return renderWithPele(options.fixMermaid(value, error as Error));
      } catch (fixErr) {
        if (options.debug) {
          console.warn(
            "[m2d/mermaid-pele] Custom fixMermaid attempt failed:",
            fixErr,
          );
        }
      }
    }

    if (options?.autoFix ?? true) {
      try {
        const autoFixed = defaultMermaidFixer(value, error as Error);
        if (autoFixed !== value) {
          return renderWithPele(autoFixed);
        }
      } catch (autoErr) {
        if (options?.debug) {
          console.warn(
            "[m2d/mermaid-pele] Built-in auto-fixer attempt failed:",
            autoErr,
          );
        }
      }
    }

    if (options?.debug) {
      console.warn("[m2d/mermaid-pele] Failed to render diagram:", error);
    }
    return undefined;
  }
};

/**
 * Isomorphic zero-DOM Mermaid plugin for `@m2d/core` powered by `pele` (33 Mermaid 12.1 diagram types).
 * Works identically in browsers, Web Workers, edge runtimes, and Node.js.
 */
export const mermaidPelePlugin: (
  options?: IMermaidPelePluginOptions,
) => IPlugin = (options) => {
  const cacheConfig = {
    cache: options?.cache ?? undefined,
    ...defaultCacheConfig,
    ...options?.cacheConfig,
  } as CacheConfigType<PeleRenderResult | undefined>;

  const maxAgeMinutes = options?.maxAgeMinutes ?? 30 * 24 * 60;
  let cleanupDone = false;

  const cachedRenderer = createPersistentCache(
    (value: string) => renderPeleDiagram(value, options),
    NAMESPACE,
    {
      ...cacheConfig,
      shouldCache: (res) => Boolean(res?.svg?.length),
    },
  );
  const limit = createConcurrencyLimiter(options?.concurrency ?? 4);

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
          if (node.lang === "mindmap" && !value.startsWith("mindmap")) {
            value = `mindmap\n${value}`;
          }
          if (!/^mindmap|gantt|gitGraph|timeline/i.test(value)) {
            value = value
              .split("\n")
              .map((line) => line.trim())
              .join("\n");
          }

          const meta = parseCodeFenceMeta(node.meta);
          const { align: metaAlign, theme: _metaTheme, ...metaData } = meta;
          const svgNode: SVG = {
            type: "svg",
            value: limit(() => cachedRenderer(value)),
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
      },
    );
  };

  return {
    preprocess,
    postprocess: () => {
      if (
        (options?.cacheConfig?.cacheMode
          ? options.cacheConfig.cacheMode !== "memory"
          : true) &&
        !cleanupDone
      ) {
        cleanupDone = true;
        simpleCleanup(maxAgeMinutes, NAMESPACE);
      }
    },
  };
};
