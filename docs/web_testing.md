# AccessRescue web platform: testing and known limitations

Run on 11 December 2026 with Windows 11, Python 3.12.10, Node 25.8.1 and Vite 6.0.7.

## Automated checks

| Check | Command | Result |
|---|---|---|
| Survey, power, what-if and ranking parity with the Python code, plus simulation engine, share-link and export behaviour | `cd web && npm test` | 35 of 35 passed |
| Gold export, survey cube parity with published state rates and the q04 income table, power totals against q07, the ask, ZIP, briefing and examples endpoints, and input guards | `python -m pytest tests/test_web.py` | 7 of 7 passed |
| Production build | `cd web && npm run build` | Built without errors or warnings |
| Headless browser audit with axe (Chromium at 1440×900) | Ad hoc Playwright script, not part of the repository | All 20 routes rendered with no page errors, console errors or error boundaries; axe (WCAG 2.0/2.1/2.2 AA tags) reported 0 violations on every route. The 20 routes cover the 14 pages (including the Decision Lab, the shelter kiosk, the county card and the scenario page), the tabbed views and a refused scenario link |
| Scenario share round trip | Ad hoc Playwright script, not part of the repository | A flood scene built on the Action planner, shared with "Share scenario" and opened from the copied link in a fresh tab loads the same emergency, clock and action count. A corrupt token shows the refusal message and no page errors |
| Offline kiosk (service worker) | Ad hoc Playwright script, not part of the repository | After loading #/kiosk online twice, a reload with the network cut keeps the app shell and saved data: the county picker keeps all 3,309 counties and the header shows the offline chip |
| API smoke test against the running server | Manual HTTP requests | `/api/health`, `/api/ask`, `/api/zips`, `/api/briefing` and `/api/examples` all answered correctly |

Browser prevalence figures match `pipeline.add_rates` to the fourth published decimal. The sums are exported at six decimals, and the test tolerance is one unit in the fourth decimal.

## Not tested

- No screen reader (NVDA, JAWS or VoiceOver) session and no formal WCAG 2.2 audit were run. The interface aims for WCAG 2.2 AA (keyboard operation, focus management, live regions, text alternatives, contrast tokens, reduced motion) but does not claim conformance.
- Speech synthesis, speech recognition and vibration depend on the browser and device. They were not exercised in the headless run.
- Safari and Firefox were not tested.

## Known limitations

- **Simulation.** The city, residents, routes, battery drain and resource counts are fictional and illustrative. They are not predictions, and no real service is ever contacted. The before-and-after comparison shows the simulation's own rules, not a measured effect of any intervention.
- **Sign language.** The page links to professionally produced captioned and ASL preparedness videos on Ready.gov. It never generates signing. No video is embedded.
- **Maps.** The state map draws the 50 states and DC. Values for PR, GU, VI and other territories are listed under the map. The county map leaves out counties without outlines in the us-atlas file, and its table keeps every county.
- **Data scope.** BRFSS estimates are weighted and self-reported, and no sampling error is computed here. emPOWER counts Medicare beneficiaries only and suppresses small counts, so every derived figure is a floor.
- **Server-only features.** Ask the data, ZIP drill-down and the state briefing need `python server.py`. On a static host those panels say so and the rest of the site keeps working.
- **Offline use.** A service worker caches the app shell and the saved JSON exports, so a reload with no connection still renders every saved-data page (verified for the kiosk). Ask the data, ZIP drill-down and the state briefing are never cached: an answer is not a saved document, so they answer only while `python server.py` is running.
- **Bundle size.** The county outline file (about 250 kB gzipped) loads only when a county map opens.
