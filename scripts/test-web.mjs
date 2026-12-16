import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const server = await preview({ preview: { host: '127.0.0.1', port: 4174, strictPort: true } });
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium',
  });
  const page = await browser.newPage();
  page.setDefaultTimeout(120_000);
  page.on('pageerror', (error) => console.error('Browser error:', error.message));
  await page.goto('http://127.0.0.1:4174');
  await page.getByRole('link', { name: 'Open the interactive demo →' }).click();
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
    await page.locator(selector).click();
    await page.locator('#confirm').click();
  }

  const text = (selector) => page.locator(selector).textContent();
  const prompt = page.locator('#command');
  assert.equal(await prompt.inputValue(), 'account create');
  await prompt.press('Enter');
  await result('Account ready on Testnet.');
  const address = await text('#account');
  assert.match(address, /^C[A-Z2-7]{55}$/);
  assert.equal(await text('#balance'), '2 XLM');
  assert.equal(await text('#mode'), 'Classical');
  await page.getByRole('link', { name: 'References', exact: true }).click();
  await page.getByRole('heading', { name: 'On-chain references' }).waitFor();
  assert.equal(await page.locator('#guide-action').isVisible(), false);
  await page.goBack();
  await page.locator('.page-nav a[aria-current="page"][href="#demo"]').waitFor();
  assert.equal(await text('#account'), address);
  assert.equal(await text('#balance'), '2 XLM');
  await prompt.fill('transfer --signer unknown');
  await prompt.press('Enter');
  assert.match(await text('#status'), /command is unavailable/);
  await prompt.fill('transfer --signer owner');
  await prompt.press('Enter');
  await page.getByRole('button', { name: 'Cancel' }).click();
  assert.equal(await text('#balance'), '2 XLM');

  await prompt.fill('transfer --signer copied-key');
  await confirm('#guide-action');
  await result('Classical-key transfer confirmed on Testnet.');
  assert.equal(await text('#balance'), '1.8 XLM');
  assert.equal(await prompt.inputValue(), 'migrate --to hybrid');
  await confirm('#guide-action');
  await result('Migration to Hybrid confirmed on Testnet.');
  assert.equal(await text('#account'), address);
  assert.equal(await text('#balance'), '1.8 XLM');
  assert.equal(await text('#mode'), 'Hybrid');
  assert.equal(await prompt.inputValue(), 'transfer --signer copied-key');
  await confirm('#guide-action');
  await result('Classical-key attempt rejected in simulation; no transaction was sent.');
  assert.equal(await prompt.inputValue(), 'migrate --to classical');
  await confirm('#guide-action');
  await result('Downgrade rejected in simulation; no transaction was sent.');
  assert.equal(await text('#balance'), '1.8 XLM');

  assert.equal(await prompt.inputValue(), 'migrate --to postquantum');
  await confirm('#guide-action');
  await result('Migration to PostQuantum confirmed on Testnet.');
  assert.equal(await text('#account'), address);
  assert.equal(await text('#balance'), '1.8 XLM');
  assert.equal(await text('#mode'), 'PostQuantum');
  assert.equal(await prompt.inputValue(), 'transfer --signer owner');
  await confirm('#guide-action');
  await result('Treasury payment confirmed on Testnet.');
  assert.equal(await text('#balance'), '1.6 XLM');
  const terminal = page.getByRole('log', { name: 'Testnet activity' });
  assert.equal(await terminal.locator('[data-kind="command"]').filter({ hasText: 'migrate --to hybrid' }).count(), 1);
  const treasuryLog = await terminal.locator('li').filter({ hasText: 'Treasury payment:' })
    .evaluateAll((rows) => rows.map((row) => row.getAttribute('data-kind')));
  assert.deepEqual(treasuryLog, ['pending', 'confirmed']);
  assert.equal(await terminal.locator('[data-kind="blocked"]').count(), 2);
  assert.equal(await terminal.locator('[data-kind="blocked"] a').count(), 0);
  assert.match(await terminal.locator('[data-kind="confirmed"] a').last().getAttribute('href'),
    /^https:\/\/stellar\.expert\/explorer\/testnet\/tx\/[0-9a-f]{64}$/);
  console.log(`Verified account: ${address}`);
  for (const event of await page.locator('#events li').all()) {
    const link = event.locator('a');
    console.log(await event.textContent(), await link.count() ? await link.getAttribute('href') : '');
  }

  await confirm('#guide-action');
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
  await new Promise((resolve, reject) => server.httpServer.close((error) => error ? reject(error) : resolve()));
}
