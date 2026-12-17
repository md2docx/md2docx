import { Callout } from "fumadocs-ui/components/callout";
import { DocsLayout } from "fumadocs-ui/layouts/docs";
import {
  DocsBody,
  DocsDescription,
  DocsPage,
  DocsTitle,
} from "fumadocs-ui/layouts/docs/page";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { LLMCopyButton, ViewOptions } from "@/components/ai/page-actions";
import { getRootToggleOptions } from "@/lib/docs-nav";
import { baseOptions } from "@/lib/layout.shared";
import {
  DEFAULT_PKG_DIR,
  getPageImage,
  getScopedPageTree,
  PKG_MAX_VERSION,
  source,
} from "@/lib/source";
import { formatLastUpdated } from "@/lib/utils";
import { getMDXComponents } from "@/mdx-components";

const GIT_CONFIG = {
  user: "md2docx",
  repo: "md2docx",
  branch: "main",
};

const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://md2docx.js.org";

/**
 * Builds BreadcrumbList and TechArticle JSON-LD structured data for a documentation page.
 */
const buildDocsJsonLd = (
  slugSegments: string[] | undefined,
  pageUrl: string,
  title: string,
  description: string | undefined,
  lastModified: Date | string | undefined,
) => {
  const segments = slugSegments ?? [];
  const breadcrumbItems = [
    {
      "@type": "ListItem",
      position: 1,
      name: "Home",
      item: BASE_URL,
    },
    {
      "@type": "ListItem",
      position: 2,
      name: "Docs",
      item: `${BASE_URL}/docs`,
    },
    ...segments.map((segment, index) => ({
      "@type": "ListItem",
      position: index + 3,
      name: segment,
      item: `${BASE_URL}/docs/${segments.slice(0, index + 1).join("/")}`,
    })),
  ];

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: breadcrumbItems,
      },
      {
        "@type": "TechArticle",
        headline: title,
        description: description ?? title,
        url: `${BASE_URL}${pageUrl}`,
        ...(lastModified
          ? { dateModified: new Date(lastModified).toISOString() }
          : {}),
        author: {
          "@type": "Person",
          name: "Mayank Kumar Chaudhari",
          url: "https://github.com/mayank1513",
        },
        publisher: {
          "@type": "Organization",
          name: "Md2Docx",
          url: BASE_URL,
        },
      },
    ],
  };
};

export default async function Page(props: PageProps<"/docs/[[...slug]]">) {
  const params = await props.params;
  const page = source.getPage(params.slug);
  if (!page) {
    if (!params.slug?.length || params.slug[0] === DEFAULT_PKG_DIR) {
      redirect(`/docs/overview`);
    } else if (params.slug?.length === 1 && params.slug[0] !== "overview") {
      redirect(`/docs/${params.slug[0]}/overview`);
    } else {
      notFound();
    }
  }

  const scopedTree = getScopedPageTree(params.slug);
  const toggleOptions = await getRootToggleOptions();

  const _lastSegment = params.slug?.at(-1) ?? "";

  const MDX = page.data.body;

  const markdownUrl = `/llms.mdx${page.url}.mdx`;
  const docsJsonLd = buildDocsJsonLd(
    params.slug,
    page.url,
    page.data.title,
    page.data.description,
    page.data.lastModified,
  );
  return (
    <DocsLayout
      tree={scopedTree}
      {...baseOptions()}
      links={[]}
      tabs={toggleOptions}
    >
      <script type="application/ld+json">{JSON.stringify(docsJsonLd)}</script>
      <DocsPage toc={page.data.toc} full={page.data.full}>
        <DocsTitle>{page.data.title}</DocsTitle>
        {page.data.lastModified && (
          <p className="text-sm text-muted-foreground -mt-4 mb-2">
            Updated {formatLastUpdated(page.data.lastModified)}
          </p>
        )}
        <DocsDescription className="mb-0">
          {page.data.description}
        </DocsDescription>
        <div className="flex flex-row gap-2 items-center border-b pb-6">
          <LLMCopyButton {...{ markdownUrl }} />
          <ViewOptions
            {...{ markdownUrl }}
            // update it to match your repo
            githubUrl={
              page.data.editURL ||
              `https://github.com/${GIT_CONFIG.user}/${GIT_CONFIG.repo}/blob/${GIT_CONFIG.branch}/docs/content/docs/${page.path}`
            }
          />
        </div>
        <DocsBody>
          <MDX
            components={getMDXComponents({
              // this allows you to link to other pages with relative file paths
              a: ({ href, ...props }) => {
                if (href?.startsWith("http")) {
                  return (
                    <a
                      {...props}
                      href={href.replace(
                        "/blob/main/",
                        `/blob/${page.data.commitHash ?? GIT_CONFIG.branch}/`,
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                    />
                  );
                }
                const cleanedHref =
                  href?.replace(/index\.mdx?/, "")?.replace(/\.mdx?$/, "") ??
                  "";
                return <Link {...props} href={cleanedHref} />;
              },
              // @ts-expect-error -- ok
              // biome-ignore lint/complexity/noUselessFragments: Required to suppress default icon
              blockquote: (props) => <Callout {...props} icon={<></>} />,
            })}
          />
        </DocsBody>
      </DocsPage>
    </DocsLayout>
  );
}

/**
 * Full SSG at build time:
 * - Pre-render all documentation pages in generateStaticParams.
 * - Reject unknown slugs with a static 404 (zero on-demand ISR writes).
 */
export const dynamicParams = false;
export const revalidate = false;

export async function generateStaticParams() {
  const entryParams = [
    { slug: [] },
    { slug: ["overview"] },
    { slug: ["getting-started"] },
    ...PKG_MAX_VERSION.map((pkg) => ({
      slug: [pkg.dir],
    })),
  ];

  if (process.env.ISR === "true") {
    return entryParams;
  }

  return [...entryParams, ...source.generateParams()];
}

export async function generateMetadata(
  props: PageProps<"/docs/[[...slug]]">,
): Promise<Metadata> {
  const params = await props.params;
  const page = source.getPage(params.slug);
  if (!page) {
    if (
      !params.slug?.length ||
      params.slug[0] === DEFAULT_PKG_DIR ||
      (params.slug?.length === 1 && params.slug[0] !== "overview")
    ) {
      return {};
    }
    notFound();
  }

  return {
    title: page.data.title,
    description: page.data.description,
    alternates: {
      canonical: page.url,
    },
    openGraph: {
      title: `${page.data.title} | Md2Docx`,
      description: page.data.description,
      images: getPageImage(page).url,
    },
  };
}
