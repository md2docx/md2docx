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
});
