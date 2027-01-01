# @m2d/editorial <img src="https://raw.githubusercontent.com/mayank1513/mayank1513/main/popper.png" style="height: 40px"/>

<p className="flex gap-2">
  <a href="https://github.com/md2docx/md2docx/actions/workflows/ci.yml" rel="noopener noreferrer">
    <img alt="CI" src="https://github.com/md2docx/md2docx/actions/workflows/ci.yml/badge.svg" />
  </a>
  <a href="https://codecov.io/gh/md2docx/md2docx/tree/main/packages/@m2d/editorial" rel="noopener noreferrer">
    <img alt="codecov" src="https://codecov.io/gh/md2docx/md2docx/graph/badge.svg?flag=@m2d/editorial" />
  </a> 
  <a href="https://npmjs.com/package/@m2d/editorial" rel="noopener noreferrer">
    <img alt="npm version" src="https://img.shields.io/npm/v/@m2d/editorial" />
  </a>
  <a href="https://npmjs.com/package/@m2d/editorial" rel="noopener noreferrer">
    <img alt="npm downloads" src="https://img.shields.io/npm/d18m/@m2d/editorial" />
  </a>
  <a href="https://npmjs.com/package/@m2d/editorial" rel="noopener noreferrer">
    <img alt="npm bundle size" src="https://img.shields.io/bundlephobia/minzip/@m2d/editorial" />
  </a>
  <img alt="license" src="https://img.shields.io/npm/l/@m2d/editorial" />
</p>

> @m2d/editorial: Opt-in editorial typography plugin for `@m2d/core` — adds `kicker` (eyebrow), `subtitle`, `byline` (config + frontmatter), `leadParagraph`, and figure/table `caption` styling without bloating core.

---

## ✨ Why @m2d/editorial?

- **Lean core, rich reports**: Keeps opinionated editorial styling out of `@m2d/core` while giving executive reports, whitepapers, and proposals publication-grade hierarchy.
- **5 cohesive constructs**:
  - **`kicker` / eyebrow**: Uppercase tracked label rendered above `# Title` (`keepNext: true`).
  - **`subtitle`**: Rendered below `# Title` using Word's native `Subtitle` style (`keepNext: true`).
  - **`byline` / meta line**: Compact `author · date · vX` strip (config-driven or derived from frontmatter).
  - **`leadParagraph`**: Larger, slightly muted intro paragraph immediately after `# Title`.
  - **`caption`**: Smaller, italic, centered caption immediately after an image, diagram, chart, or table (Word `Caption` style).
- **Frontmatter-aware**: Automatically falls back to `root.data.frontmatter` populated by `@m2d/frontmatter`, while explicit plugin options or `false` overrides always win.

---

## 📦 Installation

```bash
pnpm add @m2d/editorial @m2d/core docx
```

**_or_**

```bash
npm install @m2d/editorial @m2d/core docx
```

**_or_**

```bash
yarn add @m2d/editorial @m2d/core docx
```

---

## 🚀 Quick Start

```typescript
import { toDocx } from "@m2d/core";
import { editorialPlugin } from "@m2d/editorial";
import { frontmatterPlugin } from "@m2d/frontmatter";
import remarkFrontmatter from "remark-frontmatter";
import remarkParse from "remark-parse";
import { unified } from "unified";

const markdown = `---
kicker: Technical Report
subtitle: Quarterly Platform Overview
author: Jane Doe
date: 2026-12-30
version: "2.0"
---

# Architecture Brief

Opening lead paragraph highlighting key outcomes.

Regular body paragraph with standard styling.

![System Diagram](https://example.com/diagram.png)

Figure 1: End-to-end architecture topology.
`;

const tree = unified().use(remarkParse).use(remarkFrontmatter).parse(markdown);

const docx = await toDocx(tree, {
  plugins: [
    frontmatterPlugin(),
    editorialPlugin({
      // Optional overrides — falls back to frontmatter automatically
      leadParagraph: { size: 28, color: "#334155" },
      caption: true,
    }),
  ],
});
```

---

## ⚙️ Options (`EditorialPluginOptions`)

| Option           | Type                                   | Default                                      | Description                                                                                             |
| :--------------- | :------------------------------------- | :------------------------------------------- | :------------------------------------------------------------------------------------------------------ |
| `kicker`         | `string \| KickerOptions \| false`     | frontmatter `kicker` / `eyebrow`             | Label rendered above `# Title`.                                                                         |
| `subtitle`       | `string \| SubtitleOptions \| false`   | frontmatter `subtitle`                       | Subtitle rendered below `# Title` (`Subtitle` style).                                                   |
| `byline`         | `string \| BylineOptions \| false`     | frontmatter `byline` or `author · date · vX` | Metadata strip below `# Title` / `subtitle`.                                                            |
| `leadParagraph`  | `boolean \| LeadParagraphStyleOptions` | `true`                                       | Styles the first text paragraph after `# Title` (`13pt`, `#475569`).                                    |
| `caption`        | `boolean \| CaptionStyleOptions`       | `true`                                       | Styles text immediately after an image, diagram, chart, or table (`10pt`, italic, centered, `#64748B`). |
| `useFrontmatter` | `boolean`                              | `true`                                       | Whether to read defaults from `root.data.frontmatter`.                                                  |

---

## License

This library is licensed under the MIT open-source license.

<hr />

<p align="center">with 💖 by <a href="https://mayankchaudhari.com" target="_blank">Mayank Kumar Chaudhari</a></p>
