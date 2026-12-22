import { xdr } from '@stellar/stellar-sdk';
import { describeKnownPolicy } from '../findings.ts';
import type { AnalysisResult } from '../types.ts';
import { quasitraV1 } from './known-code.ts';

const modeKey = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('Mode')]).toXdr('base64');
const modes = ['classical', 'hybrid', 'post-quantum'] as const;

export function describeContract(result: AnalysisResult, instance: xdr.ScContractInstance, ledger: number) {
  const executable = instance.executable;
  const codeHash = executable.type === 'contractExecutableWasm' ? executable.wasmHash.toXdr('hex') : undefined;
  result.observations = { kind: 'C', executable: executable.type, ...(codeHash ? { codeHash } : {}) };
  result.evidence.push({
    id: 'contract-instance', kind: 'observed', address: result.address, network: 'testnet', ledger,
    method: 'getLedgerEntries(contract instance)', outcome: 'observed',
    ...(codeHash ? { codeHash } : {}), detail: `Executable: ${executable.type}${codeHash ? ` (${codeHash})` : ''}.`,
  });
  if (codeHash !== quasitraV1.codeHash) {
    result.recognition = 'unsupported';
    result.limitations.push('The executable does not match the reviewed QUASITRA artifact. No contract policy was inferred.');
    return result;
  }

  result.recognition = 'recognized';
  result.implementation = { ...quasitraV1 };
  const entries = instance.storage?.filter(({ key }) => key.toXdr('base64') === modeKey) ?? [];
  const value = entries.length === 1 ? entries[0].val : undefined;
  const raw = value?.type === 'scvU32' ? value.value : undefined;
  if (raw !== undefined) result.observations.storedMode = raw;
  const mode = raw === undefined ? undefined : modes[raw];
  result.evidence.push({
    id: 'stored-mode', kind: 'observed', address: result.address, network: 'testnet', ledger,
    method: 'getLedgerEntries(contract instance: Mode)', outcome: mode ? 'observed' : 'error',
    codeHash,
    detail: mode ? `Mode is scvU32(${raw}).`
      : `Expected one Mode entry with U32 0, 1 or 2; observed ${raw ?? value?.type ?? `${entries.length} matching entries`}.`,
  });
  if (!mode) {
    result.limitations.push('The executable matched, but the current mode could not be decoded. No policy findings were emitted.');
    return result;
  }
  result.mode = mode;
  describeKnownPolicy(result, mode, ledger);
  return result;
}
