import { TextRun } from "docx";
import type { Root } from "mdast";
import { describe, expect, it } from "vitest";
import { toDocx } from "./index";
import { toSections } from "./section";

describe("headers and footers via toSections and toDocx", () => {
  const sampleHeaderAst: Root = {
    type: "root",
    children: [
      {
        type: "paragraph",
        children: [{ type: "text", value: "Confidential Document" }],
      },
    ],
  };

  const sampleFooterAst: Root = {
    type: "root",
    children: [
      {
        type: "paragraph",
        children: [{ type: "text", value: "Page 1" }],
      },
    ],
  };

  it("generates default header and footer from AST nodes", async () => {
    const rootNode: Root = {
      type: "root",
      children: [
        {
          type: "paragraph",
          children: [{ type: "text", value: "Body paragraph content" }],
        },
      ],
    };

    const {
      sections: [section],
    } = await toSections(rootNode, {
      sectionProps: {
        headerAst: sampleHeaderAst,
        footerAst: sampleFooterAst,
      },
    });

    expect(section.headers?.default).toBeDefined();
    expect(section.footers?.default).toBeDefined();
  });

  it("handles multi-target headers via AST (default, first, even)", async () => {
    const rootNode: Root = {
      type: "root",
      children: [
        {
          type: "paragraph",
          children: [{ type: "text", value: "Page content" }],
        },
      ],
    };

    const {
      sections: [section],
    } = await toSections(rootNode, {
      sectionProps: {
        headerAst: {
          default: sampleHeaderAst,
          first: sampleHeaderAst,
          even: sampleHeaderAst,
        },
      },
    });

    expect(section.headers?.default).toBeDefined();
    expect(section.headers?.first).toBeDefined();
    expect(section.headers?.even).toBeDefined();
  });

  it("compiles full document with header and footer AST via toDocx", async () => {
    const rootNode: Root = {
      type: "root",
      children: [
        {
          type: "heading",
          depth: 1,
          children: [{ type: "text", value: "Quarterly Overview" }],
        },
        {
          type: "paragraph",
          children: [{ type: "text", value: "Executive report summary text." }],
        },
      ],
    };

    const blob = await toDocx(rootNode, {
      docxProps: { title: "Quarterly Report" },
      sectionProps: {
        headerAst: sampleHeaderAst,
        footerAst: sampleFooterAst,
      },
      outputType: "blob",
    });

    expect(blob).toBeDefined();
    expect(blob instanceof Blob).toBe(true);
    expect((blob as Blob).size).toBeGreaterThan(0);
  });

  it("expands %page%, %pages%, and tab-stop alignment in headerAst and footerAst", async () => {
    const rootNode: Root = {
      type: "root",
      children: [
        { type: "paragraph", children: [{ type: "text", value: "Body" }] },
      ],
    };

    const {
      sections: [section],
    } = await toSections(rootNode, {
      sectionProps: {
        headerAst: {
          type: "root",
          children: [
            {
              type: "paragraph",
              children: [{ type: "text", value: "Left\tRight" }],
            },
          ],
        },
        footerAst: {
          type: "root",
          children: [
            {
              type: "paragraph",
              children: [
                { type: "text", value: "Footer\tPage %page% of %pages%" },
              ],
            },
          ],
        },
      },
    });

    const headerStr = JSON.stringify(section.headers?.default);
    const footerStr = JSON.stringify(section.footers?.default);

    expect(headerStr).toContain("w:tabs");
    expect(headerStr).toContain("w:tab");
    expect(footerStr).toContain("w:tabs");
    expect(footerStr).toContain("w:tab");
    expect(footerStr).toContain("PAGE");
    expect(footerStr).toContain("NUMPAGES");
  });

  it("applies configurable headerStyle and footerStyle spacing and borderColor or disables them", async () => {
    const rootNode: Root = {
      type: "root",
      children: [
        { type: "paragraph", children: [{ type: "text", value: "Body" }] },
      ],
    };

    const {
      sections: [customSec],
    } = await toSections(rootNode, {
      sectionProps: {
        headerAst: sampleHeaderAst,
        footerAst: sampleFooterAst,
        headerStyle: { spacing: 240, borderColor: "#2563EB", borderSize: 6 },
        footerStyle: false,
      },
    });

    const customHeaderStr = JSON.stringify(customSec.headers?.default);
    const suppressedFooterStr = JSON.stringify(customSec.footers?.default);

    expect(customHeaderStr).toContain("240");
    expect(customHeaderStr).toContain("2563EB");
    expect(suppressedFooterStr).not.toContain("E2E8F0");
  });

  it("compiles shared headerAst once across multiple sections without mutating source AST", async () => {
    const sharedHeaderAst: Root = {
      type: "root",
      children: [
        {
          type: "paragraph",
          children: [
            { type: "image", url: "https://example.com/logo.png", alt: "Logo" },
            { type: "text", value: "\tBrand Header" },
          ],
        },
      ],
    };

    const rootNode: Root = {
      type: "root",
      children: [
        {
          type: "section",
          data: {},
          children: [
            { type: "paragraph", children: [{ type: "text", value: "Sec 1" }] },
          ],
        } as unknown as Root["children"][number],
        {
          type: "section",
          data: {
            properties: { page: { size: { orientation: "landscape" } } },
          },
          children: [
            { type: "paragraph", children: [{ type: "text", value: "Sec 2" }] },
          ],
        } as unknown as Root["children"][number],
        {
          type: "section",
          data: {},
          children: [
            { type: "paragraph", children: [{ type: "text", value: "Sec 3" }] },
          ],
        } as unknown as Root["children"][number],
      ],
    };

    let headerPreprocessCount = 0;

    const mutatingPlugin = {
      preprocess: (root: Root) => {
        if (
          (root as { data?: { isHeaderFooter?: boolean } }).data?.isHeaderFooter
        ) {
          headerPreprocessCount++;
        }
      },
      inline: (node: { type: string }) => {
        if (node.type === "image") {
          node.type = "";
          return [new TextRun({ text: "[LOGO]" })];
        }
        return [];
      },
    };

    const { sections } = await toSections(rootNode, {
      plugins: [mutatingPlugin],
      sectionProps: { headerAst: sharedHeaderAst },
    });

    expect(sections).toHaveLength(3);
    // Preprocessed once across all sections (portrait + landscape), while each section gets its own Header instance & tab stops
    expect(headerPreprocessCount).toBe(1);
    expect(sections[0].headers?.default).not.toBe(sections[1].headers?.default);
    expect(JSON.stringify(sections[0].headers?.default)).toContain("9026");
    expect(JSON.stringify(sections[1].headers?.default)).toContain("13958");
    expect(sharedHeaderAst.children[0]).toMatchObject({
      children: [{ type: "image" }, { type: "text" }],
    });
    for (const sec of sections) {
      expect(JSON.stringify(sec.headers?.default)).toContain("[LOGO]");
    }
    const packed = await toDocx(rootNode, {
      plugins: [mutatingPlugin],
      sectionProps: { headerAst: sharedHeaderAst },
    });
    expect(packed).toBeInstanceOf(Uint8Array);
  });

  it("keeps headers/footers LTR on RTL body sections unless headerStyle/footerStyle sets rtl: true", async () => {
    const rootNode: Root = {
      type: "root",
      children: [
        { type: "paragraph", children: [{ type: "text", value: "مرحبا" }] },
      ],
    };

    const {
      sections: [ltrHeaderSec],
    } = await toSections(rootNode, {
      sectionProps: {
        rtl: true,
        headerAst: sampleHeaderAst,
        footerAst: sampleFooterAst,
      },
    });
    expect(JSON.stringify(ltrHeaderSec.headers?.default)).not.toContain("bidi");
    expect(JSON.stringify(ltrHeaderSec.footers?.default)).not.toContain("bidi");

    const {
      sections: [rtlHeaderSec],
    } = await toSections(rootNode, {
      sectionProps: {
        rtl: true,
        headerAst: sampleHeaderAst,
        footerAst: sampleFooterAst,
        headerStyle: { rtl: true },
        footerStyle: { rtl: true },
      },
    });
    expect(JSON.stringify(rtlHeaderSec.headers?.default)).toContain("bidi");
    expect(JSON.stringify(rtlHeaderSec.footers?.default)).toContain("bidi");
  });
});
