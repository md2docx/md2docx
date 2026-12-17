---
"@m2d/cli": patch
---

- Import `@m2d/chartjs-node`, `@m2d/html-node`, and `@m2d/image-node` directly in `@m2d/cli` and declare them in `dependencies` instead of importing `mdast2docx/plugins/node`, fixing `ERR_MODULE_NOT_FOUND` for optional `@m2d/mermaid-node` when running `npx @md2docx/cli`.
