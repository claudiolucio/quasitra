import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { Keypair, rpc, xdr } from '@stellar/stellar-sdk';
import { createSession } from '../packages/quasitra-sdk/index.ts';

const [wasmPath, scenario, credentialMode] = process.argv.slice(2);
assert.ok(wasmPath, 'Pass the account WASM path');
assert.ok(scenario === undefined || scenario === '--migration', 'Unknown scenario');
assert.ok(credentialMode === undefined || credentialMode === '--fresh', 'Unknown credential mode');
const fresh = credentialMode === '--fresh';
assert.ok(fresh || !process.stdin.isTTY, 'Pipe a disposable Testnet secret or pass --migration --fresh');
const feePayer = fresh ? undefined : Keypair.fromSecret(readFileSync(0, 'utf8').trim());
const session = createSession(feePayer, ({ label, status, hash, ledger }) => {
  console.log(`${label}: ${status} ${hash}${ledger === undefined ? '' : ` at ledger ${ledger}`}`);
});
const {
  payer, asset, build, simulate, submit: submitEnforced, record, sign, withAuth, authorize,
  ed, pq, hybrid, hybridSignature, feePayerSigner,
} = session;
await session.prepare(fresh);
console.log(`Testnet fee payer: ${payer.toString()}`);
const { create: createAccount, proof, deploy } = await session.deployment(readFileSync(wasmPath));
const badProof = proof.slice();
badProof[0] ^= 1;
await expectRejection('Tampered PQ registration proof', await build(createAccount(badProof)), 'Context, InvalidAction', 'record');
const wallet = await deploy();
const { address: account, balance, mode, migrate } = wallet;
console.log(`Account: ${account.toString()} | XLM SAC: ${asset.contractId()}`);

const funding = 20_000_000n;
const payment = scenario === '--migration' ? 2_000_000n : 10_000_000n;
await wallet.fund(funding);
assert.equal(await balance(), funding);
const transfer = wallet.transfer(payment);

async function expectRejection(label, tx, error, authMode = 'enforce') {
  const sim = await simulate(tx, authMode);
  assert.ok(rpc.Api.isSimulationError(sim), `${label} unexpectedly passed`);
  assert.equal(sim.error.split('\n', 1)[0], `HostError: Error(${error})`);
  console.log(`${label} rejected at ledger ${sim.latestLedger}: ${sim.error}`);
}

const classicalTransfer = await record(transfer);
await expectRejection('Missing authorization', classicalTransfer.unsigned, 'Auth, InvalidAction');
await expectRejection('Fee-payer custody signature', await authorize(classicalTransfer, feePayerSigner), 'Auth, InvalidAction');
assert.equal(await balance(), funding);

if (scenario === '--migration') {
  await checkMigration();
} else {
  await submitEnforced('Authorized transfer', await authorize(classicalTransfer, ed));
}
session.destroy();
const remaining = await balance();
assert.equal(remaining, funding - payment * (scenario === '--migration' ? 3n : 1n));
console.log(`Account balance: ${funding} -> ${remaining} stroops`);

