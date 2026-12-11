// Offline check for the crisis kiosk PWA:
// 1. Load #/kiosk online twice so the service worker caches the shell and hashed assets.
// 2. Go offline and reload.
// 3. Confirm the saved data still renders and the offline chip appears.
import { base, browserName, launch, report, watch } from './common.mjs';

const { out, fail, done } = report('kiosk-offline');
const browser = await launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();
const errors = watch(page);

// 1. Warm the caches: first load installs the worker, second load fills the runtime cache.
await page.goto(base + '/#/kiosk', { waitUntil: 'networkidle', timeout: 60000 });
const swReady = await page.evaluate(async () => {
  if (!('serviceWorker' in navigator)) return false;
  const reg = await navigator.serviceWorker.ready;
  return !!(reg && reg.active);
});
await page.waitForTimeout(1200);
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(2000);
out.serviceWorkerActive = swReady;

const onlineBody = await page.locator('body').innerText();
out.onlineHasData = onlineBody.includes('Start here') && onlineBody.includes('County');
if (!out.onlineHasData) fail('kiosk did not render county data while online');

if (!swReady) {
  // Playwright's WebKit build has no service workers on http://127.0.0.1, so offline cannot be tested there.
  if (browserName === 'webkit') out.skipped = 'offline part: service workers are not available in this WebKit test build';
  else fail('service worker did not become active');
} else {
  // 2. Go offline and reload.
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 }).catch((e) => fail('offline reload threw: ' + e));
  await page.waitForTimeout(2500);

  const offlineBody = await page.locator('body').innerText().catch(() => '');
  out.offline = {
    chip: offlineBody.includes('Offline') || offlineBody.includes('saved data'),
    startHere: offlineBody.includes('Start here'),
    countyLabel: offlineBody.includes('County'),
    length: offlineBody.length,
  };
  const options = await page.locator('select option').count().catch(() => 0);
  out.offlineCountyOptions = options;
  if (!out.offline.chip) fail('offline chip not shown after going offline');
  if (!out.offline.startHere) fail('kiosk start section missing after offline reload');
  if (options < 10) fail(`county select has only ${options} options offline`);
  if (!/[\d,]{4,}/.test(offlineBody)) fail('no beneficiary numbers rendered offline');
  await context.setOffline(false);
}
if (errors.length) fail('page errors: ' + errors.join(' | ').slice(0, 400));

await browser.close();
done();
