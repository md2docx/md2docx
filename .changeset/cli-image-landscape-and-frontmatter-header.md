---
"@m2d/image": patch
"@m2d/image-node": patch
"@m2d/remark-docx": patch
"@m2d/remark-docx-node": patch
"@m2d/cli": patch
---

Align image defaults/landscape expansion between browser and Node/CLI, and fix frontmatter header/footer resolution with `@m2d/remark-section`:

- `@m2d/image`: Export `DEFAULT_IMAGE_DIMENSIONS` (`maxW: 6.2`, `maxH: 9.7`, `dpi: 96`) and shared `expandInLandscape` helper from `@m2d/image/utils`.
- `@m2d/image-node`: Align default `maxW`/`maxH` to `6.2`/`9.7`, record `naturalTransformation`, and apply `expandInLandscape` so charts/images in landscape sections expand to full printable width in CLI/Node exports.
- `@m2d/remark-docx` & `@m2d/remark-docx-node`: Unwrap leading `SectionNode` when reading `yaml`/`toml` frontmatter `header` and `footer` fields after `@m2d/remark-section`.
- `@m2d/cli`: Enable `["yaml", "toml"]` in `remarkFrontmatter`.
