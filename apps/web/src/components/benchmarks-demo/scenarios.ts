import { codePlugin } from "@m2d/code";
import { codeLowlightPlugin } from "@m2d/code-lowlight";
import { createCodeShikiPlugin } from "@m2d/code-shiki";
import { frontmatterPlugin } from "@m2d/frontmatter";
import { wasmImagePlugin } from "@m2d/image-wasm";
import { md2docx } from "@m2d/md2docx";
import { mermaidPlugin } from "@m2d/mermaid";
import { mermaidPelePlugin } from "@m2d/mermaid-pele";
import { remarkDocx } from "@m2d/remark-docx";
import { remarkSection } from "@m2d/remark-section";
import type { Root } from "mdast";
import { toDocx } from "mdast2docx";
import {
  chartjsPlugin,
  clearInMemoryCache,
  emojiPlugin,
  htmlPlugin,
  imagePlugin,
  listPlugin,
  mathPlugin,
  tablePlugin,
} from "mdast2docx/plugins";
import inokawaRemarkDocx, { browserToPng } from "remark-docx";
import { mermaidPlugin as inokawaMermaidPlugin } from "remark-docx/plugins/mermaid";
import { shikiPlugin as inokawaShikiPlugin } from "remark-docx/plugins/shiki";
import remarkFrontmatter from "remark-frontmatter";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { clearCacheStore } from "../docx-demo/cache-pill";
import { generateDocxBlob } from "../docx-demo/generator";

export type BenchmarkSuiteId =
  | "targets"
  | "code"
  | "graphics"
  | "layout-edge"
  | "cache-worker"
  | "remark-docx-compare";

let cachedSampleMdPromise: Promise<string> | null = null;

/**
 * Fetches `sample.md` once from `/api/sample` and replaces external image URLs
 * with deterministic inline SVG data URIs so benchmark timing excludes network/CDN/404 jitter.
 */
const loadSampleMarkdown = (): Promise<string> => {
  if (!cachedSampleMdPromise) {
    cachedSampleMdPromise = fetch("/api/sample")
      .then((res) => res.json())
      .then((data: { markdown?: string }) => {
        if (!data?.markdown) {
          throw new Error("Failed to load sample.md from /api/sample");
        }
        return data.markdown
          .replace(
            "https://upload.wikimedia.org/wikipedia/commons/4/48/Markdown-mark.svg",
            buildSvgDataUri(101, 208, 128),
          )
          .replace(
            "https://github.githubassets.com/images/modules/logos_page/GitHub-Mark.png",
            buildSvgDataUri(102, 128, 128),
          )
          .replace(
            "https://example.com/non-existent-broken-image-404.png",
            buildSvgDataUri(103, 160, 96),
          );
      });
  }
  return cachedSampleMdPromise;
};

/** Compiles Markdown using `inokawa/remark-docx` and normalizes its output to a DOCX `Blob`. */
const runInokawaRemarkDocx = async (
  markdown: string,
  withPlugins = false,
): Promise<Blob> => {
  const res = await unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkMath)
    .use(remarkFrontmatter)
    .use(
      inokawaRemarkDocx,
      withPlugins
        ? {
            toc: true,
            pageNumbers: true,
            image: { toPng: browserToPng },
            plugins: [
              inokawaMermaidPlugin(),
              inokawaShikiPlugin({ theme: "github-dark" }),
            ],
          }
        : undefined,
    )
    .process(markdown);
  const output =
    res.result ?? (res.data as { docx?: Uint8Array | Blob } | undefined)?.docx;
  if (output instanceof Blob) {
    return output;
  }
  if (output instanceof Uint8Array || ArrayBuffer.isView(output)) {
    const copy = new Uint8Array(
      output.buffer,
      output.byteOffset,
      output.byteLength,
    );
    return new Blob([new Uint8Array(copy)], {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
  }
  throw new Error("remark-docx produced empty output");
};

/** Compiles Markdown using `@m2d/remark-docx` in the browser and returns a DOCX `Blob`. */
const runM2dRemarkDocx = async (markdown: string): Promise<Blob> => {
  const res = await unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkMath)
    .use(remarkFrontmatter)
    .use(remarkSection)
    .use(remarkDocx, "blob", { title: "Benchmark" })
    .process(markdown);
  return (await res.result) as Blob;
};

const SMALL_PROSE_MD = Array.from(
  { length: 5 },
  (_, index) =>
    `## Section ${index + 1}\n\nParagraph with **bold**, *italic*, and \`inline code\` for baseline throughput.\n`,
).join("\n");

const LARGE_PROSE_TABLES_MD = Array.from(
  { length: 40 },
  (_, index) =>
    `## Enterprise Section ${index + 1}\n\nDetailed architecture notes with **multi-format** formatting and structured data.\n\n${
      index % 2 === 0
        ? "| Service | Latency | Region | Status |\n| :--- | :---: | :---: | ---: |\n| API Gateway | 12ms | us-east-1 | Healthy |\n| Worker Pool | 45ms | eu-west-1 | Active |\n"
        : "- Item A: AST parsing\n- Item B: Plugin pipeline\n- Item C: ZIP serialization\n"
    }`,
).join("\n");

const MATH_CODE_HEAVY_MD = Array.from(
  { length: 20 },
  (_, index) =>
    `### Formula & Snippet ${index + 1}\n\n$$\n\\int_0^\\infty e^{-x^2} dx = \\frac{\\sqrt{\\pi}}{2} + ${index}\n$$\n\n\`\`\`typescript\nexport const compute_${index} = (value: number) => value * ${index + 2};\n\`\`\`\n`,
).join("\n");

export interface BenchmarkCaseResult {
  id: string;
  suiteId: BenchmarkSuiteId;
  name: string;
  pkg: string;
  description: string;
  status: "idle" | "running" | "passed" | "error";
  wallTimeMs?: number;
  blockingTimeMs?: number | null;
  longTaskCount?: number | null;
  outputSizeKb?: number;
  heapDeltaMb?: number | null;
  blob?: Blob;
  note?: string;
  error?: string;
}

export interface BenchmarkCaseDef {
  id: string;
  suiteId: BenchmarkSuiteId;
  name: string;
  pkg: string;
  description: string;
  fidelityNote: string;
  docsUrl: string;
  /** Cold-init / cache-state cases must run once rather than looping for median. */
  singleShot?: boolean;
  prepare?: () => Promise<void>;
  run: () => Promise<{ blob: Blob; note?: string }>;
}

export interface BenchmarkSuiteDef {
  id: BenchmarkSuiteId;
  title: string;
  subtitle: string;
  badge: string;
  cases: BenchmarkCaseDef[];
}

export interface DecisionRow {
  category: string;
  packageName: string;
  fidelity: string;
  bestFor: string;
  tradeoff: string;
  runtime: string;
  docsUrl: string;
}

