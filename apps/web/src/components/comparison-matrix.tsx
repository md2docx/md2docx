import { ArrowRight, Check, Gauge } from "lucide-react";
import Link from "next/link";

const matrix = [
  {
    feature: "Runs 100% in Browser",
    md2docx: "Yes (0ms network, full privacy)",
    remarkDocx: "Yes (single package)",
    pandoc: "No (native binary required)",
    docxJs: "Yes (client-side only)",
  },
  {
    feature: "Architecture & Tree-Shaking",
    md2docx: "Modular @m2d/* plugins + umbrella",
    remarkDocx: "Single monolithic remark plugin",
    pandoc: "Monolithic CLI binary",
    docxJs: "Manual imperative API",
  },
  {
    feature: "LaTeX Equations to OMML",
    md2docx: "Native Word Math elements",
    remarkDocx: "Native Word Math elements",
    pandoc: "Requires LaTeX engine",
    docxJs: "Manual MathRuns required",
  },
  {
    feature: "Mermaid & Diagrams",
    md2docx: "pele / beautiful-mermaid + LLM auto-heal + codeToImage",
    remarkDocx: "pele + codeToImagePlugin",
    pandoc: "Requires external filter / CLI",
    docxJs: "Manual image buffers",
  },
  {
    feature: "HTML/CSS & React AST",
    md2docx: "@m2d/html(-node) CSS + @m2d/react-markdown",
    remarkDocx: "Basic inline HTML via docx/html",
    pandoc: "HTML reader",
    docxJs: "None",
  },
  {
    feature: "Persistent Caching & AutoLayout",
    md2docx: "@m2d/cache + wide-table auto-rotate/scale",
    remarkDocx: "None built-in",
    pandoc: "None",
    docxJs: "None",
  },
  {
    feature: "Serverless & Edge Ready",
    md2docx: "Lightweight (~35-40kB core)",
    remarkDocx: "Lightweight (~269 KiB pele + core)",
    pandoc: "Heavy container footprint",
    docxJs: "Lightweight",
  },
];

export const ComparisonMatrix = () => {
  return (
    <section className="py-24 bg-background">
      <div className="container mx-auto px-4 max-w-6xl">
        <div className="text-center mb-16">
          <div className="inline-flex items-center rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary mb-4">
            Feature Comparison
          </div>
          <h2 className="text-3xl md:text-4xl font-extrabold tracking-tight text-foreground mb-4">
            How Md2Docx Compares
          </h2>
          <p className="text-muted-foreground text-lg max-w-2xl mx-auto">
            See how Md2Docx stacks up against Unified ecosystem peers like{" "}
            <a
              href="https://github.com/inokawa/remark-docx"
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary hover:underline font-medium"
            >
              inokawa/remark-docx
            </a>
            , traditional CLI binaries, and imperative libraries.
          </p>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-border/60 shadow-sm bg-card">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th className="py-4 px-6 font-semibold text-foreground text-sm">
                  Feature / Capability
                </th>
                <th className="py-4 px-6 font-bold text-primary text-sm bg-primary/5">
                  Md2Docx (@m2d/*)
                </th>
                <th className="py-4 px-6 font-medium text-muted-foreground text-sm">
                  inokawa/remark-docx
                </th>
                <th className="py-4 px-6 font-medium text-muted-foreground text-sm">
                  Pandoc
                </th>
                <th className="py-4 px-6 font-medium text-muted-foreground text-sm">
                  docx.js alone
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40 text-sm">
              {matrix.map((row) => (
                <tr
                  key={row.feature}
                  className="hover:bg-muted/20 transition-colors"
                >
                  <td className="py-4 px-6 font-medium text-foreground">
                    {row.feature}
                  </td>
                  <td className="py-4 px-6 font-semibold text-primary bg-primary/5 flex items-center gap-1.5">
                    <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span>{row.md2docx}</span>
                  </td>
                  <td className="py-4 px-6 text-muted-foreground">
                    {row.remarkDocx}
                  </td>
                  <td className="py-4 px-6 text-muted-foreground">
                    {row.pandoc}
                  </td>
                  <td className="py-4 px-6 text-muted-foreground">
                    {row.docxJs}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Verified In-Browser Benchmark Highlights */}
        <div className="mt-10 rounded-2xl border border-primary/20 bg-primary/5 p-6 md:p-8">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-primary mb-1">
                <Gauge className="w-3.5 h-3.5" />
                <span>Verified In-Browser Benchmarks</span>
              </div>
              <h3 className="text-xl font-bold text-foreground">
                Full-Fidelity Compilation Without Blocking the UI
              </h3>
              <p className="text-sm text-muted-foreground mt-1">
                Measured on the full{" "}
                <code className="text-xs font-mono">sample.md</code> showcase
                against <code className="text-xs font-mono">remark-docx</code>{" "}
                with all plugins enabled (Mermaid, Shiki, ToC, Images).
              </p>
            </div>
            <Link
              href="/benchmarks"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 transition-colors shrink-0 w-fit"
            >
              <span>Run Live Benchmarks</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-xl border border-border/60 bg-card p-4">
              <div className="text-2xl font-extrabold text-primary">3.6×</div>
              <div className="text-sm font-semibold text-foreground mt-0.5">
                Richer Full-Doc Fidelity
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                1,836 KB vs 506 KB output on{" "}
                <code className="text-[11px] font-mono">sample.md</code> —
                renders Chart.js, CSS HTML tables, AutoLayout &amp; section
                breaks.
              </p>
            </div>
            <div className="rounded-xl border border-border/60 bg-card p-4">
              <div className="text-2xl font-extrabold text-primary">3.0×</div>
              <div className="text-sm font-semibold text-foreground mt-0.5">
                Less Main-Thread Blocking
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                118 ms Total Blocking Time (
                <code className="text-[11px] font-mono">@m2d/md2docx</code>) vs
                352 ms with{" "}
                <code className="text-[11px] font-mono">remark-docx</code> full
                plugins.
              </p>
            </div>
            <div className="rounded-xl border border-border/60 bg-card p-4">
              <div className="text-2xl font-extrabold text-primary">3.2×</div>
              <div className="text-sm font-semibold text-foreground mt-0.5">
                Faster Cached Re-Exports
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                179 ms (
                <code className="text-[11px] font-mono">@m2d/remark-docx</code>)
                vs 571 ms (
                <code className="text-[11px] font-mono">remark-docx</code>) on
                repeat <code className="text-[11px] font-mono">sample.md</code>{" "}
                runs via{" "}
                <code className="text-[11px] font-mono">@m2d/cache</code>.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
