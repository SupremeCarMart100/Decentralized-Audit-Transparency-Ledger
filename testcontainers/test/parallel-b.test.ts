/**
 * Parallel execution & isolation tests (suite B).
 *
 * Runs concurrently with `parallel-a.test.ts` and `pipeline.test.ts` to prove
 * that parallel suites stay isolated across PostgreSQL, Redis, and Kafka.
 */

import { describe, it, expect } from "vitest";
import { registerLifecycle, canRunInfra } from "./helpers";
import { makeContractEvent } from "../src/fixtures";

describe.skipIf(!(await canRunInfra()))("Parallel execution isolation (suite B)", () => {
  const getPipeline = registerLifecycle("parallel-suite-b");

  it("persists events to an isolated PostgreSQL database", async () => {
    const { store } = getPipeline()!;
    const evt = makeContractEvent(1, { eventType: "parallel_b" });
    await store.insert(evt);

    expect(await store.count()).toBe(1);
    const loaded = await store.findByIndex(1);
    expect(loaded!.eventType).toBe("parallel_b");
  });

  it("ensures suite A and suite B databases are distinct", async () => {
    const { env } = getPipeline()!;
    // Each suite writes to its own database derived from its suite name.
    expect(env.postgres.database).toBe("audit_parallel_suite_b");
  });

  it("uses unique Kafka topics per suite", async () => {
    const { env, stream, eventsTopic } = getPipeline()!;
    expect(eventsTopic).toContain(env.kafka.topicPrefix);
    const topics = await stream.listTopics();
    expect(topics).toContain(eventsTopic);
  });
});
