import type { IDocxProps } from "@m2d/core";
import type { Root } from "mdast";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { describe, expect, it, vi } from "vitest";
import {
  type A11yIssue,
  a11yPlugin,
  auditA11y,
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
});
