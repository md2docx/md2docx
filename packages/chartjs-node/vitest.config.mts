import path from "node:path";
import { defineConfig } from "vitest/config";

// https://vitejs.dev/config/
export default defineConfig({
  resolve: {
    alias: {
      "@m2d/chartjs": path.resolve(
        import.meta.dirname,
        "../chartjs/src/index.ts",
      ),
    },
  },
  test: {
    environment: "node",
  },
});
