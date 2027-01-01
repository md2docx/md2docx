---
"@m2d/react-markdown": minor
---

Add `flattenToUnifiedAst()` helper to convert deeply nested mixed JSX + Markdown trees into a single unified MDAST `Root` node for `mdast2docx`:

- Supports `Component.toAst(props)` and `Component.toMdString(props)` serialization hooks (with shared `unified()` processor reuse)
- Preserves intrinsic HTML wrappers as opening/closing `{ type: "html", value }` nodes for `@m2d/html` (configurable via `preserveIntrinsicWrappers`)
- Unwraps `React.Fragment` directly into its children
- Detects `clientOnly` components and `react.client.reference` boundaries, recording structured `FlattenDiagnostic` entries and supporting `onFallback`
- Delegates components without hooks to optional `renderHtml` (e.g. `renderToStaticMarkup`) as raw `{ type: "html", value }` nodes for `@m2d/html`
