// Shared set-up for the browser checks in this folder. They drive the built app served by server.py.
//
//   python server.py                               (project root, another terminal)
//   npm run e2e                                    (from web/: every check in Chromium)
//   npm run e2e -- audit                           (only the checks whose file name starts with "audit")
//   $env:E2E_BROWSER='firefox'; npm run e2e        (PowerShell; or 'webkit', the engine behind Safari)
//   npx playwright install firefox webkit          (once, before the first Firefox or WebKit run)
//
// E2E_BASE changes the address, for example to a deployed copy.
import { chromium, firefox, webkit } from 'playwright';
import { mkdirSync } from 'node:fs';

export const base = (process.env.E2E_BASE || 'http://127.0.0.1:8765').replace(/\/$/, '');
export const browserName = process.env.E2E_BROWSER || 'chromium';
const ENGINES = { chromium, firefox, webkit };

export async function launch() {
  const engine = ENGINES[browserName];
  if (!engine) throw new Error(`E2E_BROWSER must be chromium, firefox or webkit, not ${browserName}`);
  return engine.launch();
}

// Screenshots and reports go here (ignored by git).
export const outDir = new URL('../../e2e-output/', import.meta.url);
mkdirSync(outDir, { recursive: true });
export const outPath = (name) => new URL(`${browserName}-${name}`, outDir).pathname.replace(/^\/([A-Za-z]:)/, '$1');

// Collect uncaught errors and console errors from a page.
export function watch(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  return errors;
}

// Record failures and finish with a non-zero exit code if there were any.
export function report(name) {
  const out = { check: name, browser: browserName, failures: [] };
  return {
    out,
    fail: (msg) => out.failures.push(msg),
    done() {
      console.log(JSON.stringify(out, null, 2));
      console.log(out.failures.length ? `FAIL ${name} (${browserName}): ${out.failures.length} problem(s)` : `PASS ${name} (${browserName})`);
      if (out.failures.length) process.exitCode = 1;
    },
  };
}
