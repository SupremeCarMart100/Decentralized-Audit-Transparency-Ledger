import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true,
    // Run suites in isolated worker threads (forks) so container-heavy suites
    // can execute in parallel without sharing process state.
    pool: "forks",
    poolOptions: {
      forks: {
        singleFork: false,
      },
    },
    // Each top-level test file spins up its own set of containers. This is
    // intentional and required for true parallel execution: suites must not
    // share mutable infrastructure state.
    fileParallelism: true,
    maxWorkers: 4,
    // Integration tests take longer than unit tests; raise the default timeout.
    testTimeout: 180_000,
    hookTimeout: 240_000,
    teardownTimeout: 60_000,
    // A single retry helps absorb slow container cold-start without hiding
    // genuine regressions.
    retry: 0,
    // Sequential reporter keeps container logs readable.
    reporters: ["default"],
  },
});
