// The printable scenario summary: a shared flood scenario with some help dispatched shows a one-page sheet,
// and printing it gives exactly one page with the interactive controls left out. PDF output is Chromium only.
import { base, browserName, launch, outPath, report, watch } from './common.mjs';

const { out, fail, done } = report('print-summary');
const browser = await launch();
const context = await browser.newContext({ viewport: { width: 1300, height: 1000 } });
const page = await context.newPage();
const errors = watch(page);

// Build a scenario: a flood at hour 24 with help sent to Walter, then share it.
await page.addInitScript(() => {
  const clip = navigator.clipboard;
  if (clip && clip.writeText) { const o = clip.writeText.bind(clip); clip.writeText = (t) => { window.__copied = t; return o(t).catch(() => undefined); }; }
});
page.on('dialog', async (dlg) => { out.prompted = dlg.defaultValue(); await dlg.dismiss(); });
// Opening the link in a tab that is already open (a hash-only change) must start the demo as well.
await page.goto(base + '/#/overview', { waitUntil: 'networkidle', timeout: 60000 });
await page.evaluate(() => sessionStorage.clear());
await page.goto(base + '/#/overview?present=flood');
await page.waitForSelector('.tour', { timeout: 10000 }).catch(() => fail('pasting ?present=flood into an open tab did not start the demo'));
for (let i = 0; i < 5; i++) { await page.getByRole('button', { name: /^Next/ }).click(); await page.waitForTimeout(400); }   // to "Help arrives"
await page.waitForTimeout(3500);                              // "Help arrives": the van arrives and the charger is connected
await page.getByRole('button', { name: /Pause/ }).first().click().catch(() => {});
await page.getByRole('button', { name: /Share scenario/ }).first().click();
await page.waitForTimeout(500);
await page.keyboard.press('Escape');                          // leave the demo before opening the link
const link = out.prompted || await page.evaluate(() => window.__copied || '');
if (!/#\/scenario\?s=/.test(link)) fail('could not get a scenario link to open');

await page.goto(link, { waitUntil: 'networkidle' });
await page.waitForTimeout(800);
const sheet = page.locator('.scenario-sheet');
if (!(await sheet.count())) fail('the shared scenario page has no printable summary');
else {
  const text = await sheet.innerText();
  out.sheetHeading = text.split('\n').slice(0, 3).join(' | ');
  if (!/Flood/.test(text)) fail('summary does not name the flood');
  if (!/Fictional training simulation/.test(text)) fail('summary is missing the simulation disclaimer');
  if (!/Waiting for help/.test(text)) fail('summary is missing the waiting-for-help figure');
  if (!/Rescue vehicle|Charger/.test(text)) fail('"What was done" does not list the help sent to Walter');
  if (/No support dispatched/.test(text)) fail('the summary says nothing was dispatched, but the scenario has dispatches');
  await sheet.screenshot({ path: outPath('scenario-summary.png') });
}
if (!(await page.getByRole('button', { name: /Print or save as PDF/ }).count())) fail('no print button');

if (browserName === 'chromium') {
  await page.emulateMedia({ media: 'print' });
  const visible = await page.evaluate(() => ({
    nav: getComputedStyle(document.querySelector('nav.side')).display,
    sharedHeading: [...document.querySelectorAll('h2')].some((h) => h.textContent === 'A shared scenario' && h.offsetParent !== null),
    pageHead: getComputedStyle(document.querySelector('.page-head')).display,
  }));
  out.printLayout = visible;
  if (visible.nav !== 'none') fail('side navigation would print');
  if (visible.sharedHeading) fail('the interactive "A shared scenario" panel would print');
  if (visible.pageHead !== 'none') fail('the page heading would print above the summary');
  await page.screenshot({ path: outPath('scenario-summary-print.png'), fullPage: true });
  const pdf = await page.pdf({ format: 'A4', printBackground: true });
  const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g) || []).length;
  out.pdfPages = pages;
  if (pages !== 1) fail(`the summary printed on ${pages} pages, not 1`);
  const { writeFileSync } = await import('node:fs');
  writeFileSync(outPath('scenario-summary.pdf'), pdf);
}

if (errors.length) fail('page errors: ' + errors.join(' | ').slice(0, 300));
await browser.close();
done();