const STANDARD_MIXED_MD = `---
title: "Benchmark Technical Specification"
author: "md2docx Benchmark Suite"
---

# Architecture Overview

This document exercises **@m2d/core**, GFM tables, nested lists, inline math ($E = mc^2$), and code blocks.

## Pipeline Stages

1. Parse Markdown into MDAST via \`unified\` + \`remark-parse\`
2. Transform AST nodes through composable plugins
   - Frontmatter metadata extraction
   - LaTeX math to native Word OMML
   - GFM tables with column alignment
3. Serialize OpenXML sections to a \`.docx\` archive

## Component Matrix

| Package | Responsibility | Target | Status |
| :--- | :--- | :---: | ---: |
| \`@m2d/core\` | AST to OpenXML compiler | Universal | Stable |
| \`@m2d/table\` | Auto-fit tables & headers | Universal | Stable |
| \`@m2d/math\` | LaTeX to Word MathRun | Universal | Stable |
| \`@m2d/code\` | Zero-dep syntax highlight | Universal | Stable |

\`\`\`typescript
export async function compileReport(markdown: string): Promise<Blob> {
  const { md2docx } = await import("@m2d/md2docx");
  return (await md2docx(markdown, { title: "Report" }, undefined, "blob")) as Blob;
}
\`\`\`
`;

const CACHE_BENCH_MD = `${STANDARD_MIXED_MD}

## Diagram Cache Workload

\`\`\`mermaid
flowchart LR
  A[Markdown] --> B[MDAST]
  B --> C[Mermaid Pele SVG]
  C --> D[Raster PNG Cache]
  D --> E[DOCX Archive]
\`\`\`

\`\`\`mermaid
sequenceDiagram
  participant U as User
  participant C as Cache
  participant W as Worker
  U->>C: Check RAM / IDB
  C-->>U: Hit or Render
  U->>W: Pack OpenXML
\`\`\`
`;

const CODE_HEAVY_MD = `# Multi-Language Syntax Highlighting Benchmark

\`\`\`typescript
interface PipelineConfig<TContext = Record<string, unknown>> {
  readonly id: string;
  plugins: Array<(ctx: TContext) => Promise<void> | void>;
  retries?: number;
}

export async function runPipeline<T>(config: PipelineConfig<T>, ctx: T): Promise<number> {
  const start = performance.now();
  for (const step of config.plugins) {
    await step(ctx);
  }
  return Math.round(performance.now() - start);
}
\`\`\`

\`\`\`python
from dataclasses import dataclass
from typing import List

@dataclass
class MetricSample:
    name: str
    duration_ms: float
    blocked_ms: float = 0.0

def summarize(samples: List[MetricSample]) -> dict[str, float]:
    total = sum(s.duration_ms for s in samples)
    return {"count": len(samples), "total_ms": round(total, 2)}
\`\`\`

\`\`\`sql
SELECT
  engine_name,
  COUNT(*) AS runs,
  ROUND(AVG(wall_time_ms), 2) AS avg_wall_ms,
  MAX(blocking_time_ms) AS max_block_ms
FROM benchmark_runs
WHERE created_at >= NOW() - INTERVAL '7 days'
GROUP BY engine_name
ORDER BY avg_wall_ms ASC;
\`\`\`

\`\`\`json
{
  "name": "@m2d/benchmarks",
  "engines": ["code", "code-lowlight", "code-shiki"],
  "rasterizers": ["canvas-main", "offscreen-worker", "resvg-wasm"]
}
\`\`\`
`;

const buildSvgDataUri = (seed: number, width = 720, height = 260): string => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <rect width="100%" height="100%" rx="12" fill="#0f172a"/>
    <rect x="20" y="20" width="${width - 40}" height="${height - 40}" rx="8" fill="#1e293b" stroke="#38bdf8" stroke-width="2"/>
    <circle cx="90" cy="${Math.round(height / 2)}" r="34" fill="#0ea5e9"/>
    <rect x="160" y="${Math.round(height / 2) - 24}" width="220" height="48" rx="8" fill="#6366f1"/>
    <rect x="420" y="${Math.round(height / 2) - 24}" width="220" height="48" rx="8" fill="#10b981"/>
    <text x="90" y="${Math.round(height / 2) + 5}" fill="#ffffff" font-family="sans-serif" font-size="16" text-anchor="middle">#${seed}</text>
    <text x="270" y="${Math.round(height / 2) + 5}" fill="#ffffff" font-family="sans-serif" font-size="15" text-anchor="middle">Stage A-${seed}</text>
    <text x="530" y="${Math.round(height / 2) + 5}" fill="#ffffff" font-family="sans-serif" font-size="15" text-anchor="middle">Output B-${seed}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
};

const buildGraphicsStressMd = (runNonce: number, diagramCount = 12): string => {
  const sections: string[] = [
    `# Browser Graphics Stress Test (${diagramCount} Unique SVGs + Mermaid)\n`,
    `Run nonce: \`${runNonce}\` (unique URIs bypass IndexedDB cache to measure true rasterization cost).\n`,
    `\`\`\`mermaid\ngraph LR\n  A["Run ${runNonce}"] --> B["SVG Rasterizer"]\n  B --> C["DOCX Media"]\n\`\`\``,
  ];
  for (let i = 1; i <= diagramCount; i++) {
    sections.push(
      `### Diagram ${i}\n\n![Architecture Diagram ${i}](${buildSvgDataUri(runNonce * 100 + i)})`,
    );
  }
  return sections.join("\n\n");
};

/** Builds a unique multi-diagram Mermaid benchmark document for uncached runs. */
const buildMermaidBenchMd = (
  runNonce: number,
): string => `# Mermaid Backend Benchmark (Run ${runNonce})

\`\`\`mermaid
flowchart TD
  Start${runNonce}[Start ${runNonce}] --> Check{Valid?}
  Check -->|Yes| Render[Render SVG]
  Check -->|No| Heal[Auto-Heal]
  Heal --> Render
\`\`\`

\`\`\`mermaid
sequenceDiagram
  Client->>Engine: Compile Run ${runNonce}
  Engine-->>Client: DOCX Uint8Array
\`\`\`

\`\`\`mermaid
stateDiagram-v2
  [*] --> Idle
  Idle --> Rendering
  Rendering --> Done
  Done --> [*]
\`\`\`

\`\`\`mermaid
pie title Run ${runNonce} Breakdown
  "Parse" : 25
  "Render" : 50
  "Pack" : 25
\`\`\`
`;

/** Parses Markdown with GFM, math, frontmatter, and section plugins into an MDAST `Root`. */
const parseAst = (markdown: string): Root => {
  const processor = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkMath)
    .use(remarkFrontmatter)
    .use(remarkSection);
  return processor.runSync(processor.parse(markdown)) as Root;
};

let coreWarmedUp = false;
let workerWarmedUp = false;
let mermaidWarmedUp = false;

/**
 * Warms up core Unified + docx/JSZip JIT paths once per session so the first
 * benchmark case in Suite 1 does not absorb a one-time cold-start penalty.
 */
const ensureCoreWarmup = async (): Promise<void> => {
  if (coreWarmedUp) return;
  coreWarmedUp = true;
  await toDocx(parseAst("# Warmup\n\n- a\n\n`b`\n\n$x$"), {
    plugins: [
      frontmatterPlugin(),
      codePlugin(),
      tablePlugin(),
      listPlugin(),
      mathPlugin(),
      htmlPlugin(),
      emojiPlugin(),
    ] as NonNullable<Parameters<typeof toDocx>[1]>["plugins"],
    outputType: "blob",
  });
};

