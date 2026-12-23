import { Contract, Keypair, StrKey, xdr } from '@stellar/stellar-sdk';
import { describeClassical } from './adapters/classical.ts';
import { describeContract } from './adapters/quasitra.ts';
import { readTestnetLedger, type ReadLedger } from './rpc-reader.ts';
import type { AnalysisResult, InspectAccount } from './types.ts';

export type * from './types.ts';

/** @internal The reader seam is used by offline tests; application code uses inspectAccount. */
export function createInspector(readLedger: ReadLedger): InspectAccount {
  return async (address, { signal } = {}) => {
    signal?.throwIfAborted();
    const normalized = address.trim();
    const kind = StrKey.isValidEd25519PublicKey(normalized) ? 'G'
      : StrKey.isValidContract(normalized) ? 'C' : undefined;
    if (!kind) throw new TypeError('Enter a valid Stellar G- or C-address.');
    const key = kind === 'G'
      ? xdr.LedgerKey.account(new xdr.LedgerKeyAccount({
        accountId: Keypair.fromPublicKey(normalized).xdrAccountId(),
      }))
      : new Contract(normalized).getFootprint();
    const result: AnalysisResult = {
      schemaVersion: 1, address: normalized, network: 'testnet', inspectedAt: new Date().toISOString(),
      accountKind: kind, recognition: 'unavailable', mode: 'unknown', findings: [], evidence: [],
      limitations: ['Testnet snapshot only. This is not an audit, exposure score, or proof of network-wide quantum safety.'],
    };
    function unavailable(detail: string, ledger?: number) {
      result.evidence.push({
        id: 'read-unavailable', kind: 'observed', address: normalized, network: 'testnet',
        ...(ledger === undefined ? {} : { ledger }),
        method: 'getLedgerEntries', outcome: 'error', detail,
      });
      result.limitations.push(detail);
      return result;
    }

    let response;
    try {
      response = await readLedger(key);
    } catch {
      signal?.throwIfAborted();
      return unavailable('Testnet RPC read failed or returned undecodable data; no ledger or authorization conclusion is available.');
    }
    signal?.throwIfAborted();
    const ledger = response.latestLedger;
    if (!Number.isSafeInteger(ledger) || ledger < 1) {
      return unavailable('Testnet RPC did not return a valid snapshot ledger.');
    }
    const encodedKey = key.toXdr('base64');
    const matches = response.entries.filter((entry) => entry.key.toXdr('base64') === encodedKey);
    if (matches.length === 0) {
      return unavailable('The RPC did not return a live entry; it may be absent or archived.', ledger);
    }
    if (matches.length !== 1) return unavailable('The RPC returned duplicate entries for the requested key.', ledger);
    const [{ val, liveUntilLedgerSeq }] = matches;
    if (kind === 'C' && liveUntilLedgerSeq != null && liveUntilLedgerSeq < ledger) {
      return unavailable('The returned contract instance is not live at the reported ledger.', ledger);
    }
    if (key.type === 'account' && val.type === 'account'
      && val.account.accountId.toXdr('base64') === key.account.accountId.toXdr('base64')) {
      return describeClassical(result, val.account, ledger);
    }
    if (key.type === 'contractData' && val.type === 'contractData'
      && val.contractData.contract.toXdr('base64') === key.contractData.contract.toXdr('base64')
      && val.contractData.key.type === 'scvLedgerKeyContractInstance'
      && val.contractData.durability === key.contractData.durability
      && val.contractData.val.type === 'scvContractInstance') {
      return describeContract(result, val.contractData.val.instance, ledger);
    }
    return unavailable('The ledger entry does not match the requested account or expected XDR shape.', ledger);
  };
}

export const inspectAccount: InspectAccount = createInspector(readTestnetLedger);
