/** biome-ignore-all lint/suspicious/noExplicitAny: Use of any is ok for test files */

import { toDocx } from "@m2d/core";
import JSZip from "jszip";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { describe, expect, it } from "vitest";
import { editorialPlugin } from "./index";

const readDocXml = async (bytes: Uint8Array): Promise<string> => {
  const zip = await JSZip.loadAsync(bytes);
  return (await zip.file("word/document.xml")?.async("text")) ?? "";
};

describe("@m2d/editorial", () => {
  it("renders kicker, subtitle, byline, leadParagraph, and caption in order", async () => {
    const ast = unified()
      .use(remarkParse)
      .parse(
        "# Architecture Brief\n\nOpening lead paragraph.\n\nRegular body paragraph.\n\n![Diagram](https://example.com/diagram.png)\n\nFigure 1: System topology.\n\nAfter caption.",
      );

    const bytes = (await toDocx(ast, {
      plugins: [
        editorialPlugin({
          kicker: "Technical Report",
          subtitle: "Quarterly Platform Overview",
          byline: { author: "Jane Doe", date: "2026-12-30", version: "2.0" },
          leadParagraph: { size: 28, color: "#334155" },
          caption: true,
        }),
      ],
    })) as Uint8Array;

    const xml = await readDocXml(bytes);
    expect(xml).toContain("Technical Report");
    expect(xml).toContain('w:val="Subtitle"');
    expect(xml).toContain("Quarterly Platform Overview");
    expect(xml).toContain("Jane Doe · 2026-12-30 · v2.0");
    expect(xml).toContain('w:sz w:val="28"');
    expect(xml).toContain('w:val="334155"');
    expect(xml).toContain('w:val="Caption"');
    expect(xml).toContain("Figure 1: System topology.");

    expect(xml.indexOf("Technical Report")).toBeLessThan(
      xml.indexOf("Architecture Brief"),
    );
    expect(xml.indexOf("Architecture Brief")).toBeLessThan(
      xml.indexOf("Quarterly Platform Overview"),
    );
    expect(xml.indexOf("Quarterly Platform Overview")).toBeLessThan(
      xml.indexOf("Jane Doe · 2026-12-30 · v2.0"),
    );
  });

  it("derives kicker, subtitle, and byline from root.data.frontmatter", async () => {
    const ast = unified()
      .use(remarkParse)
      .parse("# Executive Summary\n\nLead intro.\n\nBody text.");
    ast.data = {
      frontmatter: {
        eyebrow: "Strategy Brief",
        subtitle: "2027 Outlook",
        author: "Mayank Chaudhari",
        date: "2026-12-30",
        version: "1.2",
      },
    } as any;

    const bytes = (await toDocx(ast, {
      plugins: [editorialPlugin()],
    })) as Uint8Array;

    const xml = await readDocXml(bytes);
    expect(xml).toContain("Strategy Brief");
    expect(xml).toContain("2027 Outlook");
    expect(xml).toContain("Mayank Chaudhari · 2026-12-30 · v1.2");
    expect(xml).toContain('w:sz w:val="26"');
    expect(xml).toContain('w:val="475569"');
  });

  it("respects false overrides to suppress frontmatter fields", async () => {
    const ast = unified().use(remarkParse).parse("# Title\n\nBody.");
    ast.data = {
      frontmatter: {
        kicker: "Hidden Kicker",
        subtitle: "Hidden Subtitle",
        author: "Hidden Author",
      },
    } as any;

    const bytes = (await toDocx(ast, {
      plugins: [
        editorialPlugin({
          kicker: false,
          subtitle: false,
          byline: false,
          leadParagraph: false,
          caption: false,
        }),
      ],
    })) as Uint8Array;

    const xml = await readDocXml(bytes);
    expect(xml).not.toContain("Hidden Kicker");
    expect(xml).not.toContain("Hidden Subtitle");
    expect(xml).not.toContain("Hidden Author");
    expect(xml).not.toContain('w:sz w:val="26"');
  });

  it("covers section recursion, table captions, object options, and reset branches", async () => {
    const ast = {
      type: "root",
      children: [
        {
          type: "section",
          children: [
            {
              type: "heading",
              depth: 1,
              children: [{ type: "text", value: "Section Title" }],
            },
            {
              type: "paragraph",
              children: [{ type: "text", value: "Section lead." }],
              data: { spacing: { before: 20 } },
            },
            {
              type: "code",
              lang: "ts",
              value: "const x = 1;",
            },
            {
              type: "table",
              children: [
                {
                  type: "tableRow",
                  children: [
                    {
                      type: "tableCell",
                      children: [{ type: "text", value: "A" }],
                    },
                  ],
                },
              ],
            },
            {
              type: "paragraph",
              children: [{ type: "text", value: "Table 1: Summary." }],
              data: {},
            },
            {
              type: "heading",
              depth: 1,
              children: [{ type: "text", value: "Second H1" }],
            },
            {
              type: "paragraph",
              children: [{ type: "text", value: "Not a lead paragraph." }],
            },
          ],
        },
        {
          type: "thematicBreak",
        },
      ],
    } as any;

    const plugin = editorialPlugin({
      kicker: {
        text: "Brief",
        size: 16,
        color: "#0F766E",
        bold: false,
        allCaps: false,
        characterSpacing: 20,
      },
      subtitle: {
        text: "Detailed Overview",
        size: 24,
        color: "#1E293B",
        italic: true,
      },
      byline: { text: "Editorial Team" },
      leadParagraph: {
        size: 28,
        color: "#334155",
        italic: true,
        spacingAfter: 240,
      },
      caption: {
        size: 18,
        color: "#475569",
        italic: false,
        alignment: "left",
        spacing: { before: 60, after: 120 },
      },
    });

    await plugin.preprocess?.(ast, {}, {});
    const secChildren = ast.children[0].children;
    expect(secChildren[0].children[0].value).toBe("Brief");
    expect(secChildren[0].data).toMatchObject({
      size: 16,
      color: "0F766E",
      bold: false,
      allCaps: false,
      characterSpacing: 20,
    });
    expect(secChildren[2].children[0].value).toBe("Detailed Overview");
    expect(secChildren[2].data).toMatchObject({
      style: "Subtitle",
      size: 24,
      color: "1E293B",
      italics: true,
    });
    expect(secChildren[3].children[0].value).toBe("Editorial Team");
    expect(secChildren[4].data).toMatchObject({
      size: 28,
      color: "334155",
      italics: true,
      spacing: { before: 20, after: 240 },
    });
    // Table caption applied
    expect(secChildren[7].data).toMatchObject({
      style: "Caption",
      size: 18,
      color: "475569",
      alignment: "left",
      spacing: { before: 60, after: 120 },
    });
    // Second H1 did not receive kicker/subtitle/lead
    expect(secChildren[9].data).toBeUndefined();
  });

  it("handles frontmatter kicker, string byline, creator fallback, byline: false, and useFrontmatter: false", async () => {
    const makeAst = (fm: Record<string, unknown>) =>
      ({
        type: "root",
        data: { frontmatter: fm },
        children: [
          {
            type: "heading",
            depth: 1,
            children: [{ type: "text", value: "Doc" }],
          },
          {
            type: "paragraph",
            children: [{ type: "image", url: "https://example.com/a.png" }],
          },
          {
            type: "paragraph",
            children: [{ type: "text", value: "Img caption." }],
          },
        ],
      }) as any;

    // frontmatter.kicker + string byline + visual-only after H1 arms caption
    const a1 = makeAst({
      kicker: "Report",
      byline: "Custom Byline",
    });
    await editorialPlugin().preprocess?.(a1, {}, {});
    expect(a1.children[0].children[0].value).toBe("Report");
    expect(a1.children[2].children[0].value).toBe("Custom Byline");
    expect(a1.children[4].data?.style).toBe("Caption");

    // frontmatter.creator fallback + string opt byline
    const a2 = makeAst({ creator: "Creator Name" });
    await editorialPlugin().preprocess?.(a2, {}, {});
    expect(a2.children[1].children[0].value).toBe("Creator Name");

    // frontmatter.byline: false suppresses author
    const a3 = makeAst({ author: "Hidden", byline: false });
    await editorialPlugin().preprocess?.(a3, {}, {});
    expect(a3.children[0].type).toBe("heading");
    expect(a3.children[1].type).toBe("paragraph");

    // string byline option overrides frontmatter
    const a4 = makeAst({ author: "Old" });
    await editorialPlugin({ byline: "Override Byline" }).preprocess?.(
      a4,
      {},
      {},
    );
    expect(a4.children[1].children[0].value).toBe("Override Byline");

    // useFrontmatter: false ignores frontmatter
    const a5 = makeAst({ kicker: "Ignored", subtitle: "Ignored" });
    await editorialPlugin({ useFrontmatter: false }).preprocess?.(a5, {}, {});
    expect(a5.children[0].type).toBe("heading");

    // non-array root.children returns safely
    const empty = { type: "root" } as any;
    await editorialPlugin().preprocess?.(empty, {}, {});
    expect(empty.children).toBeUndefined();
  });
});
