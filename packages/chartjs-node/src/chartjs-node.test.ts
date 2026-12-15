import type { Image, Paragraph, Root } from "mdast";
import { describe, expect, it } from "vitest";
import {
  chartjsNodePlugin,
  chartjsPlugin,
  nodeChartjsPlugin,
  renderChartNode,
} from "./index";

describe("@m2d/chartjs-node", () => {
  it("exports chartjsNodePlugin and aliases", () => {
    expect(nodeChartjsPlugin).toBe(chartjsNodePlugin);
    expect(chartjsPlugin).toBe(chartjsNodePlugin);
  });

  it("renders a valid Chart.js JSON config into PNG bytes using @napi-rs/canvas", async () => {
    const bytes = await renderChartNode(
      {
        config: {
          type: "bar",
          data: {
            labels: ["Jan", "Feb", "Mar"],
            datasets: [{ label: "Revenue", data: [12, 19, 8] }],
          },
          options: { animation: false, responsive: false },
        },
        width: 400,
        height: 250,
      },
      { scale: 2 },
    );

    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.length).toBeGreaterThan(100);
    // PNG magic bytes: 89 50 4E 47
    expect(bytes[0]).toBe(0x89);
    expect(bytes[1]).toBe(0x50);
    expect(bytes[2]).toBe(0x4e);
    expect(bytes[3]).toBe(0x47);
  });

  it("transforms chartjs-toml code blocks in MDAST into PNG image paragraphs", async () => {
    const plugin = chartjsNodePlugin({
      cacheConfig: { cacheMode: "memory" },
    });

    const root: Root = {
      type: "root",
      children: [
        {
          type: "code",
          lang: "chartjs-toml",
          value: `
type = "line"
[data]
labels = ["Q1", "Q2", "Q3", "Q4"]
[[data.datasets]]
label = "Growth"
data = [10, 20, 35, 50]
          `.trim(),
        },
      ],
    };

    await plugin.preprocess?.(root, {}, {});
    const para = root.children[0] as Paragraph;
    expect(para.type).toBe("paragraph");
    const img = para.children[0] as Image;
    expect(img.type).toBe("image");
    expect(img.url.startsWith("chartjs://")).toBe(true);
    const buf = (img.data as { imageBuffer?: Uint8Array })?.imageBuffer;
    expect(buf).toBeInstanceOf(Uint8Array);
    expect(buf?.[0]).toBe(0x89);
    expect(buf?.[1]).toBe(0x50);
  });

  it("registers custom fontPaths once without failing on duplicate entries", async () => {
    const fontPath = `${process.cwd()}/../../apps/web/public/fonts/mono.ttf`;
    const exists = await import("node:fs").then((fs) =>
      fs.existsSync(fontPath),
    );
    const bytes = await renderChartNode(
      {
        config: {
          type: "bar",
          data: { labels: ["A"], datasets: [{ data: [1] }] },
          options: { animation: false, responsive: false },
        },
        width: 300,
        height: 200,
      },
      {
        scale: 1,
        fontPaths: exists
          ? [
              { path: fontPath, family: "DemoMono" },
              { path: fontPath, family: "DemoMono" },
            ]
          : [],
      },
    );
    expect(bytes).toBeInstanceOf(Uint8Array);
  });
});
