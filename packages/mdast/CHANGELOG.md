# @m2d/mdast

## 2.2.1

### Patch Changes

- [`ab29027`](https://github.com/md2docx/md2docx/commit/ab29027632ef52a49fa9674f78775eacf4aeca6a) Thanks [@mayank1513](https://github.com/mayank1513)! - Update type definitions and runtime compatibility for `mermaid@13` and `docx@9.17`:
  
  - `@m2d/mdast`: Add `SvgRenderResult` on `SVG.value` so `mermaid@13` `RenderResult` and lightweight renderers (`@m2d/mermaid-node`, `@m2d/mermaid-pele`) remain compatible.
  - `@m2d/mermaid`: Preserve `htmlLabels: false` and `flowchart.htmlLabels: false` for Mermaid v10–v12 backward compatibility while compiling cleanly against Mermaid v13 types.
  - `@m2d/patch`: Return `PatchType.SECTIONS` from `compileDocumentPatch` when `docx` supports it and multiple or custom sections are present, preserving `createSectionBreakParagraph` fallback for older `docx` versions.

## 2.2.0

### Minor Changes

- [#41](https://github.com/md2docx/md2docx/pull/41) [`c701e6b`](https://github.com/md2docx/md2docx/commit/c701e6b3e2331759fe14b24fe1e0f777ed2817be) Thanks [@mayank1513](https://github.com/mayank1513)! - Audit and upgrade `@m2d/*` packages with ergonomics inspired by `inokawa/remark-docx`:
  
  - Add `@m2d/code-to-image` generic `codeToImagePlugin` with fallthrough on `null`/`undefined`.
  - Add `@m2d/mermaid-pele` isomorphic zero-DOM Mermaid plugin (33 diagram types) and default `@m2d/remark-docx` and `@m2d/remark-docx-node` to it.
  - Standardize default `outputType` to `"uint8array"` across `@m2d/core`, `mdast2docx`, `@m2d/remark-docx`, `@m2d/remark-docx-node`, `@m2d/patch`, and `@m2d/md2docx`.
  - Add `thematicBreak` modes (`"hr" | "pageBreak" | "sectionBreak"`), `<!-- pagebreak -->`, `rtl`/`direction`/`columns`, native `toc`, `github-slugger` bookmarks, and `onWarn` / `VFile` (`file.extname`, `file.dirname`, `file.messages`) integration.
  - Extend `@m2d/remark-section` with HTML comment directives (`<!-- section: ... -->`).
  - Add `visitAst` and `parseCodeFenceMeta` in `@m2d/mdast`, and align `maxWidth`, `maxHeight`, `fallbackMode`, `layout`, and fence metadata overrides across `@m2d/mermaid`, `@m2d/mermaid-pele`, and `@m2d/mermaid-node`.
  - Fix `autoRotate` section breaks (`NEXT_PAGE`), nested blockquote table rendering, nested HTML table bottom borders (`@m2d/table` + `@m2d/html` `px` border scaling), and per-node `fallbackMode` in `@m2d/image`.

## 2.1.1

### Patch Changes

- [`49a38d9`](https://github.com/md2docx/md2docx/commit/49a38d99fce161e5a6d1b5b2fc320a719aeeadaa) Thanks [@mayank1513](https://github.com/mayank1513)! - Allow configuring `mergeAdjacent` trailing caption character limit via `{ maxCaptionChars?: number }` and increase default limit from 160 to 280.

## 2.1.0

### Minor Changes

- [#36](https://github.com/md2docx/md2docx/pull/36) [`28ade42`](https://github.com/md2docx/md2docx/commit/28ade42c32d2e342c93406f76b9f58c842b52b7d) Thanks [@mayank1513](https://github.com/mayank1513)! - Add shared auto-layout grouping helpers (`groupAutoLayoutItems`) in `@m2d/mdast`, `autoLayout` presets (`"rotate" | "fit" | "full"`), `keepWithPrevious` heading/intro grouping, `mergeAdjacent` section merging, default `keepNext` on headings and nested list parents, nested 1-cell `Table` blockquotes with `blockquoteStyle` in `@m2d/core`, and `cantSplit` + `keepTogetherMaxLines` (`25`) for `@m2d/code`.

## 2.0.0

### Major Changes

- [`e1ceb83`](https://github.com/md2docx/md2docx/commit/e1ceb83f6afce43775820d31f28450cccaff00d4) Thanks [@mayank1513](https://github.com/mayank1513)! - **Breaking Change (v2):** Align ecosystem wrapper, CLI, plugin, and utility packages with `@m2d/core` v2 (`IPlugin` signatures without `docx` first argument) and `docx@^9.15.3`.

- [#30](https://github.com/md2docx/md2docx/pull/30) [`86a7798`](https://github.com/md2docx/md2docx/commit/86a779846e0adf909196d6f95ddcbb64b335c7f3) Thanks [@mayank1513](https://github.com/mayank1513)! - **Section-Native Multi-Section Compilation & Document-Level Plugins**
  - **`@m2d/mdast`**: Added `SectionNode` (`type: "section"`) and `SectionData`, and augmented `mdast` `RootContentMap` (disallowing nested `SectionNode`s).
  - **`@m2d/core`**:
    - **Breaking**: Removed `toSection`, the deprecated `{ ast, props }[]` array input, and `definitionsScope`. `toDocx` now accepts a single `Root` tree containing `SectionNode`s and delegates to `toSections(root, docxProps, sectionProps, footnotes)`, which returns `IPropertiesOptions` (`{ ...docProps, footnotes, sections }`) ready for `new Document(...)` (with `headerAst`/`footerAst: false` suppression).
    - **Breaking**: Moved `plugins` from `ISectionProps` to `IDocxProps` and renamed `defaultSectionProps` to `sectionProps`.
    - Added `mergeSections` (`toMultiSectionAst`) in `@m2d/core/utils` for migrating `{ ast, props }[]` arrays, and collision-free footnote offsetting across sequential `toSections` calls sharing a `footnotes` map.
  - **`@m2d/remark-section`**: Initial release of the `remarkSection` (`remarkLayout`) plugin supporting `~~~section` and `~~~layout` fences with simple YAML, JSON, custom `parser`, `onError` diagnostics, and normalized landscape dimensions for `docx`.
  - **`@m2d/patch`**: **Breaking**: Moved `plugins` from `sectionProps` to `docxProps`; added `<w:sectPr>` section-break support for `SectionNode`s inside `PatchType.DOCUMENT` and exported shared `patchMarkdownDocx`.
  - **`@m2d/remark-docx`, `@m2d/remark-docx-node`, `@m2d/md2docx`, `@m2d/cli`**: **Breaking**: Moved `plugins` from `sectionProps` to `docxProps`; wired `@m2d/remark-section` (`~~~section` / `~~~layout`) into `@m2d/md2docx` and `@m2d/cli`.

## 0.2.5

### Patch Changes

- [`c1d2a1f`](https://github.com/md2docx/md2docx/commit/c1d2a1fb4713a7f29b6fbf099daf1fe2e94cf9bd) Thanks [@mayank1513](https://github.com/mayank1513)! - Standardize package.json export conditions to nested `import.types` (`.d.mts`) and `require.types` (`.d.ts`) for NodeNext and Bundler module resolution.

- [`d4468e2`](https://github.com/md2docx/md2docx/commit/d4468e252b27042551924197d7a9286d94ad1e73) Thanks [@mayank1513](https://github.com/mayank1513)! - Clean up obsolete `M2dRoot` type alias and casting in `@m2d/core`, and remove unused `hast.ts` file in `@m2d/mdast`.

- [`ae692af`](https://github.com/md2docx/md2docx/commit/ae692afdbf6fff1efdd6f60e1a76b09209973336) Thanks [@mayank1513](https://github.com/mayank1513)! - Refactor `@m2d/mdast` to extend `@types/mdast` via TypeScript declaration augmentation rather than duplicating the AST definitions.

## 0.2.4

### Patch Changes

- 41d10f1: Expand data hold more html input props

## 0.2.3

### Patch Changes

- 416c463: Add Immutable utility type.

## 0.2.2

### Patch Changes

- 92f2294: Support RootContent inside TableCell.
- b27aaf9: fix: Add style and type to Data for Html elements

## 0.2.1

### Patch Changes

- ed32615: fix tag types

## 0.2.0

### Minor Changes

- 80a4303: Update types to support generating JSX from the processed mdast

## 0.1.9

### Patch Changes

- ad8a902: fix SVG value type to better handle rendering exeptions

## 0.1.8

### Patch Changes

- 8aecf73: Update svg node value type

## 0.1.7

### Patch Changes

- 1ca480f: Fix image-data type

## 0.1.6

### Patch Changes

- 330464a: Fix type utilities to handle function types

## 0.1.5

### Patch Changes

- f6a9215: Update image data to hold docx image options - for optimized flow

## 0.1.4

### Patch Changes

- 4a59733: Move types utils to mdast/utils

## 0.1.3

### Patch Changes

- 7ef1a0d: Update SVG type to support promises for mermaid generation

## 0.1.2

### Patch Changes

- 758f7c2: Fix: Add optional mermaid source to SVGData.

## 0.1.1

### Patch Changes

- ec31946: Require id attribute for svg

## 0.1.0

### Minor Changes

- bc93389: Add SVG type - this node should be processed by the image plugin. HTML and Mermaid Plugins can emit this node.
