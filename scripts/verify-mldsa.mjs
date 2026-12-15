import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import {
  Account, BASE_FEE, Contract, Keypair, Networks, TransactionBuilder, rpc, scValToNative, xdr,
} from '@stellar/stellar-sdk';

const [mode] = process.argv.slice(2);
assert.ok(mode, 'Usage: node scripts/verify-mldsa.mjs --local | CONTRACT_ID');

const message = Buffer.from('QUASITRA M1: ML-DSA-65 interoperability');
const { publicKey, secretKey } = ml_dsa65.keygen();
const signature = ml_dsa65.sign(message, secretKey);
secretKey.fill(0);

const tamperedSignature = signature.slice();
tamperedSignature[0] ^= 1;
assert.equal(publicKey.length, 1952);
assert.equal(signature.length, 3309);
assert.equal(ml_dsa65.verify(signature, message, publicKey), true);
assert.equal(ml_dsa65.verify(tamperedSignature, message, publicKey), false);
console.log(`Local ML-DSA-65 checks passed (${publicKey.length}-byte key, ${signature.length}-byte signature)`);

if (mode !== '--local') {
  await verifyOnTestnet(mode);
}

async function verifyOnTestnet(contractId) {
  assert.ok(!process.stdin.isTTY, 'Pipe a disposable Testnet secret on stdin');
  const contract = new Contract(contractId);
  const feePayer = Keypair.fromSecret(readFileSync(0, 'utf8').trim());
  const server = new rpc.Server('https://soroban-testnet.stellar.org', { timeout: 15_000 });
  const version = await server.getVersionInfo();
  assert.equal(version.protocolVersion, 30);
  const account = await server.getAccount(feePayer.publicKey());

  const [validTx, tamperedTx] = [signature, tamperedSignature].map((candidate) =>
    new TransactionBuilder(new Account(feePayer.publicKey(), account.sequenceNumber()), {
      fee: BASE_FEE,
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(contract.call('verify', ...[publicKey, message, candidate].map(
        (bytes) => xdr.ScVal.scvBytes(bytes),
      )))
      .setTimeout(120)
      .build(),
  );

  const rejected = await server.simulateTransaction(tamperedTx, undefined, 'enforce');
  assert.ok(rpc.Api.isSimulationError(rejected), 'Testnet accepted the tampered signature');
  assert.equal(rejected.error.split('\n', 1)[0], 'HostError: Error(Crypto, InvalidInput)');
  console.log(`Tampered signature rejected in simulation at ledger ${rejected.latestLedger}: ${rejected.error}`);

  const valid = await server.simulateTransaction(validTx, undefined, 'enforce');
  assert.ok(rpc.Api.isSimulationSuccess(valid), valid.error);
  assert.ok(!rpc.Api.isSimulationRestore(valid), 'Verifier footprint needs restoration');
  assert.equal(scValToNative(valid.result.retval), true);
  const { instructions, diskReadBytes, writeBytes, footprint } = valid.transactionData.build().resources;
  console.log('Valid signature simulation:', {
    ledger: valid.latestLedger,
    instructions,
    diskReadBytes,
    writeBytes,
    readOnlyEntries: footprint.readOnly.length,
    readWriteEntries: footprint.readWrite.length,
    minResourceFeeStroops: valid.minResourceFee,
  });

  const signed = rpc.assembleTransaction(validTx, valid).build();
  signed.sign(feePayer);
  const submitted = await server.sendTransaction(signed);
  console.log(`Verification submission: ${submitted.status} ${submitted.hash}`);
  assert.equal(submitted.status, 'PENDING', submitted.errorResult?.toXdr('base64'));
  const confirmed = await server.pollTransaction(submitted.hash, { attempts: 30 });
  assert.equal(confirmed.status, rpc.Api.GetTransactionStatus.SUCCESS);
  assert.equal(scValToNative(confirmed.returnValue), true);
  console.log(`Verification confirmed: ${confirmed.status}, ledger ${confirmed.ledger}, return true`);
}
