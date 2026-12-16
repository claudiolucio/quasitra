import { Address, Keypair, rpc } from '@stellar/stellar-sdk';
import { createSession, modes, type Mode } from '../../packages/quasitra-sdk/index.ts';
import './style.css';

type Session = ReturnType<typeof createSession>;
type Wallet = Awaited<ReturnType<Awaited<ReturnType<Session['deployment']>>['deploy']>>;
type Demo = { session: Session; wallet: Wallet; attacker: Address; mode: Mode; balance: bigint };

function element<T extends HTMLElement>(selector: string): T {
  const node = document.querySelector<T>(selector);
  if (!node) throw new Error(`Missing element ${selector}`);
  return node;
}

const account = element<HTMLAnchorElement>('#account');
const balance = element('#balance');
const mode = element('#mode');
const events = element('#events');
const status = element('#status');
const review = element<HTMLDialogElement>('#review');
const intent = element('#intent');
const confirm = element('#confirm');
const start = element<HTMLButtonElement>('#start');
const pay = element<HTMLButtonElement>('#pay');
const migrate = element<HTMLButtonElement>('#migrate');
const attack = element<HTMLButtonElement>('#attack');
const downgrade = element<HTMLButtonElement>('#downgrade');
const timeline = document.querySelectorAll('.timeline li');
const payment = 2_000_000n;
let demo: Demo | undefined;
let busy = false;

function xlm(stroops: bigint) {
  const whole = stroops / 10_000_000n;
  const fraction = (stroops % 10_000_000n).toString().padStart(7, '0').replace(/0+$/, '');
  return `${whole}${fraction ? `.${fraction}` : ''} XLM`;
}

function evidence(text: string, hash?: string) {
  const entry = document.createElement('li');
  entry.textContent = text;
  if (hash) {
    const link = document.createElement('a');
    link.href = `https://stellar.expert/explorer/testnet/tx/${encodeURIComponent(hash)}`;
    link.textContent = ` · ${hash.slice(0, 10)}…`;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    entry.append(link);
  }
  events.prepend(entry);
}

function render() {
  start.disabled = busy;
  start.textContent = demo ? 'Reset with a new account' : 'Create Testnet account';
  pay.disabled = attack.disabled = busy || !demo || demo.balance < payment;
  migrate.disabled = busy || !demo || demo.mode === 2;
  downgrade.disabled = busy || !demo || demo.mode === 0;
  account.textContent = demo?.wallet.address.toString() ?? 'Not deployed';
  if (demo) account.href = `https://lab.stellar.org/r/testnet/contract/${demo.wallet.address}`;
  else account.removeAttribute('href');
  balance.textContent = demo ? xlm(demo.balance) : '—';
  mode.textContent = demo ? modes[demo.mode] : '—';
  timeline.forEach((item, index) => {
    if (index === demo?.mode) item.setAttribute('aria-current', 'step');
    else item.removeAttribute('aria-current');
  });
}

async function refresh(current: Demo) {
  [current.mode, current.balance] = await Promise.all([current.wallet.mode(), current.wallet.balance()]);
}

async function run(pending: string, action: () => Promise<string>) {
  if (busy) return;
  busy = true;
  status.textContent = pending;
  render();
  try {
    status.textContent = await action();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    status.textContent = `Action failed: ${message}`;
    evidence(`Error: ${message}`);
    if (demo) await refresh(demo).catch(() => {});
  } finally {
    busy = false;
    render();
  }
}

function approve(fields: Record<string, string>, label = 'Sign with demo keys') {
  intent.replaceChildren();
  for (const [key, value] of Object.entries({ Network: 'Stellar Testnet', ...fields })) {
    const heading = document.createElement('dt');
    heading.textContent = key;
    const description = document.createElement('dd');
    description.textContent = value;
    intent.append(heading, description);
  }
  confirm.textContent = label;
  review.returnValue = '';
  review.showModal();
  return new Promise<boolean>((resolve) => {
    review.addEventListener('close', () => resolve(review.returnValue === 'confirm'), { once: true });
  });
}

