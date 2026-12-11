// Insights "Before and after": choosing an emergency at the start of the clock jumps to an hour with
// something to compare, the "after" side has fewer open requests, and the summary says so.
import { base, launch, outPath, report, watch } from './common.mjs';

const { out, fail, done } = report('before-and-after');
out.hazards = {};
const browser = await launch();
for (const hazard of ['Outage', 'Fire', 'Flood', 'Wildfire', 'Winter', 'Heat']) {
  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  const errors = watch(page);
  await page.goto(base + '/#/insights', { waitUntil: 'networkidle', timeout: 60000 });
  await page.evaluate(() => localStorage.clear());   // start from a calm city at hour 0
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByRole('button', { name: hazard, exact: true }).first().click();
  await page.waitForTimeout(500);
  const tags = await page.locator('.scene-tag').allInnerTexts();
  const [before, after] = tags.map((t) => Number(t.match(/(\d+) open/)?.[1]));
  const summary = await page.locator('.ba-summary').innerText();
  out.hazards[hazard] = { before, after, summary };
  if (!(before > 0)) fail(`${hazard}: "before" shows ${before} open requests after choosing it (did the clock jump?)`);
  if (!(after < before)) fail(`${hazard}: "after" (${after}) is not lower than "before" (${before}) with the default interventions`);
  if (!/fewer/.test(summary)) fail(`${hazard}: summary does not describe the difference: "${summary}"`);
  if (hazard === 'Flood') await page.screenshot({ path: outPath('before-after-flood.png') });
  if (errors.length) fail(`${hazard}: page errors: ${errors.join(' | ').slice(0, 300)}`);
  await page.close();
}
await browser.close();
done();
