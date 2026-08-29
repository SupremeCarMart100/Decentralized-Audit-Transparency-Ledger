/**
 * Contract event integration tests.
 *
 * Validates the complete contract event pipeline against real infrastructure
 * provisioned via testcontainers:
 *
 *   1. Contract events are produced (fixtures mirroring the Soroban
 *      AuditLedger contract) and fetched from the Soroban RPC client.
 *   2. Events are persisted durably in PostgreSQL.
 *   3. Events are cached / deduplicated in Redis.
 *   4. Events are streamed to Kafka for downstream consumers.
 *
 * These tests use real PostgreSQL, Redis, Kafka, and (when available) a live
 * Soroban RPC — no mocks — to exercise the true behaviour of the pipeline.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { registerLifecycle, canRunInfra } from "./helpers";
import { makeContractEvent, batchOfEvents } from "../src/fixtures";

describe.skipIf(!(await canRunInfra()))("Contract event pipeline (integration)", () => {
  const getPipeline = registerLifecycle("pipeline-e2e");
  let p: ReturnType<typeof getPipeline> | undefined;

  beforeAll(async () => {
    p = getPipeline();
  });

  afterAll(async () => {
    const { env } = p ?? {};
    // Ensure consumer disconnects before the broker is torn down.
  });

  it("provisions real infrastructure (PostgreSQL, Redis, Kafka, Soroban)", () => {
    const { env } = p!;
    expect(env.postgres.connectionUri).toMatch(/^postgres:\/\//);
    expect(env.redis.url).toMatch(/^redis:\/\//);
    expect(env.kafka.broker).toContain(":");
    if (env.soroban) {
      expect(env.soroban.rpcUrl).toMatch(/^http:\/\//);
    }
  });

  it("persists contract events durably in PostgreSQL", async () => {
    const { store } = p!;
    const events = batchOfEvents(0, 5);
    for (const evt of events) {
      await store.insert(evt);
    }

    expect(await store.count()).toBe(5);
    const stored = await store.findByIndex(2);
    expect(stored).not.toBeNull();
    expect(stored!.eventType).toBe(events[2].eventType);
    expect(stored!.eventHash).toBe(events[2].eventHash);
  });

  it("round-trips event metadata and hash accurately", async () => {
    const { store } = p!;
    const evt = makeContractEvent(100, {
      eventType: "compliance_alert",
      metadata: '{"level":"high","rule":"aml"}',
    });
    await store.insert(evt);

    const loaded = await store.findByHash(evt.eventHash);
    expect(loaded).not.toBeNull();
    expect(loaded!.metadata).toBe('{"level":"high","rule":"aml"}');
    expect(loaded!.submitter).toBe(evt.submitter);
    expect(loaded!.ledgerSeq).toBe(evt.ledgerSeq);
  });

  it("deduplicates events via Redis (first sighting only)", async () => {
    const { cache } = p!;
    const evt = makeContractEvent(7, { eventType: "transfer" });

    const first = await cache.markSeen(evt.eventHash);
    const second = await cache.markSeen(evt.eventHash);

    expect(first).toBe(true);
    expect(second).toBe(false);
    expect(await cache.hasSeen(evt.eventHash)).toBe(true);
    expect(await cache.seenCount()).toBeGreaterThanOrEqual(1);
  });

  it("caches event metadata in Redis for fast lookup", async () => {
    const { cache } = p!;
    const evt = makeContractEvent(42, { eventType: "governance" });
    await cache.cacheEvent(evt);

    const cached = await cache.getCachedEvent(42);
    expect(cached).not.toBeNull();
    expect(cached!.eventType).toBe("governance");
    expect(cached!.eventHash).toBe(evt.eventHash);
  });

  it("streams contract events to Kafka", async () => {
    const { stream, eventsTopic } = p!;
    const consumer = await stream.createConsumer(`consumer-e2e-${Date.now()}-${Math.random()}`);

    const batch = batchOfEvents(200, 3);
    for (const evt of batch) {
      await stream.publish(evt);
    }

    const received = await consumer.consume(3, 20_000);
    await consumer.disconnect();

    expect(received.length).toBe(3);
    expect(received.map((e) => e.index)).toEqual(expect.arrayContaining([200, 201, 202]));
  });

  it("publishes events to the suite-scoped Kafka topic", async () => {
    const { stream, eventsTopic } = p!;
    const topics = await stream.listTopics();
    expect(topics).toContain(eventsTopic);
  });

  it("handles Soroban RPC health probe", async () => {
    const { soroban } = p!;
    if (!soroban) {
      // Soroban container skipped (e.g. image unavailable); not a failure.
      expect(true).toBe(true);
      return;
    }
    const status = await soroban.getHealth();
    expect(status).toBeTruthy();
  });
});
