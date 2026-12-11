// Runs every browser check in this folder one after another and prints a short summary.
// See common.mjs for set-up (python server.py must be running) and the E2E_BROWSER / E2E_BASE options.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const CHECKS = ['flood-demo.mjs', 'print-summary.mjs', 'before-after.mjs', 'askbot.mjs', 'scenario-e2e.mjs', 'kiosk-offline.mjs', 'audit.mjs'];
const here = fileURLToPath(new URL('.', import.meta.url));
const only = process.argv.slice(2);
let failed = 0;
const lines = [];
for (const check of CHECKS.filter((c) => !only.length || only.some((o) => c.startsWith(o)))) {
  const r = spawnSync(process.execPath, [here + check], { encoding: 'utf8', env: process.env });
  const last = (r.stdout || '').trim().split('\n').pop();
  if (r.status !== 0) { failed++; process.stdout.write(r.stdout || ''); process.stderr.write(r.stderr || ''); }
  lines.push(r.status === 0 ? last : `${last || 'FAIL ' + check}${r.stderr ? ' (' + r.stderr.trim().split('\n')[0] + ')' : ''}`);
}
console.log('\n' + lines.join('\n'));
process.exitCode = failed ? 1 : 0;
