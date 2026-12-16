---
"@m2d/mermaid": patch
"@m2d/mermaid-node": patch
"@m2d/mermaid-pele": patch
---

Lazily import `mermaid` in `@m2d/mermaid` for Web Worker safety, include plugin theme/render options in `@m2d/mermaid-node` cache keys, inject `--pele-bg` background rect in `@m2d/mermaid-pele`, and propagate `effectiveTheme` on rendered SVG nodes.
