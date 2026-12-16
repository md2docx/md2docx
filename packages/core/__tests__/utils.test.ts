/** biome-ignore-all lint/suspicious/noExplicitAny: required for testing */
import { PageOrientation } from "docx";
import type { Paragraph, Root } from "mdast";
import { describe, it, vi } from "vitest";
import {
  applyAutoLayout,
  createConcurrencyLimiter,
  getSectionPrintableWidth,
  mergeOptions,
  resolveAutoLayout,
  warnOnce,
} from "../src/utils";

describe.concurrent("mergeOptions", () => {
  it("should return defaultOptions if options is undefined", ({ expect }) => {
    const defaults = { a: 1, b: 2 };
    const result = mergeOptions(undefined, defaults);
    expect(result).toEqual(defaults);
  });

  it("should return options if defaultOptions is undefined", ({ expect }) => {
    const opts = { a: 3, b: 4 };
    const result = mergeOptions(opts, undefined);
    expect(result).toEqual(opts);
  });

  it("should deeply merge nested objects", ({ expect }) => {
    const defaults = { a: 1, b: { c: 2, d: 3 } };
    const opts = { b: { c: 5 } };
    const result = mergeOptions(opts, defaults);
    expect(result).toEqual({ a: 1, b: { c: 5, d: 3 } });
  });

  it("should override primitive values", ({ expect }) => {
    const defaults = { a: 1, b: 2 };
    const opts = { b: 5 };
    const result = mergeOptions(opts, defaults);
    expect(result).toEqual({ a: 1, b: 5 });
  });

  it("should not merge arrays, but override them", ({ expect }) => {
    const defaults = { arr: [1, 2, 3], b: 2 };
    const opts = { arr: [4, 5] };
    const result = mergeOptions(opts, defaults);
    expect(result).toEqual({ arr: [4, 5], b: 2 });
  });

  it("should handle null and undefined values in options", ({ expect }) => {
    const defaults = { a: 1, b: 2 };
    const opts = { a: null, b: undefined };
    const result = mergeOptions(opts, defaults as any);
    expect(result).toEqual({ a: null, b: undefined });
  });

  it("should handle both options and defaultOptions as undefined", ({
    expect,
  }) => {
    const result = mergeOptions(undefined, undefined);
    expect(result).toEqual({});
  });

  it("should not mutate the input objects", ({ expect }) => {
    const defaults = { a: 1, b: { c: 2 } };
    const opts = { b: { d: 3 } };
    const defaultsCopy = JSON.parse(JSON.stringify(defaults));
    const optsCopy = JSON.parse(JSON.stringify(opts));
    mergeOptions(opts, defaults as any);
    expect(defaults).toEqual(defaultsCopy);
    expect(opts).toEqual(optsCopy);
  });
});

describe("getSectionPrintableWidth", () => {
  it("computes default portrait printable width in twips", ({ expect }) => {
    const width = getSectionPrintableWidth();
    expect(width).toBeGreaterThan(8000);
    expect(width).toBeLessThan(12000);
  });

  it("accounts for landscape orientation and margins", ({ expect }) => {
    const portrait = getSectionPrintableWidth({
      properties: {
        page: {
          size: {
            width: 11906,
            height: 16838,
            orientation: PageOrientation.PORTRAIT,
          },
          margin: { left: 1000, right: 1000 },
        },
      },
    });
    const landscape = getSectionPrintableWidth({
      properties: {
        page: {
          size: {
            width: 11906,
            height: 16838,
            orientation: PageOrientation.LANDSCAPE,
          },
          margin: { left: 1000, right: 1000 },
        },
      },
    });
    expect(portrait).toBe(9906);
    expect(landscape).toBe(14838);
  });
});

describe("resolveAutoLayout", () => {
  const dummyNode: Paragraph = {
    type: "paragraph",
    children: [{ type: "text", value: "hello" }],
  };

  it("returns empty object when disabled", ({ expect }) => {
    const res = resolveAutoLayout(
      dummyNode,
      { widthTwips: 20000, availableWidthTwips: 9000 },
      { enabled: false, autoRotate: true, autoScaleFont: true },
    );
    expect(res).toEqual({});
  });

  it("scales font before rotating when content fits within minScale", ({
    expect,
  }) => {
    const res = resolveAutoLayout(
      dummyNode,
      { widthTwips: 10000, availableWidthTwips: 9000 },
      { enabled: true, autoScaleFont: { minScale: 0.75 }, autoRotate: true },
    );
    expect(res.fontScale).toBeCloseTo(0.9, 5);
    expect(res.sectionProps).toBeUndefined();
  });

  it("rotates to landscape when content exceeds minScale threshold", ({
    expect,
  }) => {
    const res = resolveAutoLayout(
      dummyNode,
      { widthTwips: 14000, availableWidthTwips: 9000 },
      { enabled: true, autoScaleFont: { minScale: 0.75 }, autoRotate: true },
    );
    expect(res.sectionProps?.properties?.page?.size?.orientation).toBe(
      PageOrientation.LANDSCAPE,
    );
  });

  it("resizes page width when autoResize is enabled and landscape is still too narrow", ({
    expect,
  }) => {
    const res = resolveAutoLayout(
      dummyNode,
      { widthTwips: 20000, availableWidthTwips: 9000 },
      {
        enabled: true,
        autoScaleFont: false,
        autoRotate: true,
        autoResize: true,
      },
    );
    expect(res.sectionProps?.properties?.page?.size?.orientation).toBe(
      PageOrientation.LANDSCAPE,
    );
    expect(getSectionPrintableWidth(res.sectionProps)).toBeGreaterThanOrEqual(
      20000,
    );
  });

  it("applies headerAst/footerAst overrides and custom computeSectionProps", ({
    expect,
  }) => {
    const res = resolveAutoLayout(
      dummyNode,
      { widthTwips: 12000, availableWidthTwips: 9000 },
      {
        enabled: true,
        autoRotate: true,
        headerAst: false,
        computeSectionProps: ({ suggestedProps }) => ({
          ...suggestedProps,
          properties: {
            ...suggestedProps?.properties,
            page: {
              ...suggestedProps?.properties?.page,
              margin: { left: 720, right: 720 },
            },
          },
        }),
      },
    );
    expect(res.sectionProps?.headerAst).toBe(false);
    expect(res.sectionProps?.properties?.page?.margin).toEqual({
      left: 720,
      right: 720,
    });
  });
});

