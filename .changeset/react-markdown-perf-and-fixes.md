---
"@m2d/react-markdown": patch
---

- Reuse a single `unified()` processor across chunks via `createProcessor()` and the optional `processor` prop on `Markdown`
- Fix premature `astRef.current` truncation by deferring cleanup to `<AstRefTruncator />` after child chunks render
- Return `index` after `parent.children.splice(index, 1)` in `unist-util-visit` to avoid skipping consecutive `raw` nodes
- Scope `src ||= null` normalization to `<img>` elements only
- Enable `supportArrays` in client `<Md>` and narrow `memo` comparison to skip `astRef` and `processor` reference churn
- Guard `console.warn` in `Omit` and `Unwrap` behind `process.env.NODE_ENV !== "production"`
- Widen `MdxProps.components` type from `FC<ComponentProps>` to `ComponentType<ComponentProps>`
