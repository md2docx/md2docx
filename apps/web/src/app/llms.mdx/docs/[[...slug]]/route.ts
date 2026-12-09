import { notFound } from "next/navigation";
import { getLLMText, source } from "@/lib/source";

export const dynamic = "force-static";
export const revalidate = false;

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ slug?: string[] }> },
) {
  const { slug } = await params;

  const lastParam = slug?.[slug.length - 1];
  let fetchSlug = slug;
  if (lastParam?.endsWith(".mdx")) {
    fetchSlug = [...(slug || [])];
    fetchSlug[fetchSlug.length - 1] = lastParam.replace(/\.mdx$/, "");
  }

  const page = source.getPage(fetchSlug);
  if (!page) notFound();

  return new Response(await getLLMText(page), {
    headers: {
      "Content-Type": "text/markdown",
    },
  });
}

/**
 * Full SSG for LLM documentation endpoints:
 * Pre-generates all documentation markdown endpoints at build time (zero ISR writes).
 */
export const dynamicParams = false;

export function generateStaticParams() {
  if (process.env.ISR === "true") {
    return [{ slug: ["overview.mdx"] }, { slug: ["getting-started.mdx"] }];
  }

  return source.getPages().map((page) => {
    if (page.slugs.length === 0) return { slug: [] };
    const slug = [...page.slugs];
    slug[slug.length - 1] = `${slug[slug.length - 1]}.mdx`;
    return { slug };
  });
}
