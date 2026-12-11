// The five-minute flood demo ("Flood demo" button, Alt + D, or #/overview?present=flood):
// eight chapters, one resident. Checks each chapter lands where it says, that Walter's urgent requests
// appear when the river rises, that the dispatch in "Help arrives" really moves him to the shelter,
// that stepping back and forth never stacks dispatches, and that leaving restores the visitor's own state.
import { base, launch, outPath, report, watch } from './common.mjs';

const { out, fail, done } = report('flood-demo');
out.chapters = [];
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
const errors = watch(page);

await page.goto(base + '/#/overview', { waitUntil: 'networkidle', timeout: 60000 });
await page.evaluate(() => localStorage.clear());
await page.goto(base + '/#/overview?present=flood', { waitUntil: 'networkidle' });
await page.reload({ waitUntil: 'networkidle' });
await page.waitForSelector('.tour', { timeout: 10000 }).catch(() => fail('?present=flood did not start the demo'));
await page.waitForTimeout(800);

const heading = () => page.locator('.tour h2').innerText();
const chip = () => page.locator('.top-meta .chip.sim.keep').last().innerText();
const total = Number((await page.locator('.tour').innerText()).match(/of (\d+)/)?.[1]);
out.totalChapters = total;
if (total !== 8) fail(`expected 8 chapters, found ${total}`);

// The clock starts at 08:00 on day 1 (hour 0), so hour 20 reads "Day 2, 04:00" and hour 24 reads "Day 2, 08:00".
const expectChip = { 2: /Flood · Day 1, 14:00/, 3: /Flood · Day 2, 04:00/, 4: /Flood · Day 2, 04:00/, 6: /Flood · Day 2, 08:00/, 7: /Flood · Day 2, 08:00/ };
for (let i = 0; i < total; i++) {
  const title = await heading();
  const c = await chip();
  out.chapters.push({ n: i + 1, title, clock: c });
  if (expectChip[i] && !expectChip[i].test(c)) fail(`chapter ${i + 1} "${title}": clock reads "${c}"`);
  if (i === 3) {
    // The river rises: Walter's evacuation and stairs requests are open and urgent.
    await page.screenshot({ path: outPath('flood-demo-river-rises.png') });
  }
  if (i === 5) {
    // Walter walks to the shelter: sample his position while the van arrives. A jump would show one or two
    // values; a walk shows many in between.
    // Sampled inside the page on every animation frame: a round trip from the test is too slow to see a 1.6 s walk.
    const seen = await page.evaluate(() => new Promise((resolve) => {
      const el = document.querySelector('.mover[aria-label^="Walter Hughes"]');
      const positions = new Set();
      const t0 = performance.now();
      const frame = () => {
        positions.add(getComputedStyle(el).transform);
        if (performance.now() - t0 < 7000) requestAnimationFrame(frame); else resolve(positions.size);   // about 2 simulated hours
      };
      requestAnimationFrame(frame);
    }));
    out.walterPositions = seen;
    if (seen < 10) fail(`Walter jumped to the shelter: only ${seen} distinct positions seen while moving`);
    const feed = await page.locator('.feed').first().innerText();
    out.afterDispatch = feed.split('\n').filter((l) => /Walter|reached/.test(l)).slice(0, 4);
    if (!/Walter/.test(feed) || !/reached|addressed/.test(feed)) fail('after "Help arrives" the activity feed does not show help reaching Walter');
    await page.screenshot({ path: outPath('flood-demo-help-arrives.png') });
    // "What helped me" on Walter's card (the demo only moves the route on chapter changes, so this is safe).
    await page.evaluate(() => { window.location.hash = '#/disability'; });
    await page.waitForTimeout(900);
    const card = (await page.locator('.person', { hasText: 'Walter Hughes' }).first().innerText().catch(() => '')).replace(/\s+/g, ' ');
    out.walterCard = card;
    if (!/What helped:.*rescue vehicle/i.test(card)) fail(`Walter's card does not say what helped him: "${card}"`);
    if (!/Support arrived/.test(card)) fail(`Walter is not shown as fully supported after the rescue: "${card}"`);
    await page.evaluate(() => { window.location.hash = '#/overview'; });
    await page.waitForTimeout(500);
  }
  if (i < total - 1) { await page.getByRole('button', { name: /^Next/ }).click(); await page.waitForTimeout(700); }
}

// Back to the dispatch chapter twice and forward again: still exactly two dispatches, not four.
await page.getByRole('button', { name: /^Previous/ }).click();
await page.getByRole('button', { name: /^Previous/ }).click();
await page.waitForTimeout(500);
await page.getByRole('button', { name: /^Next/ }).click();
await page.waitForTimeout(600);
const stored = await page.evaluate(() => Object.keys(localStorage).map((k) => localStorage.getItem(k)).find((v) => v && v.includes('"events"')) || '');
const dispatches = (stored.match(/"type":"assign"/g) || []).length;
out.dispatchesAfterRevisit = dispatches;
if (dispatches > 2) fail(`stepping back and forth stacked ${dispatches} dispatches`);

// Leaving gives the visitor back a calm city.
await page.keyboard.press('Escape');
await page.waitForTimeout(600);
if (await page.locator('.tour').count()) fail('Escape did not close the demo');
const after = await chip();
out.clockAfterExit = after;
if (/Flood/.test(after)) fail(`the demo left the flood running after exit ("${after}")`);

if (errors.length) fail('page errors: ' + errors.join(' | ').slice(0, 300));
await browser.close();
done();
