/**
 * Test fixture factory for realistic AuditLedger contract events.
 *
 * Produces deterministic contract events that mirror the shape emitted by the
 * Soroban AuditLedger contract (see `src/lib.rs`), so integration tests can
 * exercise the full pipeline with representative data.
 */

import { createHash } from "crypto";
import type { ContractEvent } from "./types";

const EVENT_TYPES = [
  "payment",
  "refund",
  "transfer",
  "compliance_alert",
  "audit_trail",
  "governance",
];

export function makeContractEvent(
  index: number,
  overrides: Partial<ContractEvent> = {}
): ContractEvent {
  const eventType = overrides.eventType ?? EVENT_TYPES[index % EVENT_TYPES.length];
  const metadata = overrides.metadata ?? JSON.stringify({ amount: index * 100, currency: "USD" });
  const submitter = overrides.submitter ?? `G${String(index % 50).padStart(55, "A")}`;

  const base = {
    index,
    timestamp: Math.floor(Date.now() / 1000),
    eventType,
    submitter,
    metadata,
    ledgerSeq: 1000 + index,
    txHash: `0x${index.toString(16).padStart(64, "0")}`,
  };

  const eventHash = createHash("sha256")
    .update(JSON.stringify([base.index, base.eventType, base.submitter, base.metadata]))
    .digest("hex");

  return { ...base, eventHash, ...overrides };
}

export function batchOfEvents(startIndex: number, count: number): ContractEvent[] {
  return Array.from({ length: count }, (_, i) => makeContractEvent(startIndex + i));
}
