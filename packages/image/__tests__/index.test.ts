/** biome-ignore-all lint/suspicious/noExplicitAny: Use of any is ok for test files */
import "./setup";
import fs from "node:fs";
import path from "node:path";
import { toDocx } from "@m2d/core";
import { htmlPlugin } from "@m2d/html";
import { mermaidPlugin } from "@m2d/mermaid";
import { PageOrientation, TextRun } from "docx";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { describe, it, vi } from "vitest";
import { imagePlugin, type SvgRasterizer } from "../src";
import { fixGeneratedSvg } from "../src/svg-utils";
import { getImageMimeType, getPlaceHolderImage } from "../src/utils";

const markdown = fs.readFileSync(
  path.resolve(__dirname, "../../../sample.md"),
  "utf-8",
);

const toArrayBuffer = (buf: Buffer): ArrayBuffer =>
  // @ts-expect-error -- ok
  buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);

describe.concurrent("toDocx", () => {
  const mdast = unified().use(remarkParse).use(remarkGfm).parse(markdown);

  it("should handle images", async ({ expect }) => {
    const docxBlob = await toDocx(mdast, {
      plugins: [htmlPlugin(), mermaidPlugin(), imagePlugin()],
    });
    expect(docxBlob).toBeInstanceOf(Uint8Array);
  });

  it("should not have any console.log", async ({ expect }) => {
    const consoleSpy = vi.spyOn(console, "log");
    await toDocx(mdast, { plugins: [imagePlugin()] });
    expect(consoleSpy).not.toHaveBeenCalled();
  });

  it("detects known image formats from Buffer and ArrayBuffer", ({
    expect,
  }) => {
    const cases = [
      { bytes: [0x42, 0x4d, 0x00, 0x00], expected: "bmp" }, // BMP
      { bytes: [0x89, 0x50, 0x4e, 0x47], expected: "png" }, // PNG
      { bytes: [0x47, 0x49, 0x46, 0x38], expected: "gif" }, // GIF
      { bytes: [0xff, 0xd8, 0xff, 0xe0], expected: "jpg" }, // JPG
    ] as const;

    for (const { bytes, expected } of cases) {
      const buffer = Buffer.from(bytes);
      const arrayBuffer = toArrayBuffer(buffer);
      expect(getImageMimeType(buffer)).toBe(expected);
      expect(getImageMimeType(arrayBuffer)).toBe(expected);
    }
  });

  it("returns undefined for unknown or too short buffers", ({ expect }) => {
    const unknown = Buffer.from([0x00, 0x11, 0x22, 0x33]);
    const short = Buffer.from([0x42]); // too short

    expect(getImageMimeType(unknown)).toBeUndefined();
    expect(getImageMimeType(toArrayBuffer(unknown))).toBeUndefined();
    expect(getImageMimeType(short)).toBeUndefined();
    expect(getImageMimeType(toArrayBuffer(short))).toBeUndefined();
  });

  it("should handle placeholder", async ({ expect }) => {
    const options = {
      imageResolver: () => getPlaceHolderImage(options),
      placeholder: "some-url",
    };
    const placeholderImg = await getPlaceHolderImage(options);
    expect(placeholderImg.data).toBeInstanceOf(ArrayBuffer);
    expect((placeholderImg.data as ArrayBuffer).byteLength).toBe(43);
    expect(placeholderImg.type).toBe("gif");
  });

  it("drops the node completely in silent errorMode", async ({ expect }) => {
    const plugin = imagePlugin({ errorMode: "silent" });
    const failedNode: any = {
      type: "image",
      data: { isError: true, altText: { name: "Missing" } },
    };
    const runs = (plugin.inline as any)(failedNode, {});
    expect(runs).toEqual([]);
  });

  it("renders a muted text run in warn errorMode", async ({ expect }) => {
    const plugin = imagePlugin({ errorMode: "warn" });
    const failedNode: any = {
      type: "image",
      data: { isError: true, altText: { name: "Broken Banner" } },
    };
    const runs = (plugin.inline as any)(failedNode, {});
    expect(runs).toHaveLength(1);
    expect(runs[0]).toBeInstanceOf(TextRun);
  });

  it("handles placeholder errorMode without placeholder option", async ({
    expect,
  }) => {
    const plugin = imagePlugin({ errorMode: "placeholder" });
    const missingPlaceholderNode: any = {
      type: "image",
      data: {
        isError: true,
        errorReason: "placeholder-not-configured",
        altText: { name: "Hero" },
      },
    };
    const runs = (plugin.inline as any)(missingPlaceholderNode, {});
    expect(runs).toHaveLength(1);
    expect(runs[0]).toBeInstanceOf(TextRun);
  });

  it("handles Mermaid diagram fallback modes", async ({ expect }) => {
    const createMermaidNode = () => ({
      type: "svg",
      data: {
        isError: true,
        mermaid: "graph TD\n  A --> B",
        error: new Error("Syntax error"),
      },
    });

    const pluginCode = imagePlugin();
    const codeRuns = (pluginCode.inline as any)(createMermaidNode(), {});
    expect(codeRuns).toHaveLength(2);
    expect(codeRuns[0]).toBeInstanceOf(TextRun);

    const pluginWarn = imagePlugin({ mermaidFallback: "warn" });
    const warnRuns = (pluginWarn.inline as any)(createMermaidNode(), {});
    expect(warnRuns).toHaveLength(1);
    expect(warnRuns[0]).toBeInstanceOf(TextRun);

    const pluginSilent = imagePlugin({ mermaidFallback: "silent" });
    const silentRuns = (pluginSilent.inline as any)(createMermaidNode(), {});
    expect(silentRuns).toEqual([]);
  });

  it("rotates wide images into landscape sections when layout.autoRotate is enabled", async ({
    expect,
  }) => {
    const mdast = unified()
      .use(remarkParse)
      .parse("![wide](https://example.com/wide.png)");

    const plugin = imagePlugin({
      maxW: 12,
      imageResolver: async () => ({
        data: new ArrayBuffer(8),
        type: "png",
        transformation: { width: 1200, height: 400 },
      }),
      layout: { enabled: true, autoRotate: true },
    });

    await plugin.preprocess?.(mdast as any, {});

    expect(mdast.children[0]?.type).toBe("section");
    const sectionNode = mdast.children[0] as any;
    expect(sectionNode.data?.properties?.page?.size?.orientation).toBe(
      PageOrientation.LANDSCAPE,
    );
  });

  it("merges partial plugin layout overrides over root docxProps.autoLayout", async ({
    expect,
  }) => {
    const mdast = unified()
      .use(remarkParse)
      .parse("![wide](https://example.com/wide.png)");

    const plugin = imagePlugin({
      maxW: 12,
      imageResolver: async () => ({
        data: new ArrayBuffer(8),
        type: "png",
        transformation: { width: 1200, height: 400 },
      }),
      layout: { autoResize: false },
    });

    await plugin.preprocess?.(
      mdast as any,
      {},
      {},
      {
        enabled: true,
        autoRotate: true,
        autoResize: true,
      },
    );

    expect(mdast.children[0]?.type).toBe("section");
    const sectionNode = mdast.children[0] as any;
    expect(sectionNode.data?.properties?.page?.size?.orientation).toBe(
      PageOrientation.LANDSCAPE,
    );
  });
});

