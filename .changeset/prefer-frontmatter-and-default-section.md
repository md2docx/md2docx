---
"@m2d/core": minor
"@m2d/remark-section": minor
"@m2d/remark-docx": minor
"@m2d/remark-docx-node": minor
"@m2d/cli": minor
---

Add `preferFrontmatter` option and default section support from frontmatter and `default` directives:

- `@m2d/core`: Add `preferFrontmatter?: boolean` to `ToDocxOptions` and merge `root.data.defaultSectionProps` into `sectionProps` in `toSections`.
- `@m2d/remark-section`: Extract leading YAML/TOML frontmatter section properties into `tree.data.defaultSectionProps` and add `default` keyword support (`~~~section default`, `<!-- section default: ... -->`, `default: true`) without emitting an empty leading section.
- `@m2d/remark-docx` & `@m2d/remark-docx-node`: Add `preferFrontmatter?: boolean` to plugin options so frontmatter metadata and headers/footers can override caller `docxProps` / `sectionProps`.
- `@m2d/cli`: Add `--prefer-frontmatter` CLI flag and `ToDocxFileOptions.preferFrontmatter`.
