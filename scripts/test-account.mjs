import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import {
  Address, Asset, BASE_FEE, Contract, Keypair, Networks, Operation, TransactionBuilder,
  authorizeEntry, hash, nativeToScVal, rpc, scValToNative, xdr,
} from '@stellar/stellar-sdk';

const [wasmPath] = process.argv.slice(2);
assert.ok(wasmPath && !process.stdin.isTTY, 'Pipe a disposable Testnet secret and pass the account WASM path');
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
pqSecret.fill(0);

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
const payment = 10_000_000n;
const amount = (value) => nativeToScVal(value, { type: 'i128' });
await simulateAndSubmit('Fund account', asset.call('transfer', payer.toScVal(), account.toScVal(), amount(funding)));

async function balance() {
  const tx = await build(asset.call('balance', account.toScVal()));
  const sim = await server.simulateTransaction(tx, undefined, 'enforce');
  assert.ok(rpc.Api.isSimulationSuccess(sim), sim.error);
  return scValToNative(sim.result.retval);
}

assert.equal(await balance(), funding);
const transfer = asset.call('transfer', account.toScVal(), payer.toScVal(), amount(payment));
const unsigned = await build(transfer);
const recorded = await server.simulateTransaction(unsigned, undefined, 'record');
assert.ok(rpc.Api.isSimulationSuccess(recorded), recorded.error);
assert.equal(recorded.result.auth.length, 1);
const [entry] = recorded.result.auth;

async function authorize(signer) {
  const auth = await authorizeEntry(entry, async (_preimage, payload) => ({
    signatureScVal: xdr.ScVal.scvBytes(signer.sign(payload)),
  }), recorded.latestLedger + 20, network);
  return build(Operation.invokeHostFunction({ func: unsigned.operations[0].func, auth: [auth] }));
}

async function expectRejection(label, tx, error, authMode = 'enforce') {
  const sim = await server.simulateTransaction(tx, undefined, authMode);
  assert.ok(rpc.Api.isSimulationError(sim), `${label} unexpectedly passed`);
  assert.equal(sim.error.split('\n', 1)[0], `HostError: Error(${error})`);
  console.log(`${label} rejected at ledger ${sim.latestLedger}: ${sim.error}`);
}

await expectRejection('Missing authorization', unsigned, 'Auth, InvalidAction');
await expectRejection('Fee-payer custody signature', await authorize(feePayer), 'Auth, InvalidAction');
assert.equal(await balance(), funding);

const valid = await authorize(classical);
await submit('Authorized transfer', valid, await server.simulateTransaction(valid, undefined, 'enforce'));
const remaining = await balance();
assert.equal(remaining, funding - payment);
console.log(`Account balance: ${funding} -> ${remaining} stroops`);
