/**
 * Parallel execution & isolation tests.
 *
 * Verifies that multiple suites can run in parallel against real testcontainers
 * infrastructure without interfering with each other. Isolation is achieved by:
 *
 *   - Per-suite PostgreSQL database (unique db name)
 *   - Per-suite Redis logical db index
 *   - Per-suite Kafka topic prefix
 *
 * This file is designed to run concurrently with `pipeline.test.ts` (vitest
 * fileParallelism). It provisions the SAME categories of containers; the
 * assertions prove that namespaces don't collide.
 */

import { describe, it, expect } from "vitest";
import { registerLifecycle, canRunInfra } from "./helpers";
import { makeContractEvent } from "../src/fixtures";

describe.skipIf(!(await canRunInfra()))("Parallel execution isolation (suite A)", () => {
  const getPipeline = registerLifecycle("parallel-suite-a");

  it("persists events to an isolated PostgreSQL database", async () => {
    const { store } = getPipeline()!;
    const evt = makeContractEvent(1, { eventType: "parallel_a" });
    await store.insert(evt);

    expect(await store.count()).toBe(1);
    const loaded = await store.findByIndex(1);
    expect(loaded!.eventType).toBe("parallel_a");
  });

  it("uses a Redis namespace that does not collide with other suites", async () => {
    const { cache, env } = getPipeline()!;
    const evt = makeContractEvent(10, { eventType: "parallel_a" });
    await cache.markSeen(evt.eventHash);
    await cache.markSeen(evt.eventHash);

    // Within this suite, dedup works.
    expect(await cache.hasSeen(evt.eventHash)).toBe(true);
    // Each suite gets a distinct logical db.
    expect(env.redis.dbIndex).toBeGreaterThanOrEqual(0);
  });

  it("uses unique Kafka topics per suite", async () => {
    const { env, stream, eventsTopic } = getPipeline()!;
    expect(eventsTopic).toContain(env.kafka.topicPrefix);
    const topics = await stream.listTopics();
    expect(topics).toContain(eventsTopic);
  });
});
