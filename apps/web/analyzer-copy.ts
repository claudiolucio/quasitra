import type {
  AnalysisResult, Evidence, EvidenceKind, FindingStatus, SecurityMode,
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

const signerTypeLabels: Record<string, string> = {
  signerKeyTypeEd25519: 'Ed25519 key',
  signerKeyTypeEd25519SignedPayload: 'Ed25519 signed payload',
  signerKeyTypePreAuthTx: 'Pre-authorized transaction',
  signerKeyTypeHashX: 'SHA-256 hash',
};

export function describeSignerType(signerType: string) {
  return signerTypeLabels[signerType] ?? signerType;
}

export const modeLabels: Record<SecurityMode, string> = {
  classical: 'Classical',
  hybrid: 'Hybrid',
  'post-quantum': 'Post-quantum',
  unknown: 'Not determined',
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
    explanation: 'The account was read, but its signing rules could not be classified reliably.',
  },
};

export function describeResult({ evidence, recognition, mode }: AnalysisResult): Headline {
  if (recognition === 'unavailable') {
    // The engine attaches a ledger only when Testnet answered the request.
    const testnetAnswered = evidence.some(({ ledger }) => ledger !== undefined);
    return testnetAnswered ? {
      title: 'No live account found',
      explanation: 'Testnet returned no usable entry for this address. It may never have been created, or it may be archived or removed by a Testnet reset. This is not a security finding.',
    } : {
      title: 'Testnet could not be read',
      explanation: 'The account was not read, so nothing is known about its rules. Check your connection or try again shortly.',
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
