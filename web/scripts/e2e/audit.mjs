// Automated accessibility audit (axe-core, WCAG 2.2 AA rules) of every page, with a screenshot of each.
// Fails on any serious or critical violation and on page errors. Minor/moderate ones are listed.
// Automated rules find roughly a third of real problems: this does not replace a screen-reader session.
import { AxeBuilder } from '@axe-core/playwright';
import { base, launch, outPath, report, watch } from './common.mjs';

const routes = [
  ['overview', '/#/overview'],
  ['disability', '/#/disability'],
  ['electricity', '/#/electricity'],
  ['healthcare', '/#/healthcare'],
  ['action-planner', '/#/action-planner'],
  ['decision-coverage', '/#/decision?tab=coverage'],
  ['decision-blind', '/#/decision?tab=blind'],
  ['decision-clock', '/#/decision?tab=clock'],
  ['decision-stories', '/#/decision?tab=stories'],
  ['decision-cost', '/#/decision?tab=cost'],
  ['decision-people', '/#/decision?tab=people'],
  ['preparedness-challenges', '/#/preparedness?tab=challenges'],
  ['preparedness-comms', '/#/preparedness?tab=comms'],
  ['clusters', '/#/clusters'],
  ['ask', '/#/ask'],
  ['insights', '/#/insights'],
  ['data-quality', '/#/data-quality'],
  ['kiosk', '/#/kiosk'],
  ['card', '/#/card?fips=08065'],
  ['scenario-bad', '/#/scenario?s=broken'],
];

const { out, fail, done } = report('accessibility-audit');
out.pages = [];
const browser = await launch();
for (const [name, path] of routes) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  const errors = watch(page);
  await page.goto(base + path, { waitUntil: 'networkidle', timeout: 60000 }).catch((e) => fail(`${name}: did not load (${e.message})`));
  await page.waitForTimeout(2600);
  await page.screenshot({ path: outPath(`${name}.png`), fullPage: ['decision-coverage', 'decision-blind', 'decision-clock', 'kiosk', 'card', 'electricity'].includes(name) }).catch(() => {});
  let res;
  try {
    res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  } catch (e) {
    fail(`${name}: audit could not run (${e.message})`);
    await context.close();
    continue;
  }
  const violations = res.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length, targets: v.nodes.slice(0, 3).map((n) => n.target.join(' ')) }));
  out.pages.push({ name, violations, incomplete: res.incomplete.length });
  for (const v of violations) if (v.impact === 'serious' || v.impact === 'critical') fail(`${name}: ${v.impact} ${v.id} (${v.help}) on ${v.nodes} element(s), e.g. ${v.targets[0]}`);
  if (errors.length) fail(`${name}: page errors: ${errors.join(' | ').slice(0, 300)}`);
  await context.close();
}
await browser.close();
done();
