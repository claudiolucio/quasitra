// Offline UI checks: uses the development fixtures and never contacts Testnet.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import AxeBuilder from '@axe-core/playwright';
import { Keypair } from '@stellar/stellar-sdk';
import { createServer } from 'vite';
import { launchBrowser } from './launch-browser.mjs';

const runFile = promisify(execFile);
const captureDirectory = process.env.WEB_CAPTURE_DIR;
const viewportWidths = [320, 390, 1440];
const accountAddress = 'GBKEMWONYVP7CR72VM5J5J3ANGSJUI6RXHBVSHQIJJNVBG5GBS75MSSJ';
const contractAddress = 'CANGTZGTMFCBATOWWHGSOPJ2ZIX3RWBQCKRDICUGQSKDWYTYIQ43YCGO';

/** Builds in a separate process because the development server sets NODE_ENV for this one. */
async function checkProductionBuild() {
  const outputDirectory = await mkdtemp(join(tmpdir(), 'quasitra-build-'));
  try {
    await runFile('npx', ['vite', 'build', '--logLevel', 'error', '--outDir', outputDirectory], {
      env: { ...process.env, NODE_ENV: 'production' },
    });
    const assetDirectory = join(outputDirectory, 'assets');
    const scriptNames = (await readdir(assetDirectory)).filter((fileName) => fileName.endsWith('.js'));
    const scripts = await Promise.all(scriptNames.map((fileName) => readFile(join(assetDirectory, fileName), 'utf8')));
    const code = scripts.join('\n');
    assert.ok(code.includes('Create demo treasury'), 'The production bundle was not inspected');
    assert.ok(!code.includes('Development fixture'), 'Fixtures leaked into the production bundle');
    console.log('Production bundle contains no analyzer fixtures.');
  } finally {
    await rm(outputDirectory, { recursive: true });
  }
}

