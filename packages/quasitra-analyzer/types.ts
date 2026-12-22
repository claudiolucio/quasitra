/**
 * Result contract shared by the analyzer engine and the web interface.
 * Extends the C02 proposal from PR #1 with optional fields only, so results
 * that follow the original proposal remain valid.
 */
export type SecurityMode = 'classical' | 'hybrid' | 'post-quantum' | 'unknown';
export type EvidenceKind = 'observed' | 'policy-derived' | 'experiment';
export type FindingStatus = 'pass' | 'fail' | 'unknown' | 'not-applicable';
export type SignatureAlgorithm = 'ed25519' | 'ml-dsa-65';

/**
 * Why an analysis is incomplete:
 * - `account-not-returned`: RPC answered without the entry. It may be missing or archived.
 * - `code-not-returned`: the contract exists, but its WASM entry was not returned.
 * - `rpc-unavailable`: the request failed or RPC returned an error.
 * - `rpc-timeout`: RPC did not answer in time.
 * - `malformed-response`: RPC answered with data that could not be decoded.
 * - `malformed-mode`: the contract is recognized, but its stored mode is missing or invalid.
 */
export type DiagnosticCode =
  | 'account-not-returned'
  | 'code-not-returned'
  | 'rpc-unavailable'
  | 'rpc-timeout'
  | 'malformed-response'
  | 'malformed-mode';

export interface Diagnostic {
  code: DiagnosticCode;
  /** Technical detail for developers. The interface writes its own explanation from `code`. */
  detail: string;
}

/** The four signer types a classic account accepts. */
export type AccountSignerType =
  | 'ed25519'
  | 'ed25519-signed-payload'
  | 'pre-authorized-transaction'
  | 'sha256-hash';

export interface AccountSigner {
  type: AccountSignerType;
  /** Encoded public signer key (G, P, T or X address). */
  key: string;
  weight: number;
}

/** Raw signing fields of a G-account. They do not list every effective authorization path. */
export interface AccountSigning {
  thresholds: { low: number; medium: number; high: number };
  /** Includes the master key, even when its weight is 0. */
  signers: AccountSigner[];
}

export interface Evidence {
  id: string;
  kind: EvidenceKind;
  address: string;
  network: 'testnet';
  ledger?: number;
  method: string;
  codeHash?: string;
  transactionHash?: string;
  outcome?: 'observed' | 'confirmed' | 'simulation-rejected' | 'error';
  detail: string;
}

export interface Finding {
  id: string;
  property: string;
  status: FindingStatus;
  rationale: string;
  evidenceIds: string[];
  recommendation?: string;
}

export interface AnalysisResult {
  schemaVersion: 1;
  address: string;
  network: 'testnet';
  inspectedAt: string;
  accountKind: 'G' | 'C' | 'unknown';
  recognition: 'recognized' | 'unsupported' | 'unavailable';
  /** Expected when `recognition` is `unavailable`, or when a recognized account has mode `unknown`. */
  diagnostic?: Diagnostic;
  implementation?: { name: string; codeHash: string; sourceCommit?: string };
  mode: SecurityMode;
  /** Signatures a recognized contract requires together for a transfer. Omitted for G-accounts. */
  requiredSignatures?: SignatureAlgorithm[];
  /** Present only for G-accounts that were read successfully. */
  accountSigning?: AccountSigning;
  findings: Finding[];
  evidence: Evidence[];
  limitations: string[];
}

export interface InspectOptions {
  signal?: AbortSignal;
}

export type InspectAccount = (address: string, options?: InspectOptions) => Promise<AnalysisResult>;
