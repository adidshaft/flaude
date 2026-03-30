import { defineWorkspace } from "vitest/config";

export default defineWorkspace([
  {
    test: {
      include: ["apps/api/src/**/*.test.ts"],
      name: "api",
      root: ".",
    },
  },
  {
    test: {
      include: ["packages/execution/src/**/*.test.ts"],
      name: "execution",
      root: ".",
    },
  },
  {
    test: {
      include: ["packages/orchestrator/src/**/*.test.ts"],
      name: "orchestrator",
      root: ".",
    },
  },
  {
    test: {
      include: ["packages/runtime/src/**/*.test.ts"],
      name: "runtime",
      root: ".",
    },
  },
  {
    test: {
      include: ["packages/security/src/**/*.test.ts"],
      name: "security",
      root: ".",
    },
  },
  {
    test: {
      include: ["packages/storage/src/**/*.test.ts"],
      name: "storage",
      root: ".",
    },
  },
]);
