import type { xdr } from '@stellar/stellar-sdk';
import type { AnalysisResult } from '../types.ts';

export function describeClassical(result: AnalysisResult, account: xdr.AccountEntry, ledger: number) {
  const [master, low, medium, high] = account.thresholds.toXdrObject();
  const additionalSigners = account.signers.map(({ key, weight }) => ({ type: key.type, weight }));
  const active = additionalSigners.filter(({ weight }) => weight > 0);
  const onlyEd25519 = (master > 0 || active.length > 0) && active.every(({ type }) => type === 'signerKeyTypeEd25519');
  result.recognition = 'recognized';
  result.mode = onlyEd25519 ? 'classical' : 'unknown';
  result.observations = { kind: 'G', thresholds: { master, low, medium, high }, additionalSigners };
  result.evidence.push({
    id: 'account-entry', kind: 'observed', address: result.address, network: 'testnet', ledger,
    method: 'getLedgerEntries(account)', outcome: 'observed',
    detail: `Master Ed25519 weight: ${master}; low/medium/high thresholds: ${low}/${medium}/${high}; additional signers: ${additionalSigners.map(({ type, weight }) => `${type} (weight ${weight})`).join(', ') || 'none'}.`,
  });
  result.findings.push({
    id: 'g-authorization', property: 'All observed active signers are Ed25519', status: onlyEd25519 ? 'pass' : 'unknown',
    rationale: onlyEd25519
      ? 'All observed positive-weight signers are Ed25519. This identifies the signer family, not effective control or safety for every operation.'
      : 'The account has no observed positive-weight signer or includes another active signer type. The effective authorization composition is not inferred.',
    evidenceIds: ['account-entry'],
    recommendation: 'A G-address does not convert in place. Try a separate QUASITRA account in the Threat Lab.',
  });
  result.limitations.push('The snapshot does not establish who controls any signer or which authorization path applies to a particular operation.');
  return result;
}
