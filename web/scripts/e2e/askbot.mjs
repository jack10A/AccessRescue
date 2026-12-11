// The floating "Ask the data" robot: opens, takes a question, answers, closes with Escape, shares its
// conversation with the full page, and stays out of the way on the pages where it is hidden.
// Answers need python server.py (the data API), not only a static copy of the site.
import { base, launch, outPath, report, watch } from './common.mjs';

const { out, fail, done } = report('ask-the-data-robot');
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = watch(page);

await page.goto(base + '/#/overview', { waitUntil: 'networkidle', timeout: 60000 });
const fab = page.locator('.askbot-fab');
if (!(await fab.count())) fail('robot button not on the Overview page');
// force: it floats, so it is never "stable" in Playwright's sense (a real pointer pauses it on hover)
await fab.click({ force: true });
await page.waitForSelector('.askbot-panel', { timeout: 10000 }).catch(() => fail('panel did not open'));
await page.waitForTimeout(600);
out.focusAfterOpen = await page.evaluate(() => document.activeElement?.id);
if (out.focusAfterOpen !== 'askbot-q') fail(`focus went to "${out.focusAfterOpen}", not the question box`);

await page.locator('.askbot-panel .ask-examples button').first().click();
await page.waitForSelector('.askbot-panel .ask-msg.data', { timeout: 30000 }).catch(() => fail('no answer arrived within 30 s'));
out.answer = (await page.locator('.askbot-panel .ask-msg.data p').first().innerText().catch(() => '')).slice(0, 120);
if (/not running/i.test(out.answer)) fail('the data API is not running: start python server.py');
await page.screenshot({ path: outPath('askbot-answer.png') });

await page.keyboard.press('Escape');
await page.waitForTimeout(300);
if (await page.locator('.askbot-panel').count()) fail('Escape did not close the panel');
out.focusAfterClose = await page.evaluate(() => document.activeElement?.className || '');
if (!out.focusAfterClose.includes('askbot-fab')) fail('focus did not return to the robot after closing');

await page.goto(base + '/#/ask', { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
if (await page.locator('.askbot-fab').count()) fail('robot shown on the Ask the data page, which already has the chat');
out.sharedMessages = await page.locator('.ask-msg').count();
if (out.sharedMessages < 2) fail('the full page does not show the conversation from the robot');

await page.goto(base + '/#/kiosk', { waitUntil: 'networkidle' });
if (await page.locator('.askbot-fab').count()) fail('robot shown on the crisis kiosk');

if (errors.length) fail('page errors: ' + errors.join(' | ').slice(0, 300));
await browser.close();
done();
