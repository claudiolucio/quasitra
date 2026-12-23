// C02 feasibility probe only: read ledger entries; do not sign or submit anything.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Contract, Keypair, hash, rpc, scValToNative, xdr } from '@stellar/stellar-sdk';

const [wasmPath, gAddress, knownAddress, unknownAddress] = process.argv.slice(2);
assert.ok(unknownAddress, 'Usage: node scripts/spike-analyzer.mjs WASM G_ADDRESS KNOWN_C OTHER_C');
const wasm = readFileSync(wasmPath);
const localHash = Buffer.from(hash(wasm)).toString('hex');
const server = new rpc.Server('https://soroban-testnet.stellar.org', { timeout: 15_000 });
const accountKey = xdr.LedgerKey.account(new xdr.LedgerKeyAccount({
  accountId: Keypair.fromPublicKey(gAddress).xdrAccountId(),
}));
const knownKey = new Contract(knownAddress).getFootprint();
const unknownKey = new Contract(unknownAddress).getFootprint();
const response = await server.getLedgerEntries(accountKey, knownKey, unknownKey);

function ledgerEntry(result, key, type) {
  const entry = result.entries.find((candidate) => candidate.key.toXdr('base64') === key.toXdr('base64'));
  assert.ok(entry, `No live ledger entry returned (${type})`);
  assert.equal(entry.val.type, type);
  return entry.val;
}

function instanceFor(key) {
  const value = ledgerEntry(response, key, 'contractData').contractData.val;
  assert.equal(value.type, 'scvContractInstance');
  return value.instance;
}

const { account } = ledgerEntry(response, accountKey, 'account');
const [master, low, medium, high] = account.thresholds.toXdrObject();
const known = instanceFor(knownKey);
assert.equal(known.executable.type, 'contractExecutableWasm');
const codeHash = known.executable.wasmHash.toXdr('hex');
assert.equal(codeHash, localHash);

const modeKey = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('Mode')]).toXdr('base64');
const modeEntry = known.storage?.find(({ key }) => key.toXdr('base64') === modeKey);
assert.equal(modeEntry?.val.type, 'scvU32');
const mode = scValToNative(modeEntry.val);
assert.ok([0, 1, 2].includes(mode));

const codeKey = xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: known.executable.wasmHash }));
const codeResponse = await server.getLedgerEntries(codeKey);
const { contractCode } = ledgerEntry(codeResponse, codeKey, 'contractCode');
assert.equal(contractCode.hash.toXdr('hex'), codeHash);
assert.deepEqual(Buffer.from(contractCode.code), wasm);

const unknown = instanceFor(unknownKey);
const otherHash = unknown.executable.type === 'contractExecutableWasm'
  ? unknown.executable.wasmHash.toXdr('hex') : undefined;
assert.notEqual(otherHash, localHash);
console.log(JSON.stringify({
  network: 'testnet',
  inspectedAt: new Date().toISOString(),
  ledger: response.latestLedger,
  g: { address: gAddress, thresholds: { master, low, medium, high },
    additionalSigners: account.signers.map(({ key, weight }) => ({ type: key.type, weight })) },
  known: { address: knownAddress, codeHash, mode, matchingCodeLedger: codeResponse.latestLedger,
    matchedWasmBytes: contractCode.code.length },
  unsupported: { address: unknownAddress, executable: unknown.executable.type, codeHash: otherHash },
}, null, 2));
