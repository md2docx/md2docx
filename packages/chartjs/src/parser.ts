import { normalizeAutoLayoutOptions } from "@m2d/core/utils";
import type { ChartConfiguration, Plugin } from "chart.js";
import { parse as parseToml } from "smol-toml";
import type { IChartJsPluginOptions, IParsedChartInput } from "./types";

export const CHART_LANG_RE = /^(chartjs|chart(?:\.js)?)(?:-(json|toml))?$/i;

const MIN_DIM = 100;
const MAX_DIM = 2400;
const DEFAULT_WIDTH = 800;
const DEFAULT_HEIGHT = 450;

const TICK_FORMATTERS: Record<string, (value: string | number) => string> = {
  currency: (v) =>
    typeof v === "number"
      ? new Intl.NumberFormat("en-US", {
          style: "currency",
          currency: "USD",
          maximumFractionDigits: 2,
        }).format(v)
      : String(v),
  percent: (v) =>
    typeof v === "number"
      ? new Intl.NumberFormat("en-US", {
          style: "percent",
          maximumFractionDigits: 1,
        }).format(v)
      : String(v),
  compact: (v) =>
    typeof v === "number"
      ? new Intl.NumberFormat("en-US", {
          notation: "compact",
          maximumFractionDigits: 1,
        }).format(v)
      : String(v),
  number: (v) =>
    typeof v === "number"
      ? new Intl.NumberFormat("en-US").format(v)
      : String(v),
};

/**
 * Clamps a numeric dimension to safe rendering bounds (`[100, 2400]`).
 */
export const clampDimension = (value: unknown, fallback: number): number => {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(MAX_DIM, Math.max(MIN_DIM, Math.round(value)));
};

/**
 * Clamps a device pixel scale factor to `[1, 4]`.
 */
export const clampScale = (value: unknown, fallback = 2): number => {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(4, Math.max(1, value));
};

/**
 * Extracts `width=N` and `height=N` hints from a Markdown code fence `meta` string.
 */
