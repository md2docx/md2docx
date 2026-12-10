---
"@m2d/core": minor
"@m2d/md2docx": minor
"@m2d/image": minor
"@m2d/html": patch
---

- `@m2d/core`: Run `plugin.preprocess` on `headerAst` and `footerAst`, expand `%page%` / `%pages%` to Word `PAGE` / `NUMPAGES` fields, convert `\t` to `<w:tab/>` with automatic right/center tab stops, and add configurable `headerStyle` / `footerStyle` (`spacing`, `borderColor`, `borderSize`, `textOffset`, or `false`).
- `@m2d/md2docx`: Update `sectionProps` type to `RemarkSectionProps` to support `headerMarkdown` and `footerMarkdown` strings.
- `@m2d/image`: Support Web Worker raster decoding via `createImageBitmap` / `OffscreenCanvas`, resolve root-relative URLs against `self.location.origin`, and auto-cap unhinted header/footer images to `0.3 in` height.
- `@m2d/html`: Remove redundant `emphasisMark` on `<mark>` highlight runs.
