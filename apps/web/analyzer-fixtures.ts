/**
 * Development-only ledger data for offline interface checks.
 * main.ts imports this module only in development, when the URL has `?fixture=<name>`.
 *
 * The real analyzer decodes these synthetic entries, so results always have the engine's shape.
 * `examples` imitates the three example addresses on the page.
 */
import { xdr } from '@stellar/stellar-sdk';
import { quasitraV1 } from '../../packages/quasitra-analyzer/adapters/known-code.ts';
import { createInspector, type InspectAccount } from '../../packages/quasitra-analyzer/index.ts';

type CreateEntry = (key: xdr.LedgerKey) => xdr.LedgerEntryData;

const syntheticLedger = 6386927;

function accountEntry(signers: xdr.Signer[] = []): CreateEntry {
  return (key) => {
    if (key.type !== 'account') throw new Error('This fixture needs a G-address');
    return xdr.LedgerEntryData.account(new xdr.AccountEntry({
      accountId: key.account.accountId,
      balance: 0n, seqNum: 0n, numSubEntries: signers.length, inflationDest: null,
      flags: 0, homeDomain: '', thresholds: new Uint8Array([1, 0, 0, 0]), signers,
      ext: xdr.AccountEntryExt.v0(),
    }));
  };
}

const quasitraExecutable = xdr.ContractExecutable.contractExecutableWasm(quasitraV1.codeHash);

function contractEntry(mode: number, executable: xdr.ContractExecutable = quasitraExecutable): CreateEntry {
  return (key) => {
    if (key.type !== 'contractData') throw new Error('This fixture needs a C-address');
    const instance = new xdr.ScContractInstance({
      executable,
      storage: [new xdr.ScMapEntry({
        key: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('Mode')]), val: xdr.ScVal.scvU32(mode),
      })],
    });
    return xdr.LedgerEntryData.contractData(new xdr.ContractDataEntry({
      contract: key.contractData.contract, key: key.contractData.key,
      durability: key.contractData.durability, val: xdr.ScVal.scvContractInstance(instance),
      ext: xdr.ExtensionPoint.v0(),
    }));
  };
}

const exampleEntries: Record<string, CreateEntry> = {
  GBKEMWONYVP7CR72VM5J5J3ANGSJUI6RXHBVSHQIJJNVBG5GBS75MSSJ: accountEntry(),
  CANGTZGTMFCBATOWWHGSOPJ2ZIX3RWBQCKRDICUGQSKDWYTYIQ43YCGO: contractEntry(2),
  CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC: contractEntry(0, xdr.ContractExecutable.contractExecutableStellarAsset()),
};

const syntheticEntries: Record<string, CreateEntry> = {
  classical: contractEntry(0),
  hybrid: contractEntry(1),
  'post-quantum': contractEntry(2),
  'malformed-mode': contractEntry(3),
  'mixed-signers': accountEntry([new xdr.Signer({
    key: xdr.SignerKey.signerKeyTypeHashX(new Uint8Array(32).fill(4)), weight: 2,
  })]),
};

/** Ignores the abort signal and answers G-addresses last, so the UI must discard superseded results. */
export const inspectFixture: InspectAccount = async (address) => {
  await new Promise((resolve) => { setTimeout(resolve, address.startsWith('G') ? 400 : 50); });
  const fixtureName = new URLSearchParams(location.search).get('fixture') ?? '';
  if (fixtureName === 'error') throw new Error('Simulated analyzer failure');
  const createEntry = fixtureName === 'examples' ? exampleEntries[address] : syntheticEntries[fixtureName];
  const inspect = createInspector(async (key) => {
    if (fixtureName === 'rpc-unavailable') throw new Error('Simulated transport failure');
    return { latestLedger: syntheticLedger, entries: createEntry ? [{ key, val: createEntry(key) }] : [] };
  });
  const result = await inspect(address);
  result.limitations.push('Development fixture. Synthetic ledger data, not a Testnet result.');
  return result;
};

export const fixtureNotice = 'Development build. These results are fixtures, not live Testnet reads.';
