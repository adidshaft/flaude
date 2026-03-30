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
      include: ["apps/mobile/src/**/*.test.ts"],
      name: "mobile",
      root: ".",
    },
  },
  {
    test: {
      include: ["apps/sandbox/src/**/*.test.ts"],
      name: "sandbox",
      root: ".",
    },
  },
  {
    test: {
      include: ["apps/worker/src/**/*.test.ts"],
      name: "worker",
      root: ".",
    },
  },
  {
    test: {
      include: ["packages/db/src/**/*.test.ts"],
      name: "db",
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
      include: ["packages/push/src/**/*.test.ts"],
      name: "push",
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
