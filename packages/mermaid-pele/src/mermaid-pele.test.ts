/** biome-ignore-all lint/suspicious/noExplicitAny: Use of any is ok for test files */

import type { Root } from "@m2d/core";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { describe, expect, test, vi } from "vitest";
import { mermaidPelePlugin, resolvePeleCssVariables } from "./mermaid-pele";

describe("@m2d/mermaid-pele", () => {
  const processor = unified().use(remarkParse);

  test("renders flowchart, sequence, and pie diagrams with zero DOM", async () => {
    const md = [
      "```mermaid",
      "graph TD",
      "  A[Start] --> B[End]",
      "```",
      "",
      "```mermaid",
      "pie title Pets",
      '  "Dogs" : 60',
      '  "Cats" : 40',
      "```",
    ].join("\n");

    const tree = processor.parse(md) as unknown as Root;
    const plugin = mermaidPelePlugin({
      cache: {},
      cacheConfig: { cacheMode: "memory" },
    });
    await plugin.preprocess?.(tree, {});

    expect(tree.children).toHaveLength(2);
    for (const child of tree.children as any[]) {
      expect(child.type).toBe("paragraph");
      expect(child.data.alignment).toBe("center");
      const res = await child.children[0].value;
      expect(res?.svg).toContain("<svg");
      expect(res?.svg).not.toMatch(/var\(--/);
    }
  });

  test("parses meta dimensions and align option", async () => {
    const md = "```mermaid width=420 height=300\ngraph LR\n  A --> B\n```";
    const tree = processor.parse(md) as unknown as Root;
    const plugin = mermaidPelePlugin({
      align: "left",
      cache: {},
      cacheConfig: { cacheMode: "memory" },
    });
    await plugin.preprocess?.(tree, {});

    const para = (tree.children as any)[0];
    expect(para.data.alignment).toBe("left");
    expect(para.children[0].data.width).toBe(420);
    expect(para.children[0].data.height).toBe(300);
  });

  test("resolves CSS custom properties in SVG tag attributes", () => {
    const raw =
      '<svg style="--_bg:#fff;--_fg:#111"><rect fill="var(--_bg)" stroke="var(--_fg, #000)"/><text>var(--_bg)</text></svg>';
    const resolved = resolvePeleCssVariables(raw);
    expect(resolved).toContain('fill="#fff"');
    expect(resolved).toContain('stroke="#111"');
    // Text nodes outside tags remain untouched
    expect(resolved).toContain("<text>var(--_bg)</text>");
  });

  test("forwards plugin options and per-block fence meta overrides via svgNode.data", async () => {
    const md =
      "```mermaid align=right maxWidth=640 maxHeight=480 layout=rotate fallbackMode=warn unbreakable\ngraph LR\n  A --> B\n```";
    const tree = processor.parse(md) as unknown as Root;
    const plugin = mermaidPelePlugin({
      maxWidth: 800,
      fallbackMode: "silent",
      layout: "fit",
      cache: {},
      cacheConfig: { cacheMode: "memory" },
    });
    await plugin.preprocess?.(tree, {});

    const para = (tree.children as any)[0];
    expect(para.data.alignment).toBe("right");
    expect(para.children[0].data).toMatchObject({
      maxWidth: 640,
      maxHeight: 480,
      fallbackMode: "warn",
      unbreakable: true,
      layout: "rotate",
    });
  });

  test("applies theme presets, themeVariables, and per-block theme overrides", async () => {
    const md = "```mermaid theme=dracula\ngraph LR\n  A --> B\n```";
    const tree = processor.parse(md) as unknown as Root;
    const plugin = mermaidPelePlugin({
      theme: "light",
      themeVariables: { "--pele-accent": "#ff0055" },
      cache: {},
      cacheConfig: { cacheMode: "memory" },
    });
    await plugin.preprocess?.(tree, {});

    const para = (tree.children as any)[0];
    expect(para.children[0].data.theme).toBe("dracula");
    const rendered = await para.children[0].value;
    expect(rendered.svg).toContain(
      '<rect width="100%" height="100%" fill="#282a36"/>',
    );
    expect(rendered.svg).toContain("#ff0055"); // custom themeVariables override
  });

  test("adds mindmap prefix, handles fixMermaid/autoFix recovery, and resolves nested CSS vars", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      // 1. Mindmap auto-prefix + custom themeVariables
      const mindmapMd = "```mindmap\n  root((Hub))\n    Leaf\n```";
      const tree1 = processor.parse(mindmapMd) as unknown as Root;
      const plugin1 = mermaidPelePlugin({
        themeVariables: { "--pele-bg": "#101010", "--pele-fg": "#eeeeee" },
        cache: {},
        cacheConfig: { cacheMode: "memory" },
      });
      await plugin1.preprocess?.(tree1, {});
      const svgNode1 = (tree1.children as any)[0].children[0];
      expect(svgNode1.data.mermaid).toMatch(/^mindmap\n/);
      const res1 = await svgNode1.value;
      expect(res1?.svg).toContain("#101010");

      // 2. fixMermaid recovery with debug=true
      const brokenMd = "```mermaid\n%%%broken-pele-syntax%%%\n```";
      const tree2 = processor.parse(brokenMd) as unknown as Root;
      const plugin2 = mermaidPelePlugin({
        debug: true,
        cache: {},
        cacheConfig: { cacheMode: "memory" },
        fixMermaid: () => "graph TD\n  A[Recovered] --> B[OK]",
      });
      await plugin2.preprocess?.(tree2, {});
      const res2 = await (tree2.children as any)[0].children[0].value;
      expect(res2?.svg).toContain("<svg");
      expect(warnSpy).toHaveBeenCalled();

      // 3. fixMermaid fails + autoFix=false returns undefined
      const tree3 = processor.parse(brokenMd) as unknown as Root;
      const plugin3 = mermaidPelePlugin({
        debug: true,
        autoFix: false,
        cache: {},
        cacheConfig: { cacheMode: "memory" },
        fixMermaid: () => "%%%still-broken%%%",
      });
      await plugin3.preprocess?.(tree3, {});
      const res3 = await (tree3.children as any)[0].children[0].value;
      expect(res3).toBeUndefined();

      // 4. Nested CSS var() fallback resolution
      const nested =
        '<svg style="--b: #123456"><rect fill="var(--a, var(--b))"/></svg>';
      expect(resolvePeleCssVariables(nested)).toContain("#123456");
    } finally {
      warnSpy.mockRestore();
    }
  });
});
