/// <reference types="vite/client" />
import { Address, Keypair, rpc } from '@stellar/stellar-sdk';
import { inspectAccount } from '../../packages/quasitra-analyzer/index.ts';
import { createSession, modes, type Mode } from '../../packages/quasitra-sdk/index.ts';
import './style.css';
import { mountAnalyzer, type AnalyzerOptions } from './analyzer.ts';
import { transactionUrl } from './explorer.ts';
import { mountPlates, renderLivePlate } from './identity-plate.ts';

type Session = ReturnType<typeof createSession>;
type Wallet = Awaited<ReturnType<Awaited<ReturnType<Session['deployment']>>['deploy']>>;
type Demo = {
  session: Session; wallet: Wallet; attacker: Address; mode: Mode; balance: bigint;
  copiedKeyWorked?: boolean; copiedKeyBlocked?: boolean; triedDowngrade?: boolean; paidWithNewKey?: boolean;
  uncertain?: boolean;
};

type Receipt = {
  action: string; required: string; provided: string; before?: bigint; after?: bigint;
  modeBefore?: Mode; modeAfter?: Mode; state: string; explanation: string;
  hash?: string; ledger?: number; custody?: boolean;
};

function element<T extends HTMLElement>(selector: string): T {
  const node = document.querySelector<T>(selector);
  if (!node) throw new Error(`Missing element ${selector}`);
  return node;
}

const account = element<HTMLAnchorElement>('#account');
const balance = element('#balance');
const mode = element('#mode');
const events = element('#events');
const terminalState = element('#terminal-state');
const status = element('#status');
const review = element<HTMLDialogElement>('#review');
const intent = element('#intent');
const confirm = element('#confirm');
const start = element<HTMLButtonElement>('#start');
const pay = element<HTMLButtonElement>('#pay');
const migrate = element<HTMLButtonElement>('#migrate');
const attack = element<HTMLButtonElement>('#attack');
const downgrade = element<HTMLButtonElement>('#downgrade');
const guideTitle = element('#guide-title');
const guideCopy = element('#guide-copy');
const guideAction = element<HTMLButtonElement>('#guide-action');
const guidedNext = element<HTMLButtonElement>('#guided-next');
const commandForm = element<HTMLFormElement>('#command-form');
const commandInput = element<HTMLInputElement>('#command');
const rule = element('#rule');
const analyzeDemo = element<HTMLButtonElement>('#analyze-demo');
const timeline = document.querySelectorAll('.timeline li');
const navigation = document.querySelectorAll<HTMLAnchorElement>('.page-nav a');
const views = ['overview', 'analyze', 'demo', 'protocol', 'references'].map((id) => element(`#${id}`));
const terminal = element('.terminal');
const operationPanel = element('#operation');
const operationFields = element('#operation-fields');
const operationExplanation = element('#operation-explanation');
const operationLink = element<HTMLAnchorElement>('#operation-link');
const payment = 2_000_000n;
const spendingKeys = ['Ed25519', 'Ed25519 + ML-DSA-65', 'ML-DSA-65'] as const;
let demo: Demo | undefined;
let busy = false;
let receipt: Receipt | undefined;

