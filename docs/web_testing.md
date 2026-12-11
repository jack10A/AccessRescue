# AccessRescue web platform: testing and known limitations

Run on 12 December 2026 with Windows 11, Python 3.12.10, Node 25.8.1 and Vite 6.0.7.

## Automated checks

| Check | Command | Result |
|---|---|---|
| Survey, power, what-if and ranking parity with the Python code, plus simulation engine, share-link and export behaviour | `cd web && npm test` | 35 of 35 passed |
| Gold export, survey cube parity with published state rates and the q04 income table, power totals against q07, the ask, ZIP, briefing and examples endpoints, and input guards | `python -m pytest tests/test_web.py` | 7 of 7 passed |
| Production build | `cd web && npm run build` | Built without errors or warnings |
| Headless browser audit with axe (1440×900) | `cd web; npm run e2e -- audit` (`web/scripts/e2e/audit.mjs`) | All 20 routes rendered with no page errors, console errors or error boundaries; axe (WCAG 2.0/2.1/2.2 AA tags) reported 0 violations on every route. The 20 routes cover the 14 pages (including the Decision Lab, the shelter kiosk, the county card and the scenario page), the tabbed views and a refused scenario link |
| Scenario share round trip | `npm run e2e -- scenario` | A flood scene built on the Action planner, shared with "Share scenario" and opened from the copied link in a fresh tab loads the same emergency, clock and action count. A corrupt token shows the refusal message and no page errors |
| Offline kiosk (service worker) | `npm run e2e -- kiosk` | After loading #/kiosk online twice, a reload with the network cut keeps the app shell and saved data: the county picker keeps all 3,309 counties and the header shows the offline chip |
| Before-and-after comparison: each of the six emergencies, from a calm city at hour 0 | 
pm run e2e -- before | Choosing an emergency jumps to hour 12; `after` has fewer open requests than `before` for all six; the summary states the difference |
| Flood demo (eight chapters, one resident) | `npm run e2e -- flood` | Starts from `?present=flood`; the river-rises chapter lands on hour 20 with Walter's requests open; the dispatch chapter moves him to the shelter; stepping back and forth never stacks dispatches; Escape returns a calm city; Walter's position takes 50 or more in-between values on the way to the shelter (he walks, not jumps); his card then reads "Support arrived" and lists what helped. Found and fixed a timing bug: a clock tick queued before a jump could overwrite the new hour |
| Printable scenario summary | `npm run e2e -- print` | A shared flood scenario shows a one-page sheet (what was done, who is still waiting, resources free); in print layout the side navigation, the page heading and the interactive panel are hidden and the PDF is exactly one A4 page (Chromium) |
| Floating Ask the data robot | 
pm run e2e -- askbot | Opens with focus in the question box, answers an example question, closes with Escape and returns focus to the button, shares its conversation with the full page, and is hidden on the Ask the data page and the kiosk |
| The browser checks in Firefox and WebKit (the engine Safari uses) | ``E2E_BROWSER=firefox`` or ``webkit`` with ``npm run e2e`` | Firefox: all seven checks pass (12 December 2026). WebKit: the first five checks passed on an earlier build; the flood demo and printable summary were not run in WebKit, so treat them as untested there. WebKit runs the offline kiosk test with the service worker active (3,309 counties offline). The test WebKit build is not Safari itself: see Not tested |
| Docker image (Python and pandas only, no Spark) | `docker build -t accessrescue-web .`, then the browser checks against the running container on a different `PORT` | Image builds; before-and-after, robot, sharing and offline kiosk checks pass against it; no `.env` file inside |
| API smoke test against the running server | Manual HTTP requests | `/api/health`, `/api/ask`, `/api/zips`, `/api/briefing` and `/api/examples` all answered correctly |

Browser prevalence figures match `pipeline.add_rates` to the fourth published decimal. The sums are exported at six decimals, and the test tolerance is one unit in the fourth decimal.

## Not tested

- No screen reader (NVDA, JAWS or VoiceOver) session and no formal WCAG 2.2 audit were run. The interface aims for WCAG 2.2 AA (keyboard operation, focus management, live regions, text alternatives, contrast tokens, reduced motion) but does not claim conformance. A 15-minute script for the NVDA pass is in `docs/screen_reader_pass.md`.
- Speech synthesis, speech recognition and vibration depend on the browser and device. They were not exercised in the headless run.
- Real Safari on macOS or iOS was not tested. WebKit through Playwright is the same engine, but not the same browser build, so fonts, speech and the install-to-home-screen flow can differ. Firefox and WebKit run the automated checks only: nobody has used the interface by hand in them.

## Known limitations

- **Simulation.** The city, residents, routes, battery drain and resource counts are fictional and illustrative. They are not predictions, and no real service is ever contacted. The before-and-after comparison shows the simulation's own rules, not a measured effect of any intervention.
- **Sign language.** The page links to professionally produced captioned and ASL preparedness videos on Ready.gov. It never generates signing. No video is embedded.
- **Maps.** The state map draws the 50 states and DC. Values for PR, GU, VI and other territories are listed under the map. The county map leaves out counties without outlines in the us-atlas file, and its table keeps every county.
- **Data scope.** BRFSS estimates are weighted and self-reported, and no sampling error is computed here. emPOWER counts Medicare beneficiaries only and suppresses small counts, so every derived figure is a floor.
- **Server-only features.** Ask the data, ZIP drill-down and the state briefing need `python server.py`. On a static host those panels say so and the rest of the site keeps working.
- **Offline use.** A service worker caches the app shell and the saved JSON exports, so a reload with no connection still renders every saved-data page (verified for the kiosk). Ask the data, ZIP drill-down and the state briefing are never cached: an answer is not a saved document, so they answer only while `python server.py` is running.
- **Bundle size.** The county outline file (about 250 kB gzipped) loads only when a county map opens.







