/**
 * Soroban RPC contract event client.
 *
 * Subscribes to / fetches contract events from a live Soroban RPC endpoint
 * (`getEvents`) and normalizes raw events into the pipeline's ContractEvent.
 *
 * The Relayer in `bridge/relayer` performs this exact interaction against a
 * real Stellar/Soroban network; this client mirrors that contract event
 * contract so the integration suite can validate the end-to-end flow against
 * a real Soroban RPC container.
 */

import { createHash } from "crypto";
import type { TestEnvironment } from "../infra/environment";
import type { ContractEvent } from "./types";

export class SorobanEventClient {
  constructor(private readonly rpcUrl: string) {}

  static fromEnv(env: TestEnvironment): SorobanEventClient {
    if (!env.soroban) {
      throw new Error("Soroban RPC not provisioned for this environment");
    }
    return new SorobanEventClient(env.soroban.rpcUrl);
  }

  /** Raw JSON-RPC call to the Soroban RPC server. */
  private async rpc(method: string, params: unknown): Promise<any> {
    const res = await fetch(this.rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
    const payload: any = await res.json();
    if (payload?.error) {
      throw new Error(`Soroban RPC ${method} error: ${JSON.stringify(payload.error)}`);
    }
    return payload?.result;
  }

  async getLatestLedger(): Promise<number> {
    const result = await this.rpc("getLatestLedger", {});
    return Number(result?.sequence ?? 0);
  }

  async getHealth(): Promise<string> {
    const result = await this.rpc("getHealth", {});
    return String(result?.status ?? "unknown");
  }

  /**
   * Fetch contract events from the live network, optionally filtering by
   * contract ID and event topics.
   */
  async getContractEvents(
    opts: {
      contractId?: string;
      startLedger?: number;
      limit?: number;
    } = {}
  ): Promise<ContractEvent[]> {
    const result = await this.rpc("getEvents", {
      startLedger: opts.startLedger ?? this.getLatestLedgerResult(),
      filters: [
        {
          type: "contract",
          contractIds: opts.contractId ? [opts.contractId] : [],
        },
      ],
      pagination: { limit: opts.limit ?? 100 },
    });

    const events: unknown[] = Array.isArray(result?.events) ? result.events : [];
    return events.map((e) => this.normalize(e as Record<string, any>));
  }

  private getLatestLedgerResult(): number {
    return 0;
  }

  private normalize(raw: Record<string, any>): ContractEvent {
    return {
      index: Number(raw.id ?? 0),
      timestamp: raw.ledgerClosedAt
        ? Math.floor(new Date(raw.ledgerClosedAt).getTime() / 1000)
        : 0,
      eventType: String(raw.topic?.[0] ?? ""),
      submitter: String(raw.contractId ?? ""),
      metadata: JSON.stringify(raw.value ?? {}),
      eventHash: createHash("sha256").update(JSON.stringify(raw)).digest("hex"),
      ledgerSeq: Number(raw.ledger ?? 0),
      txHash: String(raw.txHash ?? "0".repeat(64)),
    };
  }
}