function showView(moveFocus: boolean) {
  const current = views.find((view) => `#${view.id}` === location.hash) ?? views[0];
  views.forEach((view) => { view.hidden = view !== current; });
  navigation.forEach((link) => {
    if (link.hash === `#${current.id}`) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  if (moveFocus) {
    current.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

window.addEventListener('hashchange', () => showView(true));
showView(false);

function xlm(stroops: bigint) {
  const whole = stroops / 10_000_000n;
  const fraction = (stroops % 10_000_000n).toString().padStart(7, '0').replace(/0+$/, '');
  return `${whole}${fraction ? `.${fraction}` : ''} XLM`;
}

type EventKind = 'command' | 'step' | 'pending' | 'confirmed' | 'blocked' | 'error';

function evidence(text: string, hash?: string, kind: EventKind = 'step') {
  const atLatest = events.scrollHeight - events.scrollTop - events.clientHeight < 24;
  const entry = document.createElement('li');
  entry.dataset.kind = kind;
  const time = document.createElement('time');
  const now = new Date();
  time.dateTime = now.toISOString();
  time.textContent = now.toLocaleTimeString([], { hour12: false });
  const tag = document.createElement('span');
  tag.className = 'terminal-tag';
  tag.textContent = kind.toUpperCase();
  entry.append(time, ' ', tag, ' ', text);
  if (hash) {
    const link = document.createElement('a');
    link.href = transactionUrl(hash);
    link.textContent = ` · ${hash.slice(0, 10)}…`;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    entry.append(link);
  }
  events.append(entry);
  if (atLatest) events.scrollTop = events.scrollHeight;
}

function render() {
  start.disabled = busy;
  start.textContent = demo ? 'Reset with a new account' : 'Create Testnet account';
  pay.disabled = attack.disabled = busy || !demo || !!demo.uncertain || demo.balance < payment;
  migrate.disabled = busy || !demo || !!demo.uncertain || demo.mode === 2;
  downgrade.disabled = busy || !demo || !!demo.uncertain || demo.mode === 0;
  analyzeDemo.hidden = !demo;
  analyzeDemo.disabled = busy;
  account.textContent = demo?.wallet.address.toString() ?? 'Not deployed';
  if (demo) account.href = `https://lab.stellar.org/r/testnet/contract/${demo.wallet.address}`;
  else account.removeAttribute('href');
  balance.textContent = demo ? xlm(demo.balance) : '—';
  mode.textContent = demo ? modes[demo.mode] : '—';
  timeline.forEach((item, index) => {
    if (index === demo?.mode) item.setAttribute('aria-current', 'step');
    else item.removeAttribute('aria-current');
  });
  renderGuide();
  renderReceipt();
}

function renderReceipt() {
  operationPanel.hidden = !receipt;
  const state = receipt?.state;
  renderLivePlate(demo?.mode,
    receipt?.custody && state === 'Confirmed' ? 'accepted'
      : state === 'Rejected in simulation · not submitted' ? 'blocked'
      : busy ? 'working'
      : receipt && state !== 'Confirmed' ? 'unknown' : 'idle',
    state ?? 'Waiting for a Testnet result');
  if (!receipt) return;
  const fields = [
    ['Operation', receipt.action], ['Execution', receipt.state],
    ['Required credentials', receipt.required], ['Credentials provided', receipt.provided],
    ['Mode before → after', `${receipt.modeBefore === undefined ? '—' : modes[receipt.modeBefore]} → ${receipt.modeAfter === undefined ? '—' : modes[receipt.modeAfter]}`],
    ['Balance before → after', `${receipt.before === undefined ? '—' : xlm(receipt.before)} → ${receipt.after === undefined ? '—' : xlm(receipt.after)}`],
  ];
  if (receipt.ledger !== undefined) fields.push(['Testnet ledger', String(receipt.ledger)]);
  operationFields.replaceChildren();
  for (const [name, value] of fields) {
    const row = document.createElement('div');
    const label = document.createElement('dt');
    const detail = document.createElement('dd');
    label.textContent = name;
    detail.textContent = value;
    row.append(label, detail);
    operationFields.append(row);
  }
  operationExplanation.textContent = receipt.explanation;
  operationLink.hidden = !receipt.hash;
  if (receipt.hash) {
    operationLink.href = transactionUrl(receipt.hash);
    operationLink.textContent = `Explorer: ${receipt.hash}`;
  } else {
    operationLink.removeAttribute('href');
  }
}

function guideStep(): [string, string, string, HTMLButtonElement, string] {
  if (!demo) return [
    '1 · Start with a practice treasury',
    'Create a treasury with 2 test XLM and two keys: the original key and a new one.',
    'account create', start, 'Create demo treasury',
  ];
  if (demo.uncertain) return [
    'Confirmation was unavailable',
    'Check the last transaction in the explorer. To avoid accidentally repeating a payment, start with a fresh demo account.',
    'account reset', start, 'Start with a fresh treasury',
  ];
  if (demo.mode === 0 && !demo.copiedKeyWorked && !attack.disabled) return [
    '2 · See what a copied key can do',
    'Pretend someone copied the original key. Right now that key alone can approve a payment.',
    'transfer --signer copied-key', attack, 'Try the copied key',
  ];
  if (demo.mode === 0) return [
    '3 · Make payments require both keys',
    'Approve the change with both keys. The money stays where it is; only the approval rule changes.',
    'migrate --to hybrid', migrate, 'Enable Hybrid',
  ];
  if (demo.mode === 1 && !demo.copiedKeyBlocked && !attack.disabled) return [
    '4 · Try the same copied key again',
    'The treasury still has the same address. Check whether the copied key can spend now that both keys are required.',
    'transfer --signer copied-key', attack, 'Retry the copied key',
  ];
  if (demo.mode === 1 && !demo.triedDowngrade) return [
    '5 · Try turning the old rule back on',
    'Check if someone can undo the security upgrade. This attempt only checks the network rule; it does not send a transaction.',
    'migrate --to classical', downgrade, 'Attempt downgrade',
  ];
  if (demo.mode === 1) return [
    '6 · Retire the original key',
    'Use both keys one last time to switch the treasury to the new key only.',
    'migrate --to postquantum', migrate, 'Enable Post-Quantum',
  ];
  if (!demo.paidWithNewKey && !pay.disabled) return [
    '7 · Pay with the new key only',
    'Send 0.2 test XLM normally. The treasury no longer needs the original key to approve a payment.',
    'transfer --signer owner', pay, 'Pay with the post-quantum key',
  ];
  return [
    'The treasury has changed its approval rule',
    'Its address stayed the same. Only the demo payments changed the balance. Start over with a new treasury to replay the story.',
    'account reset', start, 'Start a fresh demo',
  ];
}

function renderGuide() {
  const [title, description, command, button, label] = guideStep();
  if (!busy) {
    guideTitle.textContent = title;
    guideCopy.textContent = description;
    commandInput.value = command;
    guidedNext.textContent = label;
  }
  commandInput.disabled = busy;
  guideAction.disabled = busy || button.disabled;
  guidedNext.disabled = busy || button.disabled;
  if (demo) {
    rule.textContent = [
      'The original key (Ed25519) can approve payments by itself.',
      'The original key (Ed25519) and the new key (ML-DSA-65) must both approve every payment.',
      'Only the new key (ML-DSA-65) approves treasury payments. The separate network fee still uses Ed25519.',
    ][demo.mode];
  } else {
    rule.textContent = 'Think of a key as permission to approve a payment. The treasury keeps the same address as its approval rule changes.';
  }
}

async function refresh(current: Demo) {
  [current.mode, current.balance] = await Promise.all([current.wallet.mode(), current.wallet.balance()]);
}

async function run(pending: string, details: Pick<Receipt, 'action' | 'required' | 'provided' | 'custody'>, action: (result: Receipt) => Promise<string>) {
  if (busy) return;
  const prior = demo;
  const result: Receipt = {
    ...details, before: prior?.balance, modeBefore: prior?.mode,
    state: 'Preparing', explanation: pending,
  };
  receipt = result;
  busy = true;
  terminalState.textContent = 'Working…';
  status.textContent = pending;
  render();
  try {
    status.textContent = await action(result);
    result.after = demo?.balance;
    result.modeAfter = demo?.mode;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    status.textContent = `Action failed: ${message}`;
    evidence(message, undefined, 'error');
    const unknown = ['Submitted', 'Sending', 'Confirmation unknown'].includes(result.state);
    if (prior && prior === demo && unknown && details.action !== 'Reset with a new treasury') prior.uncertain = true;
    result.state = unknown ? 'Confirmation unknown' : result.state === 'Confirmed' ? 'Confirmed; state check failed'
      : result.state === 'Failed on-chain' ? result.state : 'Failed';
    result.explanation = 'No security result can be inferred from this error. Check the explorer if a transaction is linked; retry a pre-submission failure or reset the demo.';
  } finally {
    busy = false;
    terminalState.textContent = 'Idle';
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

function logDigest(digest: Uint8Array) {
  const hex = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
  evidence(`Host authorization digest (hex): ${hex}`);
}

function logSimulation(sim: rpc.Api.SimulateTransactionResponse) {
  if (rpc.Api.isSimulationSuccess(sim)) {
    const resources = sim.transactionData.build().resources;
    evidence(`Enforce simulation · ledger ${sim.latestLedger} · budget ${resources.instructions} instructions, ${resources.diskReadBytes} disk-read bytes, ${resources.writeBytes} write bytes, ${sim.minResourceFee} stroops minimum resource fee.`);
  }
}

start.addEventListener('click', async () => {
  const command = demo ? 'account reset' : 'account create';
  if (demo && !await approve({
    Action: 'Create a new disposable account',
    Effect: 'If the new account is ready, this tab will discard the old account’s keys.',
  }, 'Discard old keys and create account')) return;
  await run('Creating disposable keys, funding and deploying on Testnet…', {
    action: demo ? 'Reset with a new treasury' : 'Create and fund treasury',
    required: 'Testnet fee payer and proof of the new ML-DSA-65 key',
    provided: 'Disposable keys generated in this browser',
  }, async (result) => {
    evidence(command, undefined, 'command');
    evidence('Preparing a fresh treasury and disposable keys.');
    const session = createSession(undefined, ({ label, status, hash, ledger }) => {
      const kind = status === 'SUCCESS' ? 'confirmed' : status === 'PENDING' || status === 'DUPLICATE' ? 'pending' : 'error';
      const chainHash = kind !== 'error' || status === 'FAILED' ? hash : undefined;
      evidence(`${label}: ${status}${ledger === undefined ? '' : ` · ledger ${ledger}`}`, chainHash, kind);
      if (receipt && (label === 'Fund account' || receipt.state === 'Sending' || receipt.state === 'Submitted')) {
        receipt.state = kind === 'confirmed' ? 'Confirmed' : kind === 'pending' ? 'Submitted'
          : status === 'FAILED' ? 'Failed on-chain' : status === 'ERROR' ? 'Submission rejected' : 'Confirmation unknown';
        receipt.hash = chainHash;
        receipt.ledger = ledger;
        renderReceipt();
      }
    });
    try {
      const response = await fetch(new URL('../../target/wasm32v1-none/release/quasitra_account.wasm', import.meta.url));
      if (!response.ok) throw new Error(`Could not load account WASM (${response.status})`);
      evidence('Requesting test XLM from Friendbot.');
      await session.prepare(true);
      const attacker = Address.fromString(Keypair.random().publicKey());
      await session.fundTestAddress(attacker);
      evidence('Uploading the treasury contract and deploying a fresh account.');
      const wallet = await (await session.deployment(new Uint8Array(await response.arrayBuffer()))).deploy();
      await wallet.fund(20_000_000n);
      const fresh = { session, wallet, attacker, mode: await wallet.mode(), balance: await wallet.balance() };
      demo?.session.destroy();
      demo = fresh;
      result.explanation = 'A new contract address holds 2 test XLM. The Classical rule accepts the original Ed25519 key on its own.';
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
  const authorization = threat ? 'Original Ed25519 only' : spendingKeys[mode];
  if (!await approve({
    Action: threat ? 'Classical-key spending attempt' : 'Treasury payment',
    Mode: modes[mode],
    Recipient: recipient.toString(),
    Amount: xlm(payment),
    Required: spendingKeys[mode],
    Provided: authorization,
  })) return;
  await run('Checking authorization on Testnet…', {
    action: `${threat ? 'Copied-key transfer' : 'Treasury payment'} · ${xlm(payment)}`,
    required: spendingKeys[mode], provided: authorization, custody: true,
  }, async (result) => {
    evidence(threat ? 'transfer --signer copied-key' : 'transfer --signer owner', undefined, 'command');
    evidence(`Preparing ${xlm(payment)} transfer in ${modes[mode]} mode · ${authorization}.`);
    const recording = await session.record(wallet.transfer(payment, recipient));
    const signer = threat ? session.ed : [session.ed, session.hybrid, session.pq][mode];
    const tx = await session.authorize(recording, signer, undefined, logDigest);
    evidence('Checking the signed request on Testnet before submission.');
    const simulation = await session.simulate(tx);
    if (rpc.Api.isSimulationError(simulation)) {
      if (!threat || mode === 0 || simulation.error.split('\n', 1)[0] !== 'HostError: Error(Auth, InvalidAction)') {
        throw new Error(simulation.error);
      }
      await refresh(current);
      if (current.balance !== result.before || current.mode !== mode) throw new Error('Treasury state changed during the simulation');
      evidence(`Classical-key attempt rejected in Testnet simulation · ledger ${simulation.latestLedger}: ${simulation.error}`, undefined, 'blocked');
      current.copiedKeyBlocked = true;
      result.state = 'Rejected in simulation · not submitted';
      result.ledger = simulation.latestLedger;
      result.explanation = mode === 1
        ? 'The copied Ed25519 key cannot satisfy Hybrid authorization because the ML-DSA-65 signature is missing.'
        : 'Post-Quantum spending requires an ML-DSA-65 signature. The old Ed25519 key does not grant spending permission.';
      return 'Classical-key attempt rejected in simulation; no transaction was sent.';
    }
    if (threat && mode !== 0) throw new Error('Testnet unexpectedly accepted the copied key in simulation; no transaction was sent');
    logSimulation(simulation);
    result.state = 'Sending';
    renderReceipt();
    const confirmed = await session.submit(threat ? 'Classical-key transfer' : 'Treasury payment', tx);
    result.state = 'Confirmed';
    result.hash = confirmed.txHash;
    result.ledger = confirmed.ledger;
    await refresh(current);
    if (threat && mode === 0) current.copiedKeyWorked = true;
    if (!threat && mode === 2) current.paidWithNewKey = true;
    result.explanation = threat
      ? 'The Classical policy accepts a valid signature from the original Ed25519 key, even if that key was copied.'
      : `The payment satisfied the ${modes[mode]} spending rule. The fee payer covered network fees separately.`;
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
  await run('Checking migration policy on Testnet…', {
    action: `${modes[mode]} → ${modes[target]}`,
    required: reverse ? 'Not permitted by the contract' : spendingKeys[1],
    provided: reverse ? 'None; eligibility checked first' : spendingKeys[1],
    custody: true,
  }, async (result) => {
    evidence(`migrate --to ${modes[target].toLowerCase()}`, undefined, 'command');
    if (reverse) {
      evidence(`Simulating ${modes[mode]} → ${modes[target]} without submitting a transaction.`);
      const sim = await session.simulate(await session.build(wallet.migrate(target)), 'record');
      if (!rpc.Api.isSimulationError(sim) || !sim.error.startsWith('HostError: Error(Contract, #3)')) {
        throw new Error(rpc.Api.isSimulationError(sim) ? sim.error : 'Testnet accepted a downgrade in simulation');
      }
      await refresh(current);
      if (current.balance !== result.before || current.mode !== mode) throw new Error('Treasury state changed during the simulation');
      evidence(`Downgrade rejected in Testnet simulation · ledger ${sim.latestLedger}: ${sim.error}`, undefined, 'blocked');
      current.triedDowngrade = true;
      result.state = 'Rejected in simulation · not submitted';
      result.ledger = sim.latestLedger;
      result.explanation = 'The contract only permits the next security mode. A downgrade is invalid before any signature is checked.';
      return 'Downgrade rejected in simulation; no transaction was sent.';
    }
    const previousBalance = await wallet.balance();
    result.before = previousBalance;
    evidence(`Preparing ${modes[mode]} → ${modes[target]}. Both keys must approve this change.`);
    const recording = await session.record(wallet.migrate(target));
    const tx = await session.authorize(recording, session.hybrid, undefined, logDigest);
    const sim = await session.simulate(tx);
    if (rpc.Api.isSimulationError(sim)) throw new Error(sim.error);
    logSimulation(sim);
    result.state = 'Sending';
    renderReceipt();
    // An unconfirmed migration may still have reached the ledger, so any earlier reading is outdated.
    const confirmed = await session.submit(`${modes[mode]} → ${modes[target]}`, tx)
      .finally(() => analyzer.markOutdated(wallet.address.toString()));
    result.state = 'Confirmed';
    result.hash = confirmed.txHash;
    result.ledger = confirmed.ledger;
    await refresh(current);
    if (current.mode !== target || current.balance !== previousBalance) {
      throw new Error('Confirmed migration did not match the expected mode and balance');
    }
    evidence(`Same address and balance confirmed: ${xlm(current.balance)}`);
    result.explanation = 'Both keys approved the next mode. The same contract address and asset balance were verified after the transition.';
    return `Migration to ${modes[target]} confirmed on Testnet.`;
  });
}

/** Development builds can replace the live reader with offline fixtures through `?fixture=<name>`. */
async function chooseAnalyzerSource(): Promise<AnalyzerOptions> {
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('fixture')) {
    const { fixtureNotice, inspectFixture } = await import('./analyzer-fixtures.ts');
    return { inspectAccount: inspectFixture, notice: fixtureNotice };
  }
  return { inspectAccount };
}

const analyzer = mountAnalyzer(await chooseAnalyzerSource());
analyzeDemo.addEventListener('click', () => {
  if (!demo) return;
  location.hash = 'analyze';
  analyzer.inspect(demo.wallet.address.toString());
});
pay.addEventListener('click', () => void paymentAction(false));
attack.addEventListener('click', () => void paymentAction(true));
migrate.addEventListener('click', () => void migrationAction(false));
downgrade.addEventListener('click', () => void migrationAction(true));
guidedNext.addEventListener('click', () => guideStep()[3].click());
document.querySelectorAll<HTMLInputElement>('input[name="experience"]').forEach((input) => {
  input.addEventListener('change', () => {
    if (!input.checked) return;
    const developer = input.value === 'developer';
    commandForm.hidden = terminal.hidden = !developer;
    guidedNext.hidden = developer;
    if (developer) events.scrollTop = events.scrollHeight;
  });
});
commandForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (busy) return;
  const command = commandInput.value.trim().toLowerCase().split(/\s+/).join(' ');
  const mode = demo?.mode;
  const actions = new Map<string, HTMLButtonElement>([
    [demo ? 'account reset' : 'account create', start],
    ['transfer --signer copied-key', attack],
    ['transfer --signer owner', pay],
  ]);
  if (mode !== undefined) {
    if (mode < 2) actions.set(`migrate --to ${modes[mode + 1].toLowerCase()}`, migrate);
    if (mode > 0) actions.set(`migrate --to ${modes[mode - 1].toLowerCase()}`, downgrade);
  }
  const action = actions.get(command);
  if (action && !action.disabled) {
    action.click();
  } else {
    status.textContent = `That command is unavailable at this step. Try: ${guideStep()[2]}`;
  }
});
mountPlates();
render();