describe("imagePlugin svgRasterizer & layout", () => {
  it("supports custom svgRasterizer without mutating scale on gantt diagrams", async ({
    expect,
  }) => {
    const svgRasterizer = vi.fn<SvgRasterizer>(async () => ({
      data: new ArrayBuffer(16),
      width: 400,
      height: 200,
    }));

    const mdast = {
      type: "root",
      children: [
        {
          type: "svg",
          value: Promise.resolve({
            svg: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><rect width="400" height="200"/></svg>',
            diagramType: "gantt",
          }),
        },
      ],
    };

    const plugin = imagePlugin({
      scale: 3,
      svgRasterizer,
      cache: {},
      cacheConfig: { cacheMode: "memory" },
    });
    await plugin.preprocess?.(mdast as any, {});

    expect(svgRasterizer).toHaveBeenCalledTimes(1);
    expect(svgRasterizer.mock.calls[0]?.[1]).toMatchObject({
      format: "png",
      scale: 3,
    });
    expect((mdast.children[0] as any).data?.transformation).toEqual({
      width: 400,
      height: 200,
    });
  });

  it("expands panoramic gantt diagrams inside auto-rotated landscape sections and keeps moderate gantt in portrait", async ({
    expect,
  }) => {
    const svgRasterizer = vi.fn<SvgRasterizer>(async (svg) => ({
      data: new ArrayBuffer(16),
      width: svg.includes("1200") ? 1200 : 784,
      height: 180,
    }));

    const wideMdast = {
      type: "root",
      children: [
        {
          type: "svg",
          id: "wide-panoramic-gantt",
          value: Promise.resolve({
            svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 180" width="100%" height="180"><rect width="1200" height="180"/></svg>',
            diagramType: "gantt",
          }),
        },
      ],
    };

    const plugin = imagePlugin({
      scale: 3,
      svgRasterizer,
      cache: {},
      cacheConfig: { cacheMode: "memory" },
    });
    await plugin.preprocess?.(
      wideMdast as any,
      {},
      {},
      {
        enabled: true,
        autoRotate: true,
      },
    );

    expect(wideMdast.children[0]?.type).toBe("section");
    const sectionNode = wideMdast.children[0] as any;
    expect(sectionNode.data?.properties?.page?.size?.orientation).toBe(
      PageOrientation.LANDSCAPE,
    );
    const svgNode = sectionNode.children[0];
    expect(svgNode.data?.transformation?.width).toBeCloseTo(9.0 * 96, 1);

    const moderateMdast = {
      type: "root",
      children: [
        {
          type: "svg",
          id: "moderate-portrait-gantt",
          value: Promise.resolve({
            svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 784 180" width="100%" height="180"><rect width="784" height="180"/></svg>',
            diagramType: "gantt",
          }),
        },
      ],
    };
    const moderatePlugin = imagePlugin({
      maxW: 6,
      scale: 3,
      svgRasterizer,
      cache: {},
      cacheConfig: { cacheMode: "memory" },
    });
    await moderatePlugin.preprocess?.(
      moderateMdast as any,
      {},
      {},
      {
        enabled: true,
        autoRotate: true,
      },
    );
    expect(moderateMdast.children[0]?.type).toBe("svg");
  });

  it("fixGeneratedSvg adjusts pie title and hides overlapping gantt X-axis tick labels", ({
    expect,
  }) => {
    const pieSvg =
      '<svg><style>.pieTitleText{text-anchor:middle;font-size:20px;}</style><text class="pieTitleText" x="0">"Breakdown"</text></svg>';
    const fixedPie = fixGeneratedSvg(pieSvg, { diagramType: "pie" });
    expect(fixedPie).not.toContain("text-anchor:middle;");
    expect(fixedPie).toContain('x="-20%"');
    expect(fixedPie).toContain(">Breakdown<");

    const ganttSvg = [
      '<svg><g class="grid">',
      '<g class="tick" transform="translate(100,0)"><line y2="-50"/><text>2026-10-01</text></g>',
      '<g class="tick" transform="translate(130,0)"><line y2="-50"/><text>2026-10-02</text></g>',
      '<g class="tick" transform="translate(220,0)"><line y2="-50"/><text>2026-10-05</text></g>',
      "</g></svg>",
    ].join("");
    const fixedGantt = fixGeneratedSvg(ganttSvg, { diagramType: "gantt" });
    expect(fixedGantt).toContain('<text display="none">2026-10-02</text>');
    expect(fixedGantt).toContain("<text>2026-10-01</text>");
    expect(fixedGantt).toContain("<text>2026-10-05</text>");
  });

  it("handles SVG data URLs (base64 & utf8), title/alt size hints, and svg/mermaid silent/code fallbacks", async ({
    expect,
  }) => {
    const svgRasterizer = vi.fn<SvgRasterizer>(async () => ({
      data: new ArrayBuffer(16),
      width: 200,
      height: 100,
    }));
    const b64Svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect/></svg>',
    ).toString("base64");
    const md = [
      `![alt|2in](data:image/svg+xml;base64,${b64Svg})`,
      "",
      `![alt](data:image/svg+xml;utf8,%3Csvg%20width%3D%22200%22%20height%3D%22100%22%3E%3C/svg%3E "w=3in h=120px")`,
    ].join("\n");

    const ast = unified().use(remarkParse).parse(md);
    const plugin = imagePlugin({
      svgRasterizer,
      cache: {},
      cacheConfig: { cacheMode: "memory" },
    });
    await plugin.preprocess?.(ast as any, {});
    const img0 = (ast.children[0] as any).children[0];
    const img1 = (ast.children[1] as any).children[0];
    expect(img0.data.naturalTransformation).toEqual({ width: 192, height: 96 });
    expect(img1.data.naturalTransformation).toEqual({
      width: 288,
      height: 120,
    });

    // svgFallback: "code" & "silent", mermaidFallback: "silent", errorMode: "silent"
    const fallbackAst: any = {
      type: "root",
      children: [
        {
          type: "paragraph",
          children: [
            {
              type: "svg",
              value: "<svg><bad/></svg>",
            },
          ],
        },
        {
          type: "paragraph",
          children: [
            {
              type: "svg",
              value: "<svg><bad2/></svg>",
            },
          ],
        },
        {
          type: "paragraph",
          children: [
            {
              type: "svg",
              value: undefined,
              data: { mermaid: "graph TD\n A-->B" },
            },
          ],
        },
        {
          type: "paragraph",
          children: [{ type: "image", url: "https://invalid.local/404.png" }],
        },
      ],
    };
    const codePlugin = imagePlugin({
      svgFallback: "code",
      svgRasterizer: async () => {
        throw new Error("raster fail");
      },
      cache: {},
      cacheConfig: { cacheMode: "memory" },
    });
    const codeRoot: any = { type: "root", children: [fallbackAst.children[0]] };
    await codePlugin.preprocess?.(codeRoot, {});
    expect(codeRoot.children[0].type).toBe("heading");

    const silentPlugin = imagePlugin({
      svgFallback: "silent",
      mermaidFallback: "silent",
      errorMode: "silent",
      svgRasterizer: async () => {
        throw new Error("raster fail");
      },
      imageResolver: async () =>
        ({
          isError: true,
          data: new ArrayBuffer(0),
          type: "png",
          transformation: { width: 1, height: 1 },
        }) as any,
      cache: {},
      cacheConfig: { cacheMode: "memory" },
    });
    const silentRoot: any = {
      type: "root",
      children: fallbackAst.children.slice(1),
    };
    await silentPlugin.preprocess?.(silentRoot, {});
    expect(silentRoot.children).toHaveLength(0);
  });

  it("removes off-chart g.today markers and falls back when tightlyCropSvg throws", async ({
    expect,
  }) => {
    const originalGetBBox = SVGGElement.prototype.getBBox;
    const rasterizeSpy = vi.fn(async (svg: string) => ({
      data: new ArrayBuffer(8),
      width: 100,
      height: 100,
      svg,
    }));

    try {
      // 1. Off-chart g.today should be removed
      // @ts-expect-error mock getBBox per element
      SVGGElement.prototype.getBBox = function (this: SVGGElement) {
        if (this.getAttribute?.("class")?.includes("today")) {
          return { x: 500, y: 0, width: 2, height: 100 };
        }
        return { x: 0, y: 0, width: 100, height: 100 };
      };

      const ganttPlugin = imagePlugin({
        svgRasterizer: rasterizeSpy,
        cache: {},
        cacheConfig: { cacheMode: "memory" },
      });

      const ganttRoot: any = {
        type: "root",
        children: [
          {
            type: "paragraph",
            children: [
              {
                type: "svg",
                value:
                  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g class="grid"><rect width="100" height="100"/></g><g class="today"><line x1="500" y1="0" x2="500" y2="100"/></g></svg>',
              },
            ],
          },
        ],
      };

      await ganttPlugin.preprocess?.(ganttRoot, {});
      expect(rasterizeSpy).toHaveBeenCalled();
      expect(rasterizeSpy.mock.calls[0]?.[0]).not.toContain('class="today"');

      // 2. Fallback when tightlyCropSvg throws
      SVGGElement.prototype.getBBox = () => {
        throw new Error("getBBox unsupported");
      };
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      const rawSvg =
        '<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50"><g class="today"><rect width="50" height="50"/></g></svg>';
      const fallbackRoot: any = {
        type: "root",
        children: [
          {
            type: "paragraph",
            children: [
              {
                type: "image",
                url: `data:image/svg+xml,${rawSvg}%E0%A4%A`,
              },
            ],
          },
        ],
      };
      await ganttPlugin.preprocess?.(fallbackRoot, {});
      expect(warnSpy).toHaveBeenCalled();
      warnSpy.mockRestore();
    } finally {
      SVGGElement.prototype.getBBox = originalGetBBox;
    }
  });

  it("logs a descriptive label instead of undefined when an SVG node fails", async ({
    expect,
  }) => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const plugin = imagePlugin({
      svgRasterizer: async () => {
        const err = new Error("tainted canvas may not be exported");
        err.name = "SecurityError";
        throw err;
      },
    });
    const root: any = {
      type: "root",
      children: [
        {
          type: "paragraph",
          children: [
            {
              type: "svg",
              value: '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
            },
          ],
        },
      ],
    };

    try {
      await expect(plugin.preprocess?.(root, {})).resolves.toBeUndefined();
      expect(errSpy).toHaveBeenCalledWith(
        "[m2d/image] Error resolving image: inline-svg",
        expect.objectContaining({ name: "SecurityError" }),
      );
    } finally {
      errSpy.mockRestore();
    }
  });

  it("rejects unsupported custom URL schemes before calling fetch", async ({
    expect,
  }) => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const warnSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const plugin = imagePlugin({
      errorMode: "warn",
      cache: {},
      cacheConfig: { cacheMode: "memory" },
    });
    const root = unified()
      .use(remarkParse)
      .parse("![Chart 1](chartjs://chart-1.png)");

    try {
      await plugin.preprocess?.(root, {});
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(warnSpy).toHaveBeenCalledWith(
        "[m2d/image] Error resolving image: chartjs://chart-1.png",
        expect.objectContaining({
          message: "Unsupported image URL scheme: chartjs://chart-1.png",
        }),
      );
    } finally {
      fetchSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });

  it("transcodes WebP data URLs via createImageBitmap + OffscreenCanvas and resolves relative URLs in Worker-like env", async ({
    expect,
  }) => {
    const origCreateImageBitmap = globalThis.createImageBitmap;
    const origOffscreenCanvas = globalThis.OffscreenCanvas;
    const origFetch = globalThis.fetch;

    const closeMock = vi.fn();
    globalThis.createImageBitmap = vi.fn().mockResolvedValue({
      width: 200,
      height: 100,
      close: closeMock,
    }) as unknown as typeof createImageBitmap;

    const drawImageMock = vi.fn();
    globalThis.OffscreenCanvas = class MockOffscreenCanvas {
      width: number;
      height: number;
      constructor(w: number, h: number) {
        this.width = w;
        this.height = h;
      }
      getContext() {
        return { drawImage: drawImageMock };
      }
      convertToBlob() {
        return Promise.resolve(
          new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" }),
        );
      }
    } as unknown as typeof OffscreenCanvas;

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      headers: { get: () => "image/png" },
      blob: () => Promise.resolve(new Blob([new Uint8Array([1, 2, 3])])),
      arrayBuffer: () => Promise.resolve(new ArrayBuffer(4)),
    }) as unknown as typeof fetch;

    try {
      const plugin = imagePlugin({
        cache: {},
        cacheConfig: { cacheMode: "memory" },
      });
      const root = unified()
        .use(remarkParse)
        .parse("![WebP](data:image/webp;base64,UklGRg==)");
      await plugin.preprocess?.(root, {});
      const imgNode = (root.children[0] as any).children[0];
      expect(imgNode.data.type).toBe("png");
      expect(imgNode.data.transformation).toEqual({ width: 200, height: 100 });
      expect(drawImageMock).toHaveBeenCalled();
      expect(closeMock).toHaveBeenCalled();
    } finally {
      globalThis.createImageBitmap = origCreateImageBitmap;
      globalThis.OffscreenCanvas = origOffscreenCanvas;
      globalThis.fetch = origFetch;
    }
  });

  it("auto-rotates SVG diagrams when portrait scaling shrinks labels below 9.5px while protecting photos", async ({
    expect,
  }) => {
    const svgRasterizer = vi.fn<SvgRasterizer>(async () => ({
      data: new ArrayBuffer(16),
      width: 1000,
      height: 600,
    }));
    const plugin = imagePlugin({
      maxW: 6,
      svgRasterizer,
      cache: {},
      cacheConfig: { cacheMode: "memory" },
    });

    // Wide sequence diagram: 1000x600 (W/H=1.67), 14px text -> 14*(576/1000)=8.06px < 9.5px
    const diagramAst: any = {
      type: "root",
      children: [
        {
          type: "svg",
          value:
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 600"><text font-size="14px">Seq</text></svg>',
          data: {
            imageBuffer: new Uint8Array([137, 80, 78, 71]),
            imageType: "png",
            naturalTransformation: { width: 1000, height: 600 },
            transformation: { width: 576, height: 346 },
            svgFontSize: 14,
          },
        },
      ],
    };
    await plugin.preprocess?.(
      diagramAst,
      {},
      {},
      { enabled: true, autoRotate: true },
    );
    expect(diagramAst.children[0].type).toBe("section");
    expect(
      diagramAst.children[0].data?.properties?.page?.size?.orientation,
    ).toBe("landscape");

    // Regular raster photo: 1000x600 (W/H=1.67 < 2.8) — should stay in portrait (not wrapped)
    const photoAst: any = {
      type: "root",
      children: [
        {
          type: "image",
          url: "data:image/png;base64,iVBORw0KGgo=",
          data: {
            imageBuffer: new Uint8Array([137, 80, 78, 71]),
            imageType: "png",
            naturalTransformation: { width: 1000, height: 600 },
            transformation: { width: 576, height: 346 },
          },
        },
      ],
    };
    await plugin.preprocess?.(
      photoAst,
      {},
      {},
      { enabled: true, autoRotate: true },
    );
    expect(photoAst.children[0].type).toBe("image");
  });
});
