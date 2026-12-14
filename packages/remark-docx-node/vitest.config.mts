import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@m2d/chartjs": path.resolve(
        import.meta.dirname,
        "../chartjs/src/index.ts",
      ),
      "@m2d/chartjs-node": path.resolve(
        import.meta.dirname,
        "../chartjs-node/src/index.ts",
      ),
    },
  },
  test: {
    environment: "node",
  },
});
