import { createRequire } from "node:module";
import { resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { Md as ClientMd } from "../../packages/react-markdown/src/client";
import {
  Md as ServerMd,
  Mdx as ServerMdx,
} from "../../packages/react-markdown/src/server";
import type { AstRef } from "../../packages/react-markdown/src/utils";

const webRequire = createRequire(
  resolve(import.meta.dirname, "../../apps/web/package.json"),
);

const loadFromWeb = (specifier: string) =>
  import(/* @vite-ignore */ pathToFileURL(webRequire.resolve(specifier)).href);

const buildProseInput = (sections = 30): string =>
  Array.from({ length: sections }, (_, idx) => {
    const num = idx + 1;
    return [
      `## Section ${num}: Compiler Architecture`,
      "",
      `Paragraph ${num} with **bold**, *italic*, \`inlineCode()\`, and a [reference](https://example.com/${num}).`,
      "",
      `> Architectural note ${num}: preserving MDAST avoids redundant parsing when exporting DOCX.`,
      "",
    ].join("\n");
  }).join("\n");

const buildTablesAndListsInput = (blocks = 20): string =>
  Array.from({ length: blocks }, (_, idx) => {
    const num = idx + 1;
    return [
      `### Table ${num}`,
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

const buildCodeInput = (blocks = 25): string =>
  Array.from({ length: blocks }, (_, idx) => {
    const num = idx + 1;
    return [
      "```ts",
      `export const transform_${num} = (input: string) => {`,
      `  return input.trim().toUpperCase() + "-${num}";`,
      "};",
      "```",
      "",
    ].join("\n");
  }).join("\n");

const buildRawHtmlInput = (blocks = 20): string =>
  Array.from(
    { length: blocks },
    (_, idx) =>
      `Before **${idx + 1}** <span>raw-${idx + 1}</span> <em>next-${idx + 1}</em> after.\n\n![img-${idx + 1}]("")`,
  ).join("\n\n");

interface BenchRow {
  scenario: string;
  officialMs: number;
  m2dServerMs: number;
  m2dClientMs: number;
  serverVsOfficial: string;
  astChunks: number;
  htmlBytes: number;
}

const measureMedian = (
  fn: () => string,
  iterations = 15,
): { medianMs: number; bytes: number } => {
  const warmup = fn();
  const times: number[] = [];
  let bytes = warmup.length;
  for (let i = 0; i < iterations; i++) {
    const start = performance.now();
    const out = fn();
    times.push(performance.now() - start);
    bytes = out.length;
  }
  times.sort((a, b) => a - b);
  return {
    medianMs: Number(times[Math.floor(times.length / 2)].toFixed(3)),
    bytes,
  };
};

describe("official react-markdown vs @m2d/react-markdown (SSR) benchmark", () => {
  it("compares render throughput across prose, GFM, code, raw HTML, and multi-chunk MDX", async () => {
    const [
      { default: ReactMarkdown },
      { default: remarkGfm },
      { createElement },
      { renderToStaticMarkup },
    ] = await Promise.all([
      loadFromWeb("react-markdown"),
      loadFromWeb("remark-gfm"),
      loadFromWeb("react"),
      loadFromWeb("react-dom/server"),
    ]);

    const scenarios = [
      { name: "Prose & Headings (30 sections)", markdown: buildProseInput(30) },
      {
        name: "GFM Tables & Lists (20 blocks)",
        markdown: buildTablesAndListsInput(20),
        gfm: true,
      },
      { name: "Code Blocks (25 blocks)", markdown: buildCodeInput(25) },
      {
        name: "Raw HTML + Images (20 blocks, skipHtml)",
        markdown: buildRawHtmlInput(20),
        skipHtml: true,
      },
    ];

    const rows: BenchRow[] = [];

    for (const scenario of scenarios) {
      const remarkPlugins = scenario.gfm ? [remarkGfm] : [];
      const astRef: AstRef = {};

      const official = measureMedian(() =>
        renderToStaticMarkup(
          createElement(
            ReactMarkdown,
            { remarkPlugins, skipHtml: scenario.skipHtml },
            scenario.markdown,
          ),
        ),
      );

      const m2dServer = measureMedian(() =>
        renderToStaticMarkup(
          createElement(
            ServerMd,
            { remarkPlugins, skipHtml: scenario.skipHtml, astRef },
            scenario.markdown,
          ),
        ),
      );

      const m2dClient = measureMedian(() =>
        renderToStaticMarkup(
          createElement(
            ClientMd,
            { remarkPlugins, skipHtml: scenario.skipHtml },
            scenario.markdown,
          ),
        ),
      );

      const ratio =
        m2dServer.medianMs <= official.medianMs
          ? `${(official.medianMs / Math.max(m2dServer.medianMs, 0.001)).toFixed(2)}x faster`
          : `${(m2dServer.medianMs / Math.max(official.medianMs, 0.001)).toFixed(2)}x slower`;

      rows.push({
        scenario: scenario.name,
        officialMs: official.medianMs,
        m2dServerMs: m2dServer.medianMs,
        m2dClientMs: m2dClient.medianMs,
        serverVsOfficial: ratio,
        astChunks: astRef.current?.length ?? 0,
        htmlBytes: m2dServer.bytes,
      });

      expect(official.bytes).toBeGreaterThan(50);
      expect(m2dServer.bytes).toBeGreaterThan(50);
      expect(m2dClient.bytes).toBeGreaterThan(50);
      expect(astRef.current?.length).toBe(1);
    }

    // Multi-chunk recursive MDX benchmark (shared processor across 12 chunks)
    const chunks = Array.from(
      { length: 12 },
      (_, idx) =>
        `### Chunk ${idx + 1}\n\n**Item ${idx + 1}** with *shared* \`unified()\` processor.`,
    );
    const mdxAstRef: AstRef = {};
    const m2dMdx = measureMedian(() =>
      renderToStaticMarkup(
        createElement(
          ServerMdx,
          { astRef: mdxAstRef },
          chunks.map((chunk, i) => createElement("section", { key: i }, chunk)),
        ),
      ),
    );
    const officialMulti = measureMedian(() =>
      renderToStaticMarkup(
        createElement(
          "div",
          null,
          chunks.map((chunk, i) =>
            createElement(
              "section",
              { key: i },
              createElement(ReactMarkdown, null, chunk),
            ),
          ),
        ),
      ),
    );

    rows.push({
      scenario: "Multi-chunk MDX (12 JSX sections)",
      officialMs: officialMulti.medianMs,
      m2dServerMs: m2dMdx.medianMs,
      m2dClientMs: m2dMdx.medianMs,
      serverVsOfficial:
        m2dMdx.medianMs <= officialMulti.medianMs
          ? `${(officialMulti.medianMs / Math.max(m2dMdx.medianMs, 0.001)).toFixed(2)}x faster`
          : `${(m2dMdx.medianMs / Math.max(officialMulti.medianMs, 0.001)).toFixed(2)}x slower`,
      astChunks: mdxAstRef.current?.length ?? 0,
      htmlBytes: m2dMdx.bytes,
    });

    expect(mdxAstRef.current?.length).toBe(12);
    console.table(rows);
  }, 60000);
});
