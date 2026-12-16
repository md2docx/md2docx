/** biome-ignore-all lint/suspicious/noExplicitAny: Use of any is ok for test files */

import type { Root } from "@m2d/core";
import { describe, expect, test, vi } from "vitest";
import { codeToImagePlugin } from "./code-to-image";

const PNG_1X1 = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49,
  0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06,
  0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
]);

describe("@m2d/code-to-image", () => {
  test("converts matching code block with PNG bytes to paragraph > image", async () => {
    const root: Root = {
      type: "root",
      children: [
        { type: "code", lang: "d2", value: "a -> b" },
        { type: "code", lang: "ts", value: "const x = 1;" },
      ],
    };

    const plugin = codeToImagePlugin({
      render: ({ lang }) => (lang === "d2" ? PNG_1X1 : null),
    });

    await plugin.preprocess?.(root, {});

    expect(root.children[0].type).toBe("paragraph");
    const para = root.children[0] as any;
    expect(para.data.alignment).toBe("center");
    expect(para.children[0].type).toBe("image");
    expect(para.children[0].url).toBe("");
    expect(para.children[0].data.imageBuffer).toEqual(PNG_1X1);

    // Falls through when render returns null
    expect(root.children[1].type).toBe("code");
  });

  test("converts SVG string or SVG bytes to paragraph > svg", async () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>';
    const root: Root = {
      type: "root",
      children: [
        { type: "code", lang: "dot", value: "digraph { a -> b }" },
        { type: "code", lang: "svgbuf", value: "digraph { b -> c }" },
      ],
    };

    const plugin = codeToImagePlugin({
      align: "left",
      render: ({ lang }) => {
        if (lang === "dot") return svg;
        if (lang === "svgbuf") return new TextEncoder().encode(svg);
        return undefined;
      },
    });

    await plugin.preprocess?.(root, {});

    const first = root.children[0] as any;
    expect(first.type).toBe("paragraph");
    expect(first.data.alignment).toBe("left");
    expect(first.children[0]).toMatchObject({ type: "svg", value: svg });

    const second = root.children[1] as any;
    expect(second.type).toBe("paragraph");
    expect(second.children[0]).toMatchObject({ type: "svg", value: svg });
  });

  test("respects langs filter and falls back cleanly on render error", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const render = vi.fn(({ lang }: { lang?: string | null }) => {
      if (lang === "d2") throw new Error("boom");
      return PNG_1X1;
    });

    const root: Root = {
      type: "root",
      children: [
        { type: "code", lang: "d2", value: "broken" },
        { type: "code", lang: "ts", value: "const y = 2;" },
      ],
    };

    const plugin = codeToImagePlugin({
      langs: ["d2"],
      debug: true,
      render,
    });

    await plugin.preprocess?.(root, {});

    expect(render).toHaveBeenCalledTimes(1);
    expect(root.children[0].type).toBe("code");
    expect(root.children[1].type).toBe("code");
    expect(warnSpy).toHaveBeenCalledTimes(1);
    warnSpy.mockRestore();
  });

  test("detects JPEG, GIF, BMP, ArrayBuffer, XML-prefixed SVG, and URL strings", async () => {
    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
    const gif = new Uint8Array([0x47, 0x49, 0x46, 0x38]);
    const bmp = new Uint8Array([0x42, 0x4d, 0x00, 0x00]);
    const xmlSvg = new TextEncoder().encode(
      '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"/>',
    );
    const ab = new Uint8Array([0x89, 0x50, 0x4e, 0x47]).buffer;

    const root: Root = {
      type: "root",
      children: [
        { type: "code", lang: "jpg", value: "1" },
        { type: "code", lang: "gif", value: "2" },
        { type: "code", lang: "bmp", value: "3" },
        { type: "code", lang: "xmlsvg", value: "4" },
        { type: "code", lang: "ab", value: "5" },
        { type: "code", lang: "url", value: "6" },
      ],
    };

    const plugin = codeToImagePlugin({
      cache: {},
      cacheConfig: { cacheMode: "memory" },
      render: ({ lang }) => {
        if (lang === "jpg") return jpg;
        if (lang === "gif") return gif;
        if (lang === "bmp") return bmp;
        if (lang === "xmlsvg") return xmlSvg;
        if (lang === "ab") return ab;
        if (lang === "url") return "https://example.com/diagram.png";
        return null;
      },
    });

    await plugin.preprocess?.(root, {});

    expect((root.children[0] as any).children[0].data.imageType).toBe("jpg");
    expect((root.children[1] as any).children[0].data.imageType).toBe("gif");
    expect((root.children[2] as any).children[0].data.imageType).toBe("bmp");
    expect((root.children[3] as any).children[0].type).toBe("svg");
    expect((root.children[4] as any).children[0].data.imageType).toBe("png");
    expect((root.children[5] as any).children[0]).toMatchObject({
      type: "image",
      url: "https://example.com/diagram.png",
    });
  });
});
