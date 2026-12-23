import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Contract, StrKey, xdr } from '@stellar/stellar-sdk';
import { createInspector } from '../packages/quasitra-analyzer/index.ts';
import { quasitraV1 } from '../packages/quasitra-analyzer/adapters/known-code.ts';

// Synthetic ledger entries for offline decoding, never published as on-chain evidence.
const g = StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(1));
const c = StrKey.encodeContract(new Uint8Array(32).fill(2));
const ledger = 123;
const otherHash = '55'.repeat(32);
const instanceKey = new Contract(c).getFootprint();

function accountEntry(key, signers, master = 1) {
  return xdr.LedgerEntryData.account(new xdr.AccountEntry({
    accountId: key.account.accountId,
    balance: 0n, seqNum: 0n, numSubEntries: signers.length, inflationDest: null,
    flags: 0, homeDomain: '', thresholds: new Uint8Array([master, 1, 2, 3]), signers,
    ext: xdr.AccountEntryExt.v0(),
  }));
}

function contractEntry(mode, codeHash = quasitraV1.codeHash) {
  const storage = mode === undefined ? [] : [new xdr.ScMapEntry({
    key: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('Mode')]), val: mode,
  })];
  const value = new xdr.ScContractInstance({
    executable: xdr.ContractExecutable.contractExecutableWasm(codeHash), storage,
  });
  return xdr.LedgerEntryData.contractData(new xdr.ContractDataEntry({
    contract: instanceKey.contractData.contract, key: instanceKey.contractData.key,
    durability: instanceKey.contractData.durability, val: xdr.ScVal.scvContractInstance(value),
    ext: xdr.ExtensionPoint.v0(),
  }));
}

const inspectEntry = (entry, expires) => createInspector(async (key) => ({
  latestLedger: ledger, entries: [{ key, val: entry(key), liveUntilLedgerSeq: expires }],
}));

test('recognizes a G-account signer family and reports weighted thresholds', async () => {
  const signers = [new xdr.Signer({
    key: xdr.SignerKey.signerKeyTypeEd25519(new Uint8Array(32).fill(3)), weight: 2,
  })];
  const result = await inspectEntry((key) => accountEntry(key, signers))(g);
  assert.equal(result.mode, 'classical');
  assert.deepEqual(result.observations, {
    kind: 'G', thresholds: { master: 1, low: 1, medium: 2, high: 3 },
    additionalSigners: [{ type: 'signerKeyTypeEd25519', weight: 2 }],
  });
  assert.equal(result.evidence[0].ledger, ledger);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), result);
});

test('does not infer G-account policy from mixed or inactive signers', async () => {
  const signers = [new xdr.Signer({
    key: xdr.SignerKey.signerKeyTypeHashX(new Uint8Array(32).fill(4)), weight: 2,
  })];
  for (const result of [
    await inspectEntry((key) => accountEntry(key, signers))(g),
    await inspectEntry((key) => accountEntry(key, [], 0))(g),
  ]) {
    assert.equal(result.mode, 'unknown');
    assert.equal(result.findings[0].status, 'unknown');
  }
});

test('derives spending and transition policy only for proven hash and valid mode', async () => {
  for (const [number, expected] of ['classical', 'hybrid', 'post-quantum'].entries()) {
    const result = await inspectEntry(() => contractEntry(xdr.ScVal.scvU32(number)))(c);
    assert.equal(result.recognition, 'recognized');
    assert.equal(result.mode, expected);
    assert.equal(result.observations.storedMode, number);
    assert.equal(result.implementation.codeHash, quasitraV1.codeHash);
    assert.deepEqual(result.evidence.map(({ kind }) => kind), ['observed', 'observed', 'policy-derived']);
    assert.equal(result.findings.find(({ id }) => id === 'classical-only').status, number === 0 ? 'fail' : 'pass');
    assert.ok(result.findings.every(({ evidenceIds }) =>
      evidenceIds.every((id) => result.evidence.some((entry) => entry.id === id))));
  }
});

test('separates unrecognized code, malformed mode, and archived instances', async () => {
  const unknown = await inspectEntry(() => contractEntry(xdr.ScVal.scvU32(2), otherHash))(c);
  assert.equal(unknown.recognition, 'unsupported');
  assert.equal(unknown.mode, 'unknown');
  assert.equal(unknown.observations.storedMode, undefined);
  assert.deepEqual(unknown.findings, []);
  for (const mode of [undefined, xdr.ScVal.scvU32(3), xdr.ScVal.scvSymbol('Hybrid')]) {
    const invalid = await inspectEntry(() => contractEntry(mode))(c);
    assert.equal(invalid.recognition, 'recognized');
    assert.equal(invalid.mode, 'unknown');
    assert.equal(invalid.evidence.at(-1).outcome, 'error');
    assert.deepEqual(invalid.findings, []);
  }
  const expired = await inspectEntry(() => contractEntry(xdr.ScVal.scvU32(2)), ledger - 1)(c);
  assert.equal(expired.recognition, 'unavailable');
  assert.match(expired.evidence[0].detail, /not live/);
});

test('distinguishes invalid input, missing ledger entry, and RPC failure', async () => {
  const inspectMissing = createInspector(async () => ({ latestLedger: ledger, entries: [] }));
  const inspectFailed = createInspector(async () => { throw new Error('raw transport response'); });
  await assert.rejects(createInspector(() => assert.fail('Invalid format must not reach RPC'))('bad-address'), TypeError);
  const missing = await inspectMissing(g);
  const failed = await inspectFailed(g);
  assert.equal(missing.recognition, 'unavailable');
  assert.equal(missing.evidence[0].ledger, ledger);
  assert.equal(failed.recognition, 'unavailable');
  assert.equal(failed.evidence[0].ledger, undefined);
  assert.doesNotMatch(failed.evidence[0].detail, /raw transport/);
  assert.deepEqual(failed.findings, []);
});

test('cancellation discards a returned result', async () => {
  const controller = new AbortController();
  const inspect = createInspector(async () => {
    controller.abort();
    return { latestLedger: ledger, entries: [] };
  });
  await assert.rejects(inspect(g, { signal: controller.signal }), { name: 'AbortError' });
  await assert.rejects(createInspector(() => assert.fail('Aborted input must not reach RPC'))(g, { signal: controller.signal }),
    { name: 'AbortError' });
});
