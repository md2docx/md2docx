---
"@m2d/mdast": patch
"@m2d/mermaid": patch
"@m2d/patch": patch
---

Update type definitions and runtime compatibility for `mermaid@13` and `docx@9.17`:

- `@m2d/mdast`: Add `SvgRenderResult` on `SVG.value` so `mermaid@13` `RenderResult` and lightweight renderers (`@m2d/mermaid-node`, `@m2d/mermaid-pele`) remain compatible.
- `@m2d/mermaid`: Preserve `htmlLabels: false` and `flowchart.htmlLabels: false` for Mermaid v10–v12 backward compatibility while compiling cleanly against Mermaid v13 types.
- `@m2d/patch`: Return `PatchType.SECTIONS` from `compileDocumentPatch` when `docx` supports it and multiple or custom sections are present, preserving `createSectionBreakParagraph` fallback for older `docx` versions.
