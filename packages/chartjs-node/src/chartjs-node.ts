import {
  chartjsPlugin as baseChartjsPlugin,
  clampScale,
  type IChartJsPluginOptions,
  type IParsedChartInput,
} from "@m2d/chartjs";
import type { IPlugin } from "@m2d/core";
import { createCanvas, GlobalFonts } from "@napi-rs/canvas";
import Chart, { type ChartItem } from "chart.js/auto";

export interface IChartJsNodePluginOptions extends IChartJsPluginOptions {
  /**
   * Optional font files (`.ttf`, `.otf`, `.woff2`) to register with `@napi-rs/canvas`
   * so Chart.js axis/legend labels render with deterministic typography in headless Node.js.
   */
  fontPaths?: Array<{ path: string; family?: string }>;
}

const registeredFontPaths = new Set<string>();

/**
 * Registers custom font files once per process for `@napi-rs/canvas`.
 */
const registerFonts = (
  fontPaths?: Array<{ path: string; family?: string }>,
): void => {
  if (!fontPaths?.length) return;
  for (const entry of fontPaths) {
    const key = `${entry.path}::${entry.family ?? ""}`;
    if (registeredFontPaths.has(key)) continue;
    GlobalFonts.registerFromPath(entry.path, entry.family);
    registeredFontPaths.add(key);
  }
};

/**
 * Renders a prepared Chart.js configuration to PNG bytes using `@napi-rs/canvas`.
 */
export const renderChartNode = async (
  parsed: IParsedChartInput,
  options: IChartJsNodePluginOptions,
): Promise<Uint8Array> => {
  registerFonts(options.fontPaths);

  const scale = clampScale(options.scale, 2);
  const canvas = createCanvas(parsed.width, parsed.height);

  const config = {
    ...parsed.config,
    options: {
      ...parsed.config.options,
      devicePixelRatio: scale,
    },
  };

  const chart = new Chart(canvas as unknown as ChartItem, config);
  try {
    const buffer = canvas.toBuffer("image/png");
    return new Uint8Array(buffer);
  } finally {
    chart.destroy();
  }
};

/**
 * Creates the `@m2d/chartjs-node` plugin for compiling Markdown Chart.js JSON/TOML
 * blocks into high-DPI PNG images embedded in DOCX exports in Node.js without a browser.
 */
export const chartjsNodePlugin = (
  pluginOptions?: IChartJsNodePluginOptions,
): IPlugin => {
  const options: IChartJsNodePluginOptions = {
    ...pluginOptions,
  };

  return baseChartjsPlugin({
    ...options,
    renderer:
      options.renderer ??
      ((parsed, opts) => renderChartNode(parsed, { ...options, ...opts })),
  });
};

/** Alias for `chartjsNodePlugin` */
export const nodeChartjsPlugin = chartjsNodePlugin;

/** Alias for `chartjsNodePlugin` */
export const chartjsPlugin = chartjsNodePlugin;
