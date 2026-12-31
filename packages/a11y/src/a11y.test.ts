import type { IDocxProps } from "@m2d/core";
import type { Root } from "mdast";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { describe, expect, it, vi } from "vitest";
import {
  type A11yDocumentMeta,
  type A11yIssue,
  a11yPlugin,
  auditA11y,
  auditMdastA11y,
  computeContrastRatio,
} from "./index";

const parseMd = (markdown: string): Root =>
  unified().use(remarkParse).parse(markdown) as Root;

describe("@m2d/a11y", () => {
  it("sets language and derives title from first H1", () => {
    const tree = parseMd("# Quarterly Architecture Review\n\nSummary text.");
    const docxProps: IDocxProps = {};
    const issues = auditA11y(tree, docxProps, { lang: "en-US" });

    expect(docxProps.title).toBe("Quarterly Architecture Review");
    expect(
      (
        docxProps.styles?.default?.document?.run as {
          language?: { value?: string };
        }
      )?.language?.value,
    ).toBe("en-US");
    expect(issues).toEqual([]);
  });

  it("reads lang and title from frontmatter when enabled", () => {
    const tree = parseMd("Body content.");
    tree.data = {
      frontmatter: { title: "Policy Handbook", lang: "fr-FR" },
    } as Root["data"];
    const docxProps: IDocxProps = {};
    const issues = auditA11y(tree, docxProps);

    expect(docxProps.title).toBe("Policy Handbook");
    expect(
      (
        docxProps.styles?.default?.document?.run as {
          language?: { value?: string };
        }
      )?.language?.value,
    ).toBe("fr-FR");
    expect(issues).toEqual([]);
  });

  it("warns on skipped headings or normalizes them when requested", () => {
    const warnTree = parseMd("# Title\n\n### Skipped");
    const warnIssues = auditA11y(warnTree, {}, { lang: "en" });
    expect(warnIssues.some((issue) => issue.rule === "skipped-heading")).toBe(
      true,
    );

    const fixTree = parseMd("# Title\n\n### Skipped");
    const fixIssues = auditA11y(
      fixTree,
      {},
      { lang: "en", normalizeHeadings: true },
    );
    expect(fixIssues.some((issue) => issue.rule === "skipped-heading")).toBe(
      false,
    );
    expect((fixTree.children[1] as { depth: number }).depth).toBe(2);
  });

  it("handles missing alt text, autoAlt for diagrams, and decorative images", () => {
    const tree: Root = {
      type: "root",
      children: [
        {
          type: "heading",
          depth: 1,
          children: [{ type: "text", value: "Doc" }],
        },
        {
          type: "paragraph",
          children: [
            { type: "image", url: "https://example.com/photo.png" },
            { type: "image", url: "https://example.com/divider.svg" },
            {
              type: "svg" as unknown as "text",
              value: "<svg/>",
              data: { chartType: "bar", chartTitle: "Revenue" },
            } as unknown as Root["children"][number] & {
              type: "text";
              value: string;
            },
          ],
        },
      ],
    };

    const issues = auditA11y(
      tree,
      {},
      {
        lang: "en",
        decorativeUrls: ["divider.svg"],
      },
    );

    const missingAlt = issues.filter((issue) => issue.rule === "missing-alt");
    expect(missingAlt).toHaveLength(1);
    expect(missingAlt[0]?.message).toContain("photo.png");

    const paraChildren = (
      tree.children[1] as {
        children: Array<{ alt?: string; data?: Record<string, unknown> }>;
      }
    ).children;
    expect(paraChildren[1]?.data?.["decorative"]).toBe(true);
    expect(paraChildren[2]?.alt).toBe("bar chart: Revenue");
  });

  it("checks links and table headers", () => {
    const tree: Root = {
      type: "root",
      children: [
        {
          type: "heading",
          depth: 1,
          children: [{ type: "text", value: "Doc" }],
        },
        {
          type: "paragraph",
          children: [
            { type: "link", url: "https://a.com", children: [] },
            {
              type: "link",
              url: "https://b.com",
              children: [{ type: "text", value: "click here" }],
            },
            {
              type: "link",
              url: "https://c.com/docs",
              children: [{ type: "text", value: "https://c.com/docs" }],
            },
          ],
        },
        {
          type: "table",
          children: [
            {
              type: "tableRow",
              children: [
                {
                  type: "tableCell",
                  children: [{ type: "text", value: "Col 1" }],
                },
                { type: "tableCell", children: [] },
              ],
            },
          ],
        },
      ],
    };

    const issues = auditA11y(tree, {}, { lang: "en" });
    const rules = issues.map((issue) => issue.rule);
    expect(rules).toContain("empty-link-text");
    expect(rules).toContain("generic-link-text");
    expect(rules).toContain("bare-url-link");
    expect(rules).toContain("empty-table-header");
  });

  it("computes WCAG contrast ratios and reports low-contrast pairs", () => {
    expect(computeContrastRatio("#000000", "#ffffff")).toBe(21);
    expect(computeContrastRatio("#777", "#fff")).toBeCloseTo(4.48, 1);
    expect(computeContrastRatio("invalid", "#fff")).toBe(1);

    const issues = auditA11y(
      parseMd("# Doc"),
      {},
      {
        lang: "en",
        contrastPairs: [
          { foreground: "#94a3b8", background: "#ffffff", label: "caption" },
        ],
      },
    );
    expect(issues.some((issue) => issue.rule === "low-contrast")).toBe(true);
  });

  it("invokes callbacks and throws in strict mode via a11yPlugin", () => {
    const onIssue = vi.fn<(issue: A11yIssue) => void>();
    const onReport = vi.fn<(issues: A11yIssue[]) => void>();
    const plugin = a11yPlugin({ lang: "en", strict: true, onIssue, onReport });
    const tree = parseMd("# Doc\n\n![](https://example.com/missing.png)");

    expect(() => plugin.preprocess?.(tree, {}, {})).toThrow(
      /Accessibility check failed/,
    );
    expect(onIssue).toHaveBeenCalled();
    expect(onReport).toHaveBeenCalled();
  });

  it("cleans and truncates bare URLs, normalizes lang, trims/dedupes links, and flags filename alt & empty headings", () => {
    const longUrl =
      "https://example.com/docs/v2/architecture/very-long-resource-name-here";
    const tree: Root = {
      type: "root",
      children: [
        {
          type: "heading",
          depth: 1,
          children: [{ type: "text", value: "Doc" }],
        },
        { type: "heading", depth: 2, children: [] },
        {
          type: "paragraph",
          children: [
            {
              type: "image",
              url: "https://example.com/IMG_1234.png",
              alt: "IMG_1234.png",
            },
            {
              type: "link",
              url: "https://ok.com/",
              children: [{ type: "text", value: "https://ok.com/" }],
            },
            {
              type: "link",
              url: longUrl,
              children: [{ type: "text", value: longUrl }],
            },
            {
              type: "link",
              url: "https://docs.example.com",
              title: "Read Docs",
              children: [{ type: "text", value: "  Read Docs  " }],
            },
          ],
        },
      ],
    };

    const docxProps: IDocxProps = {};
    const issues = auditA11y(tree, docxProps, {
      lang: "en_US",
      maxUrlLength: 32,
    });

    expect(
      (
        docxProps.styles?.default?.document?.run as {
          language?: { value?: string };
        }
      )?.language?.value,
    ).toBe("en-US");

    const paraChildren = (
      tree.children[2] as {
        children: Array<{
          title?: string;
          children?: Array<{ value?: string }>;
        }>;
      }
    ).children;
    expect(paraChildren[1]?.children?.[0]?.value).toBe("ok.com");
    expect(paraChildren[2]?.children?.[0]?.value).toMatch(
      /^example\.com\/.*…$/,
    );
    expect(paraChildren[2]?.children?.[0]?.value?.length).toBe(32);
    expect(paraChildren[3]?.children?.[0]?.value).toBe("Read Docs");
    expect(paraChildren[3]?.title).toBeUndefined();

    const rules = issues.map((issue) => issue.rule);
    expect(rules).toContain("empty-heading");
    expect(rules).toContain("filename-alt");
    expect(rules).toContain("bare-url-link");

    // allowBareUrls keeps raw URL and suppresses bare-url-link
    const rawTree: Root = {
      type: "root",
      children: [
        {
          type: "heading",
          depth: 1,
          children: [{ type: "text", value: "Doc" }],
        },
        {
          type: "paragraph",
          children: [
            {
              type: "link",
              url: "https://ok.com/",
              children: [{ type: "text", value: "https://ok.com/" }],
            },
          ],
        },
      ],
    };
    const rawIssues = auditA11y(
      rawTree,
      {},
      { lang: "en", allowBareUrls: true },
    );
    expect(
      (
        rawTree.children[1] as {
          children: Array<{ children: Array<{ value: string }> }>;
        }
      ).children[0]?.children[0]?.value,
    ).toBe("https://ok.com/");
    expect(rawIssues.some((issue) => issue.rule === "bare-url-link")).toBe(
      false,
    );
  });

  it("covers remaining fallback, opt-out, decorative regex, missing metadata, and contrast branches", () => {
    // Missing title & lang, deriveTitle: false, useFrontmatter: false
    const bareTree: Root = {
      type: "root",
      children: [
        null as unknown as Root["children"][number],
        {
          type: "heading",
          depth: 1,
          children: [{ type: "text", value: "Ignored H1" }],
        },
        {
          type: "paragraph",
          children: [
            // Mermaid diagram fallback
            {
              type: "svg" as unknown as "text",
              value: "<svg/>",
              data: { mermaid: "graph LR\n A-->B" },
            } as unknown as Root["children"][number] & {
              type: "text";
              value: string;
            },
            // Chart without title fallback
            {
              type: "svg" as unknown as "text",
              value: "<svg/>",
              data: { chartType: "pie" },
            } as unknown as Root["children"][number] & {
              type: "text";
              value: string;
            },
            // Plain SVG fallback
            {
              type: "svg" as unknown as "text",
              value: "<svg/>",
              data: {},
            } as unknown as Root["children"][number] & {
              type: "text";
              value: string;
            },
            // Decorative via RegExp
            { type: "image", url: "https://example.com/ornament-line.svg" },
            // Already has altText via data.altText.description
            {
              type: "image",
              url: "https://example.com/described.png",
              data: { altText: { description: "Chart description" } },
            },
            // Ignored link & empty href when checkLinks: false
            { type: "link", url: "https://example.com", children: [] },
          ],
        },
        // Table without header cells (skipped cleanly)
        { type: "table", children: [] },
      ],
    };
    bareTree.data = {
      frontmatter: { title: "Ignored FM", lang: "de" },
    } as Root["data"];

    const issues = auditA11y(
      bareTree,
      {},
      {
        deriveTitle: false,
        useFrontmatter: false,
        decorativeUrls: [/ornament/],
        checkLinks: false,
        checkTables: false,
        strict: true, // warnings only — must NOT throw
        contrastPairs: [
          { foreground: "#000000", background: "#ffffff", minRatio: 4.5 },
          { foreground: "#94a3b8", background: "#ffffff", minRatio: 7 },
        ],
      },
    );

    const rules = issues.map((issue) => issue.rule);
    expect(rules).toContain("missing-title");
    expect(rules).toContain("missing-lang");
    expect(rules).toContain("low-contrast");
    expect(rules).not.toContain("empty-link-text");

    const visuals = (
      bareTree.children[2] as {
        children: Array<{ alt?: string; data?: Record<string, unknown> }>;
      }
    ).children;
    expect(visuals[0]?.alt).toBe("Mermaid diagram");
    expect(visuals[1]?.alt).toBe("pie chart");
    expect(visuals[2]?.alt).toBe("Embedded vector diagram");
    expect(visuals[3]?.data?.["decorative"]).toBe(true);

    // SVG with autoAlt: false emits missing-alt with visual node message
    const svgTree: Root = {
      type: "root",
      children: [
        {
          type: "svg" as unknown as "text",
          value: "<svg/>",
        } as unknown as Root["children"][number],
      ],
    };
    const svgIssues = auditA11y(
      svgTree,
      { title: "Doc" },
      { lang: "en", autoAlt: false },
    );
    expect(svgIssues[0]?.rule).toBe("missing-alt");
    expect(svgIssues[0]?.message).toBe("Visual node is missing alt text.");

    // Valid table header produces no empty-table-header warning
    const okTable: Root = {
      type: "root",
      children: [
        {
          type: "table",
          children: [
            {
              type: "tableRow",
              children: [
                {
                  type: "tableCell",
                  children: [{ type: "text", value: "Name" }],
                },
              ],
            },
          ],
        },
      ],
    };
    expect(auditA11y(okTable, { title: "T" }, { lang: "en" })).toEqual([]);
  });

  it("supports target-agnostic auditMdastA11y metadata bag for downstream adapters", () => {
    const meta: A11yDocumentMeta = { lang: "en_GB" };
    const issues = auditMdastA11y(parseMd("# Shared Audit Title"), meta);

    expect(meta.title).toBe("Shared Audit Title");
    expect(meta.lang).toBe("en_GB");
    expect(issues).toEqual([]);
  });
});
