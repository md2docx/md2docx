---
"@m2d/core": minor
"mdast2docx": minor
"@m2d/mdast": minor
"@m2d/code-to-image": minor
"@m2d/mermaid": minor
"@m2d/mermaid-pele": minor
"@m2d/mermaid-node": minor
"@m2d/image": patch
"@m2d/table": patch
"@m2d/html": patch
"@m2d/remark-section": minor
"@m2d/remark-docx": minor
"@m2d/remark-docx-node": minor
"@m2d/patch": minor
"@m2d/md2docx": minor
"@m2d/cli": patch
---

Audit and upgrade `@m2d/*` packages with ergonomics inspired by `inokawa/remark-docx`:

- Add `@m2d/code-to-image` generic `codeToImagePlugin` with fallthrough on `null`/`undefined`.
- Add `@m2d/mermaid-pele` isomorphic zero-DOM Mermaid plugin (33 diagram types) and default `@m2d/remark-docx` and `@m2d/remark-docx-node` to it.
- Standardize default `outputType` to `"uint8array"` across `@m2d/core`, `mdast2docx`, `@m2d/remark-docx`, `@m2d/remark-docx-node`, `@m2d/patch`, and `@m2d/md2docx`.
- Add `thematicBreak` modes (`"hr" | "pageBreak" | "sectionBreak"`), `<!-- pagebreak -->`, `rtl`/`direction`/`columns`, native `toc`, `github-slugger` bookmarks, and `onWarn` / `VFile` (`file.extname`, `file.dirname`, `file.messages`) integration.
- Extend `@m2d/remark-section` with HTML comment directives (`<!-- section: ... -->`).
- Add `visitAst` and `parseCodeFenceMeta` in `@m2d/mdast`, and align `maxWidth`, `maxHeight`, `fallbackMode`, `layout`, and fence metadata overrides across `@m2d/mermaid`, `@m2d/mermaid-pele`, and `@m2d/mermaid-node`.
- Fix `autoRotate` section breaks (`NEXT_PAGE`), nested blockquote table rendering, nested HTML table bottom borders (`@m2d/table` + `@m2d/html` `px` border scaling), and per-node `fallbackMode` in `@m2d/image`.
