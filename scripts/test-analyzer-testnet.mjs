import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Asset, Networks, rpc } from '@stellar/stellar-sdk';
import { inspectAccount } from '../packages/quasitra-analyzer/index.ts';
import { createSession } from '../packages/quasitra-sdk/index.ts';

const wasm = readFileSync(process.argv[2] ?? 'target/wasm32v1-none/release/quasitra_account.wasm');
const unknown = await inspectAccount(Asset.native().contractId(Networks.TESTNET));
assert.equal(unknown.recognition, 'unsupported');
assert.equal(unknown.mode, 'unknown');
console.log(JSON.stringify({ unsupported: unknown.address, evidence: unknown.evidence }));

// Only the existing SDK session can write, and only to its own disposable Testnet account.
const session = createSession(undefined, ({ label, status, hash, ledger }) => {
  console.log(JSON.stringify({ label, status, hash, ledger }));
});
try {
  await session.prepare(true);
  const payer = await inspectAccount(session.payer.toString());
  assert.equal(payer.recognition, 'recognized');
  assert.equal(payer.mode, 'classical');
  assert.equal(payer.observations.kind, 'G');
  console.log(JSON.stringify({ classicalAccount: payer.address, evidence: payer.evidence, observations: payer.observations }));

  const wallet = await (await session.deployment(wasm)).deploy();
  await wallet.fund(20_000_000n);
  const address = wallet.address.toString();
  let previousLedger = 0;
  async function checkMode(mode) {
    const observation = await inspectAccount(address);
    assert.equal(observation.recognition, 'recognized', JSON.stringify(observation));
    assert.equal(observation.mode, mode, JSON.stringify(observation));
    assert.equal(observation.address, address);
    const ledger = observation.evidence.find(({ id }) => id === 'stored-mode').ledger;
    assert.ok(ledger >= previousLedger);
    previousLedger = ledger;
    const balance = await wallet.balance();
    assert.equal(balance, 20_000_000n);
    console.log(JSON.stringify({
      account: address, ledger, codeHash: observation.implementation.codeHash, mode,
      independentBalanceReadStroops: balance.toString(),
    }));
  }

  async function migrate(target, label) {
    const recording = await session.record(wallet.migrate(target));
    return session.submit(label, await session.authorize(recording, session.hybrid));
  }

  await checkMode('classical');
  const hybrid = await migrate(1, 'Classical → Hybrid');
  previousLedger = hybrid.ledger;
  await checkMode('hybrid');

  const transfer = await session.record(wallet.transfer(2_000_000n));
  const copiedKey = await session.simulate(await session.authorize(transfer, session.ed));
  const downgrade = await session.simulate(await session.build(wallet.migrate(0)), 'record');
  for (const [label, simulation, error] of [
    ['Classical-only transfer in Hybrid', copiedKey, 'HostError: Error(Auth, InvalidAction)'],
    ['Hybrid downgrade', downgrade, 'HostError: Error(Contract, #3)'],
  ]) {
    assert.ok(rpc.Api.isSimulationError(simulation));
    assert.equal(simulation.error.split('\n', 1)[0], error);
    console.log(JSON.stringify({ experiment: label, outcome: 'simulation-rejected', ledger: simulation.latestLedger, diagnostic: error }));
  }

  const pq = await migrate(2, 'Hybrid → Post-Quantum');
  previousLedger = pq.ledger;
  await checkMode('post-quantum');
} finally {
  session.destroy();
}
