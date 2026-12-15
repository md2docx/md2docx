import path from "node:path";
import { createMDX } from "fumadocs-mdx/next";

const withMDX = createMDX();

const isStaticExport = process.env.GITHUB_PAGES === "true";
const skipDocs = Boolean(process.env.SKIP_DOCS);
const docsCollectionTarget = skipDocs
  ? "./src/lib/docs-dummy.ts"
  : "./src/lib/docs-full.ts";

/** @type {import('next').NextConfig} */
const config = {
  ...(isStaticExport ? { output: "export" } : {}),
  reactStrictMode: true,
  trailingSlash: true,
  serverExternalPackages: ["@napi-rs/canvas"],
  images: {
    unoptimized: true,
  },
  turbopack: {
    resolveAlias: {
      "@/lib/docs-collection": docsCollectionTarget,
    },
  },
  webpack: (webpackConfig) => {
    webpackConfig.resolve.alias["@/lib/docs-collection"] = path.resolve(
      import.meta.dirname,
      docsCollectionTarget,
    );
    return webpackConfig;
  },
  typescript: {
    // When deploying on Vercel, package DTS generation is skipped for fast builds;
    // full typechecking is handled in CI and local verification.
    ignoreBuildErrors: Boolean(process.env.VERCEL),
  },
};

export default withMDX(config);
