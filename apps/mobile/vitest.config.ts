import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

export default defineConfig({
  resolve: {
    alias: {
      "@expo/vector-icons": resolve(dirname(fileURLToPath(import.meta.url)), "src/test/expo-vector-icons.tsx"),
      "@flaude/contracts": resolve(rootDir, "packages/contracts/src/index.ts"),
      "@flaude/db": resolve(rootDir, "packages/db/src/index.ts"),
      "@flaude/execution": resolve(rootDir, "packages/execution/src/index.ts"),
      "@flaude/orchestrator": resolve(rootDir, "packages/orchestrator/src/index.ts"),
      "@flaude/push": resolve(rootDir, "packages/push/src/index.ts"),
      "@flaude/runtime": resolve(rootDir, "packages/runtime/src/index.ts"),
      "@flaude/security": resolve(rootDir, "packages/security/src/index.ts"),
      "@flaude/storage": resolve(rootDir, "packages/storage/src/index.ts"),
      "react-native": "react-native-web",
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    setupFiles: [resolve(dirname(fileURLToPath(import.meta.url)), "src/test/setup.ts")],
  },
});
