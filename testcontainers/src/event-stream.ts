/**
 * Kafka event stream publisher & consumer.
 *
 * Validated contract events are published to a Kafka topic for downstream
 * consumers (analytics, alerting, archiving). Each suite uses a unique topic
 * so parallel execution against a shared broker is safe.
 */

import { Kafka, Producer, Consumer, logLevel } from "kafkajs";
import type { ContractEvent } from "./types";

export class EventStream {
  private kafka: Kafka;
  private producer: Producer;
  private consumer: Consumer | null = null;
  readonly topic: string;

  constructor(broker: string, topic: string, clientId = "test-container") {
    this.topic = topic;
    this.kafka = new Kafka({
      clientId,
      brokers: [broker],
      logLevel: logLevel.NOTHING,
    });
    this.producer = this.kafka.producer();
  }

  async connect(): Promise<void> {
    await this.producer.connect();
  }

  async publish(event: ContractEvent): Promise<void> {
    await this.producer.send({
      topic: this.topic,
      messages: [{ key: String(event.index), value: JSON.stringify(event) }],
    });
  }

  /**
   * Create a consumer that subscribes to the suite's topic. The returned
   * function reads up to `maxEvents` events produced after subscription.
   */
  async createConsumer(groupId: string): Promise<{
    consume: (maxEvents: number, timeoutMs?: number) => Promise<ContractEvent[]>;
    disconnect: () => Promise<void>;
  }> {
    const consumer = this.kafka.consumer({ groupId });
    await consumer.connect();
    await consumer.subscribe({ topic: this.topic, fromBeginning: false });

    const messages: ContractEvent[] = [];
    await consumer.run({
      eachMessage: async ({ message }) => {
        if (message.value) {
          messages.push(JSON.parse(message.value.toString()) as ContractEvent);
        }
      },
    });

    return {
      consume: async (maxEvents: number, timeoutMs = 15_000): Promise<ContractEvent[]> => {
        const start = Date.now();
        while (messages.length < maxEvents && Date.now() - start < timeoutMs) {
          await sleep(200);
        }
        return messages.slice(0, maxEvents);
      },
      disconnect: async () => {
        await consumer.disconnect().catch(() => {});
      },
    };
  }

  async listTopics(): Promise<string[]> {
    const admin = this.kafka.admin();
    await admin.connect();
    try {
      const topics = await admin.listTopics();
      return topics;
    } finally {
      await admin.disconnect();
    }
  }

  async close(): Promise<void> {
    await this.producer.disconnect().catch(() => {});
    if (this.consumer) await this.consumer.disconnect().catch(() => {});
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
