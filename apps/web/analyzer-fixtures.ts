/**
 * Development-only results, used until the analyzer engine is available.
 * main.ts imports this module only when Vite runs in development mode.
 *
 * The three example addresses replay a read-only Testnet probe
 * (the C02 spike from PR #1, 2026-12-22, ledger 6386927).
 * `?fixture=<name>` selects a synthetic state, which carries no ledger evidence.
 */
import type {
  AnalysisResult, DiagnosticCode, Evidence, Finding, InspectAccount, SecurityMode,
} from '../../packages/quasitra-analyzer/types.ts';

const probeLedger = 6386927;
const probeTime = '2026-12-22T16:51:37.084Z';
const quasitraImplementation = {
  name: 'QUASITRA account',
  codeHash: 'a8911e522fd12a9bc1e074018d4587b2136ad7f3c70f2e125426a5fec6d47e73',
  sourceCommit: '68555107aaeb056d89f110264dd2d6c4eec911fb',
};
const classicalAddress = 'GBKEMWONYVP7CR72VM5J5J3ANGSJUI6RXHBVSHQIJJNVBG5GBS75MSSJ';
const quasitraAddress = 'CAGU7BGQF74PL3I5HMYZULHVCN3ZS534WK6SZZYL5ND43TYMX7ACGQQD';
const unsupportedAddress = 'CAWESYXEZUQKRJLCZCOFS2TDBTITBULL5BFPVQHH6GCFDXISXVJEC342';
const syntheticLabel = 'Development fixture — no ledger evidence.';
const recordedLabel = 'Development fixture replaying a recorded Testnet read. It is not a live result.';

type ResultDetails = Pick<AnalysisResult, 'recognition' | 'mode'> & Partial<AnalysisResult>;

function createResult(address: string, details: ResultDetails): AnalysisResult {
  return {
    schemaVersion: 1,
    address,
    network: 'testnet',
    inspectedAt: new Date().toISOString(),
    accountKind: address.startsWith('G') ? 'G' : 'C',
    findings: [],
    evidence: [],
    limitations: [syntheticLabel],
    ...details,
  };
}

function observe(address: string, id: string, detail: string, codeHash?: string): Evidence {
  return {
    id, address, detail, codeHash,
    kind: 'observed', network: 'testnet', ledger: probeLedger, method: 'getLedgerEntries', outcome: 'observed',
  };
}

function describeSpendingRules(mode: SecurityMode, evidenceIds: string[] = []): Finding[] {
  const requiresPostQuantum = mode === 'hybrid' || mode === 'post-quantum';
  return [{
    id: 'post-quantum-required',
    property: 'Spending requires a post-quantum signature',
    status: requiresPostQuantum ? 'pass' : 'fail',
    rationale: requiresPostQuantum
      ? 'The recognized policy checks an ML-DSA-65 signature on every transfer.'
      : 'Classical signatures are sufficient under the observed rules.',
    evidenceIds,
  }];
}

const recordedResults: Record<string, () => AnalysisResult> = {
  [classicalAddress]: () => createResult(classicalAddress, {
    recognition: 'recognized',
    mode: 'classical',
    inspectedAt: probeTime,
    accountSigning: {
      thresholds: { low: 0, medium: 0, high: 0 },
      signers: [{ type: 'ed25519', key: classicalAddress, weight: 1 }],
    },
    findings: describeSpendingRules('classical', ['signers']),
    evidence: [observe(classicalAddress, 'signers',
      'Master Ed25519 key with weight 1. Thresholds low 0, medium 0, high 0. No additional signers.')],
    limitations: [recordedLabel, 'Signers and thresholds do not describe every possible authorization path.'],
  }),
  [quasitraAddress]: () => createResult(quasitraAddress, {
    recognition: 'recognized',
    mode: 'post-quantum',
    inspectedAt: probeTime,
    implementation: quasitraImplementation,
    requiredSignatures: ['ml-dsa-65'],
    findings: describeSpendingRules('post-quantum', ['code', 'mode']),
    evidence: [
      observe(quasitraAddress, 'code',
        'The deployed code matches the local build byte for byte (7,336 bytes).', quasitraImplementation.codeHash),
      observe(quasitraAddress, 'mode', 'Instance storage holds Mode = 2.'),
    ],
    limitations: [recordedLabel, 'Recognizing a build is not a security audit.'],
  }),
  [unsupportedAddress]: () => createResult(unsupportedAddress, {
    recognition: 'unsupported',
    mode: 'unknown',
    inspectedAt: probeTime,
    limitations: [recordedLabel],
  }),
};

function describeUnavailable(code: DiagnosticCode, detail: string): ResultDetails {
  return { recognition: 'unavailable', mode: 'unknown', diagnostic: { code, detail } };
}

const syntheticStates: Record<string, ResultDetails> = {
  classical: {
    recognition: 'recognized', mode: 'classical', implementation: quasitraImplementation,
    requiredSignatures: ['ed25519'],
    findings: describeSpendingRules('classical'),
  },
  hybrid: {
    recognition: 'recognized', mode: 'hybrid', implementation: quasitraImplementation,
    requiredSignatures: ['ed25519', 'ml-dsa-65'],
    findings: describeSpendingRules('hybrid'),
  },
  'malformed-mode': {
    recognition: 'recognized', mode: 'unknown', implementation: quasitraImplementation,
    diagnostic: { code: 'malformed-mode', detail: 'Mode is not a U32 between 0 and 2.' },
  },
  'account-not-returned': describeUnavailable('account-not-returned', 'getLedgerEntries returned no entries.'),
  'code-not-returned': describeUnavailable('code-not-returned', 'getLedgerEntries returned no ContractCode entry.'),
  'rpc-unavailable': describeUnavailable('rpc-unavailable', 'The RPC request failed.'),
  'rpc-timeout': describeUnavailable('rpc-timeout', 'No RPC answer within 15 seconds.'),
  'malformed-response': describeUnavailable('malformed-response', 'The ledger entry could not be decoded.'),
};

/** Ignores the abort signal and answers G-addresses last, so the UI must discard superseded results. */
export const inspectFixture: InspectAccount = async (address) => {
  await new Promise((resolve) => { setTimeout(resolve, address.startsWith('G') ? 400 : 50); });
  const fixtureName = new URLSearchParams(location.search).get('fixture');
  if (fixtureName === 'error') throw new Error('Simulated analyzer failure');
  if (fixtureName && syntheticStates[fixtureName]) return createResult(address, syntheticStates[fixtureName]);
  return recordedResults[address]?.() ?? createResult(address, syntheticStates['account-not-returned']);
};

export const fixtureNotice = 'Development build. These results are fixtures, not live Testnet reads.';
