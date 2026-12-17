---
"@m2d/core": patch
"@m2d/image": patch
"@m2d/image-wasm": patch
"@m2d/remark-docx": patch
"@m2d/remark-docx-node": patch
---

Eliminate duplicated utilities across core, image, and remark-docx packages:

- `@m2d/image` & `@m2d/image-wasm`: Move `fitImageDimensions` (and `parseDimToken` / `parseImageSizeHints`) into `@m2d/image/utils`, reuse `isFetchableUrl` and `fitImageDimensions` in `@m2d/image-wasm/raster-utils`, and extract `rasterizeSvgText` inside `@m2d/image-wasm`.
- `@m2d/core`, `@m2d/remark-docx`, & `@m2d/remark-docx-node`: Extract `HeaderFooterMarkdownOptions`, `HeaderMarkdown`, `FooterMarkdown`, `RemarkSectionProps`, and `resolveRemarkSectionProps` into `@m2d/core/utils` and reuse them across both `@m2d/remark-docx` and `@m2d/remark-docx-node`.
