# AccessRescue web platform: implementation plan

## Goal

Add an immersive, interactive AccessRescue web platform: a living city, interactive residents, rescue missions, a disaster timeline, a communication lab, compound hazards, a guided presentation and an accessibility dock. Keep every existing analytical result and method.

## Audit summary

- **Analytics backend.** `pipeline.py` (PySpark) builds Bronze → Silver → Gold. Gold holds Parquet tables plus JSON summaries (`data/gold/*.json`). `questions.py`, `clustering.py` and `extras.py` add the 20 questions, the K-Means models, the backtest and the outage simulation.
- **Streamlit dashboard** (`dashboard.py`, about 1,300 lines). Ten pages, each a full rerun. It queries `survey_cube`, `state_month`, `county_month` and `zip_month` through Spark at view time. `community.py` provides a v2 component with six SVG residents and a walking responder. `visuals.py` draws page backdrops as SVG.
- **Pure logic.** `planner.py` holds county ranking, the outage what-if, the briefing and the read-outs, all in pandas. `assistant.py` holds seven deterministic question tools. `llm.py` optionally lets a model choose the tool. `evidence.py` builds the findings text.
- **Constraints.**
  - Streamlit reruns the whole script on every interaction.
  - Custom components remount when the page changes.
  - A shared simulation that persists across pages, a full app shell, a global accessibility dock and a guided tour would all work against that model.
  - The user explicitly allowed React, Node, HTML, CSS and JS.

## Architecture decision

Keep the Streamlit dashboard unchanged as the **classic research dashboard**. It already works, it is tested, and it is the course deliverable.

Add three new parts:

1. **`webdata.py`** (pandas and pyarrow only, no Spark) exports compact JSON bundles from the Gold layer to `web/public/data/`. It changes no method:
   - The full `survey_cube` (2,647 rows) with the `*_yes` and `*_weight` sums. The browser recomputes weighted prevalence as `100 * Σyes / Σweight`, which is exactly `pipeline.add_rates`, for any year, state, age and income filter.
   - State-month emPOWER rows, December state-annual rows and December county rows for both years, with each county's profile.
   - Cluster models, scores, centers, profiles and assignments.
   - Quality, inventory, cleaning and IQR tables, plus coverage periods.
   - `evidence.findings()`, q06, q11, q16, q17, q18, the backtest, the simulated outage ranges and source references.
   - A pytest checks that the browser-side formula, run in Python on the exported rows, matches the existing Spark-derived JSON (q01, q04, integrated).
2. **`server.py`** is a standard-library `ThreadingHTTPServer`, so it adds no dependency. It serves `web/dist` and exposes:
   - `POST /api/ask` reuses `llm.ask` and `assistant.py` unchanged, so answers stay deterministic. The `facts` loaders read the same Parquet tables with pandas instead of Spark: December `county_month` plus profiles, and `zip_month` for one county.
   - `GET /api/health`.
   - If the API is unreachable, the Ask page says so and still offers the dataset explorer, which runs in the browser.
3. **`web/`** is a Vite, React 18 and plain-JS single-page app. Dependencies are limited to `react`, `react-dom`, `d3-geo`, `topojson-client` and `us-atlas` (state outlines). Charts are hand-written SVG components: hover and focus tooltips, click to select, cross-filtering through the shared store, and a "Show as table" alternative. This avoids a 3 MB Plotly bundle and keeps the charts accessible.

`run-web.cmd` builds the app if needed and starts `server.py`. The Vite dev server proxies `/api` to `server.py`.

## Frontend structure

