import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    alias: {
      "@m2d/core": resolve(import.meta.dirname, "../../packages/core/src"),
      "@m2d/mdast": resolve(import.meta.dirname, "../../packages/mdast/src"),
      "@m2d/mermaid-pele": resolve(
        import.meta.dirname,
        "../../packages/mermaid-pele/src",
      ),
      "@m2d/remark-docx-node": resolve(
        import.meta.dirname,
        "../../packages/remark-docx-node/src",
      ),
    },
  },
  test: {
    environment: "node",
  },
});
