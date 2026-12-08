import type { Metadata } from "next";

const BLOG_BASE = "https://mayankchaudhari.com/blog";

interface BlogPostItem {
  slug: string;
  title: string;
  description: string;
  date: string;
  series: "v2" | "v1";
  tags: string[];
  webpId: string;
}

const POSTS: BlogPostItem[] = [
  // md2docx v2 Series
  {
    slug: "md2docx-v2-universal-ast-wasm",
    title:
      "md2docx v2: Native Multi-Section ASTs, WASM SVG Rasterization, and Adaptive Layouts",
    description:
      "Complete tour of md2docx v2: single-object ToDocxOptions, native SectionNode multi-section ASTs, @m2d/image-wasm via @svg-fns/resvg-wasm, adaptive autoLayout, and peerDependencies decoupling.",
    date: "2026-12-07",
    series: "v2",
    tags: ["v2", "WebAssembly", "OpenXML", "AST"],
    webpId: "1EiTAhWTpDWIAwFyxkjxaDFXSkuKCDrsF",
  },
  {
    slug: "multi-section-docx-asts-remark-section",
    title: "Compiling Multi-Section Word Documents from a Single Markdown AST",
    description:
      "How @m2d/core and @m2d/remark-section compile multi-section Word documents with landscape appendices, custom margins, and suppressed headers from a single Markdown AST.",
    date: "2026-12-10",
    series: "v2",
    tags: ["v2", "Sections", "OpenXML", "Markdown"],
    webpId: "1CiBqXjydIkPLd8LwQoSVy1qONNoZTzIL",
  },
  {
    slug: "universal-svg-rasterization-resvg-wasm",
    title:
      "Zero-Native-Binary SVG Rasterization Across Browsers, Edge Workers, and Node",
    description:
      "Deep-dive into @svg-fns/resvg-wasm (0.1.0), @svg-fns/svg2img (0.3.0), @svg-fns/layout (0.2.1), and @m2d/image-wasm for universal SVG rasterization.",
    date: "2026-12-14",
    series: "v2",
    tags: ["v2", "WebAssembly", "SVG", "Edge"],
    webpId: "1Qfs_TxGvBGhq9G2Uq-ki2DaRUdpRQwlG",
  },
  {
    slug: "adaptive-auto-layout-and-math-omml-v2",
    title:
      "Adaptive Table Scaling, LaTeX Matrices in OMML, and Linear-Time Security Hardening",
    description:
      "Explore adaptive autoLayout for wide tables and images, LaTeX matrix/aligned/cases OMML compilation, GFM callouts, @m2d/cache v2, and linear-time parser hardening.",
    date: "2026-12-17",
    series: "v2",
    tags: ["v2", "AutoLayout", "OMML", "Security"],
    webpId: "1Qp9a_F8O70WnnP5IB7Rm4g_eYQdeuZUI",
  },
  // Foundational Architecture Series (v1)
  {
    slug: "markdown-to-docx-for-genai-applications",
    title: "Markdown-to-DOCX for GenAI Applications",
    description:
      "Turning LLM-streamed Markdown into production Word documents directly inside browser memory with zero server roundtrips.",
    date: "2026-12-01",
    series: "v1",
    tags: ["GenAI", "Client-Side", "OpenXML"],
    webpId: "12DxDT4AeiSn3x72nJ4bH643oxLRk0agR",
  },
  {
    slug: "beyond-basic-markdown-word-mathml-tables",
    title: "Beyond Basic Markdown: Word MathML, Tables, & Metadata",
    description:
      "Compiling LaTeX into editable Office Math Markup Language (OMML), enforcing repeating headers and anti-split rows in OpenXML tables, and repairing unclosed frontmatter.",
    date: "2026-11-27",
    series: "v1",
    tags: ["OMML", "Tables", "Frontmatter"],
    webpId: "10IpA-1A8VW1Ah3LfhN5hgFHfyy5aUHra",
  },
  {
    slug: "designing-an-extensible-plugin-ecosystem",
    title:
      "Designing an Extensible Plugin Ecosystem for OpenXML Document Generation",
    description:
      "How @m2d/core uses a typed micro-kernel plugin architecture with lifecycle hooks and sentinel AST mutation to decouple AST traversal from OpenXML packing.",
    date: "2026-11-24",
    series: "v1",
    tags: ["Plugins", "Architecture", "TypeScript"],
    webpId: "1blzNQi1eDH4erMhX7c6Or_xMAc84A17v",
  },
  {
    slug: "rendering-mermaid-across-runtimes",
    title: "Rendering Mermaid Diagrams Across Runtimes",
    description:
      "Splitting browser Canvas and headless Node SVG-to-PNG rasterization while keeping the AST visitor identical.",
    date: "2026-11-20",
    series: "v1",
    tags: ["Mermaid", "Canvas", "Node.js"],
    webpId: "1oE75gCDS4c3NcS_ebmdR3nHHNAHN3bdo",
  },
  {
    slug: "building-a-markdown-to-docx-compiler",
    title: "Building a Markdown-to-DOCX Compiler: ASTs over String Hacks",
    description:
      "Why string interpolation and regex fail on OpenXML, and how unified MDAST visitor passes create deterministic Word documents.",
    date: "2026-11-17",
    series: "v1",
    tags: ["Compilers", "AST", "MDAST"],
    webpId: "1YJ1gSJZhQ8k5HBpIjDPn-prLTRxpDB2e",
  },
  {
    slug: "tiptap-to-docx-client-side",
    title: "Tiptap-to-DOCX Client-Side: Zero-Cloud Word Export",
    description:
      "Building @m2d/tiptap for 100% client-side Microsoft Word export from ProseMirror/Tiptap with deterministic frontmatter recovery.",
    date: "2026-11-12",
    series: "v1",
    tags: ["Tiptap", "ProseMirror", "Client-Side"],
    webpId: "1STTKstZJLbsYl0RTrorlQDo-P_CqC91s",
  },
  {
    slug: "from-fragmented-repositories-to-modern-monorepo",
    title:
      "From Fragmented Repositories to a Modern TypeScript Monorepo: The Evolution of md2docx",
    description:
      "How md2docx consolidated 20+ fragmented packages into a high-velocity TypeScript monorepo using Turboforge, Node 24 type-stripping, and Biome.",
    date: "2026-11-10",
    series: "v1",
    tags: ["Monorepo", "Turboforge", "Biome"],
    webpId: "143IGZ45Hi4-5zd1cydiNJrSDYM6VE8ei",
  },
];

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "Engineering Blog | Md2Docx",
  description:
    "Architecture deep-dives on md2docx v2, multi-section OpenXML ASTs, WebAssembly SVG rasterization, and client-side Word compilation.",
};

