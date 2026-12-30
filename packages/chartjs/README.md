# @m2d/chartjs <img src="https://raw.githubusercontent.com/mayank1513/mayank1513/main/popper.png" style="height: 40px"/>

<p className="flex gap-2">
  <a href="https://github.com/md2docx/md2docx/actions/workflows/ci.yml" rel="noopener noreferrer">
    <img alt="CI" src="https://github.com/md2docx/md2docx/actions/workflows/ci.yml/badge.svg" />
  </a>
  <a href="https://codecov.io/gh/md2docx/md2docx/tree/main/packages/@m2d/chartjs" rel="noopener noreferrer">
    <img alt="codecov" src="https://codecov.io/gh/md2docx/md2docx/graph/badge.svg?flag=@m2d/chartjs" />
  </a>
  <a href="https://npmjs.com/package/@m2d/chartjs" rel="noopener noreferrer">
    <img alt="npm version" src="https://img.shields.io/npm/v/@m2d/chartjs" />
  </a>
  <a href="https://npmjs.com/package/@m2d/chartjs" rel="noopener noreferrer">
    <img alt="npm downloads" src="https://img.shields.io/npm/d18m/@m2d/chartjs" />
  </a>
  <img alt="license" src="https://img.shields.io/npm/l/@m2d/chartjs" />
</p>

> `@m2d/chartjs`: Browser Chart.js plugin for `@m2d/core`. Parses `chartjs`, `chart`, `chartjs-json`, and `chartjs-toml` code blocks into crisp high-DPI PNG images with adaptive auto-layout.

---

## ✨ Features

- 📊 **JSON & TOML Config Support**: Supports `chartjs`, `chart`, `chart.js`, `chartjs-json`, and `chartjs-toml` code fences.
- 📐 **Dimension Hints & High-DPI Scaling**: Configure `width`, `height`, and `scale` globally, per-chart, or via fence meta (`width=900 height=500`).
- 🔢 **Safe Tick Format Presets**: Supports declarative `"currency"`, `"percent"`, `"compact"`, and `"number"` tick callbacks without `eval`.
- 🧭 **Adaptive Auto-Layout**: Automatically expands and rotates dense (`>= 12` categories, `>= 28` unstacked grouped bars, or `>= 8` very long/crowded labels) and ultra-wide charts to landscape (or A3 under `layout: "full"`). Low-cardinality charts with long tilted labels, stacked bars, multi-series line charts, multi-line labels, and `pie`/`doughnut`/`polarArea`/`radar`/`scatter`/`bubble` charts stay in portrait.
- 💾 **IndexedDB & Memory Caching**: Avoids re-rendering unchanged charts using `@m2d/cache`.
- 🛡️ **Graceful Fallbacks**: Choose `"code"` (preserve monospace block), `"warn"` (emit warning paragraph), or `"silent"` (drop block) on invalid configs.

> 💡 **Looking for server-side (Node.js) Chart.js rendering?** Use [`@m2d/chartjs-node`](https://npmjs.com/package/@m2d/chartjs-node) powered by `@napi-rs/canvas` (zero DOM / browser dependencies).

---

## 📦 Installation

```bash
pnpm add @m2d/chartjs @m2d/image @m2d/core docx chart.js
```

---

## 🚀 Quick Start

```typescript
import { toDocx } from "@m2d/core";
import { chartjsPlugin } from "@m2d/chartjs";
import { imagePlugin } from "@m2d/image";
import remarkParse from "remark-parse";
import { unified } from "unified";

const md = `
\`\`\`chartjs-toml
type = "bar"

[data]
labels = ["Q1", "Q2", "Q3", "Q4"]

[[data.datasets]]
label = "Revenue ($K)"
data = [120, 185, 240, 310]
\`\`\`
`;

const tree = unified().use(remarkParse).parse(md);
const blob = await toDocx(tree, {
  plugins: [chartjsPlugin(), imagePlugin()],
});
```

---

## ⚙️ Options (`IChartJsPluginOptions`)

| Option            | Type                            | Default     | Description                                                                 |
| :---------------- | :------------------------------ | :---------- | :-------------------------------------------------------------------------- |
| `width`           | `number`                        | `800`       | Default logical width in px (clamped `[100, 2400]`).                        |
| `height`          | `number`                        | `450`       | Default logical height in px (clamped `[100, 2400]`).                       |
| `scale`           | `number`                        | `2`         | Device pixel scale factor (clamped `[1, 4]`).                               |
| `dpi`             | `number`                        | `96`        | DPI used to convert chart dimensions to twips for auto-layout.              |
| `align`           | `"center" \| "left" \| "right"` | `"center"`  | Horizontal alignment of the rendered chart paragraph.                       |
| `backgroundColor` | `string`                        | `"#ffffff"` | Canvas background fill (`"transparent"` omits fill).                        |
| `chartConfig`     | `Partial<ChartConfiguration>`   | —           | Default Chart.js config merged under each chart.                            |
| `autoRotate`      | `boolean`                       | `true`      | Auto-rotate dense or ultra-wide charts to landscape.                        |
| `layout`          | `AutoLayoutConfig<Code>`        | `"fit"`     | Adaptive layout preset (`"rotate" \| "fit" \| "full" \| false`) or options. |
| `fallbackMode`    | `"code" \| "warn" \| "silent"`  | `"code"`    | Behavior when chart parsing or rendering fails.                             |
| `concurrency`     | `number`                        | `4`         | Maximum concurrent chart renders.                                           |
