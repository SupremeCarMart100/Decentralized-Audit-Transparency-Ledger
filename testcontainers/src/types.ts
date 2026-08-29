/**
 * Normalized contract event shape representing an audit event emitted by the
 * Soroban AuditLedger contract and flowing through the integration pipeline.
 */

export interface ContractEvent {
  index: number;
  timestamp: number;
  eventType: string;
  submitter: string;
  metadata: string;
  eventHash: string;
  ledgerSeq: number;
  txHash: string;
}