```
web/src/
  main.jsx, App.jsx            app shell, hash router (#/overview …), lazy-loaded pages
  store/sim.js                 shared simulation reducer + context, persisted to sessionStorage
  store/prefs.js               accessibility prefs, persisted to localStorage, applied as <html> classes
  sim/engine.js                pure, deterministic model: (hazards, hour, interventions) → infrastructure,
                               resident status, requests, battery levels. Node-testable.
  sim/residents.js             fictional residents: needs, preferences, devices, per-hazard reactions
  sim/resources.js             resource catalogue, match rules, mismatch explanations
  sim/hazards.js               hazard definitions, timelines, relationship network (labelled illustrative)
  data/load.js, data/stats.js  JSON loaders; weighted survey rates; power metrics (port of power_view)
  services/speech.js, sound.js (Web Audio, synthesized, off until enabled), haptics.js
  components/
    shell/  Sidebar, TopBar, AccessibilityDock, ContextPanel, ScenarioBadge
    city/   LivingCity (SVG city: buildings, windows, streetlights, hospital, power plant, roads,
            vehicles, weather layers, day/night), Character (ported figures + extra profiles)
    sim/    TimelineBar, HazardPicker, MissionControl, ResourceTray (drag + button alternative),
            ActivityFeed, HazardNetwork
    charts/ BarRank, LineChart, StateMap, Scatter, Heatmap, ChartFrame (title, source, period, table toggle)
    env/    ResidentHome (seven interactive home scenes built from shared object primitives)
    comms/  PhoneAlert, SmartSpeaker, VisualSign, Wearable, EasyRead, SignLanguagePanel
  pages/   Overview, Disability, Electricity, Healthcare, ActionPlanner, Preparedness,
           Clusters, AskData, Insights, DataQuality
  tour/    ExperienceTour (eight chapters that drive the shared store)
```

## Shared simulation model (illustrative, labelled everywhere)

- **State.** The model tracks:
  - `hazards` (a set of calm, outage, fire, flood, wildfire, winter, heat) and `hour` (0–72)
  - `playing` and `speed`
  - `grid`: whether the main supply is on and a list of restored buildings
  - `generators` and `chargers` (deployed counts and their targets)
  - `assignments` (resident → resource, with status en route, arrived or supported)
  - `pool` (available units per resource type), `selectedResident`, `events` (log) and `mission` (started, paused)
- **Derived** (pure `derive(state)`):
  - Outage effects: the grid is down when an outage is active at or after its onset hour, or when winter is active after hour 10 (the illustrative compound link). Windows and streetlights follow the grid unless a building is on backup.
  - Batteries discharge linearly from each resident's starting charge at that device's illustrative hourly rate while the grid is down. A charger or generator pauses discharge and recharges.
  - Flood blocks road segments by depth over time. Fire and wildfire mark hazard zones. Winter closes routes and slows vehicles. Heat raises a temperature gauge and needs cooling centres.
  - Requests are triggered when a resident's needs intersect the active hazard effects, for example: a mobility resident and a blackout disable the elevator, so the request is step-free evacuation.
- **Compound hazards** do not add risk scores. Effects combine by rules: union of blocked roads, the grid down if any cause applies, and requests are the union with deduplicated needs. The relationship network shows edges such as winter → grid failure → device continuity → backup power, labelled "illustrative relationship" and distinct from evidence.
- **Persistence.** The state is saved to sessionStorage, so page navigation never resets it. An explicit "Reset simulation" control is always visible.

## Residents

Each resident is fictional and labelled as such, with a name, age, appearance, devices, communication preferences and strengths that convey independence.

- The six BRFSS categories each have one resident.
- Four extra simulation profiles, labelled "simulation profile, not a BRFSS category", are added: powered medical equipment, speech and communication, sensory sensitivity, and multiple disabilities.
- Residents can hold several needs at once.
- Each resident has a home scene with at least four clickable objects, each with a real effect:
  - a lamp or light follows the grid
  - a battery shows its live simulated charge
  - a phone triggers an accessible notification preview
  - a speaker speaks the guidance through speechSynthesis
  - a backpack opens a checklist
  - a door shows evacuation options and opens the map for that resident
  - a device shows illustrative power needs
  - a contact sends a simulated request to Mission Control

## Pages (original sidebar titles and groups kept)

