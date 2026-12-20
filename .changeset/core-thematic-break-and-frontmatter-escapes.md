---
"@m2d/core": patch
"@m2d/frontmatter": patch
---

Modularize `@m2d/core` section compilation, add configurable `thematicBreak` options, and fix frontmatter escape decoding:

- `@m2d/core`:
  - Split `section.ts` into `block.ts`, `header-footer.ts`, `inline.ts`, `section.ts`, and `types.ts`.
  - Add `ThematicBreakConfig` (`"hr" | "pageBreak" | "sectionBreak"` plus paragraph/section overrides), `DEFAULT_HR_BORDER`, and `resolveThematicBreakConfig`.
  - Normalize `toSections` options with `DEFAULT_TO_DOCX_OPTIONS`, simplify `HeaderFooterStyleOptions`, remove `ExtendedRootContent`, and align heading `keepNext` and section inheritance.
- `@m2d/frontmatter`: Decode `\t`, `\n`, and `\r` escape sequences in double-quoted YAML/TOML scalar strings.
