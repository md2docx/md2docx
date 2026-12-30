import type { Code, Image, Paragraph, Root } from "mdast";
import { describe, expect, it, vi } from "vitest";
import {
  analyzeChartDensity,
  chartjsPlugin,
  clampDimension,
  clampScale,
  parseChartSource,
  parseMetaDimensions,
  prepareChartInput,
} from "./index";

const FAKE_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

describe("@m2d/chartjs parser", () => {
  it("clamps dimensions and scale safely", () => {
    expect(clampDimension(50, 800)).toBe(100);
    expect(clampDimension(5000, 800)).toBe(2400);
    expect(clampDimension(Number.NaN, 800)).toBe(800);
    expect(clampScale(0.5)).toBe(1);
    expect(clampScale(10)).toBe(4);
    expect(clampScale(undefined, 3)).toBe(3);
  });

  it("extracts width and height from code fence meta", () => {
    expect(parseMetaDimensions('width=900 height="500"')).toEqual({
      width: 900,
      height: 500,
    });
    expect(parseMetaDimensions(null)).toEqual({});
  });

  it("parses JSON and TOML chart sources", () => {
    const jsonCfg = parseChartSource(
      '{"type":"bar","data":{}}',
      "chartjs-json",
    );
    expect(jsonCfg.type).toBe("bar");

    const tomlCfg = parseChartSource(
      'type = "line"\n[data]\nlabels = ["Q1", "Q2"]',
      "chartjs-toml",
    );
    expect(tomlCfg.type).toBe("line");

    const autoToml = parseChartSource('type = "pie"', "chartjs");
    expect(autoToml.type).toBe("pie");
  });

  it("detects dense and ultra-dense charts and ignores pie/horizontal charts", () => {
    const dense = analyzeChartDensity(
      {
        type: "bar",
        data: {
          labels: Array.from({ length: 12 }, (_, i) => `M${i + 1}`),
          datasets: [{ data: [] }],
        },
      },
      {},
    );
    expect(dense).toEqual({ isDense: true, isUltraDense: false });

    const ultra = analyzeChartDensity(
      {
        type: "bar",
        data: {
          labels: Array.from({ length: 24 }, (_, i) => `D${i + 1}`),
          datasets: [{ data: [] }, { data: [] }],
        },
      },
      {},
    );
    expect(ultra).toEqual({ isDense: true, isUltraDense: true });

    const pie = analyzeChartDensity(
      {
        type: "pie",
        data: {
          labels: Array.from({ length: 20 }, (_, i) => `P${i}`),
          datasets: [{ data: [] }],
        },
      },
      {},
    );
    expect(pie).toEqual({ isDense: false, isUltraDense: false });

    // Low-cardinality bar chart with long labels stays portrait (tilted labels nest diagonally)
    expect(
      analyzeChartDensity(
        {
          type: "bar",
          data: {
            labels: [
              "North America West",
              "South America East",
              "Europe Central HQ",
              "Asia Pacific North",
              "Middle East Africa",
              "Australia New Zealand",
            ],
            datasets: [{ data: [1, 2, 3, 4, 5, 6] }],
          },
        },
        {},
      ),
    ).toEqual({ isDense: false, isUltraDense: false });

    // Multi-series line chart and stacked bar chart don't multiply horizontal slots
    expect(
      analyzeChartDensity(
        {
          type: "line",
          data: {
            labels: ["Q1", "Q2", "Q3", "Q4", "Q5", "Q6"],
            datasets: [{ data: [] }, { data: [] }, { data: [] }, { data: [] }],
          },
        },
        {},
      ),
    ).toEqual({ isDense: false, isUltraDense: false });

    expect(
      analyzeChartDensity(
        {
          type: "bar",
          data: {
            labels: ["Q1", "Q2", "Q3", "Q4", "Q5", "Q6"],
            datasets: [{ data: [] }, { data: [] }, { data: [] }, { data: [] }],
          },
        },
        { scales: { x: { stacked: true } } },
      ),
    ).toEqual({ isDense: false, isUltraDense: false });

    // Unstacked grouped bar chart rotates when horizontal bar slots crowd
    expect(
      analyzeChartDensity(
        {
          type: "bar",
          data: {
            labels: ["A", "B", "C", "D", "E", "F", "G"],
            datasets: [{ data: [] }, { data: [] }, { data: [] }, { data: [] }],
          },
        },
        {},
      ),
    ).toEqual({ isDense: true, isUltraDense: false });

    // Multi-line labels measure longest line, not joined text
    expect(
      analyzeChartDensity(
        {
          type: "bar",
          data: {
            labels: Array.from({ length: 8 }, (_, i) => [
              `Region Segment ${i + 1}`,
              `Subgroup Label ${i + 1}`,
            ]),
            datasets: [{ data: [] }],
          },
        },
        {},
      ),
    ).toEqual({ isDense: false, isUltraDense: false });

    // Radar, scatter, and bubble charts are excluded from categorical X crowding
    for (const type of ["radar", "scatter", "bubble"]) {
      expect(
        analyzeChartDensity(
          {
            type,
            data: {
              labels: Array.from({ length: 20 }, (_, i) => `L${i}`),
              datasets: [{ data: [] }, { data: [] }],
            },
          },
          {},
        ),
      ).toEqual({ isDense: false, isUltraDense: false });
    }

    // 8+ labels with very long average label length rotates
    expect(
      analyzeChartDensity(
        {
          type: "bar",
          data: {
            labels: Array.from(
              { length: 8 },
              (_, i) => `Very Long Category Label Name ${i + 1}`,
            ),
            datasets: [{ data: [] }],
          },
        },
        {},
      ),
    ).toEqual({ isDense: true, isUltraDense: false });

    // Stacked on y-axis stays portrait; narrow canvasWidth rotates 8 labels; empty labels stay portrait
    expect(
      analyzeChartDensity(
        {
          type: "bar",
          data: {
            labels: ["Q1", "Q2", "Q3", "Q4", "Q5", "Q6"],
            datasets: [{ data: [] }, { data: [] }, { data: [] }, { data: [] }],
          },
        },
        { scales: { y: { stacked: true } } },
      ),
    ).toEqual({ isDense: false, isUltraDense: false });

    expect(
      analyzeChartDensity(
        {
          type: "bar",
          data: {
            labels: Array.from({ length: 8 }, (_, i) => `C${i}`),
            datasets: [{ data: [] }],
          },
        },
        {},
        220,
      ),
    ).toEqual({ isDense: true, isUltraDense: false });

    expect(
      analyzeChartDensity(
        {
          type: "bar",
          data: { labels: [], datasets: [{ data: [] }] },
        },
        {},
      ),
    ).toEqual({ isDense: false, isUltraDense: false });
  });

  it("expands dense charts to 1100x480 unless explicit width is provided", () => {
    const prepared = prepareChartInput(
      JSON.stringify({
        type: "bar",
        data: {
          labels: Array.from({ length: 12 }, (_, i) => `M${i + 1}`),
          datasets: [{ data: Array.from({ length: 12 }, () => 10) }],
        },
      }),
      "chartjs",
      undefined,
      {},
    );
    expect(prepared.width).toBe(1100);
    expect(prepared.height).toBe(480);
    expect(prepared.denseRotate).toBe(true);
  });

  it("resolves tick formatter presets, removes unknown callbacks, and handles pie/horizontal non-dense charts", () => {
    const piePrepared = prepareChartInput(
      JSON.stringify({
        type: "pie",
        data: {
          labels: Array.from({ length: 20 }, (_, i) => `L${i}`),
          datasets: [{ data: [1] }],
        },
        options: {
          scales: {
            y: { ticks: { callback: "currency" } },
            x: { ticks: { callback: "unknownFormatter" } },
          },
        },
      }),
      "chartjs",
      undefined,
      {},
    );
    expect(piePrepared.denseRotate).toBe(false);
    const scales = piePrepared.config.options?.scales as Record<
      string,
      { ticks?: { callback?: (v: number) => string } } | undefined
    >;
    const yTicks = scales?.y?.ticks;
    const xTicks = scales?.x?.ticks;
    expect(typeof yTicks?.callback).toBe("function");
    expect(yTicks?.callback?.(1234)).toContain("$");
    expect(xTicks?.callback).toBeUndefined();

    // Cover percent, compact, number tick formatters & non-numeric fallback
    const multiScales = prepareChartInput(
      JSON.stringify({
        type: "bar",
        options: {
          scales: {
            p: { ticks: { callback: "percent" } },
            c: { ticks: { callback: "compact" } },
            n: { ticks: { callback: "number" } },
          },
        },
      }),
      "chartjs-json",
      undefined,
      {},
    ).config.options?.scales as Record<
      string,
      { ticks?: { callback?: (v: number | string) => string } } | undefined
    >;
    expect(multiScales?.p?.ticks?.callback?.(0.25)).toBe("25%");
    expect(multiScales?.c?.ticks?.callback?.(1500)).toBe("1.5K");
    expect(multiScales?.n?.ticks?.callback?.(1000)).toBe("1,000");
    expect(multiScales?.n?.ticks?.callback?.("raw")).toBe("raw");

    // Empty source & '{' invalid JSON falling back to TOML
    expect(() => prepareChartInput("   ", "chartjs", undefined, {})).toThrow(
      "Empty chart configuration",
    );
    expect(() =>
      prepareChartInput("{ invalid json", "chartjs", undefined, {}),
    ).toThrow();
    expect(() =>
      prepareChartInput(JSON.stringify({ data: {} }), "chartjs", undefined, {}),
    ).toThrow("Chart.js config must include a valid string 'type'");
  });
});

