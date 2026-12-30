import type { CacheConfigType } from "@m2d/cache";
import type { AutoLayoutConfig } from "@m2d/core/utils";
import type { ChartConfiguration } from "chart.js";
import type { Code } from "mdast";

export type ChartFallbackMode = "code" | "warn" | "silent";
export type ChartAlign = "center" | "left" | "right";

export interface IParsedChartInput {
  /** Parsed Chart.js configuration object. */
  config: ChartConfiguration;
  /** Resolved logical canvas width in CSS pixels. */
  width: number;
  /** Resolved logical canvas height in CSS pixels. */
  height: number;
  /** True when chart data density suggests rotating to landscape. */
  denseRotate?: boolean;
  /** True when chart data density suggests resizing to A3 under `"full"` autoLayout. */
  denseResize?: boolean;
}

export interface IChartJsPluginOptions {
  /**
   * Default logical width in pixels when not specified in the chart config or code block meta.
   * Clamped to `[100, 2400]`.
   * @default 800
   */
  width?: number;

  /**
   * Default logical height in pixels when not specified in the chart config or code block meta.
   * Clamped to `[100, 2400]`.
   * @default 450
   */
  height?: number;

  /**
   * Device pixel scale factor for crisp high-DPI PNG output.
   * Clamped to `[1, 4]`.
   * @default 2
   */
  scale?: number;

  /**
   * DPI used when converting chart pixel dimensions to twips for adaptive layout calculations.
   * @default 96
   */
  dpi?: number;

  /**
   * Background color painted behind the chart before rendering.
   * Set to `"transparent"` to omit background fill.
   * @default "#ffffff"
   */
  backgroundColor?: string;

  /**
   * Horizontal alignment of the rendered chart paragraph.
   * @default "center"
   */
  align?: ChartAlign;

  /**
   * Default Chart.js configuration merged under each chart's own config.
   */
  chartConfig?: Partial<ChartConfiguration>;

  /**
   * Automatically rotate wide or dense charts (`width >= 900 && height / width <= 0.5`,
   * or dense category/unstacked grouped bar charts) to a landscape section when the current section is portrait.
   * @default true
   */
  autoRotate?: boolean;

  /**
   * Unified adaptive layout preset or options (`"rotate" | "fit" | "full" | false | AutoLayoutOptions`).
   * @default "fit"
   */
  layout?: AutoLayoutConfig<Code>;

  /**
   * Strategy when chart parsing or rendering fails:
   * - `"code"`: Fall back to a standard monospace code block preserving the source.
   * - `"warn"`: Emit a warning paragraph.
   * - `"silent"`: Drop the chart block completely.
   * @default "code"
   */
  fallbackMode?: ChartFallbackMode;

  /**
   * Optional custom chart renderer returning PNG bytes.
   */
  renderer?: (
    parsed: IParsedChartInput,
    options: IChartJsPluginOptions,
  ) => Promise<Uint8Array | undefined>;

  /**
   * In-memory cache object, useful for cache sharing across plugins/tabs.
   */
  cache?: Record<string, Promise<unknown>> | Map<string, Uint8Array>;

  /**
   * Persistent cache configuration backed by `@m2d/cache` (IndexedDB in browser + memory).
   */
  cacheConfig?: CacheConfigType<Uint8Array | undefined>;

  /**
   * Clean up cached entries that are not used for the specified minutes.
   * @default 30 * 24 * 60 (30 days)
   */
  maxAgeMinutes?: number;

  /**
   * Maximum number of concurrent chart renders.
   * @default 4
   */
  concurrency?: number;
}
