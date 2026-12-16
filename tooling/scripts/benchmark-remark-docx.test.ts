import { createRequire } from "node:module";
import { resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { remarkDocx as m2dRemarkDocxNode } from "../../packages/remark-docx-node/src/index";

const webRequire = createRequire(
  resolve(import.meta.dirname, "../../apps/web/package.json"),
);

const loadFromWeb = (specifier: string) =>
  import(/* @vite-ignore */ pathToFileURL(webRequire.resolve(specifier)).href);

/** Generates a prose + headings + blockquote Markdown input. */
const buildProseInput = (sections = 25): string =>
  Array.from({ length: sections }, (_, idx) => {
    const num = idx + 1;
    return [
      `## Section ${num}: Architecture Overview`,
      "",
      `Paragraph ${num} with **bold**, *italic*, \`inlineCode()\`, and a [reference link](https://example.com/${num}).`,
      "",
      `> Key insight ${num}: AST compilation preserves structural semantics without regex fragility.`,
      "",
    ].join("\n");
  }).join("\n");

/** Generates a GFM tables and nested lists Markdown input. */
const buildTablesAndListsInput = (blocks = 15): string =>
  Array.from({ length: blocks }, (_, idx) => {
    const num = idx + 1;
    return [
      `### Dataset ${num}`,
      "",
      "| Service | Latency | Throughput | Status |",
      "| :--- | :---: | ---: | :--- |",
      `| api-${num} | 12ms | 4,200 rps | Healthy |`,
      `| worker-${num} | 28ms | 1,850 rps | Healthy |`,
      `| edge-${num} | 4ms | 18,900 rps | Optimal |`,
      "",
      `1. Primary step ${num}`,
      `   - Nested bullet ${num}.a`,
      `   - [x] Verified item ${num}.b`,
      `2. Secondary step ${num}`,
      "",
    ].join("\n");
  }).join("\n");

/** Generates a math-heavy Markdown input. */
const buildMathInput = (equations = 20): string =>
  Array.from({ length: equations }, (_, idx) => {
    const num = idx + 1;
    return [
      `Equation ${num}: inline $E_${num} = m c^2 + \\frac{${num}}{x}$ and display:`,
      "",
      "$$",
      `\\int_0^${num} \\frac{x^2 + ${num}}{\\sqrt{x + 1}}\\,dx = \\sum_{k=1}^{${num}} \\alpha_k`,
      "$$",
      "",
    ].join("\n");
  }).join("\n");

/** Generates a fenced code block Markdown input. */
const buildCodeInput = (blocks = 20): string =>
  Array.from({ length: blocks }, (_, idx) => {
    const num = idx + 1;
    return [
      `\`\`\`ts`,
      `export const compute_${num} = (input: number): number => {`,
      `  const factor = ${num} * 2;`,
      `  return input + factor;`,
      `};`,
      `\`\`\``,
      "",
    ].join("\n");
  }).join("\n");

/** Generates 5 distinct Mermaid diagrams so in-memory caching does not short-circuit. */
const buildMermaidInput = (): string =>
  [
    "```mermaid\nflowchart LR\n  Client --> Gateway --> ServiceA --> DB[(Postgres)]\n```",
    "```mermaid\nsequenceDiagram\n  User->>API: POST /compile\n  API-->>User: 200 OK\n```",
    "```mermaid\nstateDiagram-v2\n  [*] --> Idle\n  Idle --> Running: start\n  Running --> Done: finish\n```",
    '```mermaid\npie title Output Share\n  "DOCX" : 65\n  "PDF" : 25\n  "HTML" : 10\n```',
    "```mermaid\nerDiagram\n  USER ||--o{ ORDER : places\n  ORDER ||--|{ LINE_ITEM : contains\n```",
  ].join("\n\n");

interface BenchRow {
  scenario: string;
  inokawaMs: number;
  m2dMs: number;
  ratio: string;
  inokawaBytes: number;
  m2dBytes: number;
}

/** Measures median wall time in ms across `iterations` runs (plus 1 warmup). */
const measureMedian = async (
  fn: () => Promise<Uint8Array>,
  iterations = 5,
): Promise<{ medianMs: number; bytes: number }> => {
  const warmup = await fn();
  const times: number[] = [];
  let bytes = warmup.byteLength;
  for (let run = 0; run < iterations; run++) {
    const start = performance.now();
    const out = await fn();
    times.push(performance.now() - start);
    bytes = out.byteLength;
  }
  times.sort((a, b) => a - b);
  return {
    medianMs: Number(times[Math.floor(times.length / 2)].toFixed(2)),
    bytes,
  };
};

describe("inokawa/remark-docx vs @m2d/remark-docx-node (Node) benchmark", () => {
  it("benchmarks multiple input types fairly in Node", async () => {
    const remarkDocxDir = resolve(
      webRequire.resolve("remark-docx/package.json"),
      "..",
    );
    const [
      { default: remarkFrontmatter },
      { default: remarkGfm },
      { default: remarkMath },
      { default: remarkParse },
      { unified },
      { default: inokawaRemarkDocx },
      { mermaidPlugin: inokawaMermaidPlugin },
    ] = await Promise.all([
      loadFromWeb("remark-frontmatter"),
      loadFromWeb("remark-gfm"),
      loadFromWeb("remark-math"),
      loadFromWeb("remark-parse"),
      loadFromWeb("unified"),
      import(
        /* @vite-ignore */ pathToFileURL(resolve(remarkDocxDir, "lib/index.js"))
          .href
      ),
      import(
        /* @vite-ignore */ pathToFileURL(
          resolve(remarkDocxDir, "lib/plugins/mermaid/index.js"),
        ).href
      ),
    ]);

    const scenarios: Array<{
      name: string;
      markdown: string;
      withMermaid?: boolean;
    }> = [
      { name: "Prose & Headings (25 sections)", markdown: buildProseInput(25) },
      {
        name: "GFM Tables & Nested Lists (15 blocks)",
        markdown: buildTablesAndListsInput(15),
      },
      { name: "Math Equations (20 blocks)", markdown: buildMathInput(20) },
      { name: "Code Blocks (20 blocks)", markdown: buildCodeInput(20) },
      {
        name: "Mermaid Diagrams (5 unique, pele)",
        markdown: buildMermaidInput(),
        withMermaid: true,
      },
    ];

    const rows: BenchRow[] = [];

    for (const scenario of scenarios) {
      const runInokawa = async (): Promise<Uint8Array> => {
        const processor = unified()
          .use(remarkParse)
          .use(remarkGfm)
          .use(remarkMath)
          .use(remarkFrontmatter)
          .use(inokawaRemarkDocx, {
            ...(scenario.withMermaid
              ? { plugins: [inokawaMermaidPlugin()] }
              : {}),
          });
        const file = await processor.process(scenario.markdown);
        return (file.result ?? file.value) as Uint8Array;
      };

      const runM2d = async (): Promise<Uint8Array> => {
        const processor = unified()
          .use(remarkParse)
          .use(remarkGfm)
          .use(remarkMath)
          .use(remarkFrontmatter)
          .use(
            m2dRemarkDocxNode,
            "uint8array",
            {},
            {},
            {
              html: false,
              image: false,
              chartjs: false,
              mermaid: scenario.withMermaid
                ? {
                    cache: {},
                    cacheConfig: { cacheMode: "memory" },
                  }
                : false,
            },
          );
        const file = await processor.process(scenario.markdown);
        return (file.result ?? file.value) as Uint8Array;
      };

      const inokawaRes = await measureMedian(runInokawa, 5);
      const m2dRes = await measureMedian(runM2d, 5);
      const ratio =
        m2dRes.medianMs <= inokawaRes.medianMs
          ? `${(inokawaRes.medianMs / Math.max(m2dRes.medianMs, 0.01)).toFixed(2)}x faster (@m2d)`
          : `${(m2dRes.medianMs / Math.max(inokawaRes.medianMs, 0.01)).toFixed(2)}x slower (@m2d)`;

      rows.push({
        scenario: scenario.name,
        inokawaMs: inokawaRes.medianMs,
        m2dMs: m2dRes.medianMs,
        ratio,
        inokawaBytes: inokawaRes.bytes,
        m2dBytes: m2dRes.bytes,
      });

      expect(inokawaRes.bytes).toBeGreaterThan(500);
      expect(m2dRes.bytes).toBeGreaterThan(500);
    }

    console.table(rows);
  }, 60000);
});
