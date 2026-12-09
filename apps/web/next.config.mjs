import { createMDX } from "fumadocs-mdx/next";

const withMDX = createMDX();

const isStaticExport = process.env.GITHUB_PAGES === "true";

/** @type {import('next').NextConfig} */
const config = {
  ...(isStaticExport ? { output: "export" } : {}),
  reactStrictMode: true,
  trailingSlash: true,
  images: {
    unoptimized: true,
  },
  typescript: {
    // When deploying on Vercel, package DTS generation is skipped for fast builds;
    // full typechecking is handled in CI and local verification.
    ignoreBuildErrors: Boolean(process.env.VERCEL),
  },
};

export default withMDX(config);
