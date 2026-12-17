import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const resolve = {
  alias: { "@": path("./src"), "server-only": path("./tests/helpers/empty.ts") },
};

export default defineConfig({
  test: {
    projects: [
      {
        resolve,
        test: {
          name: "node",
          environment: "node",
          include: ["tests/{unit,integration}/**/*.test.ts"],
          testTimeout: 20_000,
          hookTimeout: 180_000,
        },
      },
      {
        plugins: [react()],
        resolve,
        test: { name: "ui", environment: "jsdom", include: ["tests/component/**/*.test.tsx"] },
      },
    ],
  },
});
