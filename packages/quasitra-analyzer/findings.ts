import type { AnalysisResult, SecurityMode } from './types.ts';

const spending: Record<Exclude<SecurityMode, 'unknown'>, string> = {
  classical: 'Ed25519',
  hybrid: 'Ed25519 and ML-DSA-65',
  'post-quantum': 'ML-DSA-65',
};

export function describeKnownPolicy(result: AnalysisResult, mode: Exclude<SecurityMode, 'unknown'>, ledger: number) {
  const proof = ['contract-instance', 'stored-mode', 'known-policy'];
  result.evidence.push({
    id: 'known-policy', kind: 'policy-derived', address: result.address, network: 'testnet', ledger,
    method: 'provenance-backed code match + mode', codeHash: result.implementation?.codeHash,
    detail: `The matching contract requires ${spending[mode]} for transfers of the configured asset. Both enabled transitions require both registered keys.`,
  });
  result.findings.push(
    {
      id: 'spending-policy', property: 'Recognized spending policy', status: 'pass',
      rationale: `Transfers under the observed mode require ${spending[mode]}.`,
      evidenceIds: proof,
    },
    {
      id: 'classical-only', property: 'Reject spending with only the registered Ed25519 key',
      status: mode === 'classical' ? 'fail' : 'pass',
      rationale: mode === 'classical'
        ? 'The Classical policy authorizes spending with the registered Ed25519 key alone.'
        : 'The current policy requires a valid ML-DSA-65 signature, so Ed25519 alone is insufficient.',
      evidenceIds: proof,
    },
    {
      id: 'monotonic-migration', property: 'Reject reverse and skipped transitions', status: 'pass',
      rationale: 'Only Classical → Hybrid → Post-Quantum is allowed; both transitions require both keys. The transition does not transfer assets.',
      evidenceIds: proof,
    },
  );
  result.limitations.push('These policy findings follow from the identified source and observed mode; this inspection did not attempt any authorization or spend.');
}
