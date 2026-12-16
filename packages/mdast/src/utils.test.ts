import { describe, expect, it } from "vitest";
import { parseCodeFenceMeta } from "./utils";

describe("parseCodeFenceMeta", () => {
  it("returns empty object for empty or whitespace meta", () => {
    expect(parseCodeFenceMeta()).toEqual({});
    expect(parseCodeFenceMeta(null)).toEqual({});
    expect(parseCodeFenceMeta("   ")).toEqual({});
  });

  it("parses JSON fence metadata across all supported keys", () => {
    const meta = JSON.stringify({
      width: 600,
      height: "3in",
      maxW: 800,
      maxH: "5in",
      align: "left",
      layout: "rotate",
      theme: "github-dark",
      fallbackMode: "warn",
      unbreakable: true,
    });
    expect(parseCodeFenceMeta(meta)).toEqual({
      width: 600,
      height: 288,
      maxWidth: 800,
      maxHeight: 480,
      align: "left",
      layout: "rotate",
      theme: "github-dark",
      fallbackMode: "warn",
      unbreakable: true,
    });
  });

  it("parses key=value, quoted values, and bare flags", () => {
    const meta =
      'width=400 h="200px" maxw=500 maxh=300 align=right layout=fit theme=forest fallback=silent unbreakable=false';
    expect(parseCodeFenceMeta(meta)).toEqual({
      width: 400,
      height: 200,
      maxWidth: 500,
      maxHeight: 300,
      align: "right",
      layout: "fit",
      theme: "forest",
      fallbackMode: "silent",
      unbreakable: false,
    });

    expect(parseCodeFenceMeta("unbreakable unknownToken")).toEqual({
      unbreakable: true,
    });
  });
});