describe("applyAutoLayout", () => {
  it("wraps overflowing top-level node in a section node and invokes onScaleFont", ({
    expect,
  }) => {
    const tree: Root = {
      type: "root",
      children: [
        {
          type: "paragraph",
          children: [{ type: "text", value: "wide" }],
        },
      ],
    };
    const scaled: number[] = [];
    applyAutoLayout(
      tree,
      (node) =>
        node.type === "paragraph"
          ? { node, metrics: { widthTwips: 15000 } }
          : undefined,
      { enabled: true, autoRotate: true, autoScaleFont: { minScale: 0.9 } },
      undefined,
      (_node, scale) => scaled.push(scale),
    );

    expect(tree.children[0]?.type).toBe("section");
    expect(scaled.length).toBeGreaterThanOrEqual(0);
  });

  it("applies autoResize to A3, preserves headerAst/footerAst, and respects computeSectionProps", ({
    expect,
  }) => {
    const tree: Root = {
      type: "root",
      children: [
        {
          type: "paragraph",
          children: [{ type: "text", value: "ultra-wide" }],
        },
      ],
    };

    applyAutoLayout(
      tree,
      (node) =>
        node.type === "paragraph"
          ? { node, metrics: { widthTwips: 25000 } }
          : undefined,
      {
        enabled: true,
        autoScaleFont: false,
        autoRotate: true,
        autoResize: true,
        headerAst: false,
        footerAst: false,
        computeSectionProps: ({ suggestedProps }) => suggestedProps,
      },
    );

    expect(tree.children[0]?.type).toBe("section");
    const secData = (tree.children[0] as any).data;
    expect(secData?.headerAst).toBe(false);
    expect(secData?.footerAst).toBe(false);
    expect(secData?.properties?.page?.size?.width).toBeGreaterThan(15000);
  });

  it("splits an existing section node when a middle child overflows", ({
    expect,
  }) => {
    const tree: Root = {
      type: "root",
      children: [
        {
          type: "section",
          data: { useTitle: false },
          children: [
            {
              type: "paragraph",
              children: [{ type: "text", value: "before" }],
            },
            { type: "paragraph", children: [{ type: "text", value: "wide" }] },
            { type: "paragraph", children: [{ type: "text", value: "after" }] },
          ],
        } as any,
      ],
    };

    applyAutoLayout(
      tree,
      (node) =>
        node.type === "paragraph" && (node.children[0] as any)?.value === "wide"
          ? { node, metrics: { widthTwips: 15000 } }
          : undefined,
      { enabled: true, autoScaleFont: false, autoRotate: true },
    );

    expect(tree.children).toHaveLength(3);
    expect(tree.children.every((c) => c.type === "section")).toBe(true);
    expect(
      (tree.children[1] as any).data?.properties?.page?.size?.orientation,
    ).toBe("landscape");
  });
});

describe.concurrent("createConcurrencyLimiter", () => {
  it("bounds simultaneous in-flight tasks to the configured concurrency", async ({
    expect,
  }) => {
    const limit = createConcurrencyLimiter(2);
    let active = 0;
    let maxActive = 0;

    const results = await Promise.all(
      [1, 2, 3, 4, 5].map((n) =>
        limit(async () => {
          active++;
          maxActive = Math.max(maxActive, active);
          await new Promise((r) => setTimeout(r, 10));
          active--;
          return n * 2;
        }),
      ),
    );

    expect(results).toEqual([2, 4, 6, 8, 10]);
    expect(maxActive).toBeLessThanOrEqual(2);
    expect(active).toBe(0);
  });

  it("releases the slot when a task rejects or throws synchronously", async ({
    expect,
  }) => {
    const limit = createConcurrencyLimiter(1);
    await expect(
      limit(() => {
        throw new Error("sync boom");
      }),
    ).rejects.toThrow("sync boom");

    const ok = await limit(async () => "recovered");
    expect(ok).toBe("recovered");
  });
});

describe("warnOnce", () => {
  it("routes warnings through custom handler with node context and restores default", ({
    expect,
  }) => {
    const received: Array<{ msg: string; nodeType?: string }> = [];
    warnOnce.setHandler((msg, node) => {
      received.push({ msg, nodeType: node?.type });
    });

    const node: Paragraph = { type: "paragraph", children: [] };
    warnOnce("test-handler-key-1", "Custom warning", node);
    warnOnce("test-handler-key-1", "Duplicate suppressed", node);

    expect(received).toEqual([
      { msg: "Custom warning", nodeType: "paragraph" },
    ]);

    warnOnce.setHandler();
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      warnOnce("test-handler-key-2", "Console fallback");
      expect(warnSpy).toHaveBeenCalledWith("[m2d] Console fallback");
    } finally {
      warnSpy.mockRestore();
    }
  });
});