export const parseMetaDimensions = (
  meta?: string | null,
): { width?: number; height?: number } => {
  if (!meta) return {};
  const widthMatch = meta.match(/\bwidth\s*=\s*["']?(\d+)["']?/i);
  const heightMatch = meta.match(/\bheight\s*=\s*["']?(\d+)["']?/i);
  return {
    width: widthMatch ? Number.parseInt(widthMatch[1], 10) : undefined,
    height: heightMatch ? Number.parseInt(heightMatch[1], 10) : undefined,
  };
};

/**
 * Parses a Chart.js configuration from JSON or TOML text.
 * Explicit `lang` suffixes (`-json` / `-toml`) enforce that format; otherwise
 * JSON is tried first when the input starts with `{`, falling back to TOML.
 */
export const parseChartSource = (
  source: string,
  lang?: string | null,
): Record<string, unknown> => {
  const trimmed = source.trim();
  if (!trimmed) {
    throw new Error("Empty chart configuration");
  }

  const formatHint = lang?.match(CHART_LANG_RE)?.[2]?.toLowerCase();
  if (formatHint === "json") {
    return JSON.parse(trimmed) as Record<string, unknown>;
  }
  if (formatHint === "toml") {
    return parseToml(trimmed) as Record<string, unknown>;
  }

  if (trimmed.startsWith("{")) {
    try {
      return JSON.parse(trimmed) as Record<string, unknown>;
    } catch {
      return parseToml(trimmed) as Record<string, unknown>;
    }
  }

  try {
    return parseToml(trimmed) as Record<string, unknown>;
  } catch {
    return JSON.parse(trimmed) as Record<string, unknown>;
  }
};

/**
 * Replaces declarative string tick `callback` presets (`"currency"`, `"percent"`,
 * `"compact"`, `"number"`) with safe `Intl.NumberFormat` functions.
 */
const applyTickFormatPresets = (options: Record<string, unknown>): void => {
  const scales = options["scales"];
  if (!scales || typeof scales !== "object") return;

  for (const scale of Object.values(scales as Record<string, unknown>)) {
    if (!scale || typeof scale !== "object") continue;
    const ticks = (scale as Record<string, unknown>)["ticks"];
    if (!ticks || typeof ticks !== "object") continue;
    const ticksObj = ticks as Record<string, unknown>;
    if (typeof ticksObj["callback"] === "string") {
      const preset = TICK_FORMATTERS[ticksObj["callback"].toLowerCase()];
      if (preset) {
        ticksObj["callback"] = (value: string | number) => preset(value);
      } else {
        delete ticksObj["callback"];
      }
    }
  }
};

/**
 * Creates a Chart.js plugin that paints a solid background color behind the chart.
 */
export const createBackgroundPlugin = (backgroundColor: string): Plugin => ({
  id: "m2dChartBackground",
  beforeDraw: (chart) => {
    const { ctx, width, height } = chart;
    ctx.save();
    ctx.globalCompositeOperation = "destination-over";
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  },
});

const NON_DENSE_CHART_TYPES = new Set([
  "pie",
  "doughnut",
  "polararea",
  "radar",
  "scatter",
  "bubble",
]);

/**
 * Infers whether a Chart.js configuration has high horizontal data density
 * (many categories, unstacked grouped series, or very crowded X-axis labels)
 * that benefits from landscape rotation.
 *
 * Tilted Chart.js X-axis labels stack diagonally underneath neighboring labels,
 * so single long labels on low-cardinality charts stay portrait.
 */
export const analyzeChartDensity = (
  raw: Record<string, unknown>,
  mergedOptions: Record<string, unknown>,
  canvasWidth = DEFAULT_WIDTH,
): { isDense: boolean; isUltraDense: boolean } => {
  const chartType = String(raw["type"] ?? "").toLowerCase();
  if (
    NON_DENSE_CHART_TYPES.has(chartType) ||
    mergedOptions["indexAxis"] === "y"
  ) {
    return { isDense: false, isUltraDense: false };
  }

  const data = raw["data"];
  if (!data || typeof data !== "object") {
    return { isDense: false, isUltraDense: false };
  }
  const dataObj = data as Record<string, unknown>;
  const labels = Array.isArray(dataObj["labels"]) ? dataObj["labels"] : [];
  const datasets = Array.isArray(dataObj["datasets"])
    ? dataObj["datasets"]
    : [];

  const labelCount = labels.length;
  const datasetCount = Math.max(1, datasets.length);
  let totalLabelLen = 0;
  for (const label of labels) {
    const lineWidth = Array.isArray(label)
      ? Math.max(0, ...label.map((part) => String(part ?? "").length))
      : String(label ?? "").length;
    totalLabelLen += lineWidth;
  }
  const avgLabelLen = labelCount > 0 ? totalLabelLen / labelCount : 0;

  const scales = mergedOptions["scales"] as
    | Record<string, { stacked?: boolean } | undefined>
    | undefined;
  const isStacked = Boolean(scales?.x?.stacked) || Boolean(scales?.y?.stacked);

  const isGroupedBar = chartType === "bar" && !isStacked;
  const effectiveBarSlots = isGroupedBar
    ? labelCount * datasetCount
    : labelCount;

  // Estimate usable plot width; tilted labels nest diagonally (~28px stride each)
  const plotWidth = canvasWidth * 0.85;
  const estimatedTiltedWidth = labelCount * 28;

  const isDense =
    labelCount >= 12 ||
    (isGroupedBar && effectiveBarSlots >= 28) ||
    (labelCount >= 8 && avgLabelLen >= 26) ||
    (labelCount >= 8 && estimatedTiltedWidth > plotWidth);
  const isUltraDense =
    labelCount >= 24 || (isGroupedBar && effectiveBarSlots >= 48);
  return { isDense, isUltraDense };
};

/**
 * Parses and normalizes a Chart.js configuration block into a render-ready spec.
 */
export const prepareChartInput = (
  source: string,
  lang: string | null | undefined,
  meta: string | null | undefined,
  pluginOptions: IChartJsPluginOptions,
): IParsedChartInput => {
  const raw = parseChartSource(source, lang);
  if (!raw || typeof raw !== "object" || typeof raw["type"] !== "string") {
    throw new Error("Chart.js config must include a valid string 'type'");
  }

  const metaDims = parseMetaDimensions(meta);
  const hasExplicitWidth =
    raw["width"] !== undefined || metaDims.width !== undefined;
  const hasExplicitHeight =
    raw["height"] !== undefined || metaDims.height !== undefined;

  let width = clampDimension(
    raw["width"] ?? metaDims.width ?? pluginOptions.width,
    DEFAULT_WIDTH,
  );
  let height = clampDimension(
    raw["height"] ?? metaDims.height ?? pluginOptions.height,
    DEFAULT_HEIGHT,
  );

  const rawOptions =
    raw["options"] && typeof raw["options"] === "object"
      ? { ...(raw["options"] as Record<string, unknown>) }
      : {};
  const defaultOptions =
    pluginOptions.chartConfig?.options &&
    typeof pluginOptions.chartConfig.options === "object"
      ? (pluginOptions.chartConfig.options as Record<string, unknown>)
      : {};

  const mergedOptions: Record<string, unknown> = {
    ...defaultOptions,
    ...rawOptions,
    // Force synchronous static rendering for DOCX capture
    animation: false,
    responsive: false,
    maintainAspectRatio: false,
  };

  applyTickFormatPresets(mergedOptions);

  const { isDense, isUltraDense } = analyzeChartDensity(
    raw,
    mergedOptions,
    width,
  );
  const layoutCfg = normalizeAutoLayoutOptions(pluginOptions.layout ?? "fit");

  if (
    isDense &&
    layoutCfg?.enabled &&
    layoutCfg.autoRotate &&
    pluginOptions.autoRotate !== false &&
    !hasExplicitWidth
  ) {
    width = 1100;
    if (!hasExplicitHeight) {
      height = 480;
    }
  }

  const plugins: Plugin[] = Array.isArray(pluginOptions.chartConfig?.plugins)
    ? [...pluginOptions.chartConfig.plugins]
    : [];
  const bg = pluginOptions.backgroundColor ?? "#ffffff";
  if (bg && bg !== "transparent") {
    plugins.push(createBackgroundPlugin(bg));
  }

  const { width: _w, height: _h, ...restConfig } = raw;
  const config: ChartConfiguration = {
    ...pluginOptions.chartConfig,
    ...(restConfig as unknown as ChartConfiguration),
    options: mergedOptions as ChartConfiguration["options"],
    plugins,
  };

  return {
    config,
    width,
    height,
    denseRotate: isDense,
    denseResize: isUltraDense,
  };
};
