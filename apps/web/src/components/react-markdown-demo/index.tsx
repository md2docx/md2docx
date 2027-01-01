"use client";

import {
  type AstRef,
  type AstSerializableComponent,
  Md as ClientMd,
  type ComponentProps,
  type FlattenDiagnostic,
  flattenToUnifiedAst,
} from "@m2d/react-markdown/client";
import {
  Omit as OmitTag,
  Md as ServerMd,
  Mdx as ServerMdx,
  Unwrap as UnwrapTag,
} from "@m2d/react-markdown/server";
import {
  BarChart3,
  Check,
  Code2,
  Copy,
  Layers,
  Loader2,
  Play,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { Root as MdastRoot } from "mdast";
import { createElement, useCallback, useMemo, useRef, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";

type TabId = "cases" | "deep" | "benchmark";

interface BenchResult {
  scenario: string;
  officialMs: number;
  m2dServerMs: number;
  m2dClientMs: number;
  ratio: number;
  winner: "m2d" | "official";
  astChunks: number;
  htmlBytes: number;
}

const SPECIAL_CASE_MD = `## GFM, Raw HTML & Image Edge Cases

Paragraph with **bold**, *italic*, ~~strikethrough~~, and \`inlineCode()\`.

Consecutive raw HTML nodes (tests \`splice\` index fix): <span>raw-1</span><em>raw-2</em><strong>raw-3</strong> after.

Image with empty src:

![empty src placeholder]("")

| Feature | @m2d/react-markdown | official react-markdown |
| :--- | :---: | :---: |
| Preserves \`astRef\` (MDAST + HAST) | Yes | No |
| Shared \`unified()\` across MDX chunks | Yes | N/A |
| Recursive JSX & array children | Yes | No |
| Built-in \`Omit\` / \`Unwrap\` helpers | Yes | Manual |
| Consecutive \`raw\` HTML stripping | Fixed | Built-in |
`;

const buildProseInput = (sections = 25): string =>
  Array.from({ length: sections }, (_, idx) => {
    const n = idx + 1;
    return [
      `## Section ${n}: AST Pipeline`,
      "",
      `Paragraph ${n} with **bold**, *italic*, \`code_${n}()\`, and a [link](https://example.com/${n}).`,
      "",
      `> Insight ${n}: preserving MDAST avoids double-parsing when exporting DOCX.`,
      "",
    ].join("\n");
  }).join("\n");

const buildTablesInput = (blocks = 15): string =>
  Array.from({ length: blocks }, (_, idx) => {
    const n = idx + 1;
    return [
      `### Dataset ${n}`,
      "",
      "| Service | Latency | Throughput | Status |",
      "| :--- | :---: | ---: | :--- |",
      `| api-${n} | 12ms | 4,200 rps | Healthy |`,
      `| edge-${n} | 4ms | 18,900 rps | Optimal |`,
      "",
      `1. Step ${n}.1`,
      `   - Nested ${n}.a`,
      `   - [x] Done ${n}.b`,
      "",
    ].join("\n");
  }).join("\n");

const buildCodeInput = (blocks = 20): string =>
  Array.from({ length: blocks }, (_, idx) => {
    const n = idx + 1;
    return [
      "```ts",
      `export const compute_${n} = (x: number) => x * ${n};`,
      "```",
      "",
    ].join("\n");
  }).join("\n");

const buildRawHtmlInput = (blocks = 15): string =>
  Array.from(
    { length: blocks },
    (_, idx) =>
      `Item **${idx + 1}** <span>raw-${idx + 1}</span><em>next-${idx + 1}</em> done.\n\n![img-${idx + 1}]("")`,
  ).join("\n\n");

const measureMedianMs = (
  fn: () => string,
  iterations: number,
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

const demoRemarkPlugin = () => (tree: MdastRoot) => {
  tree.children.push({
    type: "paragraph",
    children: [
      {
        type: "emphasis",
        children: [
          {
            type: "text",
            value: "Injected by custom remarkPlugin.",
          },
        ],
      },
    ],
  });
};

const CustomBlockquote = ({ children }: ComponentProps) => (
  <blockquote className="border-l-4 border-primary pl-4 py-1 my-2 bg-primary/5 rounded-r-md italic text-foreground/90">
    {children}
  </blockquote>
);

const CustomCode = ({ children }: ComponentProps) => (
  <code className="px-1.5 py-0.5 rounded bg-muted text-primary text-xs font-mono">
    {children}
  </code>
);

const OmitStrong = (props: ComponentProps) => <OmitTag {...props} noWarning />;

const UnwrapEm = (props: ComponentProps) => <UnwrapTag {...props} noWarning />;

const LinkPreview: ((props: {
  url: string;
  title: string;
}) => React.ReactElement) &
  AstSerializableComponent<{ url: string; title: string }> = ({
  url,
  title,
}) => (
  <a
    href={url}
    target="_blank"
    rel="noreferrer"
    className="flex items-center justify-between gap-3 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-sm hover:bg-primary/10 transition-colors not-prose"
  >
    <span className="font-medium text-foreground">{title}</span>
    <span className="text-xs font-mono text-primary truncate">{url}</span>
  </a>
);
LinkPreview.toMdString = ({ url, title }) => `> **${title}** — ${url}`;

const MetricBadge: ((props: {
  label: string;
  value: string;
}) => React.ReactElement) &
  AstSerializableComponent<{ label: string; value: string }> = ({
  label,
  value,
}) => (
  <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs font-medium">
    <span className="text-muted-foreground">{label}:</span>
    <span className="font-mono text-primary">{value}</span>
  </span>
);
MetricBadge.toAst = ({ label, value }) => ({
  type: "paragraph",
  children: [
    { type: "strong", children: [{ type: "text", value: `${label}: ` }] },
    { type: "inlineCode", value },
  ],
});

const StaticCallout = ({ text }: { text: string }) => (
  <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
    {text}
  </div>
);

const InteractiveCounter: (() => React.ReactElement) &
  AstSerializableComponent = () => {
  const [count, setCount] = useState(0);
  return (
    <button
      type="button"
      onClick={() => setCount((c) => c + 1)}
      className="inline-flex items-center gap-2 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted transition-colors"
    >
      Client-only counter:{" "}
      <span className="font-mono text-primary">{count}</span>
    </button>
  );
};
InteractiveCounter.clientOnly = true;

/**
 * Interactive demo showcasing @m2d/react-markdown special cases and live
 * in-browser benchmarks against official react-markdown.
 */
export const ReactMarkdownDemo = () => {
  const [activeTab, setActiveTab] = useState<TabId>("cases");
  const [skipHtml, setSkipHtml] = useState(true);
  const [useOmitUnwrap, setUseOmitUnwrap] = useState(false);
  const [useCustomPlugin, setUseCustomPlugin] = useState(true);
  const [chunkCount, setChunkCount] = useState<1 | 3>(3);
  const [preserveWrappers, setPreserveWrappers] = useState(true);

  const [iterations, setIterations] = useState<5 | 15 | 30>(15);
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<BenchResult[]>([]);
  const [copied, setCopied] = useState(false);

  const mdxAstRef = useRef<AstRef>({});
  const caseAstRef = useRef<AstRef>({});

  const remarkPlugins = useMemo(
    () => (useCustomPlugin ? [remarkGfm, demoRemarkPlugin] : [remarkGfm]),
    [useCustomPlugin],
  );

  const components = useMemo(
    () => ({
      blockquote: CustomBlockquote,
      code: CustomCode,
      ...(useOmitUnwrap ? { strong: OmitStrong, em: UnwrapEm } : {}),
    }),
    [useOmitUnwrap],
  );

  const runBenchmarks = useCallback(() => {
    if (running) return;
    setRunning(true);

    // Yield once so the spinner paints before synchronous SSR timing runs.
    setTimeout(() => {
      try {
        const scenarios = [
          {
            name: "Prose & Headings (25 sections)",
            markdown: buildProseInput(25),
            gfm: false,
            skipHtml: false,
          },
          {
            name: "GFM Tables & Lists (15 blocks)",
            markdown: buildTablesInput(15),
            gfm: true,
            skipHtml: false,
          },
          {
            name: "Code Blocks (20 blocks)",
            markdown: buildCodeInput(20),
            gfm: false,
            skipHtml: false,
          },
          {
            name: "Raw HTML + Images (15 blocks, skipHtml)",
            markdown: buildRawHtmlInput(15),
            gfm: false,
            skipHtml: true,
          },
        ];

        const next: BenchResult[] = [];

        for (const s of scenarios) {
          const plugins = s.gfm ? [remarkGfm] : [];
          const ref: AstRef = {};

          const official = measureMedianMs(
            () =>
              renderToStaticMarkup(
                createElement(
                  ReactMarkdown,
                  { remarkPlugins: plugins, skipHtml: s.skipHtml },
                  s.markdown,
                ),
              ),
            iterations,
          );

          const m2dServer = measureMedianMs(
            () =>
              renderToStaticMarkup(
                createElement(
                  ServerMd,
                  {
                    remarkPlugins: plugins,
                    skipHtml: s.skipHtml,
                    astRef: ref,
                  },
                  s.markdown,
                ),
              ),
            iterations,
          );

          const m2dClient = measureMedianMs(
            () =>
              renderToStaticMarkup(
                createElement(
                  ClientMd,
                  { remarkPlugins: plugins, skipHtml: s.skipHtml },
                  s.markdown,
                ),
              ),
            iterations,
          );

          const faster = m2dServer.medianMs <= official.medianMs;
          const ratio = faster
            ? Number(
                (
                  official.medianMs / Math.max(m2dServer.medianMs, 0.001)
                ).toFixed(2),
              )
            : Number(
                (
                  m2dServer.medianMs / Math.max(official.medianMs, 0.001)
                ).toFixed(2),
              );

          next.push({
            scenario: s.name,
            officialMs: official.medianMs,
            m2dServerMs: m2dServer.medianMs,
            m2dClientMs: m2dClient.medianMs,
            ratio,
            winner: faster ? "m2d" : "official",
            astChunks: ref.current?.length ?? 0,
            htmlBytes: m2dServer.bytes,
          });
        }

        // Multi-chunk recursive MDX benchmark (shared unified() processor).
        const chunks = Array.from(
          { length: 12 },
          (_, i) =>
            `### Chunk ${i + 1}\n\n**Item ${i + 1}** rendered with shared \`unified()\` processor.`,
        );
        const mdxRef: AstRef = {};

        const officialMulti = measureMedianMs(
          () =>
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
          iterations,
        );

        const m2dMdx = measureMedianMs(
          () =>
            renderToStaticMarkup(
              createElement(
                ServerMdx,
                { astRef: mdxRef },
                chunks.map((chunk, i) =>
                  createElement("section", { key: i }, chunk),
                ),
              ),
            ),
          iterations,
        );

        const mdxFaster = m2dMdx.medianMs <= officialMulti.medianMs;
        next.push({
          scenario: "Multi-chunk MDX (12 JSX sections)",
          officialMs: officialMulti.medianMs,
          m2dServerMs: m2dMdx.medianMs,
          m2dClientMs: m2dMdx.medianMs,
          ratio: mdxFaster
            ? Number(
                (
                  officialMulti.medianMs / Math.max(m2dMdx.medianMs, 0.001)
                ).toFixed(2),
              )
            : Number(
                (
                  m2dMdx.medianMs / Math.max(officialMulti.medianMs, 0.001)
                ).toFixed(2),
              ),
          winner: mdxFaster ? "m2d" : "official",
          astChunks: mdxRef.current?.length ?? 0,
          htmlBytes: m2dMdx.bytes,
        });

        setResults(next);
      } finally {
        setRunning(false);
      }
    }, 16);
  }, [iterations, running]);

  const copyReport = async () => {
    if (!results.length) return;
    const header =
      "| Scenario | official react-markdown (ms) | @m2d server (ms) | @m2d client (ms) | Comparison | AST Chunks |";
    const sep = "| :--- | ---: | ---: | ---: | :--- | ---: |";
    const body = results.map(
      (r) =>
        `| ${r.scenario} | ${r.officialMs} | ${r.m2dServerMs} | ${r.m2dClientMs} | ${r.ratio}x ${r.winner === "m2d" ? "faster (@m2d)" : "slower (@m2d)"} | ${r.astChunks} |`,
    );
    await navigator.clipboard.writeText([header, sep, ...body].join("\n"));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const mdxChunks =
    chunkCount === 3
      ? [
          "### Chunk 1\n\nRendered inside **nested JSX**.",
          "### Chunk 2\n\nArray sibling with *emphasis*.",
          "### Chunk 3\n\nReuses the same `unified()` processor.",
        ]
      : [
          "### Single Chunk\n\nShrinking chunks truncates `astRef.current` to `1`.",
        ];

  const deepTree = useMemo(
    () => (
      <article className="space-y-3 rounded-lg border border-border/60 bg-muted/10 p-4">
        <section className="space-y-2 border-l-2 border-primary/40 pl-3">
          {"### Level 2: Architecture Spec"}
          <div className="space-y-2 rounded-md border border-border/60 bg-card p-3">
            {"**Level 3:** Mixed Markdown + custom hooks inside deep JSX."}
            <div className="flex flex-wrap items-center gap-2">
              <MetricBadge label="Parser" value="shared unified()" />
              <InteractiveCounter />
            </div>
            <ul className="list-disc pl-5 space-y-1 text-sm">
              <li>{"Level 5 leaf with *italic* and `inlineCode()`"}</li>
              <li>
                <StaticCallout text="No hook → falls back to renderHtml as { type: 'html', value } for @m2d/html" />
              </li>
            </ul>
            <LinkPreview
              url="https://md2docx.dev/docs"
              title="md2docx Documentation (via toMdString)"
            />
          </div>
        </section>
      </article>
    ),
    [],
  );

  const flattenedPreview = useMemo(() => {
    const diagnostics: FlattenDiagnostic[] = [];
    const ast = flattenToUnifiedAst(deepTree, {
      remarkPlugins: [remarkGfm],
      renderHtml: renderToStaticMarkup,
      preserveIntrinsicWrappers: preserveWrappers,
      diagnostics,
      onFallback: (d) => ({
        type: "html",
        value: `<!-- skipped:${d.component}:${d.reason} -->`,
      }),
    });
    return { ast, diagnostics };
  }, [deepTree, preserveWrappers]);

  const nonImgHasSrc = (() => {
    const hast = caseAstRef.current.current?.[0]?.hast;
    if (!hast) return false;
    return hast.children.some(
      (node) =>
        node.type === "element" &&
        node.tagName !== "img" &&
        "src" in (node.properties ?? {}),
    );
  })();

  return (
    <section className="max-w-6xl mx-auto w-full px-4 py-8 space-y-6">
      {/* Tab switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <div className="inline-flex rounded-lg border border-border bg-muted/40 p-1 gap-1">
          <button
            type="button"
            onClick={() => setActiveTab("cases")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-colors ${
              activeTab === "cases"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Layers className="w-4 h-4" />
            Special Cases Lab
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("deep")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-colors ${
              activeTab === "deep"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Code2 className="w-4 h-4" />
            Deep Nesting &amp; Single AST
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("benchmark")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-colors ${
              activeTab === "benchmark"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            Live Benchmarks vs react-markdown
          </button>
        </div>

        <div className="flex items-center gap-2">
          <Badge variant="outline">official react-markdown 10.1.0</Badge>
          <Badge variant="secondary">@m2d/react-markdown 2.0.0</Badge>
        </div>
      </div>

      {activeTab === "cases" ? (
        <div className="space-y-6">
          {/* Controls */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card p-3 cursor-pointer">
              <span className="text-sm font-medium">skipHtml (raw HTML)</span>
              <input
                type="checkbox"
                checked={skipHtml}
                onChange={(e) => setSkipHtml(e.target.checked)}
                className="accent-primary w-4 h-4"
              />
            </label>
            <label className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card p-3 cursor-pointer">
              <span className="text-sm font-medium">
                Omit &lt;strong&gt; / Unwrap &lt;em&gt;
              </span>
              <input
                type="checkbox"
                checked={useOmitUnwrap}
                onChange={(e) => setUseOmitUnwrap(e.target.checked)}
                className="accent-primary w-4 h-4"
              />
            </label>
            <label className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card p-3 cursor-pointer">
              <span className="text-sm font-medium">Custom remarkPlugin</span>
              <input
                type="checkbox"
                checked={useCustomPlugin}
                onChange={(e) => setUseCustomPlugin(e.target.checked)}
                className="accent-primary w-4 h-4"
              />
            </label>
            <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card p-3">
              <span className="text-sm font-medium">MDX chunks</span>
              <div className="inline-flex gap-1">
                <Button
                  size="sm"
                  variant={chunkCount === 3 ? "default" : "outline"}
                  onClick={() => setChunkCount(3)}
                >
                  3
                </Button>
                <Button
                  size="sm"
                  variant={chunkCount === 1 ? "default" : "outline"}
                  onClick={() => setChunkCount(1)}
                >
                  1
                </Button>
              </div>
            </div>
          </div>

          {/* Side-by-side special cases */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-border bg-card overflow-hidden">
              <div className="px-4 py-3 border-b border-border bg-muted/30 flex items-center justify-between">
                <div className="flex items-center gap-2 font-semibold text-sm">
                  <Sparkles className="w-4 h-4 text-primary" />
                  Client &lt;Md /&gt; — GFM, Raw HTML, Overrides &amp; Plugins
                </div>
                <Badge variant="outline" className="text-[11px]">
                  {nonImgHasSrc ? "src polluted" : "clean HAST"}
                </Badge>
              </div>
              <div className="p-4 prose prose-sm dark:prose-invert max-w-none space-y-2">
                <ClientMd
                  remarkPlugins={remarkPlugins}
                  components={components}
                  skipHtml={skipHtml}
                  astRef={caseAstRef.current}
                >
                  {SPECIAL_CASE_MD}
                </ClientMd>
              </div>
            </div>

            <div className="rounded-xl border border-border bg-card overflow-hidden">
              <div className="px-4 py-3 border-b border-border bg-muted/30 flex items-center justify-between">
                <div className="flex items-center gap-2 font-semibold text-sm">
                  <Code2 className="w-4 h-4 text-primary" />
                  Recursive &lt;Mdx /&gt; — Array Children &amp; AstRefTruncator
                </div>
                <Badge variant="secondary" className="text-[11px]">
                  {chunkCount} chunk{chunkCount > 1 ? "s" : ""}
                </Badge>
              </div>
              <div className="p-4 space-y-3">
                <ServerMdx
                  astRef={mdxAstRef.current}
                  remarkPlugins={[remarkGfm]}
                >
                  {mdxChunks.map((chunk) => (
                    <div
                      key={`${chunkCount}-${chunk}`}
                      className="rounded-lg border border-border/60 bg-muted/20 p-3 text-sm"
                    >
                      {chunk}
                    </div>
                  ))}
                </ServerMdx>

                <div className="rounded-lg border border-border bg-background p-3 text-xs font-mono space-y-1">
                  <div className="flex items-center gap-1.5 text-primary font-semibold">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    astRef.current snapshot
                  </div>
                  <div className="text-muted-foreground">
                    length: {mdxChunks.length} (auto-truncated by{" "}
                    &lt;AstRefTruncator /&gt; when shrinking 3 → 1)
                  </div>
                  <div className="text-muted-foreground">
                    shared processor: 1 unified() instance for all{" "}
                    {mdxChunks.length} chunk{mdxChunks.length > 1 ? "s" : ""}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Client array children showcase */}
          <div className="rounded-xl border border-border bg-card p-4 space-y-2">
            <div className="text-sm font-semibold">
              Client &lt;Md /&gt; Array Children (now supported via{" "}
              <code>supportArrays = true</code>)
            </div>
            <div className="flex flex-wrap gap-2 text-sm">
              <ClientMd>
                {[
                  "**First array item**",
                  <span
                    key="sep"
                    className="px-2 py-0.5 rounded bg-muted text-muted-foreground"
                  >
                    + JSX sibling with *markdown*
                  </span>,
                  "and `inline code`.",
                ]}
              </ClientMd>
            </div>
          </div>
        </div>
      ) : activeTab === "deep" ? (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
            <div className="space-y-0.5">
              <div className="text-sm font-semibold">
                5-Level Nested Tree → Single Unified MDAST
              </div>
              <p className="text-xs text-muted-foreground">
                Demonstrates <code>toAst</code>, <code>toMdString</code>,{" "}
                <code>clientOnly</code> diagnostics, and <code>renderHtml</code>{" "}
                fallback for <code>@m2d/html</code>.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-sm font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={preserveWrappers}
                onChange={(e) => setPreserveWrappers(e.target.checked)}
                className="accent-primary w-4 h-4"
              />
              preserveIntrinsicWrappers
            </label>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-border bg-card overflow-hidden">
              <div className="px-4 py-3 border-b border-border bg-muted/30 flex items-center justify-between text-sm font-semibold">
                <span>Live Rendered Tree (&lt;Mdx /&gt;)</span>
                <Badge variant="outline" className="text-[11px]">
                  Interactive
                </Badge>
              </div>
              <div className="p-4">
                <ServerMdx remarkPlugins={[remarkGfm]}>{deepTree}</ServerMdx>
              </div>
            </div>

            <div className="rounded-xl border border-border bg-card overflow-hidden flex flex-col">
              <div className="px-4 py-3 border-b border-border bg-muted/30 flex items-center justify-between text-sm font-semibold">
                <span>flattenToUnifiedAst() Output</span>
                <Badge variant="secondary" className="text-[11px]">
                  {flattenedPreview.ast.children.length} top-level nodes
                </Badge>
              </div>
              <div className="p-4 space-y-3 flex-1">
                {flattenedPreview.diagnostics.length > 0 && (
                  <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs space-y-1">
                    <div className="font-semibold text-amber-800 dark:text-amber-200">
                      Diagnostics ({flattenedPreview.diagnostics.length})
                    </div>
                    {flattenedPreview.diagnostics.map((d) => (
                      <div
                        key={`${d.component}-${d.reason}`}
                        className="font-mono text-muted-foreground"
                      >
                        {d.component} → {d.reason}
                      </div>
                    ))}
                  </div>
                )}
                <pre className="max-h-96 overflow-auto rounded-lg border border-border bg-background p-3 text-[11px] font-mono leading-relaxed">
                  {JSON.stringify(flattenedPreview.ast, null, 2)}
                </pre>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Benchmark controls */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-card p-4">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-sm font-medium text-muted-foreground">
                Median of iterations:
              </span>
              {([5, 15, 30] as const).map((count) => (
                <Button
                  key={count}
                  size="sm"
                  variant={iterations === count ? "default" : "outline"}
                  onClick={() => setIterations(count)}
                  disabled={running}
                >
                  {count}x
                </Button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              {results.length > 0 && (
                <Button variant="outline" size="sm" onClick={copyReport}>
                  {copied ? (
                    <Check className="w-4 h-4 mr-1.5" />
                  ) : (
                    <Copy className="w-4 h-4 mr-1.5" />
                  )}
                  {copied ? "Copied" : "Copy Markdown"}
                </Button>
              )}
              <Button onClick={runBenchmarks} disabled={running}>
                {running ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <Play className="w-4 h-4 mr-2" />
                )}
                {running ? "Running..." : "Run Benchmarks"}
              </Button>
            </div>
          </div>

          {results.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-muted/20 p-10 text-center space-y-2">
              <BarChart3 className="w-8 h-8 mx-auto text-muted-foreground" />
              <p className="text-sm font-medium">
                Ready to compare official <code>react-markdown</code> vs{" "}
                <code>@m2d/react-markdown</code>
              </p>
              <p className="text-xs text-muted-foreground max-w-md mx-auto">
                Runs <code>renderToStaticMarkup</code> across prose, GFM tables,
                code blocks, consecutive raw HTML, and a 12-chunk recursive MDX
                tree (plus 1 warmup pass per scenario).
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="overflow-x-auto rounded-xl border border-border bg-card">
                <table className="w-full text-sm">
                  <thead className="bg-muted/40 border-b border-border text-xs uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="text-left py-3 px-4">Scenario</th>
                      <th className="text-right py-3 px-4">
                        official react-markdown
                      </th>
                      <th className="text-right py-3 px-4">@m2d server</th>
                      <th className="text-right py-3 px-4">@m2d client</th>
                      <th className="text-left py-3 px-4">Comparison</th>
                      <th className="text-right py-3 px-4">AST Chunks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {results.map((r) => (
                      <tr key={r.scenario} className="hover:bg-muted/20">
                        <td className="py-3 px-4 font-medium">{r.scenario}</td>
                        <td className="py-3 px-4 text-right font-mono">
                          {r.officialMs.toFixed(3)} ms
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-primary">
                          {r.m2dServerMs.toFixed(3)} ms
                        </td>
                        <td className="py-3 px-4 text-right font-mono">
                          {r.m2dClientMs.toFixed(3)} ms
                        </td>
                        <td className="py-3 px-4">
                          <Badge
                            variant={
                              r.winner === "m2d" ? "default" : "secondary"
                            }
                          >
                            {r.ratio}x{" "}
                            {r.winner === "m2d"
                              ? "faster (@m2d)"
                              : "slower (@m2d)"}
                          </Badge>
                        </td>
                        <td className="py-3 px-4 text-right font-mono">
                          {r.astChunks}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Relative bar visualization */}
              <div className="rounded-xl border border-border bg-card p-4 space-y-4">
                <div className="text-sm font-semibold">
                  Median Render Time (lower is better)
                </div>
                {results.map((r) => {
                  const max = Math.max(
                    r.officialMs,
                    r.m2dServerMs,
                    r.m2dClientMs,
                    0.001,
                  );
                  return (
                    <div key={r.scenario} className="space-y-1.5">
                      <div className="text-xs font-medium text-muted-foreground">
                        {r.scenario}
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="w-24 text-[11px] text-muted-foreground">
                            official
                          </span>
                          <div className="flex-1 h-2.5 bg-muted rounded-full overflow-hidden">
                            <div
                              className="h-full bg-slate-500 rounded-full"
                              style={{
                                width: `${Math.max((r.officialMs / max) * 100, 3)}%`,
                              }}
                            />
                          </div>
                          <span className="w-16 text-right text-[11px] font-mono">
                            {r.officialMs} ms
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="w-24 text-[11px] text-primary font-medium">
                            @m2d server
                          </span>
                          <div className="flex-1 h-2.5 bg-muted rounded-full overflow-hidden">
                            <div
                              className="h-full bg-primary rounded-full"
                              style={{
                                width: `${Math.max((r.m2dServerMs / max) * 100, 3)}%`,
                              }}
                            />
                          </div>
                          <span className="w-16 text-right text-[11px] font-mono text-primary font-medium">
                            {r.m2dServerMs} ms
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
