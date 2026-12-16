import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import {
  Address, Asset, BASE_FEE, Contract, Keypair, Networks, Operation, TransactionBuilder,
  authorizeEntry, hash, nativeToScVal, rpc, scValToNative, xdr,
} from '@stellar/stellar-sdk';

const [wasmPath, scenario] = process.argv.slice(2);
assert.ok(wasmPath && !process.stdin.isTTY, 'Pipe a disposable Testnet secret and pass the account WASM path');
assert.ok(scenario === undefined || scenario === '--migration', 'Unknown scenario');
const network = Networks.TESTNET;
const server = new rpc.Server('https://soroban-testnet.stellar.org', { timeout: 15_000 });
assert.equal((await server.getVersionInfo()).protocolVersion, 30);
const feePayer = Keypair.fromSecret(readFileSync(0, 'utf8').trim());
const classical = Keypair.random();
const { publicKey: pqKey, secretKey: pqSecret } = ml_dsa65.keygen();
const native = Asset.native();
const asset = new Contract(native.contractId(network));
const payer = Address.fromString(feePayer.publicKey());

async function build(operation) {
  const source = await server.getAccount(feePayer.publicKey());
  return new TransactionBuilder(source, { fee: BASE_FEE, networkPassphrase: network })
    .addOperation(operation)
    .setTimeout(120)
    .build();
}

async function submit(label, tx, simulation) {
  assert.ok(rpc.Api.isSimulationSuccess(simulation), simulation.error);
  assert.ok(!rpc.Api.isSimulationRestore(simulation), 'Transaction needs footprint restoration');
  const signed = rpc.assembleTransaction(tx, simulation).build();
  signed.sign(feePayer);
  const sent = await server.sendTransaction(signed);
  console.log(`${label}: ${sent.status} ${sent.hash}`);
  assert.equal(sent.status, 'PENDING', sent.errorResult?.toXdr('base64'));
  const confirmed = await server.pollTransaction(sent.hash, { attempts: 30 });
  assert.equal(confirmed.status, rpc.Api.GetTransactionStatus.SUCCESS);
  console.log(`${label}: SUCCESS at ledger ${confirmed.ledger}`);
  return confirmed.returnValue;
}

async function simulateAndSubmit(label, operation) {
  const tx = await build(operation);
  return submit(label, tx, await server.simulateTransaction(tx));
}

const proofMessage = Buffer.concat([
  Buffer.from('QUASITRA/REGISTER-PQ/v1'),
  hash(Buffer.from(network)),
  classical.rawPublicKey(),
]);
const proof = ml_dsa65.sign(proofMessage, pqSecret);

const wasm = readFileSync(wasmPath);
await simulateAndSubmit('Upload account WASM', Operation.uploadContractWasm({ wasm }));

const salt = randomBytes(32);
const createAccount = (candidateProof) => Operation.createCustomContract({
  address: payer,
  salt,
  wasmHash: hash(wasm),
  constructorArgs: [
    ...[classical.rawPublicKey(), pqKey, candidateProof].map((bytes) => xdr.ScVal.scvBytes(bytes)),
    asset.address().toScVal(),
  ],
});
const badProof = proof.slice();
badProof[0] ^= 1;
await expectRejection('Tampered PQ registration proof', await build(createAccount(badProof)), 'Context, InvalidAction', 'record');
const created = await simulateAndSubmit('Deploy account', createAccount(proof));
const account = Address.fromScVal(created);
console.log(`Account: ${account.toString()} | XLM SAC: ${asset.contractId()}`);

const funding = 20_000_000n;
const payment = scenario === '--migration' ? 2_000_000n : 10_000_000n;
const amount = (value) => nativeToScVal(value, { type: 'i128' });
await simulateAndSubmit('Fund account', asset.call('transfer', payer.toScVal(), account.toScVal(), amount(funding)));

