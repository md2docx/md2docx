---
"@m2d/core": patch
---

Optimize header/footer compilation, fix section-width tab stops, and isolate header/footer RTL:

- Cache preprocessed `headerAst` / `footerAst` per `toSections` call while shallow-cloning AST nodes per section so each `Header` / `Footer` instance owns its own XML relationships and never mutates shared ASTs.
- Compute header/footer `\t` tab stops from `getSectionPrintableWidth(sectionProps)` instead of `TabStopPosition.MAX` so right/center alignment matches landscape, A3, Letter, and custom-margin sections.
- Add `rtl?: boolean` (`@default false`) to `HeaderFooterStyleOptions` so RTL body sections keep LTR headers/footers unless explicitly opted in.