/**
 * Warms up the OffscreenCanvas Web Worker once per session so Mermaid engine
 * comparisons do not include one-time Worker thread startup overhead.
 */
const ensureWorkerWarmup = async (): Promise<void> => {
  if (workerWarmedUp) return;
  workerWarmedUp = true;
  await toDocx(parseAst(`![w](${buildSvgDataUri(1, 32, 32)})`), {
    plugins: [
      imagePlugin({
        useWorker: true,
        cache: {},
        cacheConfig: { cacheMode: "memory" },
      }),
    ],
    outputType: "blob",
  });
};

/**
 * Pre-loads the dynamic `mermaid` bundle and its diagram-type chunks once per session
 * so graphics & Mermaid benchmarks measure rendering time rather than CDN chunk fetches.
 */
const ensureMermaidWarmup = async (): Promise<void> => {
  if (mermaidWarmedUp) return;
  mermaidWarmedUp = true;
  await toDocx(parseAst(buildMermaidBenchMd(0)), {
    plugins: [
      mermaidPlugin({
        cache: {},
        cacheConfig: { cacheMode: "memory" },
      }),
      imagePlugin({
        useWorker: true,
        cache: {},
        cacheConfig: { cacheMode: "memory" },
      }),
    ],
    outputType: "blob",
  });
};

/** Compiles the 4-diagram Mermaid benchmark using either official `mermaid` or `pele`. */
const runMermaidBench = async (backend: "mermaid" | "pele"): Promise<Blob> => {
  const runNonce = Math.floor(Math.random() * 1e9);
  const md = buildMermaidBenchMd(runNonce);
  const mermaidBenchPlugin =
    backend === "pele"
      ? mermaidPelePlugin({
          cache: {},
          cacheConfig: { cacheMode: "memory" },
        })
      : mermaidPlugin({
          cache: {},
          cacheConfig: { cacheMode: "memory" },
        });
  return (await toDocx(parseAst(md), {
    plugins: [
      mermaidBenchPlugin,
      imagePlugin({
        useWorker: true,
        cache: {},
        cacheConfig: { cacheMode: "memory" },
      }),
    ],
    outputType: "blob",
  })) as Blob;
};

const runGraphicsStress = async (
  imageCount: number,
  plugins: unknown[],
): Promise<Blob> => {
  const md = buildGraphicsStressMd(Math.floor(Math.random() * 1e6), imageCount);
  return (await toDocx(parseAst(md), {
    plugins: plugins as NonNullable<Parameters<typeof toDocx>[1]>["plugins"],
    outputType: "blob",
  })) as Blob;
};

const WIDE_TABLE_MD = `# AutoLayout Wide Table (14 Columns)

| ID | Service | Region | Q1 Rev | Q2 Rev | Q3 Rev | Q4 Rev | Growth | P95 ms | P99 ms | Error % | Uptime | Owner | Tier |
| :-: | :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :--- | :-: |
| 01 | auth-edge | us-east-1 | $142k | $168k | $195k | $224k | +57.7% | 12 | 24 | 0.01% | 99.99% | Platform | T1 |
| 02 | docx-core | eu-west-1 | $98k | $112k | $134k | $161k | +64.2% | 18 | 39 | 0.02% | 99.98% | Compiler | T1 |
| 03 | svg-wasm | ap-south-1 | $64k | $79k | $92k | $118k | +84.3% | 22 | 48 | 0.03% | 99.97% | Graphics | T2 |
| 04 | cache-idb | us-west-2 | $41k | $48k | $53k | $69k | +68.2% | 4 | 9 | 0.00% | 99.99% | Storage | T1 |
`;

const MULTI_SECTION_MD = `---
title: "Multi-Section Layout Benchmark"
---

# Portrait Executive Summary

Standard portrait section for narrative text and KPIs.

~~~section {"orientation": "landscape"}

# Landscape Telemetry Matrix

Wide 10-column operational matrix inside an explicit landscape section break.

| Metric | Target | Current | Delta | P50 | P90 | P95 | P99 | Budget | Status |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: |
| AST Parse | 15ms | 8ms | -46% | 6ms | 10ms | 12ms | 14ms | 20ms | Pass |
| Zip Pack | 30ms | 19ms | -36% | 15ms | 22ms | 25ms | 28ms | 40ms | Pass |

~~~

# Closing Appendix (Portrait Restored)

Back to portrait orientation after the section block closes.
`;

const OVERSIZED_SVG_MD = `# Oversized 6000x4800 SVG Clamping Test

Validates that \`OffscreenCanvas\` / \`Canvas\` rasterization clamps dimensions to \`<= 4096px\` without crashing the GPU texture allocator.

![Oversized 6000x4800 Diagram](${buildSvgDataUri(999, 6000, 4800)})
`;

let sharedShikiPluginPromise: ReturnType<typeof createCodeShikiPlugin> | null =
  null;

export interface BenchmarkRunOptions {
  graphicsImageCount?: number;
}

export const GRAPHICS_IMAGE_COUNTS = [5, 12, 25, 50] as const;

