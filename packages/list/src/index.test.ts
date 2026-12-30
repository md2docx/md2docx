import {
  convertInchesToTwip,
  LevelFormat,
  LevelSuffix,
  TabStopType,
} from "docx";
import { describe, expect, it } from "vitest";
import { createLevels, listPlugin } from "./index";

describe("@m2d/list", () => {
  it("sets hanging indent, tab suffix, and matching tabStops with monotonic left offsets", () => {
    const levels = createLevels([
      LevelFormat.DECIMAL,
      LevelFormat.DECIMAL,
      LevelFormat.DECIMAL,
      LevelFormat.DECIMAL,
      LevelFormat.UPPER_LETTER,
    ]);

    let prevLeft = 0;
    for (const lvl of levels) {
      const indent = lvl.style?.paragraph?.indent;
      const tabStops = lvl.style?.paragraph?.tabStops;
      expect(lvl.suffix).toBe(LevelSuffix.TAB);
      expect(indent?.left).toBeGreaterThan(prevLeft);
      expect(indent?.hanging).toBeGreaterThan(0);
      expect(tabStops).toEqual([
        { type: TabStopType.LEFT, position: indent?.left },
      ]);
      prevLeft = indent?.left ?? 0;
    }

    expect(levels[0].style?.paragraph?.indent).toEqual({
      left: convertInchesToTwip(0.5),
      hanging: convertInchesToTwip(0.25),
    });
  });

  it("configures bullet levels with crisp 0.25in hanging indent and matching tabStops", () => {
    const plugin = listPlugin();
    const props: {
      numbering?: {
        config: Array<{
          reference: string;
          levels: Array<{
            format?: string;
            suffix?: string;
            style?: {
              paragraph?: {
                indent?: { left?: number; hanging?: number };
                tabStops?: Array<{ type?: string; position?: number }>;
              };
            };
          }>;
        }>;
      };
    } = {};

    plugin.preprocess?.({ type: "root", children: [] }, {}, props as never);

    const bulletConfig = props.numbering?.config.find((c) =>
      c.reference.startsWith("bullet-"),
    );
    expect(bulletConfig).toBeDefined();
    for (const [i, lvl] of (bulletConfig?.levels ?? []).entries()) {
      const expectedLeft = convertInchesToTwip(0.5 + i * 0.25);
      expect(lvl.format).toBe(LevelFormat.BULLET);
      expect(lvl.suffix).toBe(LevelSuffix.TAB);
      expect(lvl.style?.paragraph?.indent).toEqual({
        left: expectedLeft,
        hanging: convertInchesToTwip(0.25),
      });
      expect(lvl.style?.paragraph?.tabStops).toEqual([
        { type: TabStopType.LEFT, position: expectedLeft },
      ]);
    }
  });

  it("applies custom indent and indentStep to both ordered and bullet levels", () => {
    const plugin = listPlugin({ indent: 0.4, indentStep: 0.2 });
    const props: {
      numbering?: {
        config: Array<{
          reference: string;
          levels: Array<{
            style?: {
              paragraph?: {
                indent?: { left?: number; hanging?: number };
                tabStops?: Array<{ type?: string; position?: number }>;
              };
            };
          }>;
        }>;
      };
    } = {};

    plugin.preprocess?.({ type: "root", children: [] }, {}, props as never);

    const numConfig = props.numbering?.config.find((c) =>
      c.reference.startsWith("numbering-"),
    );
    const bulletConfig = props.numbering?.config.find((c) =>
      c.reference.startsWith("bullet-"),
    );

    expect(numConfig?.levels[0].style?.paragraph?.indent).toEqual({
      left: convertInchesToTwip(0.4),
      hanging: convertInchesToTwip(0.25),
    });
    expect(numConfig?.levels[0].style?.paragraph?.tabStops).toEqual([
      { type: TabStopType.LEFT, position: convertInchesToTwip(0.4) },
    ]);

    expect(bulletConfig?.levels[0].style?.paragraph?.indent).toEqual({
      left: convertInchesToTwip(0.4),
      hanging: convertInchesToTwip(0.25),
    });
    expect(bulletConfig?.levels[1].style?.paragraph?.indent).toEqual({
      left: 864,
      hanging: convertInchesToTwip(0.25),
    });
    expect(bulletConfig?.levels[1].style?.paragraph?.tabStops).toEqual([
      { type: TabStopType.LEFT, position: 864 },
    ]);
  });
});
