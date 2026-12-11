// End-to-end check of scenario sharing:
// 1. Build a scene (add a hazard) on the Action planner.
// 2. Click "Share scenario" and read the copied link from the clipboard.
// 3. Open the link in a new tab and confirm the shared scenario loads.
// 4. Open a corrupt token and confirm the app refuses it instead of failing.
import { base, browserName, launch, report, watch } from './common.mjs';

const { out, fail, done } = report('scenario-sharing');
out.steps = [];
const browser = await launch();
// Only Chromium lets a test grant clipboard access. Elsewhere the app falls back to a "copy this link"
// prompt, which the dialog handler below reads instead.
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 },
  ...(browserName === 'chromium' ? { permissions: ['clipboard-read', 'clipboard-write'] } : {}) });
const page = await context.newPage();
const errors = watch(page);
// Remember what the app writes to the clipboard. Reading the clipboard back is refused in WebKit and
// Firefox, but the app calling writeText with the link is what we need to see.
await page.addInitScript(() => {
  const clip = navigator.clipboard;
  if (!clip || !clip.writeText) return;
  const original = clip.writeText.bind(clip);
  clip.writeText = (text) => { window.__copied = text; return original(text).catch(() => undefined); };
});
let prompted = '';
page.on('dialog', async (d) => { prompted = d.defaultValue() || ''; await d.dismiss(); });

// 1. Build a scene.
await page.goto(base + '/#/action-planner', { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(2500);
const flood = page.getByRole('button', { name: 'Flood', exact: true }).first();   // not the top bar's "Flood demo"
if (await flood.count() === 0) fail('Flood hazard button not found on the action planner');
else await flood.click();
await page.waitForTimeout(800);
// Make sure the hazard registered (aria-pressed).
const pressed = await flood.getAttribute('aria-pressed');
out.steps.push({ step: 'hazard-selected', ariaPressed: pressed });
if (pressed !== 'true') fail(`Flood button aria-pressed=${pressed}, expected true`);

// 2. Share and read the clipboard.
const share = page.getByRole('button', { name: /Share scenario/i }).first();
if (await share.count() === 0) fail('Share scenario button not found');
else {
  await share.click();
  await page.waitForTimeout(600);
}
const link = prompted || await page.evaluate(() => window.__copied || '');
if (!link) fail('the app neither copied a link nor offered one to copy');
out.steps.push({ step: 'share-clicked', linkLength: link.length, looksLikeScenario: /#\/scenario\?s=/.test(link) });
if (!/#\/scenario\?s=/.test(link)) fail('Copied link is not a scenario link: ' + link.slice(0, 80));

// 3. Open the shared link in a fresh tab (no shared in-memory state).
if (/#\/scenario\?s=/.test(link)) {
  const page2 = await context.newPage();
  const errors2 = watch(page2);
  await page2.goto(link, { waitUntil: 'networkidle', timeout: 60000 });
  await page2.waitForTimeout(2000);
  const body = await page2.locator('body').innerText();
  const ok = body.includes('A shared scenario');
  const showsHazard = body.includes('Flood');
  const refusal = body.includes('This scenario link did not load');
  out.steps.push({ step: 'open-shared-link', heading: ok, showsHazard, refusal });
  if (!ok) fail('Shared scenario page did not render "A shared scenario"');
  if (!showsHazard) fail('Shared scenario page does not mention the Flood hazard');
  if (refusal) fail('Shared scenario page shows the refusal message for a valid token');
  if (errors2.length) fail('page errors on shared scenario page: ' + errors2.join(' | ').slice(0, 300));
  await page2.close();
}

// 4. Corrupt token refusal.
const page3 = await context.newPage();
const errors3 = watch(page3);
await page3.goto(base + '/#/scenario?s=definitely-not-a-token', { waitUntil: 'networkidle', timeout: 60000 });
await page3.waitForTimeout(1500);
const body3 = await page3.locator('body').innerText();
const refused = body3.includes('This scenario link did not load');
const crashed = errors3.length > 0;
out.steps.push({ step: 'corrupt-token', refused, pageErrors: errors3.length });
if (!refused) fail('Corrupt scenario token did not show the refusal message');
if (crashed) fail('Corrupt scenario token caused page errors: ' + errors3.join(' | ').slice(0, 300));
await page3.close();

await browser.close();

if (errors.length) fail('page errors on the action planner: ' + errors.join(' | ').slice(0, 300));
done();
