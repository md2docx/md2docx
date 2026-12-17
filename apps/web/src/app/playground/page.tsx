import type { Metadata } from "next";
import PlaygroundClient from "./playground-client";

export const metadata: Metadata = {
  title: "Online Markdown to Word (.docx) Playground",
  description:
    "Convert Markdown, GFM tables, LaTeX math equations, Mermaid diagrams, and Chart.js charts into native Microsoft Word (.docx) documents directly in your browser with zero server uploads.",
  alternates: {
    canonical: "/playground",
  },
  openGraph: {
    title: "Online Markdown to Word (.docx) Playground | Md2Docx",
    description:
      "Interactive client-side Markdown to DOCX workbench with live AST inspection, plugin options, and zero-server privacy.",
    url: "/playground",
  },
};

const playgroundJsonLd = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: "Md2Docx Online Markdown to Word Playground",
  url: "https://md2docx.js.org/playground",
  applicationCategory: "DeveloperApplication",
  operatingSystem: "Any (Web Browser)",
  browserRequirements: "Requires JavaScript and WebAssembly",
  offers: {
    "@type": "Offer",
    price: "0",
    priceCurrency: "USD",
  },
  description:
    "Client-side Markdown to Microsoft Word (.docx) converter supporting GFM tables, OMML math, Mermaid diagrams, and customizable Unified/MDAST plugins.",
};

/**
 * Server Component wrapper for `/playground`, providing route metadata and WebApplication structured data.
 */
export default function PlaygroundPage() {
  return (
    <>
      <script type="application/ld+json">
        {JSON.stringify(playgroundJsonLd)}
      </script>
      <PlaygroundClient />
    </>
  );
}
