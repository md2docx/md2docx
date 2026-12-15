# @m2d/mermaid-pele <img src="https://raw.githubusercontent.com/mayank1513/mayank1513/main/popper.png" style="height: 40px"/>

<p className="flex gap-2">
  <a href="https://github.com/md2docx/md2docx/actions/workflows/ci.yml" rel="noopener noreferrer">
    <img alt="CI" src="https://github.com/md2docx/md2docx/actions/workflows/ci.yml/badge.svg" />
  </a>
  <a href="https://codecov.io/gh/md2docx/md2docx/tree/main/packages/@m2d/mermaid-pele" rel="noopener noreferrer">
    <img alt="codecov" src="https://codecov.io/gh/md2docx/md2docx/graph/badge.svg?flag=@m2d/mermaid-pele" />
  </a> 
  <a href="https://npmjs.com/package/@m2d/mermaid-pele" rel="noopener noreferrer">
    <img alt="npm version" src="https://img.shields.io/npm/v/@m2d/mermaid-pele" />
  </a>
  <a href="https://npmjs.com/package/@m2d/mermaid-pele" rel="noopener noreferrer">
    <img alt="npm downloads" src="https://img.shields.io/npm/d18m/@m2d/mermaid-pele" />
  </a>
  <a href="https://npmjs.com/package/@m2d/mermaid-pele" rel="noopener noreferrer">
    <img alt="npm bundle size" src="https://img.shields.io/bundlephobia/minzip/@m2d/mermaid-pele" />
  </a>
  <img alt="license" src="https://img.shields.io/npm/l/@m2d/mermaid-pele" />
</p>

> @m2d/mermaid-pele: Isomorphic zero-DOM Mermaid diagram plugin for `@m2d/core` powered by [`pele`](https://github.com/obsidianmd/pele) (33 Mermaid 12.1 diagram types across browsers, Web Workers, edge runtimes, and Node.js).

Zero-DOM `pele` integration and CSS custom property resolution inspired by [`inokawa/remark-docx`](https://github.com/inokawa/remark-docx), enhanced with `@m2d/core` auto-healing and `@m2d/cache` persistence.

---

## ✨ Why @m2d/mermaid-pele?

- **Zero DOM Required**: Runs natively in browsers, Web Workers (`OffscreenCanvas`), edge functions, and Node.js.
- **33 Diagram Types & ~2.5× Faster**: Covers Mermaid 12.1 diagrams with a ~54× smaller unpacked footprint than official `mermaid.js`.

---

## 📦 Installation

```bash
$ pnpm add @m2d/mermaid-pele
```

**_or_**

```bash
$ npm install @m2d/mermaid-pele
```

**_or_**

```bash
$ yarn add @m2d/mermaid-pele
```

## 🚀 Quick Start & Options

```typescript
import { mermaidPelePlugin } from "@m2d/mermaid-pele";

mermaidPelePlugin({
  theme: "ocean", // "default" | "light" | "dark" | "forest" | "neutral" | "ocean" | "dracula" | PeleThemeColors
  themeVariables: { "--pele-accent": "#0284c7" },
  renderOptions: { fontFamily: "Inter, sans-serif", fontSize: 15 },
  align: "center",
  maxWidth: 640,
  maxHeight: 480,
  fallbackMode: "code", // "code" | "warn" | "silent"
  layout: "fit",
  autoFix: true,
  concurrency: 4,
});
```

Per-block fence metadata overrides are supported on ```` ```mermaid ```` fences (`width=`, `height=`, `maxWidth=`, `maxHeight=`, `align=`, `layout=`, `theme=`, `fallbackMode=`, `unbreakable`, or JSON).

## License

This library is licensed under the MIT open-source license.

<hr />

<p align="center">with 💖 by <a href="https://mayankchaudhari.com" target="_blank">Mayank Kumar Chaudhari</a></p>
