# @m2d/chartjs-node <img src="https://raw.githubusercontent.com/mayank1513/mayank1513/main/popper.png" style="height: 40px"/>

<p className="flex gap-2">
  <a href="https://github.com/md2docx/md2docx/actions/workflows/ci.yml" rel="noopener noreferrer">
    <img alt="CI" src="https://github.com/md2docx/md2docx/actions/workflows/ci.yml/badge.svg" />
  </a>
  <a href="https://codecov.io/gh/md2docx/md2docx/tree/main/packages/@m2d/chartjs-node" rel="noopener noreferrer">
    <img alt="codecov" src="https://codecov.io/gh/md2docx/md2docx/graph/badge.svg?flag=@m2d/chartjs-node" />
  </a>
  <a href="https://npmjs.com/package/@m2d/chartjs-node" rel="noopener noreferrer">
    <img alt="npm version" src="https://img.shields.io/npm/v/@m2d/chartjs-node" />
  </a>
  <a href="https://npmjs.com/package/@m2d/chartjs-node" rel="noopener noreferrer">
    <img alt="npm downloads" src="https://img.shields.io/npm/d18m/@m2d/chartjs-node" />
  </a>
  <img alt="license" src="https://img.shields.io/npm/l/@m2d/chartjs-node" />
</p>

> `@m2d/chartjs-node`: Server-side Node.js Chart.js plugin for `@m2d/core` powered by `@napi-rs/canvas` and `smol-toml`. Renders JSON and TOML Chart.js configs to high-DPI PNG images with zero DOM or Puppeteer overhead.

---

## ✨ Features

- ⚡ **Zero Browser / Puppeteer Overhead**: Renders Chart.js canvases natively in Node.js via `@napi-rs/canvas`.
- 📊 **JSON & TOML Config Support**: Supports `chartjs`, `chart`, `chart.js`, `chartjs-json`, and `chartjs-toml` code fences.
- 🔤 **Custom Font Registration (`fontPaths`)**: Register `.ttf`, `.otf`, or `.woff2` fonts once per process for deterministic headless typography.
- 🧭 **Adaptive Auto-Layout**: Inherits full density detection and landscape/A3 auto-layout from `@m2d/chartjs`.
- 💾 **Persistent Caching**: Backed by `@m2d/cache` to skip redundant chart renders.

> 💡 **Looking for browser / client-side Chart.js rendering?** Use [`@m2d/chartjs`](https://npmjs.com/package/@m2d/chartjs).

---

## 📦 Installation

```bash
pnpm add @m2d/chartjs-node @m2d/image-node @m2d/core docx
```

---

## 🚀 Quick Start

```typescript
import { toDocx } from "@m2d/core";
import { nodeChartjsPlugin } from "@m2d/chartjs-node";
import { nodeImagePlugin } from "@m2d/image-node";
import remarkParse from "remark-parse";
import { unified } from "unified";

const md = `
\`\`\`chartjs
{
  "type": "line",
  "data": {
    "labels": ["Jan", "Feb", "Mar"],
    "datasets": [{ "label": "Growth", "data": [10, 25, 42] }]
  }
}
\`\`\`
`;

const tree = unified().use(remarkParse).parse(md);
const buffer = await toDocx(
  tree,
  { plugins: [nodeChartjsPlugin(), nodeImagePlugin()] },
  {},
  "nodebuffer",
);
```

---

## ⚙️ Options (`IChartJsNodePluginOptions`)

Extends all options from [`IChartJsPluginOptions`](../chartjs/README.md) and adds:

| Option      | Type                                       | Default | Description                                                                               |
| :---------- | :----------------------------------------- | :------ | :---------------------------------------------------------------------------------------- |
| `fontPaths` | `Array<{ path: string; family?: string }>` | —       | Custom font files registered with `@napi-rs/canvas` for deterministic server-side labels. |
