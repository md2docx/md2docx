import { docs } from "fumadocs-mdx:collections/server";
import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { createLimiter } from "@turboforge/cli-kit";
import type * as PageTree from "fumadocs-core/page-tree";
import { type InferPageType, loader } from "fumadocs-core/source";
import { lucideIconsPlugin } from "fumadocs-core/source/lucide-icons";
import { defaultPkgDir } from "@/meta.json";

const limiter = createLimiter(10);

export const PKG_MAX_VERSION = existsSync("content/docs")
  ? await readdir("content/docs")
      .then((dirs) =>
        Promise.all(
          dirs.toSorted().map((dir) =>
            limiter(async () => {
              const version = await readdir(`content/docs/${dir}`).then(
                (vDirs) =>
                  vDirs
                    .filter((vDir) => /^v\d+$/.test(vDir))
                    .toSorted(
                      (a, b) =>
                        parseInt(a.slice(1), 10) - parseInt(b.slice(1), 10),
                    )
                    .pop(),
              );
              return { dir, version };
            }),
          ),
        ),
      )
      .catch((err) => {
        console.error(err);
        return [];
      })
  : [];

export const DEFAULT_PKG_DIR = defaultPkgDir || PKG_MAX_VERSION[0]?.dir;

// See https://fumadocs.dev/docs/headless/source-api for more info
export const source = loader({
  baseUrl: "/docs",
  source: docs.toFumadocsSource(),
  plugins: [lucideIconsPlugin()],
  slugs: (file) => {
    const segments = file.path
      .replace(/\.mdx?$/g, "")
      .split(/[\\/]/)
      .filter((seg) => seg !== "index" && !/^\(.*\)$/.test(seg));

    if (
      segments[1] ===
      PKG_MAX_VERSION.find(({ dir }) => dir === segments[0])?.version
    ) {
      segments.splice(1, 1);
    }

    return segments[0] === DEFAULT_PKG_DIR ? segments.slice(1) : segments;
  },
});

export function getPageImage(page: InferPageType<typeof source>) {
  const segments = [...page.slugs, "image.png"];

  return {
    segments,
    url: `/og/docs/${segments.join("/")}`,
  };
}

export async function getLLMText(page: InferPageType<typeof source>) {
  const processed = await page.data.getText("processed");

  return `# ${page.data.title}

${processed}`;
}

const otherPkgDirs = PKG_MAX_VERSION.map((p) => p.dir).filter(
  (dir) => dir !== DEFAULT_PKG_DIR,
);

const findFirstPageUrl = (node: PageTree.Node): string | undefined => {
  if (node.type === "page") return node.url;
  if (node.type === "folder") {
    if (node.index) return node.index.url;
    for (const child of node.children) {
      const found = findFirstPageUrl(child);
      if (found) return found;
    }
  }
  return undefined;
};

const matchesPackageDir = (url: string, pkgDir: string): boolean => {
  if (pkgDir !== DEFAULT_PKG_DIR) {
    return url === `/docs/${pkgDir}` || url.startsWith(`/docs/${pkgDir}/`);
  }
  return (
    url === "/docs" ||
    (url.startsWith("/docs/") &&
      !otherPkgDirs.some(
        (dir) => url === `/docs/${dir}` || url.startsWith(`/docs/${dir}/`),
      ))
  );
};

let cachedFullTree: PageTree.Root | null = null;
const scopedTreeCache = new Map<string, PageTree.Root>();

/**
 * Returns a PageTree scoped to the single package corresponding to `slug`,
 * avoiding serializing all packages' trees into every static page.
 */
export function getScopedPageTree(slug?: string[]): PageTree.Root {
  const pkgDir =
    slug?.length && otherPkgDirs.includes(slug[0])
      ? slug[0]
      : DEFAULT_PKG_DIR || "";

  const cached = scopedTreeCache.get(pkgDir);
  if (cached) return cached;

  if (!cachedFullTree) {
    cachedFullTree = source.getPageTree();
  }

  const matchedFolder = cachedFullTree.children.find((node) => {
    const url = findFirstPageUrl(node);
    return url ? matchesPackageDir(url, pkgDir) : false;
  });

  const scoped: PageTree.Root = matchedFolder
    ? { name: cachedFullTree.name, children: [matchedFolder] }
    : cachedFullTree;

  scopedTreeCache.set(pkgDir, scoped);
  return scoped;
}
