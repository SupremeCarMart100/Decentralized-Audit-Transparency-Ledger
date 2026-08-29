/**
 * PostgreSQL test container.
 *
 * Provides the durable event store used by the contract event pipeline.
 * Each suite gets an isolated database created via `CREATE DATABASE` so that
 * suites running in parallel never collide on table/row names.
 */

import {
  GenericContainer,
  Wait,
  StartedTestContainer,
} from "testcontainers";

export const POSTGRES_IMAGE = "postgres:16-alpine";
export const POSTGRES_USER = "audit";
export const POSTGRES_PASSWORD = "audit-pass";
export const POSTGRES_DB = "audit";

export interface PostgresContainerHandle {
  container: StartedTestContainer;
  host: string;
  port: number;
  user: string;
  password: string;
  /** Connection URI for the suite's isolated database. */
  connectionUri: string;
  /** Name of the suite-isolated database. */
  database: string;
  stop: () => Promise<unknown>;
}

/**
 * Start a PostgreSQL container and create an isolated database for the given
 * suite, returning a connection URI scoped to that database.
 *
 * @param databaseSuffix Used to derive a unique DB name per parallel suite.
 */
export async function startPostgresContainer(
  databaseSuffix = "suite0"
): Promise<PostgresContainerHandle> {
  const container = await new GenericContainer(POSTGRES_IMAGE)
    .withEnvironment({
      POSTGRES_USER: POSTGRES_USER,
      POSTGRES_PASSWORD: POSTGRES_PASSWORD,
      POSTGRES_DB: POSTGRES_DB,
    })
    .withName(`audit-ledger-postgres-${Date.now()}`)
    .withWaitStrategy(
      Wait.forLogMessage(/database system is ready to accept connections/i)
        .withStartupTimeout(120_000)
    )
    .start();

  const host = container.getHost();
  const port = container.getMappedPort(5432);
  const database = `audit_${sanitize(databaseSuffix)}`;

  await createDatabase(host, port, database);

  return {
    container,
    host,
    port,
    user: POSTGRES_USER,
    password: POSTGRES_PASSWORD,
    database,
    connectionUri: `postgres://${POSTGRES_USER}:${POSTGRES_PASSWORD}@${host}:${port}/${database}`,
    stop: () => container.stop(),
  };
}

async function createDatabase(host: string, port: number, dbName: string): Promise<void> {
  const { Client } = await import("pg");
  const adminClient = new Client({
    host,
    port,
    user: POSTGRES_USER,
    password: POSTGRES_PASSWORD,
    database: POSTGRES_DB,
  });
  await adminClient.connect();
  try {
    const res = await adminClient.query("SELECT 1 FROM pg_database WHERE datname = $1", [
      dbName,
    ]);
    if (res.rowCount === 0) {
      await adminClient.query(
        `CREATE DATABASE ${quoteIdent(dbName)}`
      );
    }
  } finally {
    await adminClient.end();
  }
}

function sanitize(s: string): string {
  return s.replace(/[^a-zA-Z0-9_]/g, "_").toLowerCase();
}

function quoteIdent(s: string): string {
  return `"${s.replace(/"/g, '""')}"`;
}
