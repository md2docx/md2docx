/** biome-ignore-all lint/suspicious/noExplicitAny: required for testing */
import fs from "node:fs";
import path from "node:path";
import { toDocx } from "@m2d/core";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { describe, it, vi } from "vitest";
import { defaultMermaidFixer, mermaidPlugin } from "../src";

const markdown = fs.readFileSync(
  path.resolve(__dirname, "../../../sample.md"),
  "utf-8",
);

describe.concurrent("defaultMermaidFixer", () => {
  it("should quote unquoted flowchart node labels containing special characters", ({
    expect,
  }) => {
    const raw = `graph TD
  A[@m2d/core Converter] --> B(API: /api/docx)
  B --> C([Process (async)])
  C --> D[(Postgres DB)]
  D --> E{Check: Status == OK}
  E -->|yes: proceed| F[[Subroutine]]`;

    const fixed = defaultMermaidFixer(raw);
    expect(fixed).toContain('A["@m2d/core Converter"]');
    expect(fixed).toContain('B("API: /api/docx")');
    expect(fixed).toContain('C(["Process (async)"])');
    expect(fixed).toContain('D[("Postgres DB")]');
    expect(fixed).toContain('E{"Check: Status == OK"}');
    expect(fixed).toContain('|"yes: proceed"|');
  });

  it("should preserve already double-quoted labels", ({ expect }) => {
    const raw = `graph LR
  A["Already Quoted Label"] --> B["Another One"]`;

    const fixed = defaultMermaidFixer(raw);
    expect(fixed).toBe(raw);
  });
});

/**
 * concurrently run unit tests.
 */
describe.concurrent("toDocx", () => {
  const mdast = unified().use(remarkParse).parse(markdown);

  it("should not have any console.log", async ({ expect }) => {
    const consoleSpy = vi.spyOn(console, "log");
    await toDocx(mdast, { plugins: [mermaidPlugin()] });
    expect(consoleSpy).not.toHaveBeenCalled();
  }, 30000);

  it("should auto-repair unquoted flowchart syntax and compile successfully", async ({
    expect,
  }) => {
    const brokenMermaidMd = `
# Auto-Repair Test
\`\`\`mermaid
graph TD
  A[@m2d/core Converter] --> B[docx Output (.docx)]
\`\`\`
`;
    const ast = unified().use(remarkParse).parse(brokenMermaidMd);
    const docxBlob = await toDocx(ast, { plugins: [mermaidPlugin()] });
    expect(docxBlob).toBeDefined();
  }, 30000);

  it("should accept theme and custom mermaidConfig options", async ({
    expect,
  }) => {
    const mermaidMd = `
\`\`\`mermaid
flowchart LR
  A[Start] --> B[End]
\`\`\`
`;
    const ast = unified().use(remarkParse).parse(mermaidMd);
    const docxBlob = await toDocx(ast, {
      plugins: [
        mermaidPlugin({
          mermaidConfig: {
            theme: "dark",
            darkMode: true,
            fontFamily: "monospace",
            gantt: { barHeight: 28 },
          },
        }),
      ],
    });
    expect(docxBlob).toBeDefined();
  }, 30000);

  it("should render gantt diagrams without overlapping defaults", async ({
    expect,
  }) => {
    const ganttMd = `
\`\`\`mermaid
gantt
  title Q4 Roadmap
  dateFormat YYYY-MM-DD
  section Plugin Migration
  Task A :a1, 2026-10-08, 7d
  Task B :after a1, 7d
\`\`\`
`;
    const ast = unified().use(remarkParse).parse(ganttMd);
    const docxBlob = await toDocx(ast, { plugins: [mermaidPlugin()] });
    expect(docxBlob).toBeDefined();
  }, 30000);

  it("parses JSON and key=value width/height metadata and mindmap prefix", async ({
    expect,
  }) => {
    const md = [
      '```mermaid {"width": 700, "height": "4in"}',
      "flowchart LR",
      "  A --> B",
      "```",
      "",
      "```mermaid width=5in h=250px",
      "flowchart TD",
      "  X --> Y",
      "```",
      "",
      "```mermaid {invalid w=480",
      "flowchart LR",
      "  M --> N",
      "```",
      "",
      "```mindmap",
      "  root((Mindmap))",
      "    Child",
      "```",
    ].join("\n");

    const ast = unified().use(remarkParse).parse(md);
    const plugin = mermaidPlugin({ cacheConfig: { cacheMode: "memory" } });
    await plugin.preprocess?.(ast as any, {});
    const p0 = (ast.children[0] as any).children[0];
    const p1 = (ast.children[1] as any).children[0];
    const p2 = (ast.children[2] as any).children[0];
    expect(p0.data.width).toBe(700);
    expect(p0.data.height).toBe(384);
    expect(p1.data.width).toBe(480);
    expect(p1.data.height).toBe(250);
    expect(p2.data.width).toBe(480);
    expect((ast.children[3] as any).children[0].data.mermaid).toMatch(
      /^mindmap\n/,
    );
  });
});

describe("mermaidPlugin error recovery & metadata", () => {
  it("handles debug logging, fixMermaid recovery, autoFix=false, and svgNode metadata forwarding", async ({
    expect,
  }) => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const mermaidMod = (await import("mermaid")).default;
    const renderSpy = vi
      .spyOn(mermaidMod, "render")
      .mockImplementation(async (_id, text) => {
        if (text.includes("invalid_diagram_type")) {
          throw new Error("Unknown diagram type");
        }
        return { svg: "<svg><g/></svg>", diagramType: "flowchart" } as any;
      });
    try {
      // 1. fixMermaid recovery with debug=true + metadata forwarding
      const brokenMd = "```mermaid\ninvalid_diagram_type\n  A --> B\n```";
      const ast1 = unified().use(remarkParse).parse(brokenMd);
      const fixSpy = vi.fn(() => "graph TD\n  A[Fixed] --> B[Done]");
      const plugin1 = mermaidPlugin({
        debug: true,
        align: "left",
        maxWidth: 600,
        maxHeight: 400,
        fallbackMode: "warn",
        layout: "fit",
        mermaidConfig: { theme: "forest" },
        cache: {},
        cacheConfig: { cacheMode: "memory" },
        fixMermaid: fixSpy,
      });
      await plugin1.preprocess?.(ast1 as any, {});
      const para1 = ast1.children[0] as any;
      expect(para1.data.alignment).toBe("left");
      const svgNode1 = para1.children[0];
      expect(svgNode1.data).toMatchObject({
        maxWidth: 600,
        maxHeight: 400,
        fallbackMode: "warn",
        layout: "fit",
        theme: "forest",
      });
      const res1 = await svgNode1.value;
      expect(res1?.svg).toContain("<svg");
      expect(fixSpy).toHaveBeenCalled();
      expect(warnSpy).toHaveBeenCalled();

      // 2. fixMermaid throws + autoFix: false returns undefined
      const ast2 = unified().use(remarkParse).parse(brokenMd);
      const plugin2 = mermaidPlugin({
        debug: true,
        autoFix: false,
        cache: {},
        cacheConfig: { cacheMode: "memory" },
        fixMermaid: () => "invalid_diagram_type\n  still --> broken",
      });
      await plugin2.preprocess?.(ast2 as any, {});
      const res2 = await (ast2.children[0] as any).children[0].value;
      expect(res2).toBeUndefined();
    } finally {
      renderSpy.mockRestore();
      warnSpy.mockRestore();
    }
  }, 30000);
});
