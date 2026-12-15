# @m2d/code-to-image <img src="https://raw.githubusercontent.com/mayank1513/mayank1513/main/popper.png" style="height: 40px"/>

<p className="flex gap-2">
  <a href="https://github.com/md2docx/md2docx/actions/workflows/ci.yml" rel="noopener noreferrer">
    <img alt="CI" src="https://github.com/md2docx/md2docx/actions/workflows/ci.yml/badge.svg" />
  </a>
  <a href="https://codecov.io/gh/md2docx/md2docx/tree/main/packages/@m2d/code-to-image" rel="noopener noreferrer">
    <img alt="codecov" src="https://codecov.io/gh/md2docx/md2docx/graph/badge.svg?flag=@m2d/code-to-image" />
  </a> 
  <a href="https://npmjs.com/package/@m2d/code-to-image" rel="noopener noreferrer">
    <img alt="npm version" src="https://img.shields.io/npm/v/@m2d/code-to-image" />
  </a>
  <a href="https://npmjs.com/package/@m2d/code-to-image" rel="noopener noreferrer">
    <img alt="npm downloads" src="https://img.shields.io/npm/d18m/@m2d/code-to-image" />
  </a>
  <a href="https://npmjs.com/package/@m2d/code-to-image" rel="noopener noreferrer">
    <img alt="npm bundle size" src="https://img.shields.io/bundlephobia/minzip/@m2d/code-to-image" />
  </a>
  <img alt="license" src="https://img.shields.io/npm/l/@m2d/code-to-image" />
</p>

> @m2d/code-to-image: Generic code-block-to-image plugin for `@m2d/core` (Graphviz, D2, Vega-Lite, PlantUML, SMILES) with automatic fallthrough to syntax highlighters when `render` returns `null`.

Inspired by [`inokawa/remark-docx`](https://github.com/inokawa/remark-docx)'s `codeToImagePlugin` primitive.

---

## ✨ Why @m2d/code-to-image?

- **Any Diagram Language**: Render Graphviz, D2, Vega-Lite, PlantUML, or custom DSLs to PNG/SVG without a dedicated `@m2d/*` package.
- **Clean Fallthrough**: Return `null` or `undefined` to leave non-matching code blocks for `@m2d/code` or `@m2d/code-shiki`.
- **Concurrent & Cached**: Built-in concurrency limiting and optional `@m2d/cache` persistence.

---

## 📦 Installation

```bash
$ pnpm add @m2d/code-to-image
```

**_or_**

```bash
$ npm install @m2d/code-to-image
```

**_or_**

```bash
$ yarn add @m2d/code-to-image
```


## License

This library is licensed under the MIT open-source license.

<hr />

<p align="center">with 💖 by <a href="https://mayankchaudhari.com" target="_blank">Mayank Kumar Chaudhari</a></p>
