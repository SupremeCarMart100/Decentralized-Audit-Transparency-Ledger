/**
 * Shared integration test harness.
 *
 * Provides a `withEnvironment` lifecycle helper that provisions the full
 * infrastructure stack for a suite, wires up the pipeline components, and
 * guarantees teardown. Suites that need infrastructure call this from their
 * `beforeAll`/`afterAll`.
 */

import { beforeAll, afterAll } from "vitest";
import { TestEnvironment } from "../infra/environment";
import { isDockerAvailable, isRequired } from "../infra/docker";
import { SorobanEventClient } from "../src/soroban-client";
import { EventStore } from "../src/event-store";
import { EventCache } from "../src/event-cache";
import { EventStream } from "../src/event-stream";

export interface ProvisionedPipeline {
  env: TestEnvironment;
  soroban: SorobanEventClient | null;
  store: EventStore;
  cache: EventCache;
  stream: EventStream;
  eventsTopic: string;
}

let provisioned: ProvisionedPipeline | null = null;

/**
 * Set up infrastructure + pipeline for a suite. Safe to call once per suite
 * (files are isolated in separate worker processes by vitest).
 */
export async function provision(suiteName: string): Promise<ProvisionedPipeline> {
  if (provisioned) return provisioned;

  const dockerOk = await isDockerAvailable();
  if (!dockerOk && !isRequired()) {
    throw new Error(
      `__SKIP__: Docker not available and TESTCONTAINERS_REQUIRED is false (suite ${suiteName})`
    );
  }

  const env = await TestEnvironment.create({ suiteName });

  const store = new EventStore(env.postgres.connectionUri, `audit_events_${sanitize(suiteName)}`);
  await store.migrate();

  const cache = new EventCache(env.redis.url);
  await cache.ping();

  const eventsTopic = `${env.kafka.topicPrefix}_events`.replace(/-/g, "_");
  const stream = new EventStream(env.kafka.broker, eventsTopic, `it-${sanitize(suiteName)}`);
  await stream.connect();

  const soroban = env.soroban ? SorobanEventClient.fromEnv(env) : null;

  provisioned = {
    env,
    soroban,
    store,
    cache,
    stream,
    eventsTopic,
  };
  return provisioned;
}

export async function teardown(): Promise<void> {
  if (!provisioned) return;
  const p = provisioned;
  await Promise.allSettled([p.store.close(), p.cache.close(), p.stream.close()]);
  await p.env.stop();
  provisioned = null;
}

/** True when Docker is present, or required (tests must run). */
export async function canRunInfra(): Promise<boolean> {
  const dockerOk = await isDockerAvailable();
  return dockerOk || isRequired();
}

export function registerLifecycle(suiteName: string): () => ProvisionedPipeline {
  let pipeline: ProvisionedPipeline | null = null;

  beforeAll(async () => {
    pipeline = await provision(suiteName);
  }, 300_000);

  afterAll(async () => {
    await teardown();
  }, 120_000);

  return () => {
    if (!pipeline) {
      throw new Error(`Infrastructure not provisioned for suite "${suiteName}" — check beforeAll`);
    }
    return pipeline;
  };
}

function sanitize(s: string): string {
  return s.replace(/[^a-zA-Z0-9]/g, "_").toLowerCase();
}

