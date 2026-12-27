import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';

const systemChromium = '/usr/bin/chromium';

/** Uses CHROMIUM_PATH, then the system Chromium, then the browser installed by playwright-core. */
export function launchBrowser() {
  const executablePath = process.env.CHROMIUM_PATH
    ?? (existsSync(systemChromium) ? systemChromium : undefined);
  return chromium.launch({ executablePath });
}