export const getBenchmarkSuites = (
  options?: BenchmarkRunOptions,
): BenchmarkSuiteDef[] => {
  const imageCount = options?.graphicsImageCount ?? 12;
  /** Shared warmup + sample.md preload for Suite 1 target comparisons. */
  const prepareFullSampleTarget = async () => {
    await ensureCoreWarmup();
    await loadSampleMarkdown();
  };

  /** Builds fresh memory-cached plugin options so Suite 1 runs stay uncached. */
  const createMemoryCachePluginProps = () => ({
    mermaid: { cache: {}, cacheConfig: { cacheMode: "memory" as const } },
    chartjs: { cache: {}, cacheConfig: { cacheMode: "memory" as const } },
    image: { cache: {}, cacheConfig: { cacheMode: "memory" as const } },
  });

  const targetsSuite: BenchmarkSuiteDef = {
    id: "targets",
    title: "1. Core Compilation Targets",
    subtitle:
      "Compares @m2d/md2docx, mdast2docx, @m2d/remark-docx, and inokawa/remark-docx on the full sample.md showcase.",
    badge: "Architecture",
    cases: [
      {
        id: "target-md2docx",
        suiteId: "targets",
        name: "@m2d/md2docx (All-in-One)",
        pkg: "@m2d/md2docx",
        description:
          "Single-call Markdown-to-DOCX pipeline with default plugin suite on full sample.md (warm JIT, unique nonce).",
        fidelityNote:
          "Full GFM, math, tables, lists, frontmatter, charts & diagrams out of the box.",
        docsUrl: "/docs/md2docx/v0/overview",
        prepare: prepareFullSampleTarget,
        run: async () => {
          const nonce = Math.floor(Math.random() * 1e9);
          const sampleMd = `${await loadSampleMarkdown()}\n\nRun: ${nonce}`;
          return {
            blob: (await md2docx(
              sampleMd,
              { title: "Benchmark" },
              undefined,
              "blob",
              createMemoryCachePluginProps(),
            )) as Blob,
          };
        },
      },
      {
        id: "target-md2docx-toc",
        suiteId: "targets",
        name: "@m2d/md2docx (With TOC)",
        pkg: "@m2d/md2docx + TOC",
        description:
          "Compiles full sample.md with native Word TableOfContents (<!-- toc -->) enabled.",
        fidelityNote:
          "Emits native Word TableOfContents field with page numbers and hyperlinks.",
        docsUrl: "/docs/md2docx/v0/overview",
        prepare: prepareFullSampleTarget,
        run: async () => {
          const nonce = Math.floor(Math.random() * 1e9);
          const raw = await loadSampleMarkdown();
          const withToc = /<!--\s*toc/i.test(raw)
            ? raw
            : `<!-- toc: {"title": "Table of Contents", "depth": 3} -->\n\n${raw}`;
          return {
            blob: (await md2docx(
              `${withToc}\n\nRun: ${nonce}`,
              { title: "Benchmark" },
              undefined,
              "blob",
              createMemoryCachePluginProps(),
            )) as Blob,
          };
        },
      },
      {
        id: "target-mdast2docx",
        suiteId: "targets",
        name: "mdast2docx (Core AST)",
        pkg: "mdast2docx",
        description:
          "Direct MDAST compilation with explicit plugins on full sample.md (zero extra wrapper overhead).",
        fidelityNote:
          "Identical OpenXML output; you control exact plugin order & tree-shaking.",
        docsUrl: "/docs/mdast2docx/v1/overview",
        prepare: prepareFullSampleTarget,
        run: async () => {
          const nonce = Math.floor(Math.random() * 1e9);
          const sampleMd = `${await loadSampleMarkdown()}\n\nRun: ${nonce}`;
          const cacheProps = createMemoryCachePluginProps();
          return {
            blob: (await toDocx(parseAst(sampleMd), {
              docxProps: { title: "Benchmark" },
              plugins: [
                frontmatterPlugin(),
                codePlugin(),
                tablePlugin(),
                listPlugin(),
                mathPlugin(),
                htmlPlugin(),
                emojiPlugin(),
                mermaidPelePlugin(cacheProps.mermaid),
                chartjsPlugin(cacheProps.chartjs),
                imagePlugin(cacheProps.image),
              ] as NonNullable<Parameters<typeof toDocx>[1]>["plugins"],
              outputType: "blob",
            })) as Blob,
          };
        },
      },
      {
        id: "target-remark-docx",
        suiteId: "targets",
        name: "@m2d/remark-docx (Unified)",
        pkg: "@m2d/remark-docx",
        description:
          "Compiler attached to a unified().use(...) remark transformation chain on full sample.md.",
        fidelityNote:
          "Seamless Unified/Remark ecosystem compatibility with full AST fidelity.",
        docsUrl: "/docs/remark-docx/v1/overview",
        prepare: prepareFullSampleTarget,
        run: async () => {
          const nonce = Math.floor(Math.random() * 1e9);
          const sampleMd = `${await loadSampleMarkdown()}\n\nRun: ${nonce}`;
          const res = await unified()
            .use(remarkParse)
            .use(remarkGfm)
            .use(remarkMath)
            .use(remarkFrontmatter)
            .use(remarkSection)
            .use(
              remarkDocx,
              "blob",
              { title: "Benchmark" },
              undefined,
              createMemoryCachePluginProps(),
            )
            .process(sampleMd);
          return { blob: (await res.result) as Blob };
        },
      },
      {
        id: "target-inokawa-remark-docx",
        suiteId: "targets",
        name: "remark-docx (inokawa/remark-docx)",
        pkg: "remark-docx",
        description:
          "Single-package Unified remark-to-DOCX compiler with plugins on full sample.md (baseline ecosystem comparison).",
        fidelityNote:
          "Full inokawa/remark-docx plugin set (toc, pageNumbers, mermaid, shiki); Chart.js & CSS HTML tables unsupported.",
        docsUrl: "https://github.com/inokawa/remark-docx",
        prepare: prepareFullSampleTarget,
        run: async () => {
          const nonce = Math.floor(Math.random() * 1e9);
          const sampleMd = `${await loadSampleMarkdown()}\n\nRun: ${nonce}`;
          return {
            blob: await runInokawaRemarkDocx(sampleMd, true),
          };
        },
      },
    ],
  };

  const codeSuite: BenchmarkSuiteDef = {
    id: "code",
    title: "4. Syntax Highlighting Engines",
    subtitle:
      "Measures AST tokenization & Word Run generation across TypeScript, Python, SQL, and JSON fences.",
    badge: "Code Highlighting",
    cases: [
      {
        id: "code-builtin",
        suiteId: "code",
        name: "Built-in Regex (@m2d/code)",
        pkg: "@m2d/code",
        description:
          "Zero-dependency, instant-startup tokenizer for lightweight bundles.",
        fidelityNote:
          "Basic regex token fidelity (keywords, strings, comments); ideal for common snippets.",
        docsUrl: "/docs/code/v0/overview",
        run: async () => ({
          blob: (await toDocx(parseAst(CODE_HEAVY_MD), {
            plugins: [codePlugin()],
            outputType: "blob",
          })) as Blob,
        }),
      },
      {
        id: "code-lowlight",
        suiteId: "code",
        name: "Highlight.js (@m2d/code-lowlight)",
        pkg: "@m2d/code-lowlight",
        description:
          "AST-based grammar highlighting with broad language coverage.",
        fidelityNote:
          "High accuracy across 190+ languages via highlight.js AST without WASM.",
        docsUrl: "/docs/code-lowlight/v0/overview",
        run: async () => ({
          blob: (await toDocx(parseAst(CODE_HEAVY_MD), {
            plugins: [codeLowlightPlugin()],
            outputType: "blob",
          })) as Blob,
        }),
      },
      {
        id: "code-shiki-cold",
        suiteId: "code",
        name: "Shiki TextMate (Cold Init)",
        pkg: "@m2d/code-shiki",
        singleShot: true,
        description:
          "First-time TextMate WASM + grammar load followed by compilation.",
        fidelityNote:
          "IDE-grade VS Code TextMate token & theme accuracy (exact scopes & nested syntax).",
        docsUrl: "/docs/code-shiki/v0/overview",
        run: async () => {
          sharedShikiPluginPromise = createCodeShikiPlugin({
            langs: ["typescript", "python", "sql", "json"],
            themes: ["github-light"],
          });
          const shiki = await sharedShikiPluginPromise;
          return {
            blob: (await toDocx(parseAst(CODE_HEAVY_MD), {
              plugins: [shiki as never],
              outputType: "blob",
            })) as Blob,
            note: "Includes one-time Shiki WASM/grammar initialization",
          };
        },
      },
      {
        id: "code-shiki-warm",
        suiteId: "code",
        name: "Shiki TextMate (Warm WASM)",
        pkg: "@m2d/code-shiki",
        description:
          "Subsequent compilation reusing the initialized Shiki WASM highlighter.",
        fidelityNote:
          "Identical VS Code TextMate fidelity at near-Lowlight runtime speed.",
        docsUrl: "/docs/code-shiki/v0/overview",
        run: async () => {
          if (!sharedShikiPluginPromise) {
            sharedShikiPluginPromise = createCodeShikiPlugin({
              langs: ["typescript", "python", "sql", "json"],
              themes: ["github-light"],
            });
          }
          const shiki = await sharedShikiPluginPromise;
          return {
            blob: (await toDocx(parseAst(CODE_HEAVY_MD), {
              plugins: [shiki as never],
              outputType: "blob",
            })) as Blob,
            note: "Reuses warm WASM highlighter singleton",
          };
        },
      },
    ],
  };

  const graphicsSuite: BenchmarkSuiteDef = {
    id: "graphics",
    title: "5. Browser Graphics & UI Thread Responsiveness",
    subtitle: `${imageCount} unique SVGs + 1 Mermaid diagram per run (cache-busted). Compare Main-Thread Blocking (Long Tasks) vs. Worker OffscreenCanvas vs. Rust WASM (Cold vs. Warm).`,
    badge: "Graphics & WASM",
    cases: [
      {
        id: "gfx-canvas-main",
        suiteId: "graphics",
        name: "Main-Thread Canvas (useWorker: false)",
        pkg: "@m2d/image",
        description: `Rasterizes ${imageCount} SVGs synchronously on the browser UI thread via HTML5 Canvas.`,
        fidelityNote:
          "Full browser CSS, <foreignObject>, and system font fidelity; blocks UI on large batches.",
        docsUrl: "/docs/image/v1/overview",
        prepare: ensureMermaidWarmup,
        run: async () => ({
          blob: await runGraphicsStress(imageCount, [
            mermaidPlugin(),
            imagePlugin({ useWorker: false }),
          ]),
        }),
      },
      {
        id: "gfx-canvas-worker",
        suiteId: "graphics",
        name: "OffscreenCanvas Worker (useWorker: true)",
        pkg: "@m2d/image",
        description: `Offloads ${imageCount} SVG/image rasterizations to a dedicated Web Worker with 4096px clamping.`,
        fidelityNote:
          "Browser SVG/font fidelity with non-blocking Worker execution & 4096px OOM protection.",
        docsUrl: "/docs/image/v1/overview",
        prepare: async () => {
          await ensureWorkerWarmup();
          await ensureMermaidWarmup();
        },
        run: async () => ({
          blob: await runGraphicsStress(imageCount, [
            mermaidPlugin(),
            imagePlugin({ useWorker: true }),
          ]),
        }),
      },
      {
        id: "gfx-resvg-wasm-cold",
        suiteId: "graphics",
        name: "Resvg WASM (Cold / First Run)",
        pkg: "@m2d/image-wasm",
        singleShot: true,
        description: `Rasterizes ${imageCount} SVGs with @resvg/resvg-wasm including initial WASM fetch/compile if uncached.`,
        fidelityNote:
          "Pixel-identical cross-OS Rust SVG rendering; requires fontBuffers for <text> and htmlLabels: false for Mermaid.",
        docsUrl: "/docs/image/v1/custom-resolvers-and-caching",
        prepare: ensureMermaidWarmup,
        run: async () => ({
          blob: await runGraphicsStress(imageCount, [
            mermaidPlugin(),
            wasmImagePlugin(),
          ]),
          note: "Includes one-time @resvg/resvg-wasm (~2.5MB) init if first run",
        }),
      },
      {
        id: "gfx-resvg-wasm-warm",
        suiteId: "graphics",
        name: "Resvg WASM (Warm WASM)",
        pkg: "@m2d/image-wasm",
        description: `Rasterizes ${imageCount} SVGs reusing the already-initialized Rust WASM singleton.`,
        fidelityNote:
          "Deterministic vector fidelity with freed WASM memory; runs synchronously unless wrapped in a Worker.",
        docsUrl: "/docs/image/v1/custom-resolvers-and-caching",
        prepare: ensureMermaidWarmup,
        run: async () => ({
          blob: await runGraphicsStress(imageCount, [
            mermaidPlugin(),
            wasmImagePlugin(),
          ]),
          note: "Reuses warm @resvg/resvg-wasm module (zero fetch/init overhead)",
        }),
      },
      {
        id: "gfx-mermaid-pele",
        suiteId: "graphics",
        name: "Client Mermaid (@m2d/mermaid): pele (Zero-DOM)",
        pkg: "@m2d/mermaid",
        description:
          "Renders 4 uncached Mermaid diagrams in-browser (flowchart, sequence, state, pie) using pele.",
        fidelityNote:
          "Pure JS zero-DOM renderer (runs in browser, Workers & Node); uses fresh cache, unique nonce, and pre-warmed Worker.",
        docsUrl: "/docs/mermaid/v1/overview",
        prepare: async () => {
          await ensureWorkerWarmup();
          await ensureMermaidWarmup();
        },
        run: async () => ({
          blob: await runMermaidBench("pele"),
          note: "pele zero-DOM (client-side, cache-busted)",
        }),
      },
      {
        id: "gfx-mermaid-official",
        suiteId: "graphics",
        name: "Client Mermaid (@m2d/mermaid): Official",
        pkg: "@m2d/mermaid",
        description:
          "Renders 4 uncached Mermaid diagrams in-browser (flowchart, sequence, state, pie) using official mermaid.",
        fidelityNote:
          "Full browser Mermaid CSS/HTML-label fidelity; uses fresh cache, unique nonce, and pre-warmed Worker.",
        docsUrl: "/docs/mermaid/v1/overview",
        prepare: async () => {
          await ensureWorkerWarmup();
          await ensureMermaidWarmup();
        },
        run: async () => ({
          blob: await runMermaidBench("mermaid"),
          note: "Official mermaid (client-side, cache-busted)",
        }),
      },
    ],
  };

  const layoutEdgeSuite: BenchmarkSuiteDef = {
    id: "layout-edge",
    title: "6. Layout & Production Edge Cases",
    subtitle:
      "Validates wide-table autoLayout, explicit multi-section orientation breaks, and oversized >4096px SVG dimension clamping.",
    badge: "Edge Cases",
    cases: [
      {
        id: "edge-autolayout-14col",
        suiteId: "layout-edge",
        name: "14-Column Table + autoLayout",
        pkg: "@m2d/table",
        description:
          "Automatically scales fonts and rotates page to landscape when columns overflow.",
        fidelityNote:
          "Prevents clipped/crushed Word tables by dynamically adapting font scale & orientation.",
        docsUrl: "/docs/table/v0/table-styling-and-layout",
        run: async () => {
          const autoLayout = {
            enabled: true,
            autoScaleFont: { minScale: 0.7 },
            autoRotate: true,
            autoResize: true,
          };
          return {
            blob: (await toDocx(parseAst(WIDE_TABLE_MD), {
              plugins: [tablePlugin({ layout: autoLayout })],
              autoLayout,
              outputType: "blob",
            })) as Blob,
          };
        },
      },
      {
        id: "edge-multi-section",
        suiteId: "layout-edge",
        name: "Multi-Section Portrait/Landscape",
        pkg: "@m2d/remark-section",
        description:
          "Compiles nested ~~~section directives with mixed page orientations.",
        fidelityNote:
          "Native OpenXML section breaks preserving independent headers, footers & page sizes.",
        docsUrl: "/docs/core/v1/sections-and-layout",
        run: async () => ({
          blob: (await md2docx(
            MULTI_SECTION_MD,
            { title: "Multi-Section" },
            undefined,
            "blob",
          )) as Blob,
        }),
      },
      {
        id: "edge-oversized-svg",
        suiteId: "layout-edge",
        name: "6000×4800 Oversized SVG Clamp",
        pkg: "@m2d/image",
        description:
          "Safely clamps >4096px raster target dimensions to prevent OffscreenCanvas GPU OOM.",
        fidelityNote:
          "Preserves aspect ratio and crispness while guaranteeing <= 4096px safe GPU allocation.",
        docsUrl: "/docs/image/v1/error-handling-and-fallbacks",
        run: async () => ({
          blob: (await toDocx(parseAst(OVERSIZED_SVG_MD), {
            plugins: [imagePlugin({ useWorker: true })],
            outputType: "blob",
          })) as Blob,
          note: "Clamped safely <= 4096px",
        }),
      },
    ],
  };

  const cacheWorkerSuite: BenchmarkSuiteDef = {
    id: "cache-worker",
    title: "3. Caching Modes & Web Worker Offloading",
    subtitle:
      "Benchmarks cold vs. warm memory/IndexedDB caching and main-thread vs. Web Worker compilation on a multi-diagram document.",
    badge: "Cache & Worker",
    cases: [
      {
        id: "cache-cold-memory",
        suiteId: "cache-worker",
        name: "Cold Compile (No Cache)",
        pkg: "@m2d/cache",
        singleShot: true,
        description:
          "Clears all RAM & IndexedDB caches first, then compiles Mermaid + SVG + tables from scratch.",
        fidelityNote: "Baseline uncached wall time & rasterization cost.",
        docsUrl: "/docs/image/v1/caching",
        prepare: async () => {
          await clearCacheStore();
        },
        run: async () => ({
          blob: await generateDocxBlob({
            markdown: CACHE_BENCH_MD,
            enableIdbCache: false,
            useWorker: true,
          }),
          note: "Cold memory-only run",
        }),
      },
      {
        id: "cache-warm-memory",
        suiteId: "cache-worker",
        name: "Warm Compile (Memory Cache)",
        pkg: "@m2d/cache",
        description:
          "Reuses in-memory cache populated by a prior pass without touching IndexedDB.",
        fidelityNote: "Measures RAM-only cache hit overhead.",
        docsUrl: "/docs/image/v1/caching",
        prepare: async () => {
          clearInMemoryCache();
          await generateDocxBlob({
            markdown: CACHE_BENCH_MD,
            enableIdbCache: false,
            useWorker: true,
          });
        },
        run: async () => ({
          blob: await generateDocxBlob({
            markdown: CACHE_BENCH_MD,
            enableIdbCache: false,
            useWorker: true,
          }),
          note: "Warm RAM hit",
        }),
      },
      {
        id: "cache-warm-both",
        suiteId: "cache-worker",
        name: "Warm Compile (Memory + IDB)",
        pkg: "@m2d/cache",
        description:
          "Compiles with persistent cacheMode: 'both' after warming IndexedDB & RAM.",
        fidelityNote:
          "Verifies IDB + RAM hits skip redundant generator & write-back work.",
        docsUrl: "/docs/image/v1/caching",
        prepare: async () => {
          await clearCacheStore();
          await generateDocxBlob({
            markdown: CACHE_BENCH_MD,
            enableIdbCache: true,
            useWorker: true,
          });
        },
        run: async () => ({
          blob: await generateDocxBlob({
            markdown: CACHE_BENCH_MD,
            enableIdbCache: true,
            useWorker: true,
          }),
          note: "Warm IDB + RAM hit",
        }),
      },
      {
        id: "cache-warm-idb-only",
        suiteId: "cache-worker",
        name: "Warm IDB Read (Cold RAM)",
        pkg: "@m2d/cache",
        singleShot: true,
        description:
          "Clears RAM after warming IndexedDB so hits must be read from IndexedDB.",
        fidelityNote:
          "Measures pure IndexedDB read speed with memoized DB handle.",
        docsUrl: "/docs/image/v1/caching",
        prepare: async () => {
          await clearCacheStore();
          await generateDocxBlob({
            markdown: CACHE_BENCH_MD,
            enableIdbCache: true,
            useWorker: true,
          });
          clearInMemoryCache();
        },
        run: async () => ({
          blob: await generateDocxBlob({
            markdown: CACHE_BENCH_MD,
            enableIdbCache: true,
            useWorker: true,
          }),
          note: "Cold RAM, warm IDB hit",
        }),
      },
      {
        id: "worker-main-thread",
        suiteId: "cache-worker",
        name: "Main Thread (useWorker: false)",
        pkg: "mdast2docx",
        description:
          "Runs full AST compilation & ZIP packing on the UI main thread.",
        fidelityNote:
          "Compare Blocking Time (TBT) & Long Tasks vs. Web Worker.",
        docsUrl: "/docs/mdast2docx",
        run: async () => ({
          blob: await generateDocxBlob({
            markdown: CACHE_BENCH_MD,
            enableIdbCache: false,
            useWorker: false,
          }),
          note: "Main thread",
        }),
      },
      {
        id: "worker-offloaded",
        suiteId: "cache-worker",
        name: "Web Worker (useWorker: true)",
        pkg: "mdast2docx",
        description:
          "Offloads compilation & ZIP packing to docx.worker.ts via transferable ArrayBuffers.",
        fidelityNote: "Minimizes main-thread blocking during export.",
        docsUrl: "/docs/mdast2docx",
        run: async () => ({
          blob: await generateDocxBlob({
            markdown: CACHE_BENCH_MD,
            enableIdbCache: false,
            useWorker: true,
          }),
          note: "Offloaded to docx.worker.ts",
        }),
      },
    ],
  };

  const remarkDocxCompareSuite: BenchmarkSuiteDef = {
    id: "remark-docx-compare",
    title: "2. remark-docx vs @m2d/remark-docx (Input Types & Sizes)",
    subtitle:
      "Side-by-side comparison across small prose, large prose + tables, math + code-heavy documents, and the full sample.md showcase.",
    badge: "Head-to-Head",
    cases: [
      {
        id: "cmp-small-inokawa",
        suiteId: "remark-docx-compare",
        name: "Small Prose (5 sections) — remark-docx",
        pkg: "remark-docx",
        description: "Lightweight 5-section prose baseline.",
        fidelityNote: "Baseline single-package compiler.",
        docsUrl: "https://github.com/inokawa/remark-docx",
        run: async () => ({
          blob: await runInokawaRemarkDocx(SMALL_PROSE_MD),
          note: "inokawa/remark-docx",
        }),
      },
      {
        id: "cmp-small-m2d",
        suiteId: "remark-docx-compare",
        name: "Small Prose (5 sections) — @m2d/remark-docx",
        pkg: "@m2d/remark-docx",
        description: "Lightweight 5-section prose baseline.",
        fidelityNote: "Modular plugin pipeline.",
        docsUrl: "/docs/remark-docx",
        run: async () => ({
          blob: await runM2dRemarkDocx(SMALL_PROSE_MD),
          note: "@m2d/remark-docx",
        }),
      },
      {
        id: "cmp-large-inokawa",
        suiteId: "remark-docx-compare",
        name: "Large Prose + Tables (40 sec, 20 tbl) — remark-docx",
        pkg: "remark-docx",
        description:
          "Large multi-section document with 20 GFM tables and nested lists.",
        fidelityNote: "Measures scaling on larger DOM-free ASTs.",
        docsUrl: "https://github.com/inokawa/remark-docx",
        run: async () => ({
          blob: await runInokawaRemarkDocx(LARGE_PROSE_TABLES_MD),
          note: "inokawa/remark-docx",
        }),
      },
      {
        id: "cmp-large-m2d",
        suiteId: "remark-docx-compare",
        name: "Large Prose + Tables (40 sec, 20 tbl) — @m2d/remark-docx",
        pkg: "@m2d/remark-docx",
        description:
          "Large multi-section document with 20 GFM tables and nested lists.",
        fidelityNote: "Auto-fit GFM tables & section layout.",
        docsUrl: "/docs/remark-docx",
        run: async () => ({
          blob: await runM2dRemarkDocx(LARGE_PROSE_TABLES_MD),
          note: "@m2d/remark-docx",
        }),
      },
      {
        id: "cmp-math-code-inokawa",
        suiteId: "remark-docx-compare",
        name: "Math + Code Heavy (20+20 blocks) — remark-docx",
        pkg: "remark-docx",
        description: "20 LaTeX equations + 20 TypeScript code blocks.",
        fidelityNote: "Plain code paragraphs + math conversion.",
        docsUrl: "https://github.com/inokawa/remark-docx",
        run: async () => ({
          blob: await runInokawaRemarkDocx(MATH_CODE_HEAVY_MD),
          note: "inokawa/remark-docx",
        }),
      },
      {
        id: "cmp-math-code-m2d",
        suiteId: "remark-docx-compare",
        name: "Math + Code Heavy (20+20 blocks) — @m2d/remark-docx",
        pkg: "@m2d/remark-docx",
        description: "20 LaTeX equations + 20 TypeScript code blocks.",
        fidelityNote: "OMML equations + syntax-highlighted 1×1 code tables.",
        docsUrl: "/docs/remark-docx",
        run: async () => ({
          blob: await runM2dRemarkDocx(MATH_CODE_HEAVY_MD),
          note: "@m2d/remark-docx",
        }),
      },
      {
        id: "cmp-sample-inokawa",
        suiteId: "remark-docx-compare",
        name: "Full sample.md Showcase — remark-docx (Full Plugins)",
        pkg: "remark-docx",
        description:
          "Runs the full homepage sample.md through remark-docx with toc, pageNumbers, browserToPng, mermaid (pele), and shiki.",
        fidelityNote:
          "Full inokawa/remark-docx feature set; Chart.js, CSS HTML tables, and autoLayout remain unsupported.",
        docsUrl: "https://github.com/inokawa/remark-docx",
        prepare: async () => {
          await loadSampleMarkdown();
        },
        run: async () => ({
          blob: await runInokawaRemarkDocx(await loadSampleMarkdown(), true),
          note: "sample.md (inokawa + mermaid + shiki + toc)",
        }),
      },
      {
        id: "cmp-sample-m2d",
        suiteId: "remark-docx-compare",
        name: "Full sample.md Showcase — @m2d/remark-docx",
        pkg: "@m2d/remark-docx",
        description:
          "Runs the full homepage sample.md through @m2d/remark-docx (with Mermaid, Chart.js, HTML, ToC, AutoLayout).",
        fidelityNote: "Full-fidelity OpenXML output.",
        docsUrl: "/docs/remark-docx",
        prepare: async () => {
          await loadSampleMarkdown();
        },
        run: async () => ({
          blob: await runM2dRemarkDocx(await loadSampleMarkdown()),
          note: "sample.md (@m2d/remark-docx)",
        }),
      },
      {
        id: "cmp-sample-md2docx",
        suiteId: "remark-docx-compare",
        name: "Full sample.md Showcase — md2docx (Worker, RAM cache)",
        pkg: "@m2d/md2docx",
        description:
          "Runs the full homepage sample.md via generateDocxBlob with Web Worker offloading.",
        fidelityNote: "Production homepage pipeline with Worker offloading.",
        docsUrl: "/docs/md2docx",
        prepare: async () => {
          await loadSampleMarkdown();
        },
        run: async () => ({
          blob: await generateDocxBlob({
            markdown: await loadSampleMarkdown(),
            enableIdbCache: false,
            useWorker: true,
          }),
          note: "sample.md (worker pipeline)",
        }),
      },
    ],
  };

  return [
    targetsSuite,
    remarkDocxCompareSuite,
    cacheWorkerSuite,
    codeSuite,
    graphicsSuite,
    layoutEdgeSuite,
  ];
};