async function checkInterface() {
  const server = await createServer({ logLevel: 'error', server: { host: '127.0.0.1', port: 4176, strictPort: true } });
  let browser;
  try {
    await server.listen();
    browser = await launchBrowser();
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    const status = page.locator('#analyzer-status');
    const result = page.locator('#analyzer-result');
    const inputError = page.locator('#analyzer-error');
    const addressInput = page.getByLabel('Testnet address');
    const submitButton = page.getByRole('button', { name: 'Analyze', exact: true });

    async function open(fixtureName) {
      await page.goto(`http://127.0.0.1:4176/?fixture=${fixtureName}#analyze`);
      await page.waitForFunction(() => !document.querySelector('#analyzer-submit').disabled);
    }

    async function analyze(address) {
      await addressInput.fill(address);
      await addressInput.press('Enter');
    }

    async function expectTitle(title, outcome = 'finished') {
      await result.getByRole('heading', { name: title, exact: true }).waitFor();
      assert.equal(await status.textContent(), `Analysis ${outcome}: ${title}.`);
      assert.equal(await result.getAttribute('aria-busy'), null);
    }

    async function checkPresentation(name) {
      const { violations } = await new AxeBuilder({ page }).include('#analyze').analyze();
      assert.deepEqual(violations.map(({ id, nodes }) => `${id}: ${nodes[0].html}`), [], `Accessibility: ${name}`);
      for (const width of viewportWidths) {
        await page.setViewportSize({ width, height: 1000 });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        assert.ok(overflow <= 0, `${name} overflows by ${overflow}px at ${width}px`);
        if (captureDirectory) {
          await page.screenshot({ path: join(captureDirectory, `analyzer-${name}-${width}.png`), fullPage: true });
        }
      }
      await page.setViewportSize({ width: 1440, height: 1000 });
      console.log(`${name}: accessible, no overflow at ${viewportWidths.join(', ')} px`);
    }

    /** Downloads the report on screen and compares it with the result the analyzer returned. */
    async function checkReport(address) {
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        result.getByRole('button', { name: 'Download JSON report' }).click(),
      ]);
      assert.match(download.suggestedFilename(), /^quasitra-analysis-CANGTZGT-\d{4}-\d\d-\d\dT[\d-]{8}Z\.json$/);
      const report = JSON.parse(await readFile(await download.path(), 'utf8'));
      const analyzerResult = await page.evaluate(async (inspectedAddress) => {
        const { inspectFixture } = await import('/apps/web/analyzer-fixtures.ts');
        return JSON.parse(JSON.stringify(await inspectFixture(inspectedAddress)));
      }, address);
      // Every reading is stamped when it starts, so compare the time with the page instead.
      const displayedTime = await result.locator('time').getAttribute('datetime');
      assert.deepEqual(report, { ...analyzerResult, inspectedAt: displayedTime });
      assert.equal(report.schemaVersion, 1);
    }

    await open('examples');
    assert.equal(await page.locator('#analyze-link').getAttribute('aria-current'), 'page');
    assert.match(await page.locator('#analyzer-notice').textContent(), /fixtures, not live/);
    await checkPresentation('initial');

    await analyze('not-an-address');
    assert.match(await inputError.textContent(), /not a valid G or C address/);
    assert.equal(await addressInput.getAttribute('aria-invalid'), 'true');
    assert.equal(await status.textContent(), '');
    await checkPresentation('invalid');
    await analyze('');
    assert.match(await inputError.textContent(), /Enter a Stellar address/);
    await analyze(Keypair.random().secret());
    assert.match(await inputError.textContent(), /secret key/);
    assert.equal(await addressInput.inputValue(), '');

    await page.getByRole('button', { name: 'Classical account' }).click();
    assert.equal(await inputError.textContent(), '');
    assert.equal(await result.getAttribute('aria-busy'), 'true');
    await expectTitle('Classical authorization');
    await result.getByRole('heading', { name: 'What a G-account can do' }).waitFor();
    await result.getByRole('row', { name: 'Ed25519 master key 1' }).waitFor();
    await result.getByText('Show evidence (1)').click();
    await result.getByText('6386927', { exact: true }).waitFor();
    await checkPresentation('classical-g');

    // The slower G-address response arrives after the contract result and must be discarded.
    await page.getByRole('button', { name: 'Classical account' }).click();
    await page.getByRole('button', { name: 'QUASITRA account' }).click();
    await expectTitle('Post-quantum authorization');
    await page.waitForTimeout(600);
    await expectTitle('Post-quantum authorization');
    assert.equal(await result.locator('.analysis-plate').getAttribute('data-plate-mode'), 'postquantum');
    await result.getByText('Show evidence (3)').first().click();
    await checkPresentation('post-quantum');
    await checkReport(contractAddress);

    await page.getByRole('button', { name: 'Unrecognized contract' }).click();
    await expectTitle('Contract not recognized');
    assert.equal(await result.locator('.finding').count(), 0);
    await result.getByRole('heading', { name: 'Evidence', exact: true }).waitFor();
    await result.getByText('Executable: contractExecutableStellarAsset.').waitFor();
    await checkPresentation('unsupported');

    for (const [fixtureName, address, title, outcome] of [
      ['classical', contractAddress, 'Classical authorization'],
      ['hybrid', contractAddress, 'Hybrid authorization'],
      ['malformed-mode', contractAddress, 'Authorization mode not determined'],
      ['mixed-signers', accountAddress, 'Authorization mode not determined'],
      ['not-returned', contractAddress, 'No live account found', 'incomplete'],
      ['rpc-unavailable', contractAddress, 'Testnet could not be read', 'incomplete'],
    ]) {
      await open(fixtureName);
      await analyze(address);
      await expectTitle(title, outcome);
      await result.getByText('Development fixture. Synthetic ledger data, not a Testnet result.').waitFor();
      await checkPresentation(fixtureName);
    }

    // An incomplete analysis is exported with its diagnostic, never as a security result.
    await checkReport(contractAddress);

    // The unavailable result is still on screen: recover through its retry button.
    await page.evaluate(() => history.replaceState(null, '', '/?fixture=hybrid#analyze'));
    await result.getByRole('button', { name: 'Try again' }).click();
    await expectTitle('Hybrid authorization');
    await result.getByText('Transfers under the observed mode require Ed25519 and ML-DSA-65.').waitFor();
    const readings = result.getByRole('list', { name: 'Modes observed in this tab' });
    assert.equal(await readings.count(), 0);
    await page.evaluate(() => history.replaceState(null, '', '/?fixture=post-quantum#analyze'));
    await analyze(contractAddress);
    await expectTitle('Post-quantum authorization');
    assert.deepEqual(await readings.getByRole('listitem').allTextContents(),
      ['Hybrid · ledger 6386927', 'Post-quantum · ledger 6386927']);
    await page.evaluate(() => history.replaceState(null, '', '/?fixture=hybrid#analyze'));
    await analyze(contractAddress);
    await expectTitle('Hybrid authorization');
    await result.getByRole('link', { name: 'Try the transition in Threat Lab' }).click();
    await page.getByRole('heading', { name: 'Threat Lab', level: 1 }).waitFor();

    await open('error');
    await analyze(contractAddress);
    await status.getByText(/could not finish: Simulated analyzer failure/).waitFor();
    assert.equal(await submitButton.isEnabled(), true);
    assert.deepEqual(pageErrors, []);
    console.log('Input errors, superseded results, JSON export, retry and failure recovery passed.');
  } finally {
    await browser?.close();
    await server.close();
  }
}

if (captureDirectory) await mkdir(captureDirectory, { recursive: true });
await Promise.all([checkProductionBuild(), checkInterface()]);
