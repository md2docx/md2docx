/** biome-ignore-all lint/suspicious/noExplicitAny: required for testing */
import fs from "node:fs";
import path from "node:path";
import { toDocx } from "@m2d/core";
import { htmlPlugin } from "@m2d/html";
import {
  AlignmentType,
  PageOrientation,
  ShadingType,
  Table,
  WidthType,
} from "docx";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { describe, expect, it, vi } from "vitest";
import { defaultTableOptions, tablePlugin } from "../src";

const sampleMdPath = path.resolve(__dirname, "../../../sample.md");
const sampleMarkdown = fs.existsSync(sampleMdPath)
  ? fs.readFileSync(sampleMdPath, "utf-8")
  : "| A | B |\n|---|---|\n| 1 | 2 |";

describe("defaultTableOptions", () => {
  it("provides sensible default table width, margins, and borders", () => {
    expect(defaultTableOptions.tableProps.width).toEqual({
      size: 100,
      type: WidthType.PERCENTAGE,
    });
    expect(defaultTableOptions.alignments.preferMdData).toBe(true);
    expect(defaultTableOptions.firstRowProps.tableHeader).toBe(true);
    expect(defaultTableOptions.firstRowCellProps.shading).toBeDefined();
  });
});

describe("tablePlugin unit tests", () => {
  it("ignores non-table block nodes", () => {
    const plugin = tablePlugin();
    const nonTableNode = { type: "paragraph", children: [] };
    const processor = vi.fn();

    // @ts-expect-error -- testing non-table node
    const result = plugin.block?.(nonTableNode as any, {}, processor);

    expect(result).toEqual([]);
    expect(processor).not.toHaveBeenCalled();
  });

  it("creates a docx Table instance for a valid table AST node", () => {
    const plugin = tablePlugin();
    const tableNode = {
      type: "table",
      align: ["left", "right"],
      children: [
        {
          type: "tableRow",
          children: [
            {
              type: "tableCell",
              children: [{ type: "text", value: "Header 1" }],
            },
            {
              type: "tableCell",
              children: [{ type: "text", value: "Header 2" }],
            },
          ],
        },
        {
          type: "tableRow",
          children: [
            {
              type: "tableCell",
              children: [{ type: "text", value: "Cell 1" }],
            },
            {
              type: "tableCell",
              children: [{ type: "text", value: "Cell 2" }],
            },
          ],
        },
      ],
    };

    const blockChildrenProcessor = vi
      .fn()
      .mockImplementation((cellNode) => [cellNode]);

    // @ts-expect-error -- testing block hook
    const result = plugin.block?.(tableNode as any, {}, blockChildrenProcessor);

    expect(result).toHaveLength(1);
    expect(result?.[0]).toBeInstanceOf(Table);
    expect(blockChildrenProcessor).toHaveBeenCalledTimes(4);
  });
});