export const BENCHMARK_SUITES: BenchmarkSuiteDef[] = getBenchmarkSuites();

export const PLUGIN_DECISION_MATRIX: DecisionRow[] = [
  {
    category: "Core Entrypoint",
    packageName: "@m2d/md2docx",
    fidelity: "Complete GFM, Math, Tables, Lists & Diagrams",
    bestFor:
      "Drop-in Markdown-to-DOCX conversion with batteries-included defaults.",
    tradeoff: "Slightly larger bundle than cherry-picking core plugins.",
    runtime: "Browser + Node",
    docsUrl: "/docs/md2docx/v0/overview",
  },
  {
    category: "Core Entrypoint",
    packageName: "mdast2docx",
    fidelity: "Identical OpenXML output; explicit plugin control",
    bestFor:
      "Maximum tree-shaking & custom Unified/MDAST pipelines with minimal overhead.",
    tradeoff: "Requires wiring remark-parse & individual plugins manually.",
    runtime: "Universal",
    docsUrl: "/docs/mdast2docx/v1/overview",
  },
  {
    category: "Code Highlighting",
    packageName: "@m2d/code",
    fidelity: "Basic regex tokens (keywords, strings, comments)",
    bestFor: "Fastest startup, zero extra dependencies, small client bundles.",
    tradeoff: "Regex-based; fewer language edge cases than TextMate.",
    runtime: "Universal",
    docsUrl: "/docs/code/v0/overview",
  },
  {
    category: "Code Highlighting",
    packageName: "@m2d/code-lowlight",
    fidelity: "High AST grammar accuracy (190+ languages)",
    bestFor: "Balanced AST syntax accuracy without WASM initialization.",
    tradeoff: "Includes highlight.js grammar tables (~80KB+ gzipped).",
    runtime: "Universal",
    docsUrl: "/docs/code-lowlight/v0/overview",
  },
  {
    category: "Code Highlighting",
    packageName: "@m2d/code-shiki",
    fidelity: "Exact VS Code TextMate scopes & theme fidelity",
    bestFor: "IDE-grade VS Code TextMate themes and exact token fidelity.",
    tradeoff: "One-time WASM/grammar cold start (~150-350ms).",
    runtime: "Universal",
    docsUrl: "/docs/code-shiki/v0/overview",
  },
  {
    category: "Graphics / SVG",
    packageName: "@m2d/image (Worker)",
    fidelity: "Full browser CSS, <foreignObject> & system fonts",
    bestFor:
      "Default browser apps: keeps UI responsive via OffscreenCanvas + 4096px clamping.",
    tradeoff: "Uses host browser SVG/font engine (minor OS font variance).",
    runtime: "Browser",
    docsUrl: "/docs/image/v1/overview",
  },
  {
    category: "Graphics / SVG",
    packageName: "@m2d/image-wasm",
    fidelity: "Deterministic cross-OS Rust SVG (needs fontBuffers for text)",
    bestFor:
      "Pixel-identical cross-browser SVG rendering via Rust resvg-wasm + non-SVG fallback.",
    tradeoff: "Downloads ~2.5MB WASM once; Mermaid requires htmlLabels: false.",
    runtime: "Browser / Edge",
    docsUrl: "/docs/image/v1/custom-resolvers-and-caching",
  },
  {
    category: "Graphics / SVG",
    packageName: "@m2d/image-node",
    fidelity: "High-DPI server-grade rasterization via Sharp",
    bestFor: "High-throughput server-side pipelines powered by native Sharp.",
    tradeoff: "Requires Node.js native bindings (not for browser).",
    runtime: "Node.js",
    docsUrl: "/docs/image-node/v0/overview",
  },
];

