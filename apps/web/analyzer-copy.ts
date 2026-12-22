import type {
  AccountSignerType, AnalysisResult, DiagnosticCode, Evidence, EvidenceKind, FindingStatus, SecurityMode,
  SignatureAlgorithm,
} from '../../packages/quasitra-analyzer/types.ts';

type Outcome = NonNullable<Evidence['outcome']>;
type Headline = { title: string; explanation: string };
type NextStep = { title: string; paragraphs: string[]; offersThreatLab: boolean };

export const findingStatusLabels: Record<FindingStatus, string> = {
  pass: 'Met',
  fail: 'Not met',
  unknown: 'Not determined',
  'not-applicable': 'Does not apply',
};

export const evidenceKindLabels: Record<EvidenceKind, string> = {
  observed: 'Observed on the ledger',
  'policy-derived': 'Derived from known code',
  experiment: 'Controlled experiment',
};

export const evidenceOutcomeLabels: Record<Outcome, string> = {
  observed: 'Read from Testnet',
  confirmed: 'Confirmed on Testnet',
  'simulation-rejected': 'Rejected in simulation, not submitted',
  error: 'Read failed',
};

export const signatureLabels: Record<SignatureAlgorithm, string> = {
  ed25519: 'Ed25519',
  'ml-dsa-65': 'ML-DSA-65',
};

export const signerTypeLabels: Record<AccountSignerType, string> = {
  ed25519: 'Ed25519 key',
  'ed25519-signed-payload': 'Ed25519 signed payload',
  'pre-authorized-transaction': 'Pre-authorized transaction',
  'sha256-hash': 'SHA-256 hash',
};

const diagnosticHeadlines: Record<DiagnosticCode, Headline> = {
  'account-not-returned': {
    title: 'Account not found on Testnet',
    explanation: 'Testnet returned no entry for this address. It may never have been created, or it may be archived or removed by a Testnet reset. Check that the address belongs to Testnet.',
  },
  'code-not-returned': {
    title: 'Contract code not available',
    explanation: 'The contract exists, but Testnet did not return its code. The code may be archived, so its rules cannot be identified.',
  },
  'rpc-unavailable': {
    title: 'Testnet could not be reached',
    explanation: 'The account was not read, so nothing is known about its rules. Check your connection or try again shortly.',
  },
  'rpc-timeout': {
    title: 'Testnet took too long to answer',
    explanation: 'The account was not read, so nothing is known about its rules. Try again shortly.',
  },
  'malformed-response': {
    title: 'Testnet returned unreadable data',
    explanation: 'The response could not be decoded, so no rule was inferred from it.',
  },
  'malformed-mode': {
    title: 'Authorization mode not determined',
    explanation: 'The contract was recognized, but its stored mode is missing or invalid, so its rules cannot be stated.',
  },
};

const recognizedHeadlines: Record<SecurityMode, Headline> = {
  classical: {
    title: 'Classical authorization',
    explanation: 'The observed rules rely on classical signatures only.',
  },
  hybrid: {
    title: 'Hybrid authorization',
    explanation: 'The observed rules require a classical and a post-quantum signature together.',
  },
  'post-quantum': {
    title: 'Post-quantum authorization',
    explanation: 'The observed rules require a post-quantum signature to spend.',
  },
  unknown: {
    title: 'Authorization mode not determined',
    explanation: 'The account was recognized, but its rules could not be read reliably.',
  },
};

export function describeResult({ diagnostic, recognition, mode }: AnalysisResult): Headline {
  if (diagnostic) return diagnosticHeadlines[diagnostic.code];
  if (recognition === 'unavailable') {
    return {
      title: 'Testnet returned no usable result',
      explanation: 'The account may be missing or archived, or the network may be unreachable. This is not a security finding.',
    };
  }
  if (recognition === 'unsupported') {
    return {
      title: 'Contract not recognized',
      explanation: 'The analyzer only describes contracts it can match to a known build. This does not mean the contract is safe or unsafe.',
    };
  }
  return recognizedHeadlines[mode];
}

export function describeNextStep({ accountKind, recognition, mode }: AnalysisResult): NextStep | undefined {
  if (recognition !== 'recognized' || mode === 'unknown') return undefined;
  if (accountKind === 'G') {
    return {
      title: 'What a G-account can do',
      paragraphs: [
        'Today: a G-account cannot add a post-quantum signer. Requiring one now means opening a smart account, which has a new address, and moving assets to it.',
        'Planned: the Stellar Development Foundation intends to let existing accounts add a post-quantum signer and keep their address.',
      ],
      offersThreatLab: true,
    };
  }
  if (mode === 'post-quantum') {
    return {
      title: 'No further transition',
      paragraphs: ['Post-quantum is the final mode. The account paying network fees still signs with Ed25519.'],
      offersThreatLab: false,
    };
  }
  return {
    title: mode === 'classical' ? 'Next mode: Hybrid' : 'Next mode: Post-quantum',
    paragraphs: ['The owner can advance the account with both registered keys. Its address and balance stay the same, and the change cannot be reversed.'],
    offersThreatLab: true,
  };
}
