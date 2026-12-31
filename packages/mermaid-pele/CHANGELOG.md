# @m2d/mermaid-pele

## 0.2.0

### Minor Changes

- [`0bf2069`](https://github.com/md2docx/md2docx/commit/0bf20698cf92a9301e54722dc6a1dd8dd723ac9c) Thanks [@mayank1513](https://github.com/mayank1513)! - Move `@m2d/core` from `dependencies` to `peerDependencies` (`^2.0.0`) to prevent redundant cascading releases and guarantee a single `@m2d/core` instance across consumers.

### Patch Changes

- Updated dependencies [[`0bf2069`](https://github.com/md2docx/md2docx/commit/0bf20698cf92a9301e54722dc6a1dd8dd723ac9c)]:
  - @m2d/core@2.7.1

## 0.1.4

### Patch Changes

- Updated dependencies [[`9a46700`](https://github.com/md2docx/md2docx/commit/9a467001970d0e5653bdc9fb28c30875a2a7cdf4)]:
  - @m2d/core@2.7.0

## 0.1.3

### Patch Changes

- Updated dependencies [[`bd8941a`](https://github.com/md2docx/md2docx/commit/bd8941ae69f77eba84fd02245acfd7d18b4704de), [`b0dff54`](https://github.com/md2docx/md2docx/commit/b0dff54440d10681c26e6231282ff08d3e4a3593), [`4a6151c`](https://github.com/md2docx/md2docx/commit/4a6151ce8c8b6173fb03156431a715fc9bf1e346)]:
  - @m2d/core@2.6.0

## 0.1.2

### Patch Changes

- Updated dependencies [[`03ea1a1`](https://github.com/md2docx/md2docx/commit/03ea1a15ee1cded80430eefe0af0d5dd27c4cb02), [`aff9cd4`](https://github.com/md2docx/md2docx/commit/aff9cd4dd1cda8b1728798b76724cde47ef02b42), [`f04ec34`](https://github.com/md2docx/md2docx/commit/f04ec343460c197b9a0e32f50c984600ce4f9303), [`f04ec34`](https://github.com/md2docx/md2docx/commit/f04ec343460c197b9a0e32f50c984600ce4f9303)]:
  - @m2d/core@2.5.0

## 0.1.1

### Patch Changes

- Updated dependencies [[`ab29027`](https://github.com/md2docx/md2docx/commit/ab29027632ef52a49fa9674f78775eacf4aeca6a)]:
  - @m2d/mdast@2.2.1
  - @m2d/core@2.4.1

## 0.1.0

### Minor Changes

- [#41](https://github.com/md2docx/md2docx/pull/41) [`c701e6b`](https://github.com/md2docx/md2docx/commit/c701e6b3e2331759fe14b24fe1e0f777ed2817be) Thanks [@mayank1513](https://github.com/mayank1513)! - Audit and upgrade `@m2d/*` packages with ergonomics inspired by `inokawa/remark-docx`:
  
  - Add `@m2d/code-to-image` generic `codeToImagePlugin` with fallthrough on `null`/`undefined`.
  - Add `@m2d/mermaid-pele` isomorphic zero-DOM Mermaid plugin (33 diagram types) and default `@m2d/remark-docx` and `@m2d/remark-docx-node` to it.
  - Standardize default `outputType` to `"uint8array"` across `@m2d/core`, `mdast2docx`, `@m2d/remark-docx`, `@m2d/remark-docx-node`, `@m2d/patch`, and `@m2d/md2docx`.
  - Add `thematicBreak` modes (`"hr" | "pageBreak" | "sectionBreak"`), `<!-- pagebreak -->`, `rtl`/`direction`/`columns`, native `toc`, `github-slugger` bookmarks, and `onWarn` / `VFile` (`file.extname`, `file.dirname`, `file.messages`) integration.
  - Extend `@m2d/remark-section` with HTML comment directives (`<!-- section: ... -->`).
  - Add `visitAst` and `parseCodeFenceMeta` in `@m2d/mdast`, and align `maxWidth`, `maxHeight`, `fallbackMode`, `layout`, and fence metadata overrides across `@m2d/mermaid`, `@m2d/mermaid-pele`, and `@m2d/mermaid-node`.
  - Fix `autoRotate` section breaks (`NEXT_PAGE`), nested blockquote table rendering, nested HTML table bottom borders (`@m2d/table` + `@m2d/html` `px` border scaling), and per-node `fallbackMode` in `@m2d/image`.

### Patch Changes

- [#41](https://github.com/md2docx/md2docx/pull/41) [`b3d8a98`](https://github.com/md2docx/md2docx/commit/b3d8a98f661afbaa930ce860c7c9a64e713e1576) Thanks [@mayank1513](https://github.com/mayank1513)! - Lazily import `mermaid` in `@m2d/mermaid` for Web Worker safety, include plugin theme/render options in `@m2d/mermaid-node` cache keys, inject `--pele-bg` background rect in `@m2d/mermaid-pele`, and propagate `effectiveTheme` on rendered SVG nodes.
- Updated dependencies [[`90e8a9f`](https://github.com/md2docx/md2docx/commit/90e8a9f0cf9169d7563b21d47ebbbd0f1a7d263a), [`90e8a9f`](https://github.com/md2docx/md2docx/commit/90e8a9f0cf9169d7563b21d47ebbbd0f1a7d263a), [`942d60c`](https://github.com/md2docx/md2docx/commit/942d60c72dcc05aa7bfa8ac86b6fbc42a515f1d5), [`c701e6b`](https://github.com/md2docx/md2docx/commit/c701e6b3e2331759fe14b24fe1e0f777ed2817be)]:
  - @m2d/cache@2.0.1
  - @m2d/core@2.4.0
  - @m2d/mdast@2.2.0