/** Yield to the browser so UI state and paint can flush between benchmark steps. */
const nextFrame = () =>
  new Promise<void>((resolve) => {
    if (typeof window !== "undefined" && "requestAnimationFrame" in window) {
      window.requestAnimationFrame(() => setTimeout(resolve, 25));
    } else {
      setTimeout(resolve, 25);
    }
  });

interface SingleSample {
  wallTimeMs: number;
  blockingTimeMs: number | null;
  longTaskCount: number | null;
  outputSizeKb: number;
  heapDeltaMb: number | null;
  blob: Blob;
  note?: string;
}

/** Measures a single execution of `benchCase.run()` with LongTask and heap telemetry. */
async function measureSingleRun(
  benchCase: BenchmarkCaseDef,
): Promise<SingleSample> {
  let blockingTimeMs: number | null = null;
  let longTaskCount: number | null = null;
  let observer: PerformanceObserver | null = null;

  await nextFrame();

  if (
    typeof PerformanceObserver !== "undefined" &&
    PerformanceObserver.supportedEntryTypes?.includes("longtask")
  ) {
    blockingTimeMs = 0;
    longTaskCount = 0;
    observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        longTaskCount = (longTaskCount ?? 0) + 1;
        blockingTimeMs =
          (blockingTimeMs ?? 0) + Math.max(0, entry.duration - 50);
      }
    });
    try {
      observer.observe({ entryTypes: ["longtask"] });
    } catch {
      observer = null;
      blockingTimeMs = null;
      longTaskCount = null;
    }
  }

  const perfMem = (
    performance as unknown as { memory?: { usedJSHeapSize?: number } }
  ).memory;
  const heapBefore = perfMem?.usedJSHeapSize ?? null;
  const start = performance.now();

  try {
    const { blob, note } = await benchCase.run();
    const wallTimeMs = Math.round(performance.now() - start);
    await nextFrame();
    observer?.disconnect();

    const heapAfter = perfMem?.usedJSHeapSize ?? null;
    const heapDeltaMb =
      heapBefore !== null && heapAfter !== null
        ? Number(((heapAfter - heapBefore) / (1024 * 1024)).toFixed(2))
        : null;

    return {
      wallTimeMs,
      blockingTimeMs:
        blockingTimeMs !== null ? Math.round(blockingTimeMs) : null,
      longTaskCount,
      outputSizeKb: Number((blob.size / 1024).toFixed(1)),
      heapDeltaMb,
      blob,
      note,
    };
  } catch (err) {
    observer?.disconnect();
    throw err;
  }
}

