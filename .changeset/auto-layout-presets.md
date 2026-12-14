---
"@m2d/mdast": minor
"@m2d/core": minor
"@m2d/table": patch
"@m2d/image": patch
"@m2d/code": patch
"@m2d/remark-docx": patch
"@m2d/remark-docx-node": patch
---

Add shared auto-layout grouping helpers (`groupAutoLayoutItems`) in `@m2d/mdast`, `autoLayout` presets (`"rotate" | "fit" | "full"`), `keepWithPrevious` heading/intro grouping, `mergeAdjacent` section merging, default `keepNext` on headings and nested list parents, nested 1-cell `Table` blockquotes with `blockquoteStyle` in `@m2d/core`, and `cantSplit` + `keepTogetherMaxLines` (`25`) for `@m2d/code`.
