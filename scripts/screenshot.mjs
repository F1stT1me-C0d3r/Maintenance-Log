// Screenshot every page of the running app and report browser console errors.
//
//   npm install -D playwright          (once; then: npx playwright install chromium)
//   node scripts/screenshot.mjs        (app running on http://localhost:3000)
//   BASE=http://localhost:3100 node scripts/screenshot.mjs
//
// Output: shots/<page>.png and shots/<page>-mobile.png
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE || 'http://localhost:3000';
const pages = [
  ['fleet', '/'],
  ['vehicle', '/vehicle.html?id=1'],
  ['log', '/log.html?plate=B9D945'],
  ['entries', '/entries.html'],
  ['rules', '/rules.html'],
  ['vehicles', '/vehicles.html'],
];
const viewports = { desktop: { width: 1100, height: 900 }, mobile: { width: 390, height: 844 } };

mkdirSync('shots', { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const problems = [];

for (const [vpName, viewport] of Object.entries(viewports)) {
  const page = await browser.newPage({ viewport });
  page.on('pageerror', (e) => problems.push(`${vpName}: pageerror ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`${vpName}: console ${m.text()}`); });
  for (const [name, path] of pages) {
    await page.goto(BASE + path, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1200); // let timers tick once
    const file = `shots/${name}${vpName === 'mobile' ? '-mobile' : ''}.png`;
    await page.screenshot({ path: file, fullPage: name !== 'fleet' });
    console.log('saved', file);
  }
  await page.close();
}
await browser.close();
console.log(problems.length ? '\nProblems:\n' + problems.join('\n') : '\nNo page errors.');
