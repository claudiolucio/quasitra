/** Versioned, JSON-safe result shared with the Threat Lab. */
export type SecurityMode = 'classical' | 'hybrid' | 'post-quantum' | 'unknown';
export type EvidenceKind = 'observed' | 'policy-derived' | 'experiment';
export type FindingStatus = 'pass' | 'fail' | 'unknown' | 'not-applicable';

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

export type Observations =
  | { kind: 'G'; thresholds: { master: number; low: number; medium: number; high: number };
      additionalSigners: { type: string; weight: number }[] }
  | { kind: 'C'; executable: string; codeHash?: string; storedMode?: number };

export interface AnalysisResult {
  schemaVersion: 1;
  address: string;
  network: 'testnet';
  inspectedAt: string;
  accountKind: 'G' | 'C' | 'unknown';
  recognition: 'recognized' | 'unsupported' | 'unavailable';
  implementation?: { name: string; codeHash: string; sourceCommit?: string };
  observations?: Observations;
  mode: SecurityMode;
  findings: Finding[];
  evidence: Evidence[];
  limitations: string[];
}

export interface InspectOptions {
  signal?: AbortSignal;
}

export type InspectAccount = (address: string, options?: InspectOptions) => Promise<AnalysisResult>;
