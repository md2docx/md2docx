---
"@m2d/chartjs": minor
"@m2d/chartjs-node": minor
"@m2d/code": minor
"@m2d/code-lowlight": minor
"@m2d/code-shiki": minor
"@m2d/code-to-image": minor
"@m2d/emoji": minor
"@m2d/frontmatter": minor
"@m2d/html": minor
"@m2d/html-node": minor
"@m2d/image": minor
"@m2d/image-node": minor
"@m2d/image-wasm": minor
"@m2d/list": minor
"@m2d/math": minor
"@m2d/mermaid": minor
"@m2d/mermaid-node": minor
"@m2d/mermaid-pele": minor
"@m2d/patch": minor
"@m2d/table": minor
"@m2d/tiptap": minor
mdast2docx: minor
"@m2d/remark-docx": minor
"@m2d/remark-docx-node": minor
"@m2d/md2docx": minor
"@m2d/cli": minor
---

Move `@m2d/core` from `dependencies` to `peerDependencies` (`^2.0.0`) to prevent redundant cascading releases and guarantee a single `@m2d/core` instance across consumers.
