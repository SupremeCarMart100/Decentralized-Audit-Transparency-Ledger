/**
 * Redis test container.
 *
 * Redis backs the caching layer of the contract event pipeline (deduplication
 * of contract events, hot-path lookups). Each parallel suite uses a unique
 * Redis logical database (index) so suites never collide.
 */

import { GenericContainer, Wait, StartedTestContainer } from "testcontainers";

export const REDIS_IMAGE = "redis:7-alpine";

export interface RedisContainerHandle {
  container: StartedTestContainer;
  host: string;
  port: number;
  /** Dedicated logical db index for this suite (0-15). */
  dbIndex: number;
  url: string;
  stop: () => Promise<unknown>;
}

let nextDbIndex = 0;

export async function startRedisContainer(dbIndexOverride?: number): Promise<RedisContainerHandle> {
  const dbIndex = dbIndexOverride ?? nextDbIndex++;
  const container = await new GenericContainer(REDIS_IMAGE)
    .withName(`audit-ledger-redis-${Date.now()}`)
    .withExposedPorts(6379)
    .withCommand(["redis-server", "--appendonly", "no"])
    .withWaitStrategy(
      Wait.forLogMessage(/Ready to accept connections/i).withStartupTimeout(60_000)
    )
    .start();

  const host = container.getHost();
  const port = container.getMappedPort(6379);

  return {
    container,
    host,
    port,
    dbIndex,
    url: `redis://${host}:${port}/${dbIndex}`,
    stop: () => container.stop(),
  };
}