async function read(operation) {
  const tx = await build(operation);
  const sim = await server.simulateTransaction(tx, undefined, 'enforce');
  assert.ok(rpc.Api.isSimulationSuccess(sim), sim.error);
  return scValToNative(sim.result.retval);
}

const wallet = new Contract(account.toString());
const balance = () => read(asset.call('balance', account.toScVal()));
const mode = () => read(wallet.call('mode'));
const migrate = (target) => wallet.call('migrate', xdr.ScVal.scvU32(target));

assert.equal(await balance(), funding);
const transfer = asset.call('transfer', account.toScVal(), payer.toScVal(), amount(payment));

async function record(operation) {
  const unsigned = await build(operation);
  const simulation = await server.simulateTransaction(unsigned, undefined, 'record');
  assert.ok(rpc.Api.isSimulationSuccess(simulation), simulation.error);
  assert.equal(simulation.result.auth.length, 1);
  return { unsigned, entry: simulation.result.auth[0], ledger: simulation.latestLedger };
}

const edSignature = (signer) => (payload) => xdr.ScVal.scvBytes(signer.sign(payload));
const ed = edSignature(classical);
const pq = (payload) => xdr.ScVal.scvBytes(ml_dsa65.sign(payload, pqSecret));
const hybridSignature = (classicalSignature, pqSignature) => xdr.ScVal.scvMap([
  new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('classical'), val: classicalSignature }),
  new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('post_quantum'), val: pqSignature }),
]);
const hybrid = (payload) => hybridSignature(ed(payload), pq(payload));

async function sign(recording, signPayload, expiry = recording.ledger + 20) {
  return authorizeEntry(recording.entry, async (_preimage, payload) => ({
    signatureScVal: signPayload(payload),
  }), expiry, network);
}

async function withAuth(tx, auth) {
  return build(Operation.invokeHostFunction({ func: tx.operations[0].func, auth: [auth] }));
}

async function authorize(recording, signPayload, expiry) {
  return withAuth(recording.unsigned, await sign(recording, signPayload, expiry));
}

async function submitEnforced(label, tx) {
  return submit(label, tx, await server.simulateTransaction(tx, undefined, 'enforce'));
}

async function expectRejection(label, tx, error, authMode = 'enforce') {
  const sim = await server.simulateTransaction(tx, undefined, authMode);
  assert.ok(rpc.Api.isSimulationError(sim), `${label} unexpectedly passed`);
  assert.equal(sim.error.split('\n', 1)[0], `HostError: Error(${error})`);
  console.log(`${label} rejected at ledger ${sim.latestLedger}: ${sim.error}`);
}

const classicalTransfer = await record(transfer);
await expectRejection('Missing authorization', classicalTransfer.unsigned, 'Auth, InvalidAction');
await expectRejection('Fee-payer custody signature', await authorize(classicalTransfer, edSignature(feePayer)), 'Auth, InvalidAction');
assert.equal(await balance(), funding);

if (scenario === '--migration') {
  await checkMigration();
} else {
  await submitEnforced('Authorized transfer', await authorize(classicalTransfer, ed));
}
pqSecret.fill(0);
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
    hybridSignature(edSignature(feePayer)(payload), pq(payload))));
  await rejectAuth('Hybrid transfer with malformed PQ signature', await authorize(hybridTransfer, (payload) =>
    hybridSignature(ed(payload), xdr.ScVal.scvBytes(new Uint8Array(1)))));
  await expectRejection('Expired Hybrid authorization', await authorize(hybridTransfer, hybrid, hybridTransfer.ledger - 1), 'Auth, InvalidInput');

  const validAuth = await sign(hybridTransfer, hybrid, hybridTransfer.ledger + 100);
  for (const [label, recipient, value] of [
    ['Changed amount', payer, payment + 1n],
    ['Changed recipient', account, payment],
  ]) {
    const changed = await build(asset.call('transfer', account.toScVal(), recipient.toScVal(), amount(value)));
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