/**
 * Executes a benchmark case (optionally `iterations` times with 1 warmup and median selection),
 * while capturing wall time, long-task main-thread blocking, heap delta, and DOCX blob size.
 */
export async function executeBenchmarkCase(
  benchCase: BenchmarkCaseDef,
  iterations = 1,
): Promise<BenchmarkCaseResult> {
  const effectiveIterations =
    benchCase.singleShot || iterations <= 1 ? 1 : iterations;
  const start = performance.now();

  try {
    if (benchCase.prepare) {
      await benchCase.prepare();
    }

    if (effectiveIterations === 1) {
      const sample = await measureSingleRun(benchCase);
      return {
        id: benchCase.id,
        suiteId: benchCase.suiteId,
        name: benchCase.name,
        pkg: benchCase.pkg,
        description: benchCase.description,
        status: "passed",
        ...sample,
      };
    }

    // 1 untimed warmup pass so JIT/Worker paths stabilize before measuring median
    await benchCase.run();

    const samples: SingleSample[] = [];
    for (let i = 0; i < effectiveIterations; i++) {
      samples.push(await measureSingleRun(benchCase));
    }
    samples.sort((a, b) => a.wallTimeMs - b.wallTimeMs);
    const median = samples[Math.floor(samples.length / 2)];

    return {
      id: benchCase.id,
      suiteId: benchCase.suiteId,
      name: benchCase.name,
      pkg: benchCase.pkg,
      description: benchCase.description,
      status: "passed",
      ...median,
      note: median.note
        ? `${median.note} (median of ${effectiveIterations} runs)`
        : `Median of ${effectiveIterations} runs`,
    };
  } catch (err) {
    return {
      id: benchCase.id,
      suiteId: benchCase.suiteId,
      name: benchCase.name,
      pkg: benchCase.pkg,
      description: benchCase.description,
      status: "error",
      wallTimeMs: Math.round(performance.now() - start),
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Formats completed benchmark results as a copyable GitHub-flavored Markdown report.
 */
export function formatBenchmarkMarkdownReport(
  results: Record<string, BenchmarkCaseResult>,
  suites: BenchmarkSuiteDef[] = BENCHMARK_SUITES,
): string {
  const lines: string[] = [
    "# md2docx In-Browser Benchmark Report",
    "",
    `- Generated: ${new Date().toISOString()}`,
    `- User Agent: ${typeof navigator !== "undefined" ? navigator.userAgent : "Unknown"}`,
    `- CPU Cores: ${typeof navigator !== "undefined" ? navigator.hardwareConcurrency || "N/A" : "N/A"}`,
    "",
  ];

  for (const suite of suites) {
    lines.push(`## ${suite.title}`, "");
    lines.push(
      "| Case | Package | Wall Time (ms) | Main-Thread Blocking (ms) | Output (KB) | Heap Delta (MB) | Status |",
    );
    lines.push("| :--- | :--- | ---: | ---: | ---: | ---: | :---: |");
    for (const benchCase of suite.cases) {
      const result = results[benchCase.id];
      if (!result || result.status === "idle") {
        lines.push(
          `| ${benchCase.name} | \`${benchCase.pkg}\` | - | - | - | - | Pending |`,
        );
      } else if (result.status === "error") {
        lines.push(
          `| ${benchCase.name} | \`${benchCase.pkg}\` | ${result.wallTimeMs ?? "-"} | - | - | - | Error: ${result.error ?? "Failed"} |`,
        );
      } else {
        lines.push(
          `| ${benchCase.name} | \`${benchCase.pkg}\` | ${result.wallTimeMs} | ${result.blockingTimeMs ?? "N/A"} | ${result.outputSizeKb} | ${result.heapDeltaMb ?? "N/A"} | Pass |`,
        );
      }
    }
    lines.push("");
  }
  return lines.join("\n");
}