describe("toDocx integration with tablePlugin", () => {
  it("should handle sample markdown tables", async () => {
    const mdast = unified()
      .use(remarkParse)
      .use(remarkGfm)
      .parse(sampleMarkdown);

    const docxBlob = await toDocx(mdast, {
      plugins: [htmlPlugin(), tablePlugin()],
    });

    expect(docxBlob).toBeInstanceOf(Uint8Array);
  });

  it("handles tables with column alignments and inline formatting", async () => {
    const md = `
| Item | Description | Price |
| :--- | :---: | ---: |
| Apple | **Fresh** *red* fruit | $1.50 |
| Banana | \`Yellow\` organic | $0.75 |
| Orange | Citrus fruit | $1.20 |
| Empty Cell | | $0.00 |
`;
    const mdast = unified().use(remarkParse).use(remarkGfm).parse(md);
    const docxBlob = await toDocx(mdast, { plugins: [tablePlugin()] });

    expect(docxBlob).toBeInstanceOf(Uint8Array);
  });

  it("supports custom table plugin options (alignments, headers, shading)", async () => {
    const md = `
| Name | Role |
| --- | --- |
| Alice | Admin |
| Bob | User |
`;
    const mdast = unified().use(remarkParse).use(remarkGfm).parse(md);

    const docxBlob = await toDocx(mdast, {
      plugins: [
        tablePlugin({
          alignments: {
            preferMdData: false,
            defaultHorizontalAlign: AlignmentType.CENTER,
          },
          firstRowCellProps: {
            shading: {
              fill: "003366",
              type: ShadingType.CLEAR,
              color: "auto",
            },
          },
        }),
      ],
    });

    expect(docxBlob).toBeInstanceOf(Uint8Array);
  });

  it("rotates wide tables into landscape sections when layout.autoRotate is enabled", async () => {
    const cols = Array.from({ length: 12 }, (_, i) => `Column_${i + 1}`);
    const md = `| ${cols.join(" | ")} |\n| ${cols.map(() => "---").join(" | ")} |\n| ${cols.map(() => "LongValueData").join(" | ")} |`;
    const mdast = unified().use(remarkParse).use(remarkGfm).parse(md);

    const plugin = tablePlugin({
      layout: { enabled: true, autoRotate: true, autoScaleFont: false },
    });
    await plugin.preprocess?.(mdast as any, {});

    expect(mdast.children[0]?.type).toBe("section");
    const sectionNode = mdast.children[0] as any;
    expect(sectionNode.data?.properties?.page?.size?.orientation).toBe(
      PageOrientation.LANDSCAPE,
    );
  });

  it("scales cell font size when layout.autoScaleFont is enabled", async () => {
    const cols = Array.from({ length: 9 }, (_, i) => `Col${i + 1}`);
    const md = `| ${cols.join(" | ")} |\n| ${cols.map(() => "---").join(" | ")} |\n| ${cols.map(() => "MediumVal").join(" | ")} |`;
    const mdast = unified().use(remarkParse).use(remarkGfm).parse(md);

    const plugin = tablePlugin({
      layout: { enabled: true, autoScaleFont: { minScale: 0.5 } },
    });
    await plugin.preprocess?.(mdast as any, {});

    const tableNode = mdast.children[0] as any;
    expect(tableNode.type).toBe("table");
    expect(tableNode.data?.__autoFontScale).toBeUndefined();

    const blockChildrenProcessor = vi
      .fn()
      .mockImplementation((cellNode) => [cellNode]);
    // @ts-expect-error -- testing block hook
    plugin.block?.(tableNode, {}, blockChildrenProcessor);
    const firstCallRunProps = blockChildrenProcessor.mock.calls[0]?.[1];
    expect(firstCallRunProps?.size).toBeLessThan(22);
  });

  it("merges partial plugin layout overrides over root docxProps.autoLayout", async () => {
    const cols = Array.from({ length: 12 }, (_, i) => `Column_${i + 1}`);
    const md = `| ${cols.join(" | ")} |\n| ${cols.map(() => "---").join(" | ")} |\n| ${cols.map(() => "LongValueData").join(" | ")} |`;
    const mdast = unified().use(remarkParse).use(remarkGfm).parse(md);

    const plugin = tablePlugin({
      layout: { autoScaleFont: false },
    });
    await plugin.preprocess?.(
      mdast as any,
      {},
      {},
      {
        enabled: true,
        autoRotate: true,
        autoScaleFont: { minScale: 0.5 },
      },
    );

    expect(mdast.children[0]?.type).toBe("section");
    const sectionNode = mdast.children[0] as any;
    expect(sectionNode.data?.properties?.page?.size?.orientation).toBe(
      PageOrientation.LANDSCAPE,
    );
  });

  it("renders header/footer and layout tables borderless and unshaded", async () => {
    const plugin = tablePlugin();
    const makeTable = (data?: Record<string, unknown>) => ({
      type: "table",
      align: ["left", "right"],
      ...(data ? { data } : {}),
      children: [
        {
          type: "tableRow",
          children: [
            {
              type: "tableCell",
              data: { margins: { top: 0, right: 0, bottom: 0, left: 0 } },
              children: [{ type: "text", value: "L" }],
            },
            {
              type: "tableCell",
              children: [{ type: "text", value: "R" }],
            },
          ],
        },
      ],
    });

    // Via headerFooterKind propagated from @m2d/core
    const hfProc = vi.fn().mockReturnValue([]);
    const hfRes = plugin.block?.(
      makeTable() as any,
      { headerFooterKind: "header" } as any,
      hfProc,
      vi.fn(),
    );
    expect(hfRes).toHaveLength(1);
    expect(hfRes?.[0]).toBeInstanceOf(Table);
    expect(hfProc).toHaveBeenCalledTimes(2);
    expect(hfProc.mock.calls[0][1]).toMatchObject({
      alignment: AlignmentType.LEFT,
      inHeaderFooterTable: true,
    });
    expect(hfProc.mock.calls[1][1]).toMatchObject({
      alignment: AlignmentType.RIGHT,
      inHeaderFooterTable: true,
    });

    // Via explicit isLayout + margins on table.data
    const layoutProc = vi.fn().mockReturnValue([]);
    const layoutRes = plugin.block?.(
      makeTable({
        isLayout: true,
        margins: { top: 10, right: 10, bottom: 10, left: 10 },
      }) as any,
      {},
      layoutProc,
      vi.fn(),
    );
    expect(layoutRes).toHaveLength(1);
    expect(layoutRes?.[0]).toBeInstanceOf(Table);
    expect(layoutProc.mock.calls[0][1]).toMatchObject({
      inHeaderFooterTable: true,
    });

    // Also verify end-to-end compilation of headerAst table succeeds
    const bodyMdast = unified().use(remarkParse).parse("Body content") as any;
    const headerMdast = unified()
      .use(remarkParse)
      .use(remarkGfm)
      .parse("| Left | Right |\n| :--- | ---: |") as any;
    const bytes = await toDocx(bodyMdast, {
      plugins: [tablePlugin()],
      sectionProps: { headerAst: headerMdast },
    });
    expect((bytes as Uint8Array).byteLength).toBeGreaterThan(0);
  });
});