describe("@m2d/chartjs plugin", () => {
  it("converts chartjs code blocks into centered image paragraphs", async () => {
    const renderer = vi.fn().mockResolvedValue(FAKE_PNG);
    const plugin = chartjsPlugin({
      renderer,
      cacheConfig: { cacheMode: "memory" },
    });

    const root: Root = {
      type: "root",
      children: [
        {
          type: "code",
          lang: "chartjs",
          value: JSON.stringify({
            type: "bar",
            data: { labels: ["A", "B"], datasets: [{ data: [1, 2] }] },
            options: { plugins: { title: { text: "Sales" } } },
          }),
        } satisfies Code,
      ],
    };

    await plugin.preprocess?.(root, {}, {});
    expect(renderer).toHaveBeenCalledTimes(1);
    const para = root.children[0] as Paragraph;
    expect(para.type).toBe("paragraph");
    expect((para.data as { alignment?: string })?.alignment).toBe("center");
    const img = para.children[0] as Image;
    expect(img.type).toBe("image");
    expect(img.url).toBe("");
    expect((img.data as { imageBuffer?: Uint8Array })?.imageBuffer).toEqual(
      FAKE_PNG,
    );
    expect(img.alt).toBe("Sales");
  });

  it("handles fallbackMode 'code', 'warn', and 'silent' on parse/render errors", async () => {
    const makeRoot = (): Root => ({
      type: "root",
      children: [{ type: "code", lang: "chartjs", value: "invalid {{{" }],
    });

    const codeRoot = makeRoot();
    await chartjsPlugin({
      fallbackMode: "code",
      cacheConfig: { cacheMode: "memory" },
    }).preprocess?.(codeRoot, {}, {});
    expect(codeRoot.children[0].type).toBe("code");

    const warnRoot = makeRoot();
    await chartjsPlugin({
      fallbackMode: "warn",
      cacheConfig: { cacheMode: "memory" },
    }).preprocess?.(warnRoot, {}, {});
    expect(warnRoot.children[0].type).toBe("paragraph");
    expect((warnRoot.children[0] as Paragraph).children[0]).toMatchObject({
      type: "text",
    });

    const silentRoot = makeRoot();
    await chartjsPlugin({
      fallbackMode: "silent",
      cacheConfig: { cacheMode: "memory" },
    }).preprocess?.(silentRoot, {}, {});
    expect(silentRoot.children).toHaveLength(0);
  });

  it("wraps dense charts in a landscape section via autoLayout", async () => {
    const renderer = vi.fn().mockResolvedValue(FAKE_PNG);
    const plugin = chartjsPlugin({
      renderer,
      layout: "fit",
      cacheConfig: { cacheMode: "memory" },
    });

    const root: Root = {
      type: "root",
      children: [
        {
          type: "code",
          lang: "chartjs",
          value: JSON.stringify({
            type: "bar",
            data: {
              labels: Array.from({ length: 12 }, (_, i) => `M${i + 1}`),
              datasets: [{ data: Array.from({ length: 12 }, (_, i) => i + 1) }],
            },
          }),
        },
      ],
    };

    await plugin.preprocess?.(root, {}, {});
    expect(root.children[0].type).toBe("section");
    const secData = root.children[0].data as {
      properties?: { page?: { size?: { orientation?: string } } };
    };
    expect(secData?.properties?.page?.size?.orientation).toBe("landscape");
    plugin.postprocess?.([]);
  });

  it("handles empty PNG bytes from renderer and runs postprocess cleanup", async () => {
    const emptyRenderer = vi.fn().mockResolvedValue(new Uint8Array(0));
    const plugin = chartjsPlugin({
      renderer: emptyRenderer,
      fallbackMode: "warn",
    });

    const root: Root = {
      type: "root",
      children: [
        {
          type: "code",
          lang: "chartjs",
          value: JSON.stringify({
            type: "bar",
            data: { labels: ["A"], datasets: [{ data: [1] }] },
          }),
        },
      ],
    };

    await plugin.preprocess?.(root, {}, {});
    expect(root.children[0].type).toBe("paragraph");
    expect((root.children[0] as Paragraph).children[0]).toMatchObject({
      type: "text",
      value: "[Chart.js error: Chart renderer returned empty PNG bytes]",
    });
    plugin.postprocess?.([]);
  });

  it("reuses Map cache across identical charts and auto-rotates wide charts", async () => {
    const cache = new Map<string, Uint8Array>();
    const renderer = vi.fn().mockResolvedValue(FAKE_PNG);
    const plugin = chartjsPlugin({
      renderer,
      cache,
      layout: "fit",
      cacheConfig: { cacheMode: "memory" },
    });

    const chartJson = JSON.stringify({
      type: "bar",
      width: 1200,
      height: 400,
      data: { labels: ["A", "B"], datasets: [{ data: [1, 2] }] },
    });

    const root1: Root = {
      type: "root",
      children: [{ type: "code", lang: "chartjs", value: chartJson }],
    };
    await plugin.preprocess?.(root1, {}, {});
    expect(renderer).toHaveBeenCalledTimes(1);
    expect(cache.size).toBe(1);
    expect(root1.children[0].type).toBe("section");

    // Second run with Map cache hit
    const root2: Root = {
      type: "root",
      children: [{ type: "code", lang: "chartjs", value: chartJson }],
    };
    await plugin.preprocess?.(root2, {}, {});
    expect(renderer).toHaveBeenCalledTimes(1);
  });
});
