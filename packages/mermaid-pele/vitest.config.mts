import path from "node:path";
import { defineConfig } from "vitest/config";

// https://vitejs.dev/config/
export default defineConfig({
  resolve: {
    alias: {
      "@m2d/core/utils": path.resolve(
        import.meta.dirname,
        "../core/src/utils.ts",
      ),
      "@m2d/core": path.resolve(import.meta.dirname, "../core/src/index.ts"),
      "@m2d/mdast": path.resolve(import.meta.dirname, "../mdast/src/index.ts"),
    },
  },
  test: {
    environment: "node",
  },
});
