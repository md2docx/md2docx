---
"@m2d/image": patch
"@m2d/image-wasm": patch
---

- `@m2d/image`: Log descriptive labels (`mermaid-svg`, `inline-svg`, or `unknown-source`) instead of `undefined` when resolving SVG/image nodes fails, and document browser canvas tainting (`SecurityError`) behavior.
- `@m2d/image-wasm`: Document `<foreignObject>`/font rendering gotchas and WASM rasterization performance considerations.
