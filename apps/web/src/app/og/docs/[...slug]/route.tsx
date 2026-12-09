import { generate as DefaultImage } from "fumadocs-ui/og";
import { notFound } from "next/navigation";
import { ImageResponse } from "next/og";
import { getPageImage, source } from "@/lib/source";

export const dynamic = "force-static";
export const revalidate = false;

export async function GET(
  _req: Request,
  { params }: RouteContext<"/og/docs/[...slug]">,
) {
  const { slug } = await params;
  const page = source.getPage(slug.slice(0, -1));
  if (!page) notFound();

  return new ImageResponse(
    <DefaultImage
      title={page.data.title}
      description={page.data.description}
      site="Md2Docx"
    />,
    {
      width: 1200,
      height: 630,
    },
  );
}

/**
 * Full SSG for OG images:
 * Pre-generates all documentation OG images at build time (zero ISR writes).
 */
export const dynamicParams = false;

export function generateStaticParams() {
  const pages =
    process.env.ISR === "true"
      ? source
          .getPages()
          .filter((p) => p.slugs.length === 0 || p.slugs[0] === "overview")
      : source.getPages();

  return pages.map((page) => ({
    lang: page.locale,
    slug: getPageImage(page).segments,
  }));
}
