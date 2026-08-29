/**
 * PostgreSQL-backed durable event store.
 *
 * Persists normalized contract events so they can be queried and audited
 * after the fact. The integration tests validate that events emitted on the
 * Soroban network survive persistence and round-trip correctly.
 */

import { Pool } from "pg";
import type { ContractEvent } from "./types";

export class EventStore {
  private pool: Pool;
  private tableName: string;

  constructor(connectionUri: string, tableName = "audit_events") {
    this.pool = new Pool({ connectionString: connectionUri, max: 5 });
    this.tableName = tableName;
  }

  async migrate(): Promise<void> {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS ${this.quote(this.tableName)} (
        entry_index    BIGINT PRIMARY KEY,
        timestamp      BIGINT NOT NULL,
        event_type     TEXT NOT NULL,
        submitter      TEXT NOT NULL,
        metadata       TEXT NOT NULL,
        event_hash     TEXT NOT NULL UNIQUE,
        ledger_seq     BIGINT NOT NULL,
        tx_hash        TEXT NOT NULL
      )
    `);
  }

  async insert(event: ContractEvent): Promise<void> {
    await this.pool.query(
      `INSERT INTO ${this.quote(this.tableName)}
        (entry_index, timestamp, event_type, submitter, metadata, event_hash, ledger_seq, tx_hash)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (entry_index) DO NOTHING`,
      [
        event.index,
        event.timestamp,
        event.eventType,
        event.submitter,
        event.metadata,
        event.eventHash,
        event.ledgerSeq,
        event.txHash,
      ]
    );
  }

  async findByIndex(index: number): Promise<ContractEvent | null> {
    const res = await this.pool.query(
      `SELECT * FROM ${this.quote(this.tableName)} WHERE entry_index = $1`,
      [index]
    );
    return res.rowCount ? this.rowToEvent(res.rows[0]) : null;
  }

  async count(): Promise<number> {
    const res = await this.pool.query(
      `SELECT COUNT(*) AS n FROM ${this.quote(this.tableName)}`
    );
    return Number(res.rows[0].n);
  }

  async countByType(eventType: string): Promise<number> {
    const res = await this.pool.query(
      `SELECT COUNT(*) AS n FROM ${this.quote(this.tableName)} WHERE event_type = $1`,
      [eventType]
    );
    return Number(res.rows[0].n);
  }

  async findByHash(eventHash: string): Promise<ContractEvent | null> {
    const res = await this.pool.query(
      `SELECT * FROM ${this.quote(this.tableName)} WHERE event_hash = $1`,
      [eventHash]
    );
    return res.rowCount ? this.rowToEvent(res.rows[0]) : null;
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  private rowToEvent(row: any): ContractEvent {
    return {
      index: Number(row.entry_index),
      timestamp: Number(row.timestamp),
      eventType: row.event_type,
      submitter: row.submitter,
      metadata: row.metadata,
      eventHash: row.event_hash,
      ledgerSeq: Number(row.ledger_seq),
      txHash: row.tx_hash,
    };
  }

  private quote(name: string): string {
    return `"${name.replace(/"/g, '""')}"`;
  }
}
