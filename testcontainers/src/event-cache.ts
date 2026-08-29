/**
 * Redis-backed event cache & deduplication store.
 *
 * The contract event pipeline uses Redis to (a) cache recent event metadata
 * for fast lookups and (b) deduplicate contract events so the same hash is
 * never processed twice. Each suite uses its own logical db, so parallel
 * execution is safe.
 */

import Redis from "ioredis";
import type { ContractEvent } from "./types";

const HASH_SET_KEY = "contract:events:seen";
const RECENT_KEY = "contract:events:recent";

export class EventCache {
  private client: Redis;
  private ttlSeconds: number;

  constructor(url: string, ttlSeconds = 3600) {
    this.client = new Redis(url);
    this.ttlSeconds = ttlSeconds;
  }

  async ping(): Promise<string> {
    return this.client.ping();
  }

  /**
   * Mark an event hash as already seen. Returns true if this is the first
   * time we've seen it (i.e. it should be processed), false if duplicate.
   */
  async markSeen(eventHash: string): Promise<boolean> {
    // SADD returns the number of newly-added members; 1 => first sighting.
    const added = await this.client.sadd(HASH_SET_KEY, eventHash);
    if (added === 1) {
      await this.client.expire(HASH_SET_KEY, this.ttlSeconds);
      return true;
    }
    return false;
  }

  async hasSeen(eventHash: string): Promise<boolean> {
    return (await this.client.sismember(HASH_SET_KEY, eventHash)) === 1;
  }

  async cacheEvent(event: ContractEvent): Promise<void> {
    await this.client.hset(
      RECENT_KEY,
      String(event.index),
      JSON.stringify(event)
    );
    await this.client.expire(RECENT_KEY, this.ttlSeconds);
  }

  async getCachedEvent(index: number): Promise<ContractEvent | null> {
    const raw = await this.client.hget(RECENT_KEY, String(index));
    return raw ? (JSON.parse(raw) as ContractEvent) : null;
  }

  async seenCount(): Promise<number> {
    return this.client.scard(HASH_SET_KEY);
  }

  async flush(): Promise<void> {
    await this.client.flushdb();
  }

  async close(): Promise<void> {
    await this.client.quit();
  }
}
