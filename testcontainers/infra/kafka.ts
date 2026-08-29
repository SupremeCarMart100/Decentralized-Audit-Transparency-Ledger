/**
 * Apache Kafka test container.
 *
 * Kafka is the streaming backbone of the contract event pipeline. Contract
 * events that pass validation are published to Kafka topics for downstream
 * consumers. Each parallel suite uses its own topic prefix (client.id) so
 * suites can run against a shared broker concurrently.
 *
 * Uses a single KRaft-based broker (no ZooKeeper) for simplicity.
 */

import {
  GenericContainer,
  Wait,
  StartedTestContainer,
} from "testcontainers";

export const KAFKA_IMAGE = "confluentinc/cp-kafka:7.6.1";
const KAFKA_PORT = 9092;
const KAFKA_ADVERTISED_PORT = 29092;
const KAFKA_CONTROLLER_PORT = 9093;

export interface KafkaContainerHandle {
  container: StartedTestContainer;
  broker: string;
  topicPrefix: string;
  stop: () => Promise<unknown>;
}

export async function startKafkaContainer(topicPrefix = "events"): Promise<KafkaContainerHandle> {
  const container = await new GenericContainer(KAFKA_IMAGE)
    .withName(`audit-ledger-kafka-${Date.now()}`)
    .withExposedPorts(KAFKA_PORT, KAFKA_ADVERTISED_PORT, KAFKA_CONTROLLER_PORT)
    .withEnvironment({
      KAFKA_BROKER_ID: "1",
      KAFKA_NODE_ID: "1",
      KAFKA_PROCESS_ROLES: "broker,controller",
      KAFKA_LISTENERS:
        `PLAINTEXT://:${KAFKA_PORT},PLAINTEXT_HOST://:${KAFKA_ADVERTISED_PORT},CONTROLLER://:${KAFKA_CONTROLLER_PORT}`,
      KAFKA_ADVERTISED_LISTENERS:
        `PLAINTEXT://:${KAFKA_PORT},PLAINTEXT_HOST://placeholder:${KAFKA_ADVERTISED_PORT}`,
      KAFKA_LISTENER_SECURITY_PROTOCOL_MAP:
        "CONTROLLER:PLAINTEXT,PLAINTEXT:PLAINTEXT,PLAINTEXT_HOST:PLAINTEXT",
      KAFKA_CONTROLLER_QUORUM_VOTERS: `1@:${KAFKA_CONTROLLER_PORT}`,
      KAFKA_INTER_BROKER_LISTENER_NAME: "PLAINTEXT",
      KAFKA_CONTROLLER_LISTENER_NAMES: "CONTROLLER",
      KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR: "1",
      KAFKA_TRANSACTION_STATE_LOG_REPLICATION_FACTOR: "1",
      KAFKA_TRANSACTION_STATE_LOG_MIN_ISR: "1",
      KAFKA_GROUP_INITIAL_REBALANCE_DELAY_MS: "0",
      KAFKA_AUTO_CREATE_TOPICS_ENABLE: "true",
      KAFKA_DELETE_TOPIC_ENABLE: "true",
    })
    .withWaitStrategy(
      Wait.forLogMessage(/Kafka Server started/i).withStartupTimeout(180_000)
    )
    .start();

  const host = container.getHost();
  const port = container.getMappedPort(KAFKA_ADVERTISED_PORT);

  return {
    container,
    broker: `${host}:${port}`,
    topicPrefix,
    stop: () => container.stop(),
  };
}
