/** biome-ignore-all lint/suspicious/noExplicitAny: Test fixture helpers */
import {
  extractPlainText,
  groupAutoLayoutItems,
  isShortIntro,
  isTrailingCaption,
} from "@m2d/mdast";
import type { Root, RootContent } from "mdast";
import { describe, expect, it } from "vitest";
import { toDocx } from "./index";
import {
  applyAutoLayout,
  normalizeAutoLayoutOptions,
  resolveAutoLayout,
} from "./utils";

const makeWideTable = (): RootContent => ({
  type: "table",
  children: [
    {
      type: "tableRow",
      children: Array.from({ length: 12 }, (_, idx) => ({
        type: "tableCell",
        children: [{ type: "text", value: `Col ${idx}` }],
      })),
    },
  ],
});

describe("@m2d/core autoLayout", () => {
  it("normalizes preset strings ('rotate', 'fit', 'full')", () => {
    expect(normalizeAutoLayoutOptions(false)).toBeUndefined();
    expect(normalizeAutoLayoutOptions("rotate")).toMatchObject({
      enabled: true,
      autoScaleFont: false,
      autoRotate: true,
      autoResize: false,
    });
    expect(normalizeAutoLayoutOptions("fit")).toMatchObject({
      enabled: true,
      autoScaleFont: true,
      autoRotate: true,
      autoResize: false,
    });
    expect(normalizeAutoLayoutOptions("full")).toMatchObject({
      enabled: true,
      autoScaleFont: true,
      autoRotate: true,
      autoResize: true,
    });
  });

  it("supports 'rotate' (orientation-only) without font scaling or A3 resize", () => {
    const res = resolveAutoLayout(
      makeWideTable(),
      { widthTwips: 20000, availableWidthTwips: 9000 },
      "rotate",
    );
    expect(res.fontScale).toBeUndefined();
    expect(res.sectionProps?.properties?.page?.size?.orientation).toBe(
      "landscape",
    );
    // Should remain A4 dimensions (not resized to A3)
    expect(res.sectionProps?.properties?.page?.size?.width).toBe(11906);
  });

  it("supports 'full' (scale + rotate + resize to A3)", () => {
    const res = resolveAutoLayout(
      makeWideTable(),
      { widthTwips: 22000, availableWidthTwips: 9000 },
      "full",
    );
    expect(res.fontScale).toBe(0.75);
    expect(res.sectionProps?.properties?.page?.size?.orientation).toBe(
      "landscape",
    );
    expect(res.sectionProps?.properties?.page?.size?.width).toBe(16838);
  });

  it("keeps preceding heading + short intro and trailing caption with rotated table, and merges adjacent rotated tables", () => {
    const tree: Root = {
      type: "root",
      children: [
        {
          type: "paragraph",
          children: [{ type: "text", value: "Portrait intro." }],
        },
        {
          type: "heading",
          depth: 2,
          children: [{ type: "text", value: "Telemetry Matrix" }],
        },
        {
          type: "paragraph",
          children: [{ type: "text", value: "Short lead-in summary." }],
        },
        makeWideTable(),
        {
          type: "blockquote",
          children: [
            {
              type: "paragraph",
              children: [{ type: "text", value: "Note: Measured in prod." }],
            },
          ],
        },
        makeWideTable(),
        {
          type: "paragraph",
          children: [{ type: "text", value: "Back to portrait prose." }],
        },
      ],
    };

    applyAutoLayout(
      tree,
      (node) =>
        node.type === "table"
          ? { node, metrics: { widthTwips: 16000 } }
          : undefined,
      "rotate",
    );

    expect(tree.children).toHaveLength(3);
    expect(tree.children[0].type).toBe("paragraph");
    expect(tree.children[1].type).toBe("section");
    const secChildren = (tree.children[1] as any).children as RootContent[];
    expect(secChildren.map((c) => c.type)).toEqual([
      "heading",
      "paragraph",
      "table",
      "blockquote",
      "table",
    ]);
    expect(tree.children[2].type).toBe("paragraph");
  });

  it("preserves custom computeSectionProps override", () => {
    const res = resolveAutoLayout(
      makeWideTable(),
      { widthTwips: 16000, availableWidthTwips: 9000 },
      {
        enabled: true,
        autoRotate: true,
        computeSectionProps: ({ suggestedProps }) => ({
          ...suggestedProps,
          properties: {
            ...suggestedProps?.properties,
            page: {
              ...suggestedProps?.properties?.page,
              margin: { top: 720, right: 720, bottom: 720, left: 720 },
            },
          },
        }),
      },
    );
    expect(res.sectionProps?.properties?.page?.margin).toEqual({
      top: 720,
      right: 720,
      bottom: 720,
      left: 720,
    });
  });

  it("covers @m2d/mdast grouping edge cases (keepWithPrevious, mergeAdjacent, captions)", () => {
    expect(extractPlainText(null)).toBe("");
    expect(extractPlainText({ type: "thematicBreak" })).toBe("");
    expect(
      isShortIntro(
        { type: "heading", depth: 2, children: [{ type: "text", value: "H" }] },
        200,
      ),
    ).toBe(false);
    expect(isShortIntro({ type: "paragraph", children: [] }, 200)).toBe(false);

    expect(
      isTrailingCaption({
        type: "paragraph",
        children: [{ type: "text", value: "Source: Telemetry DB" }],
      }),
    ).toBe(true);
    expect(
      isTrailingCaption({
        type: "paragraph",
        children: [{ type: "text", value: "Regular prose" }],
      }),
    ).toBe(false);
    expect(isTrailingCaption({ type: "paragraph", children: [] })).toBe(false);
    expect(
      isTrailingCaption({
        type: "heading",
        depth: 3,
        children: [{ type: "text", value: "Next" }],
      }),
    ).toBe(false);

    const hNode: RootContent = {
      type: "heading",
      depth: 2,
      children: [{ type: "text", value: "Title" }],
    };
    const tNode = makeWideTable();
    const capNode: RootContent = {
      type: "paragraph",
      children: [{ type: "text", value: "Note: Summary" }],
    };

    // Standalone heading pulled, mergeAdjacent: false prevents merging
    const noMerge = groupAutoLayoutItems(
      [
        { node: hNode, groupKey: null, payload: "h" },
        { node: tNode, groupKey: "k", payload: "t1" },
        { node: capNode, groupKey: null, payload: "c" },
        { node: tNode, groupKey: "k", payload: "t2" },
      ],
      { keepWithPrevious: { maxChars: 50 }, mergeAdjacent: false },
    );
    expect(noMerge.map((c) => c.kind)).toEqual(["grouped", "plain", "grouped"]);

    // keepWithPrevious: false keeps heading separate
    const noKeep = groupAutoLayoutItems(
      [
        { node: hNode, groupKey: null, payload: "h" },
        { node: tNode, groupKey: "k", payload: "t1" },
      ],
      { keepWithPrevious: false, mergeAdjacent: true },
    );
    expect(noKeep.map((c) => c.kind)).toEqual(["plain", "grouped"]);
  });

  it("handles fontScale inside existing SectionNode and nested list/blockquote rendering", async () => {
    const tree: Root = {
      type: "root",
      children: [
        {
          type: "section",
          data: {
            blockquoteStyle: {
              borderColor: "#10B981",
              borderSize: 16,
              fill: false,
            },
          },
          children: [
            {
              type: "paragraph",
              children: [{ type: "text", value: "Before" }],
            },
            makeWideTable(),
            {
              type: "list",
              ordered: false,
              children: [
                {
                  type: "listItem",
                  children: [
                    {
                      type: "paragraph",
                      children: [{ type: "text", value: "Parent" }],
                    },
                    {
                      type: "list",
                      ordered: false,
                      children: [
                        {
                          type: "listItem",
                          children: [
                            {
                              type: "paragraph",
                              children: [{ type: "text", value: "Child" }],
                            },
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
            { type: "blockquote", children: [] },
          ],
        } as any,
      ],
    };

    const scaled: number[] = [];
    const { applyAutoLayout } = await import("./utils");
    applyAutoLayout(
      tree,
      (node) =>
        node.type === "table"
          ? { node, metrics: { widthTwips: 12000 } }
          : undefined,
      "fit",
      undefined,
      (_n, s) => scaled.push(s),
    );
    expect(scaled.length).toBe(1);

    const buf = await toDocx(tree, { outputType: "nodebuffer" });
    expect(buf).toBeInstanceOf(Buffer);
  });

  it("switches SectionType.CONTINUOUS to NEXT_PAGE when autoRotate changes orientation", async () => {
    const { PageOrientation, SectionType } = await import("docx");
    const { applyAutoLayout } = await import("./utils");
    const tree: Root = {
      type: "root",
      children: [
        {
          type: "section",
          data: { properties: { type: SectionType.CONTINUOUS } },
          children: [makeWideTable()],
        } as any,
      ],
    };

    applyAutoLayout(
      tree,
      (node) =>
        node.type === "table"
          ? { node, metrics: { widthTwips: 14000 } }
          : undefined,
      { enabled: true, autoScaleFont: false, autoRotate: true },
    );

    const rotated = tree.children[0] as any;
    expect(rotated.type).toBe("section");
    expect(rotated.data?.properties?.page?.size?.orientation).toBe(
      PageOrientation.LANDSCAPE,
    );
    expect(rotated.data?.properties?.type).toBe(SectionType.NEXT_PAGE);
  });

  it("expands { preset: 'fit', ... } object configs in normalizeAutoLayoutOptions", async () => {
    const { normalizeAutoLayoutOptions } = await import("./utils");
    const resolved = normalizeAutoLayoutOptions({
      preset: "fit",
      keepWithPrevious: false,
    });
    expect(resolved?.enabled).toBe(true);
    expect(resolved?.autoRotate).toBe(true);
    expect(resolved?.autoScaleFont).toBe(true);
    expect(resolved?.keepWithPrevious).toBe(false);
  });
});