function PostGrid({ items }: { items: BlogPostItem[] }) {
  return (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((post) => (
        <a
          key={post.slug}
          href={`${BLOG_BASE}/${post.slug}`}
          target="_blank"
          rel="noopener noreferrer"
          className="group flex flex-col overflow-hidden rounded-xl border border-fd-border bg-fd-card transition hover:border-fd-primary/60 hover:shadow-lg"
        >
          <div className="aspect-video w-full overflow-hidden bg-fd-muted">
            <img
              src={`https://lh3.googleusercontent.com/d/${post.webpId}=w800`}
              alt={post.title}
              loading="lazy"
              className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
            />
          </div>
          <div className="flex flex-1 flex-col p-5">
            <div className="mb-2 flex items-center justify-between text-xs text-fd-muted-foreground">
              <span className="rounded-full border border-fd-border px-2 py-0.5 font-medium">
                {post.series === "v2" ? "v2 Series" : "v1 Architecture"}
              </span>
              <time dateTime={post.date}>{post.date}</time>
            </div>
            <h3 className="mb-2 text-lg font-semibold leading-snug text-fd-foreground group-hover:text-fd-primary">
              {post.title}
            </h3>
            <p className="mb-4 line-clamp-3 flex-1 text-sm text-fd-muted-foreground">
              {post.description}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {post.tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded bg-fd-secondary px-2 py-0.5 text-xs text-fd-secondary-foreground"
                >
                  {tag}
                </span>
              ))}
            </div>
          </div>
        </a>
      ))}
    </div>
  );
}

export default function BlogShowcasePage() {
  const v2Posts = POSTS.filter((p) => p.series === "v2");
  const v1Posts = POSTS.filter((p) => p.series === "v1");

  return (
    <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:py-16">
      <div className="mb-12 max-w-3xl">
        <h1 className="mb-3 text-3xl font-bold tracking-tight sm:text-4xl">
          md2docx Engineering Blog
        </h1>
        <p className="text-base text-fd-muted-foreground sm:text-lg">
          Architecture deep-dives, benchmarks, and compiler notes published on{" "}
          <a
            href={BLOG_BASE}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-fd-primary underline underline-offset-4"
          >
            mayankchaudhari.com/blog
          </a>
          .
        </p>
      </div>

      <section className="mb-14">
        <h2 className="mb-6 text-xl font-semibold tracking-tight">
          md2docx v2 &amp; WASM Series
        </h2>
        <PostGrid items={v2Posts} />
      </section>

      <section>
        <h2 className="mb-6 text-xl font-semibold tracking-tight">
          Core Compiler &amp; Ecosystem Series
        </h2>
        <PostGrid items={v1Posts} />
      </section>
    </main>
  );
}