async function checkMigration() {
  const rejectAuth = (label, tx) => expectRejection(label, tx, 'Auth, InvalidAction');
  const rejectMode = async (label, target) => {
    await expectRejection(label, await build(migrate(target)), 'Contract, #3', 'record');
  };
  assert.equal(await mode(), 0);
  await rejectAuth('Classical transfer with only PQ', await authorize(classicalTransfer, pq));
  await rejectMode('Classical -> PQ skip', 2);
  const activateHybrid = await record(migrate(1));
  await rejectAuth('Classical-only migration', await authorize(activateHybrid, ed));
  await rejectAuth('PQ-only migration', await authorize(activateHybrid, pq));
  assert.equal(await mode(), 0);
  assert.equal(await balance(), funding);
  await submitEnforced('Classical transfer', await authorize(classicalTransfer, ed));
  await submitEnforced('Classical -> Hybrid', await authorize(activateHybrid, hybrid));
  assert.equal(await mode(), 1);
  assert.equal(await balance(), funding - payment);
  console.log(`Hybrid: same account ${account.toString()}, balance ${funding - payment} stroops`);

  const hybridTransfer = await record(transfer);
  await rejectAuth('Hybrid transfer with only Ed25519', await authorize(hybridTransfer, ed));
  await rejectAuth('Hybrid transfer with only PQ', await authorize(hybridTransfer, pq));
  await rejectAuth('Hybrid transfer with wrong Ed25519 key', await authorize(hybridTransfer, (payload) =>
    hybridSignature(feePayerSigner(payload), pq(payload))));
  await rejectAuth('Hybrid transfer with malformed PQ signature', await authorize(hybridTransfer, (payload) =>
    hybridSignature(ed(payload), xdr.ScVal.scvBytes(new Uint8Array(1)))));
  await expectRejection('Expired Hybrid authorization', await authorize(hybridTransfer, hybrid, hybridTransfer.ledger - 1), 'Auth, InvalidInput');

  const validAuth = await sign(hybridTransfer, hybrid, hybridTransfer.ledger + 100);
  for (const [label, recipient, value] of [
    ['Changed amount', payer, payment + 1n],
    ['Changed recipient', account, payment],
  ]) {
    const changed = await build(wallet.transfer(value, recipient));
    await rejectAuth(label, await withAuth(changed, validAuth));
  }

  const extraInvocation = (await record(migrate(2))).entry.rootInvocation;
  const mixed = {
    ...hybridTransfer,
    entry: new xdr.SorobanAuthorizationEntry({
      credentials: hybridTransfer.entry.credentials,
      rootInvocation: new xdr.SorobanAuthorizedInvocation({
        function: hybridTransfer.entry.rootInvocation.function,
        subInvocations: [extraInvocation],
      }),
    }),
  };
  await rejectAuth('Mixed transfer and migration authorization tree', await authorize(mixed, hybrid));
  assert.equal(await balance(), funding - payment);
  await submitEnforced('Hybrid transfer', await withAuth(hybridTransfer.unsigned, validAuth));
  await expectRejection('Replay of confirmed Hybrid transfer', await withAuth(hybridTransfer.unsigned, validAuth), 'Auth, ExistingValue');
  await rejectMode('Hybrid -> Classical downgrade', 0);
  const activatePq = await record(migrate(2));
  await rejectAuth('Hybrid -> PQ with only Ed25519', await authorize(activatePq, ed));
  await rejectAuth('Hybrid -> PQ with only PQ', await authorize(activatePq, pq));
  assert.equal(await mode(), 1);
  assert.equal(await balance(), funding - payment * 2n);

  await submitEnforced('Hybrid -> PostQuantum', await authorize(activatePq, hybrid));
  assert.equal(await mode(), 2);
  assert.equal(await balance(), funding - payment * 2n);
  console.log(`PostQuantum: same account ${account.toString()}, balance ${funding - payment * 2n} stroops`);
  await rejectMode('PQ -> Hybrid downgrade', 1);
  await expectRejection('Reinitialization at the deployed address', await build(createAccount(proof)), 'Storage, ExistingValue', 'record');
  await expectRejection('Direct constructor invocation', await build(wallet.call('__constructor')), 'Context, InvalidAction');
  assert.equal(await mode(), 2);
  const pqTransfer = await record(transfer);
  await rejectAuth('PQ transfer with only Ed25519', await authorize(pqTransfer, ed));
  await rejectAuth('Wrong ML-DSA key', await authorize(pqTransfer, (payload) => {
    const other = ml_dsa65.keygen();
    const signature = ml_dsa65.sign(payload, other.secretKey);
    other.secretKey.fill(0);
    return xdr.ScVal.scvBytes(signature);
  }));
  assert.equal(await balance(), funding - payment * 2n);
  await submitEnforced('PostQuantum transfer', await authorize(pqTransfer, pq));
}
