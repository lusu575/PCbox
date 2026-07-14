import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  resolve: {
    // Vitest runs in a restricted Windows process where Vite cannot probe `net use`.
    // Preserve pnpm links only for tests; production keeps normal realpath deduplication.
    preserveSymlinks: mode === "test",
  },
  build: {
    target: "es2022",
    sourcemap: true,
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: "./src/test/setup.ts",
    css: true,
  },
}));
