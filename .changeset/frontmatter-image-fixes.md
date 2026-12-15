---
"@m2d/frontmatter": patch
"@m2d/image": patch
---

- Fix `@m2d/frontmatter` `extractFrontmatterNode` and `frontmatterPlugin` to locate and inject `coverPage` and `infoBox` nodes when frontmatter is nested inside a leading `section` node from `@m2d/remark-section`.
- Lower `@m2d/image` default `maxW` from `6.3` to `6.2` inches to avoid A4 portrait overflow and run `expandInLandscape` unconditionally for landscape sections.