| Page | Environment | Real data kept |
|---|---|---|
| Overview | Living city twin, day/night, hazard picker, timeline, residents, vehicles, activity feed | Situation strip (dependent, rate, reporting, growth with prior-year deltas), BRFSS cards, prevalence map, monthly trend, q18 priority table, top findings, planning cards |
| Disability | Resident gallery → home scenes; same-hazard comparison across residents | Survey cards, need-linked state ranking, prevalence by difficulty, age groups, heatmap, sex breakdown, multiple disability, income |
| Electricity | Smart grid control room: plant, substations, lines with flow animation, homes, hospital, chargers; main switch, generators, restoration sequence | Power cards, dependency map, state ranking, monthly trend, county rate ranking, rate-vs-count scatter, annual growth, top-5 concentration |
| Healthcare | Isometric hospital with clickable rooms and equipment; blackout and backup | Cost barrier by state, by income, by disability status, mobility × cost scatter |
| Action planner | Rescue HQ: mission control, resource tray, drag or button assignment, map; exportable action plan | Outreach ranking (volume or rate, reach slider, coverage), outage what-if (planner.scenario port), ZIP drill-down through the API, backtest, simulated ranges, state briefing |
| Preparedness explorer | Training centre: scenario challenges with immediate feedback, checklists, evacuation exercise, timeline exercise | Crisis-context indicator rankings (CONTEXTS rules) |
| Community clusters | Connected neighbourhood network of profiles; cluster comparison | Model metrics, silhouette by K, sizes, scatter, state profile map, centers heatmap, profile notes |
| Ask the data | Research lab chat with suggested questions, optional voice input (SpeechRecognition where supported), and an in-browser dataset explorer | `/api/ask` through `assistant.py`, with tables, sources and periods |
| Insights and actions | Before/after slider community with toggleable interventions linked to findings | All `evidence.findings()` with stakeholder, action and limitation |
| Data quality | Clickable pipeline (sources → … → recommendations); completeness and missing-value views from `quality.json` | Cleaning counts, inventory, IQR box plots, quality summary, coverage periods |

## Accessibility (global dock, persisted)

The dock offers:

- text-to-speech of page summaries and selections
- high contrast, a dark/light theme and text size (100–150%)
- reduced motion (on by default when the OS asks), calm mode (desaturated, fewer effects, no sounds), easy-read mode (plain-language summaries shown first)
- sound on or off with volume, captions, sign-language resources, haptics, and keyboard help (shortcut list, skip link)

Every pointer interaction has a keyboard or button path. Dialogs trap focus while open and restore it on close. Changes are announced through `aria-live`. No flashing above 3 per second. No audio until the user enables it. Colour is never the only signal: hazards carry icons and text.

## Integrity rules (enforced in UI copy)

- A permanent "Simulation" chip sits on every simulated element. "Historical data" chips carry the source and reporting period.
- Fictional residents, routes, battery curves, hazard progressions and resource counts are each labelled illustrative.
- Mission text never says "saved" or "safe". It says "support assigned" and "request addressed in the simulation".
- Sign language: there are no validated video assets offline, so no gestures are generated. The panel links to authoritative ASL emergency resources and offers written and captioned alternatives.

## Guided "Experience AccessRescue"

Eight chapters drive the shared store and navigate pages:

1. Welcome
2. Residents
3. Power outage over time
4. Communication lab
5. Assigning resources
6. Restoring the city
7. The evidence
8. Recommendations and limits

The tour offers previous, next, pause and resume, restart, chapter list, optional narration, captions, the Fullscreen API, progress, honouring reduced motion, and exit. It saves the user's simulation state on entry and restores it on exit.

## Testing

- **pytest.**
  - `webdata.py` export shapes.
  - Weighted-rate parity against q01, q04 and integrated.
  - The `server.py` `/api/ask` round trip with the keyword router.
  - The pandas facts match `planner.rank_counties` totals.
- **`node --test`** on `sim/engine.js`: battery monotonicity, grid rules, compound union, request generation, mismatch detection. The port of `planner.scenario` must match the Python fixtures.
- **Manual checks** with a headless build: every page renders, keyboard-only pass, axe-style checks where available. Results go to `docs/web_testing.md`, with honest known limitations.

## Phasing

The work proceeds in phases:

1. export, server and tests
2. shell, prefs and dock
3. engine and store
4. city and residents
5. pages
6. missions, comms and map
7. tour
8. test and polish (unslop pass)