start.addEventListener('click', async () => {
  if (demo && !await approve({
    Action: 'Create a new disposable account',
    Effect: 'The old account remains on Testnet, but this tab will discard its keys.',
  }, 'Discard old keys and create account')) return;
  await run('Creating disposable keys, funding and deploying on Testnet…', async () => {
    demo?.session.destroy();
    demo = undefined;
    events.replaceChildren();
    render();
    const session = createSession(undefined, ({ label, status, hash, ledger }) => {
      evidence(`${label}: ${status}${ledger === undefined ? '' : ` · ledger ${ledger}`}`, hash);
    });
    try {
      const response = await fetch(new URL('../../target/wasm32v1-none/release/quasitra_account.wasm', import.meta.url));
      if (!response.ok) throw new Error(`Could not load account WASM (${response.status})`);
      await session.prepare(true);
      const attacker = Address.fromString(Keypair.random().publicKey());
      await session.fundTestAddress(attacker);
      const wallet = await (await session.deployment(new Uint8Array(await response.arrayBuffer()))).deploy();
      await wallet.fund(20_000_000n);
      demo = { session, wallet, attacker, mode: await wallet.mode(), balance: await wallet.balance() };
      return 'Account ready on Testnet.';
    } catch (error) {
      session.destroy();
      throw error;
    }
  });
});

async function paymentAction(threat: boolean) {
  const current = demo;
  if (!current) return;
  const { session, wallet, attacker, mode } = current;
  const recipient = threat ? attacker : session.payer;
  const authorization = threat ? 'Original Ed25519 only' : ['Ed25519', 'Ed25519 + ML-DSA-65', 'ML-DSA-65'][mode];
  if (!await approve({
    Action: threat ? 'Classical-key spending attempt' : 'Treasury payment',
    Mode: modes[mode],
    Recipient: recipient.toString(),
    Amount: xlm(payment),
    Authorization: authorization,
  })) return;
  await run('Checking authorization on Testnet…', async () => {
    const recording = await session.record(wallet.transfer(payment, recipient));
    const signer = threat ? session.ed : [session.ed, session.hybrid, session.pq][mode];
    const tx = await session.authorize(recording, signer);
    const simulation = await session.simulate(tx);
    if (rpc.Api.isSimulationError(simulation)) {
      if (!threat || !simulation.error.startsWith('HostError: Error(Auth,')) throw new Error(simulation.error);
      evidence(`Classical-key attempt rejected in Testnet simulation · ledger ${simulation.latestLedger}: ${simulation.error}`);
      await refresh(current);
      return 'Classical-key attempt rejected in simulation; no transaction was sent.';
    }
    await session.submit(threat ? 'Classical-key transfer' : 'Treasury payment', tx);
    await refresh(current);
    return threat ? 'Classical-key transfer confirmed on Testnet.' : 'Treasury payment confirmed on Testnet.';
  });
}

async function migrationAction(reverse: boolean) {
  const current = demo;
  if (!current) return;
  const { session, wallet, mode } = current;
  const target = (reverse ? mode - 1 : mode + 1) as Mode;
  if (!await approve({
    Action: reverse ? 'Attempt downgrade' : 'Advance authorization policy',
    Account: wallet.address.toString(),
    Current: modes[mode],
    Target: modes[target],
    Authorization: reverse ? 'Testnet policy check' : 'Ed25519 + ML-DSA-65',
  }, reverse ? 'Simulate downgrade' : undefined)) return;
  await run('Checking migration policy on Testnet…', async () => {
    if (reverse) {
      const sim = await session.simulate(await session.build(wallet.migrate(target)), 'record');
      if (!rpc.Api.isSimulationError(sim) || !sim.error.startsWith('HostError: Error(Contract, #3)')) {
        throw new Error(rpc.Api.isSimulationError(sim) ? sim.error : 'Testnet accepted a downgrade in simulation');
      }
      evidence(`Downgrade rejected in Testnet simulation · ledger ${sim.latestLedger}: ${sim.error}`);
      await refresh(current);
      return 'Downgrade rejected in simulation; no transaction was sent.';
    }
    const previousBalance = await wallet.balance();
    const recording = await session.record(wallet.migrate(target));
    await session.submit(`${modes[mode]} → ${modes[target]}`, await session.authorize(recording, session.hybrid));
    await refresh(current);
    if (current.mode !== target || current.balance !== previousBalance) {
      throw new Error('Confirmed migration did not match the expected mode and balance');
    }
    evidence(`Same address and balance confirmed: ${xlm(current.balance)}`);
    return `Migration to ${modes[target]} confirmed on Testnet.`;
  });
}

pay.addEventListener('click', () => void paymentAction(false));
attack.addEventListener('click', () => void paymentAction(true));
migrate.addEventListener('click', () => void migrationAction(false));
downgrade.addEventListener('click', () => void migrationAction(true));
render();
