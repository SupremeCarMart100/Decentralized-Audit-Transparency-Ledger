# Contract Event Integration Testing (Testcontainers)

Integration tests for the contract event pipeline that run against **real**
infrastructure dependencies provisioned automatically via
[Testcontainers](https://testcontainers.com/):

| Dependency            | Container                       | Role                                    |
| --------------------- | ------------------------------- | --------------------------------------- |
| PostgreSQL            | `postgres:16-alpine`            | Durable event store                     |
| Redis                 | `redis:7-alpine`                | Event caching & deduplication           |
| Apache Kafka          | `confluentinc/cp-kafka:7.6.1`   | Event streaming                         |
| Soroban RPC           | `stellar/quickstart` (standalone)| Real contract event source              |

No mocks — the tests exercise the true behaviour of the pipeline the way it
runs against the real Stellar/Soroban network, a shared messaging backbone,
and relational/Redis stores.

## Why testcontainers?

- **Real dependencies** — unlike mocks, they surface version-specific bugs,
  wire-protocol changes, and integration regressions.
- **Reproducible** — every run provisions the exact same infrastructure.
- **Self-cleaning** — containers are torn down automatically after each suite.

## Requirements

- Docker (a running daemon)
- Node.js 20+ / npm

## Quick start

```bash
npm install
npm test
```

When a Docker daemon is available this provisions the full stack and runs the
suites. If Docker is **not** available, run with `TESTCONTAINERS_REQUIRED=false`
to skip gracefully instead of failing:

```bash
TESTCONTAINERS_REQUIRED=false npm test
```

In CI you normally leave the default (`TESTCONTAINERS_REQUIRED=true`) so that
missing Docker is treated as a hard error.

## What's tested

- **Pipeline end-to-end** (`test/pipeline.test.ts`): contract events are
  persisted in PostgreSQL, deduplicated & cached in Redis, and streamed to
  Kafka — validating the complete lifecycle against real services.
- **Parallel isolation** (`test/parallel-a.test.ts`, `test/parallel-b.test.ts`):
  multiple suites run in parallel without colliding, proving namespace
  isolation across PostgreSQL (unique DB), Redis (logical db index), and Kafka
  (unique topic).

## Test lifecycle management

Infrastructure lifecycle (startup → wait-for-ready → teardown) is centralized
in `infra/environment.ts` and `test/helpers.ts`:

- `TestEnvironment.create()` provisions all containers concurrently for fast
  cold-start and waits for each to become healthy before tests run.
- `stop()` guarantees teardown of **every** container even if one fails
  midway, preventing orphaned containers between runs.
- `registerLifecycle()` wires Vitest `beforeAll`/`afterAll` so each suite owns
  its infrastructure and releases it deterministically.

## Parallel execution

- Vitest runs each test file in an isolated worker process (`pool: "forks"`,
  `fileParallelism: true`), so suites execute concurrently.
- Isolation is namespace-based: every suite gets its own PostgreSQL database,
  Redis logical db, and Kafka topic prefix, so parallel suites never interfere.

## Provisioning infrastructure yourself

To run against already-provisioned services (useful for debugging), pass
endpoints to `TestEnvironment.create({ suiteName, external: { ... } })`:

```ts
await TestEnvironment.create({
  suiteName: "debug",
  external: {
    postgresUri: "postgres://...",
    redisUrl: "redis://...",
    kafkaBroker: "localhost:29092",
    sorobanRpcUrl: "http://localhost:8000",
  },
});
```

## CI

See `.github/workflows/test.yml` (job `testcontainers`) for the GitHub Actions
configuration that provisions these containers on Linux runners.
