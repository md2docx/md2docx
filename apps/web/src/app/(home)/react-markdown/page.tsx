import type { Metadata } from "next";
import { Footer } from "@/components/footer";
import { ReactMarkdownDemo } from "@/components/react-markdown-demo";

export const metadata: Metadata = {
  title: "@m2d/react-markdown Demo & Benchmarks | md2docx",
  description:
    "Explore @m2d/react-markdown special cases (astRef preservation, recursive MDX, array children, Omit/Unwrap, raw HTML, plugins) and live in-browser benchmarks against official react-markdown.",
};

/**
 * Dedicated route showcasing @m2d/react-markdown edge cases and live benchmarks.
 */
export default function ReactMarkdownPage() {
  return (
    <main className="flex flex-col flex-1 w-full bg-background text-foreground antialiased">
      <div className="pt-12 pb-6 px-4 text-center border-b border-border/40 bg-muted/10">
        <div className="inline-flex items-center rounded-full border border-primary/20 bg-primary/10 px-3.5 py-1 text-xs font-semibold text-primary mb-3">
          @m2d/react-markdown
        </div>
        <h1 className="text-3xl md:text-5xl font-extrabold tracking-tight text-foreground mb-3">
          React Markdown Lab &amp; Benchmarks
        </h1>
        <p className="max-w-2xl mx-auto text-sm md:text-base text-muted-foreground leading-relaxed">
          Interactive showcase of <code>@m2d/react-markdown</code> special cases
          — shared <code>unified()</code> processors, <code>astRef</code>{" "}
          truncation, array children, <code>Omit</code>/<code>Unwrap</code>, raw
          HTML handling — plus live benchmarks against official{" "}
          <code>react-markdown</code>.
        </p>
      </div>

      <ReactMarkdownDemo />

      <Footer />
    </main>
  );
}
