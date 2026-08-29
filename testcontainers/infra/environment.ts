/**
 * Test environment orchestrator.
 *
 * Provides lifecycle management for the full set of real infrastructure
 * dependencies used by the contract event integration tests:
 *
 *   - PostgreSQL  (durable event store)
 *   - Redis       (caching / deduplication)
 *   - Kafka       (event streaming)
 *   - Soroban RPC (real Stellar/Soroban network for contract events)
 *
 * Usage:
 *   const env = await TestEnvironment.create("suite-payments");
 *   try {
 *     // ... tests against env.postgres.connectionUri, env.redis.url,
 *     // env.kafka.broker, env.soroban.rpcUrl ...
 *   } finally {
 *     await env.stop();
 *   }
 *
 * Stop() guarantees teardown of every container even if one fails midway, so
 * transient failures never leak orphaned containers between runs.
 */

import { startPostgresContainer, PostgresContainerHandle } from "./postgres";
import { startRedisContainer, RedisContainerHandle } from "./redis";
import { startKafkaContainer, KafkaContainerHandle } from "./kafka";
import { startSorobanRpcContainer, SorobanRpcContainer } from "./soroban";

export interface TestEnvironmentOptions {
  suiteName: string;
  /** Provide external endpoints to run against pre-provisioned infra. */
  external?: {
    postgresUri?: string;
    redisUrl?: string;
    kafkaBroker?: string;
    sorobanRpcUrl?: string;
  };
  /** Skip Soroban RPC (e.g. explicit mock mode) - default false. */
  skipSoroban?: boolean;
}

export class TestEnvironment {
  postgres!: PostgresContainerHandle;
  redis!: RedisContainerHandle;
  kafka!: KafkaContainerHandle;
  soroban?: SorobanRpcContainer;

  private constructor(
    public readonly suiteName: string,
    public readonly opts: TestEnvironmentOptions
  ) {}

  static async create(opts: TestEnvironmentOptions): Promise<TestEnvironment> {
    const env = new TestEnvironment(opts.suiteName, opts);
    await env.start();
    return env;
  }

  async start(): Promise<void> {
    const suffix = this.suiteName.replace(/[^a-zA-Z0-9]/g, "_");

    // Launch infrastructure containers concurrently where possible to reduce
    // total cold-start time. Soroban quickstart is the heaviest image, so it
    // is started alongside the lighter deps.
    await Promise.all([
      (async () => {
        this.postgres = await startPostgresContainer(suffix);
      })(),
      (async () => {
        this.redis = await startRedisContainer();
      })(),
      (async () => {
        this.kafka = await startKafkaContainer(`evt_${suffix}`);
      })(),
      (async () => {
        if (this.opts.skipSoroban) return;
        this.soroban = await startSorobanRpcContainer();
      })(),
    ]);

    if (this.opts.external) {
      this.applyExternalEndpoints();
    }
  }

  private applyExternalEndpoints(): void {
    const ext = this.opts.external!;
    if (ext.postgresUri) {
      this.postgres.connectionUri = ext.postgresUri;
    }
    if (ext.redisUrl) {
      this.redis.url = ext.redisUrl;
    }
    if (ext.kafkaBroker) {
      this.kafka.broker = ext.kafkaBroker;
    }
    if (ext.sorobanRpcUrl && this.soroban) {
      this.soroban.rpcUrl = ext.sorobanRpcUrl;
    }
  }

  /** Tear down all containers, best-effort, in parallel. */
  async stop(): Promise<void> {
    const stops: Array<Promise<unknown>> = [];

    if (this.postgres) stops.push(this.postgres.stop().catch((e) => console.warn("[env] postgres teardown:", e?.message)));
    if (this.redis) stops.push(this.redis.stop().catch((e) => console.warn("[env] redis teardown:", e?.message)));
    if (this.kafka) stops.push(this.kafka.stop().catch((e) => console.warn("[env] kafka teardown:", e?.message)));
    if (this.soroban) stops.push(this.soroban.stop().catch((e) => console.warn("[env] soroban teardown:", e?.message)));

    await Promise.all(stops);
  }

  /** Human-readable summary of the provisioned endpoints. */
  describe(): string {
    return [
      `TestEnvironment: ${this.suiteName}`,
      `  postgres : ${this.postgres.connectionUri}`,
      `  redis    : ${this.redis.url}`,
      `  kafka    : ${this.kafka.broker} (prefix ${this.kafka.topicPrefix})`,
      `  soroban  : ${this.soroban ? this.soroban.rpcUrl : "(skipped)"}`,
    ].join("\n");
  }
}
