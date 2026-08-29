/**
 * Docker availability helper.
 *
 * The testcontainers suites require a running Docker daemon. When it is
 * unavailable (e.g. local dev without Docker) the harness reports the suite
 * as skipped rather than failing, unless TESTCONTAINERS_REQUIRED=true.
 */

import { spawn } from "child_process";

let cached: boolean | null = null;

export async function isDockerAvailable(): Promise<boolean> {
  if (cached !== null) return cached;
  cached = await probe();
  return cached;
}

function probe(): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn("docker", ["info"], { stdio: "ignore" });
    const timer = setTimeout(() => {
      child.kill();
      resolve(false);
    }, 10_000);
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve(code === 0);
    });
    child.on("error", () => {
      clearTimeout(timer);
      resolve(false);
    });
  });
}

/** When true, tests must run and fail if Docker is missing. */
export function isRequired(): boolean {
  return process.env.TESTCONTAINERS_REQUIRED !== "false";
}
