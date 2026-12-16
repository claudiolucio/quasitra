import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const server = process.env.WEB_TEST_URL ? undefined
  : await preview({ preview: { host: '127.0.0.1', port: 4174, strictPort: true } });
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium',
  });
  const captureDir = process.env.WEB_CAPTURE_DIR;
  if (captureDir) await mkdir(captureDir, { recursive: true });
  const page = await browser.newPage(captureDir ? { viewport: { width: 1440, height: 1000 } } : {});
  async function capture(name, frame) {
    if (!captureDir) return;
    if (frame) {
      await page.locator(frame).evaluate((node) => node.scrollIntoView({ block: 'center' }));
    }
    await page.screenshot({ path: join(captureDir, `${name}.png`), animations: 'disabled' });
  }
  page.setDefaultTimeout(120_000);
  page.on('pageerror', (error) => console.error('Browser error:', error.message));
  assert.equal((await page.goto(process.env.WEB_TEST_URL ?? 'http://127.0.0.1:4174')).status(), 200);
  await capture('01-project');
  await page.getByRole('link', { name: 'Launch Threat Lab', exact: true }).click();
  await page.locator('.page-nav a[aria-current="page"][href="#demo"]').waitFor();

  async function result(expected) {
    await page.waitForFunction((expected) => {
      const status = document.querySelector('#status')?.textContent ?? '';
      return !document.querySelector('#start')?.disabled
        && (status === expected || status.startsWith('Action failed:'));
    }, expected);
    const status = await page.locator('#status').textContent();
    assert.equal(status, expected);
    console.log(status);
  }

  async function confirm(selector) {
    const previous = await page.locator('#status').textContent();
    await page.locator(selector).click();
    await page.locator('#confirm').click();
    await page.waitForFunction((previous) => document.querySelector('#status').textContent !== previous, previous);
  }

  const text = (selector) => page.locator(selector).textContent();
  const prompt = page.locator('#command');
  const guided = page.getByRole('radio', { name: 'Guided Experience' });
  const developer = page.getByRole('radio', { name: 'Developer Mode' });
  const friendbot = /https:\/\/friendbot\.stellar\.org\//;
  await page.route(friendbot, (route) => route.abort());
  await page.locator('#guided-next').click();
  await page.waitForFunction(() => document.querySelector('#guided-next').disabled);
  await page.waitForFunction(() => !document.querySelector('#guided-next').disabled
    && document.querySelector('#status').textContent.startsWith('Action failed:'));
  assert.match(await text('#operation-fields'), /Failed/);
  assert.equal(await text('#account'), 'Not deployed');
  await page.unroute(friendbot);
  console.log('Friendbot transport failure displayed as an error; Guided Experience retry enabled.');
  await page.locator('#guided-next').click();
  await result('Account ready on Testnet.');
  const address = await text('#account');
  const livePlate = page.locator('#live-plate');
  const boundary = await livePlate.locator('.plate-boundary').getAttribute('d');
  assert.match(address, /^C[A-Z2-7]{55}$/);
  assert.equal(await text('#balance'), '2 XLM');
  assert.equal(await text('#mode'), 'Classical');
  assert.equal(await livePlate.getAttribute('data-plate-mode'), 'classical');
  await capture('02-account', '.summary');
  await page.getByRole('link', { name: 'References', exact: true }).click();
  await page.getByRole('heading', { name: 'On-chain references' }).waitFor();
  assert.equal(await page.locator('#guide-action').isVisible(), false);
  await page.goBack();
  await page.locator('.page-nav a[aria-current="page"][href="#demo"]').waitFor();
  assert.equal(await text('#account'), address);
  assert.equal(await text('#balance'), '2 XLM');
  await developer.check();
  await prompt.fill('transfer --signer unknown');
  await prompt.press('Enter');
  assert.match(await text('#status'), /command is unavailable/);
  await prompt.fill('transfer --signer owner');
  await prompt.press('Enter');
  await page.getByRole('button', { name: 'Cancel' }).click();
  assert.equal(await text('#balance'), '2 XLM');
  await guided.check();

  await confirm('#guided-next');
  await result('Classical-key transfer confirmed on Testnet.');
  assert.equal(await text('#balance'), '1.8 XLM');
  await capture('03-classical', '#operation');
  await confirm('#guided-next');
  await result('Migration to Hybrid confirmed on Testnet.');
  assert.equal(await text('#account'), address);
  assert.equal(await text('#balance'), '1.8 XLM');
  assert.equal(await text('#mode'), 'Hybrid');
  assert.equal(await livePlate.getAttribute('data-plate-mode'), 'hybrid');
  assert.equal(await livePlate.locator('.plate-boundary').getAttribute('d'), boundary);
  await capture('04-hybrid', '#operation');
  await capture('plate-confirmed', '.live-instrument');
  const rpcEndpoint = 'https://soroban-testnet.stellar.org/';
  let disconnected = false;
  const disconnectSimulation = (route) => {
    if (!disconnected && route.request().method() === 'POST'
      && route.request().postDataJSON()?.method === 'simulateTransaction') {
      disconnected = true;
      return route.abort();
    }
    return route.continue();
  };
  await page.route(rpcEndpoint, disconnectSimulation);
  await confirm('#guided-next');
  await page.waitForFunction(() => !document.querySelector('#guided-next').disabled
    && document.querySelector('#status').textContent.startsWith('Action failed:'));
  assert.ok(disconnected);
  assert.equal(await livePlate.getAttribute('data-signal'), 'unknown');
  assert.match(await text('#operation-fields'), /Failed/);
  assert.equal(await page.locator('#operation-link').isVisible(), false);
  assert.equal(await text('#balance'), '1.8 XLM');
  await page.unroute(rpcEndpoint, disconnectSimulation);
  console.log('RPC transport failure was not presented as a blocked authorization.');
  await confirm('#guided-next');
  await result('Classical-key attempt rejected in simulation; no transaction was sent.');
  assert.equal(await livePlate.getAttribute('data-signal'), 'blocked');
  assert.match(await text('#operation-fields'), /Rejected in simulation.*Ed25519 \+ ML-DSA-65.*Original Ed25519 only/);
  assert.equal(await page.locator('#operation-link').isVisible(), false);
  await capture('05-copied-key', '#operation');
  await capture('plate-blocked', '.live-instrument');
  await confirm('#guided-next');
  await result('Downgrade rejected in simulation; no transaction was sent.');
  assert.equal(await text('#balance'), '1.8 XLM');
  await capture('06-downgrade', '#operation');

  await confirm('#guided-next');
  await result('Migration to PostQuantum confirmed on Testnet.');
  assert.equal(await text('#account'), address);
  assert.equal(await text('#balance'), '1.8 XLM');
  assert.equal(await text('#mode'), 'PostQuantum');
  assert.equal(await livePlate.getAttribute('data-plate-mode'), 'postquantum');
  assert.equal(await livePlate.locator('.plate-boundary').getAttribute('d'), boundary);
  await capture('07-post-quantum', '#operation');
  await developer.check();
  assert.equal(await prompt.inputValue(), 'transfer --signer owner');
  await confirm('#guide-action');
  await result('Treasury payment confirmed on Testnet.');
  assert.equal(await livePlate.getAttribute('data-signal'), 'accepted');
  assert.equal(await text('#balance'), '1.6 XLM');
  assert.match(await text('#operation-fields'), /Confirmed.*1\.8 XLM → 1\.6 XLM/);
  const terminal = page.getByRole('log', { name: 'Testnet activity' });
  assert.equal(await terminal.locator('[data-kind="command"]').filter({ hasText: 'migrate --to hybrid' }).count(), 1);
  const treasuryLog = await terminal.locator('li').filter({ hasText: 'Treasury payment:' })
    .evaluateAll((rows) => rows.map((row) => row.getAttribute('data-kind')));
  assert.deepEqual(treasuryLog, ['pending', 'confirmed']);
  assert.equal(await terminal.locator('[data-kind="blocked"]').count(), 2);
  assert.equal(await terminal.locator('[data-kind="blocked"] a').count(), 0);
  assert.ok(await terminal.getByText(/Host authorization digest \(hex\): [0-9a-f]{64}/).count());
  assert.ok(await terminal.getByText(/Enforce simulation.*instructions.*minimum resource fee/).count());
  assert.match(await terminal.locator('[data-kind="confirmed"] a').last().getAttribute('href'),
    /^https:\/\/stellar\.expert\/explorer\/testnet\/tx\/[0-9a-f]{64}$/);
  await capture('08-payment', '#operation');
  console.log(`Verified account: ${address}`);
  for (const event of await page.locator('#events li').all()) {
    const link = event.locator('a');
    console.log(await event.textContent(), await link.count() ? await link.getAttribute('href') : '');
  }

  await guided.check();
  await confirm('#guided-next');
  await result('Account ready on Testnet.');
  const reset = await text('#account');
  assert.match(reset, /^C[A-Z2-7]{55}$/);
  assert.notEqual(reset, address);
  assert.equal(await text('#mode'), 'Classical');
  assert.equal(await text('#balance'), '2 XLM');
  console.log(`Fresh reset account: ${reset}`);
  for (const event of await page.locator('#events li').all()) {
    const link = event.locator('a');
    if (await link.count()) console.log(await event.textContent(), await link.getAttribute('href'));
  }
} finally {
  await browser?.close();
  if (server) await new Promise((resolve, reject) => server.httpServer.close((error) => error ? reject(error) : resolve()));
}
