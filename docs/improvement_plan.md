# AccessRescue: project review and a plan to win “best project”

Reviewed on 11 December 2026 against the course brief (`Big_Data_Project_Brief.pdf`), the
README, the report, the notebooks, the PySpark pipeline and the React/Vite platform.

## 1. Verdict

**You are already above the rubric.** The project has 1.7 million real records, a full
Bronze/Silver/Gold Spark pipeline, 20 business questions, a Streamlit dashboard, a 10-page
React platform, MLlib K-Means, a backtest, a 1,000-scenario simulation, an assistant, a
WhatsApp bot and an accessibility model. On a literal reading of the mark scheme this is a
25/25 submission.

**Winning “best project” is now a different problem.** Judges will not give you more marks
for another chart. They will remember:

1. one clear human problem,
2. one decision the tool changes,
3. one number they can verify,
4. one demo that does not break,
5. one honest limitation.

The single biggest risk is not lack of features. It is that the project is so broad that a
judge sees ten good pages and never sees the one idea that makes it excellent.

**Positioning sentence to use everywhere:**

> In a blackout, 3.1 million Medicare beneficiaries depend on powered equipment. AccessRescue
> turns two national datasets into an accessible, explainable plan for who to contact first.

## 2. What is already strong

| Area | Evidence |
|---|---|
| Data scale and provenance | 878,455 BRFSS records from two official releases, 844,872 emPOWER monthly rows, documented links, field layouts and date coverage. |
| Engineering | Clean module split (`pipeline.py`, `questions.py`, `clustering.py`, `planner.py`, `assistant.py`), typed Spark transforms, validation asserts, 98 Python tests, 14 browser-side parity tests, deterministic hashing. |
| Analysis | 20 questions covering grouped aggregations, trends, windows, segmentation, comparisons, correlation, clustering and a backtest. |
| Product | 10 Streamlit pages and 14 React pages; filters cross-link; the simulator is genuinely interactive and keyboard-accessible. |
| Accessibility | Global dock (contrast, text size, reduced motion, calm mode, easy read, captions, speech, haptics), table alternatives for charts, focus management, skip link, no autoplay audio. |
| Honesty | Simulation chip on every simulated element, “fictional people” labels, null-not-zero handling, limitations repeated in UI and docs. |
| Presentation | `report.pdf` is visually strong; the tour and per-page read-outs make the work easy to narrate. |

I also ran the automated accessibility audit with axe-core across all 11 web routes. It found
one repeated serious issue: scrollable data-table regions were not keyboard focusable. I
fixed it in `web/src/components/charts.jsx` and `web/src/pages/Disability.jsx` by adding
`role="region"`, `aria-label` and `tabIndex={0}` to the scroll containers, then rebuilt and
re-ran the audit. All 11 routes now report **0 automated WCAG 2.0/2.1/2.2 A/AA violations**.

## 3. What could cost you the win (fix these first)

| # | Issue | Evidence | Fix | Effort |
|---|---|---|---|---|
| 1 | **Q12 is missing from `analysis.ipynb`** |  Resolved: analysis.ipynb now has a Q12 section between Q11 and Q13, using the exact tested q12 code.| Add a Q12 section with objective, the `q12` code, output table, interpretation and insight. Or change every claim to 19 questions. Do not leave the mismatch. | 1–2 h |
| 2 | **`pytest` is red on a clean clone** | 82 passed, 16 failed here because `data/raw/layout_*.html`, `data/silver/*` and Hadoop `winutils` are absent. A judge running `pytest` sees failures, even though the failures are environmental. | Add `pytest.ini` markers (`spark`, `data`, `slow`); skip data-dependent tests when paths are missing; document `python -m pytest -m "not spark"` as the fast check; keep the full suite for after `python pipeline.py`. | 2 h |
| 3 | **Page counts contradict each other** |  Resolved: dashboard.py has 10 pages, and README, report.pdf and the notebook now say 10.| Pick one number, update README, report, notebook and rubric map. State what counts (9 analytical + Ask the data). | 30 min |
| 4 | **K = 3 looks like an override of the metric** | K=2 has silhouette 0.916; K=3 has 0.361. The current rule prefers K≥3 for business reasons. A sharp judge will ask why the metric was overruled. | Keep the business rule, but add evidence: log-transform the skewed count features, compare K=2–6, add bootstrap/second-seed stability (ARI), validate assignments on 2022 vs 2023, and show PCA. If K=3 remains the planning choice, say “silhouette is not the only criterion” with a sensitivity table. | 4–6 h |
| 5 | **The simulator can feel disconnected from the data** | Residents and city are fictional; the research numbers sit above/below rather than inside the simulation. | Add data-backed scenario presets (Lake County, CO; Los Angeles County, CA; El Paso County, CO), a “data behind this scenario” panel, and an after-action scorecard. See §5.3. | 1 day |
| 6 | **No live link, CI or one-command demo** | Local only; tests depend on a rebuilt environment; README is long. | Deploy the static app + API (Render/Fly/Railway or Hugging Face Docker), add GitHub Actions, add `make demo`, put a QR code on the first slide. | 1 day |
| 7 | **Accessibility is claimed, not evidenced** | `docs/web_testing.md` honestly says no screen-reader or formal WCAG audit was run. | Add axe-core to CI, do an NVDA pass, publish `docs/accessibility.md` with a WCAG 2.2 AA table, and show the results in the demo. The app is already close. | 1 day |
| 8 | **The analysis stops at description** | There is no forecast, no uncertainty interval and no constrained optimisation. Ranking two ways is decision support, but it does not answer “what should we do with 50 teams and a fairness constraint?” | Add the equity-aware outreach optimiser (§5.1) and the next-month forecast/backtest (§5.2). These are the two additions that most raise perceived technical depth. | 2–4 days |
| 9 | **Claims can drift from code** | Report, README, notebook and UI repeat numbers by hand. A single rerun can make one stale. | Add a small `claims.json` registry and a `tests/test_claims.py` that asserts each headline number against the Gold JSON. Add a “Verify” popover in the UI. See §5.4. | 1 day |
| 10 | **The demo is too wide** | 10 pages × many tabs. A 7-minute demo cannot show it all. | Use a 5-screen “judge path” and a 3-minute quick tour. Hide the rest behind “Explore all pages.” See §6. | 2 h |

## 4. The five additions that most improve your odds

| Priority | Addition | Why judges care | Effort | Success metric |
|---|---|---|---|---|
| **P0** | Equity-aware outreach optimiser + Pareto frontier | Turns a ranking into a real decision. Shows the trade-off between volume, rate and fairness with one chart. | 1–2 days | With 50 teams: volume list reaches 21.4% of beneficiaries but only 4 high-rate counties; a balanced list reaches 16.3% and 20 high-rate counties. |
| **P0** | Next-month forecast + honest backtest | Proves the pipeline can predict, not only describe. MLlib regression, MAE/RMSE/WAPE against a naive baseline, prediction intervals. | 1–2 days | Model beats the naive baseline on held-out months, or you report that it does not. Either result is credible if measured. |
| **P1** | Data-backed scenario presets + after-action scorecard | Connects the memorable simulator to the evidence. Turns play into an assessed training exercise. | 1 day | Every simulated scenario shows the real county’s numbers, profile and source; the summary reports response time, urgent coverage and equity gaps. |
| **P1** | Reproducible evidence layer + CI + live link | Makes the project verifiable in one click and available to judges after the room empties. | 1 day | Every headline number has a “Verify” path; CI is green; a public URL works. |
| **P1** | Accessibility proof pack | The project’s theme is accessibility. Evidence, not assertion, wins this category. | 1 day | 0 serious axe violations, documented NVDA pass, WCAG table, keyboard-only walkthrough. |

### Optional stretch additions (only if time)

- **Disability co-occurrence with FP-Growth** (MLlib): “Among adults reporting mobility
  difficulty, X% also report independent-living difficulty.” Directly useful for bundled
  accommodations. This is a novel, feasible Spark MLlib extension.
- **Trajectory clustering**: cluster the 24-month county curves (rising / stable / seasonal)
  instead of only summary features. Compare with the current K-Means; show ARI.
- **PCA + bootstrap stability** for the existing clustering page.
- **Structured Streaming demo**: replay monthly emPOWER snapshots through a streaming
  aggregation to show a “live monitoring” mode. Great big-data flex, but only if you can
  explain it under questioning.
- **2024 data**: the CDC BRFSS 2024 release and newer emPOWER workbooks exist. If the rules
  allow, adding 2024 makes the project current and gives the forecast a real third year.
  Check field positions, Tennessee’s 2024 absence, and the approval rule first.
- **County-level disability context**: BRFSS is state-level. ACS 5-year county disability
  data would fix the biggest analytical limitation, but it is a third dataset. Ask the
  instructor before adding it.
- **Power-outage reliability context**: EIA-417 state reliability metrics would let you
  connect dependency to actual outage frequency/duration. Again, a third dataset; ask first.

## 5. Detailed specs for the top three

### 5.1 Equity-aware outreach optimiser

**Where:** `web/src/pages/ActionPlanner.jsx`, the existing “County outreach” tab; add a
matching mode to `dashboard.py` if you want parity. Backend logic in `planner.py` (pure
pandas, so it is testable without Spark); port to `web/src/data/stats.js` for the browser.

**Why it wins:** The current page offers “Most beneficiaries” or “Highest rate.” Both are
defensible, but neither answers the real planning question: *given N teams, how do we reach
the most people without ignoring the counties with the highest intensity?* The optimiser
makes the trade-off explicit and produces a defensible plan.

**Inputs:**

- December county snapshot: `dependent`, `medicare`, `dependency_rate`, `profile`, `state`.
- N = number of counties the teams can reach (1–100).
- Optional constraints: minimum share of high-rate counties, maximum per state, minimum
  coverage of the highest-volume counties.
- Equity weight λ, exposed as a slider with a plain-language label (“Prefer intensity” ↔
  “Prefer volume”).

**Strategies to compare (three cards + one chart):**

1. **Volume-first:** top N by `dependent`.
2. **Rate-first:** top N by `dependency_rate` with `medicare ≥ 1,000`.
3. **Equity-balanced:** reserve `q` slots for high-rate counties (rate ≥ 10% or the
   “High-rate, smaller-volume” profile), fill the rest by volume, then run a one-swap local
   search that improves total beneficiaries without dropping the reserved high-rate set.

Do not invent a hidden composite score. Show the rule, the weights and the resulting mix.

**Outputs:**

- KPI cards: beneficiaries covered, share of published county total, high-rate counties
  included, states touched, counties not ranked (suppressed or low base).
- A Pareto-style chart: x = share of high-rate counties reached, y = share of beneficiaries
  covered, one point per strategy; or a line for λ from 0 to 1.
- A stacked bar of profile mix (Typical / High-rate / Highest-volume / Not profiled).
- Map of selected counties, colour by profile, tooltip with the real numbers.
- Downloadable Markdown/CSV action plan with the selected counties, rationale and caveats.
- A read-out sentence: “With 50 teams, volume-first reaches 21.4% of published beneficiaries
  but only 4 counties with a rate of 10% or more; the balanced plan reaches 16.3% and 20.”

**Concrete numbers from the current December 2023 county file** (use these in the demo):

| Strategy (50 counties) | Share of published beneficiaries | Counties with rate ≥ 10% |
|---|---:|---:|
| Volume-first | 21.4% | 4 |
| Rate-first | 1.3% | 50 |
| Balanced (20 rate + 30 volume) | 16.3% | 20 |

The total published county count is 3,101,703 across 3,228 counties. The state-level sum in
`report.pdf` is 3,060,818 because state and county reporting levels differ; keep the
denominators separate and say which one a figure uses.

**Tests:**

- `tests/test_planner.py`: N=1, N=all, zero published counts, suppressed counties, low-base
  exclusion, deterministic tie-breaks, balanced plan never has fewer high-rate counties than
  the reserved q.
- `web/test/stats.test.js`: browser port matches the Python fixture for 5 states × 3 N values.
- A property test: selected set size ≤ N; no duplicate counties; every selected county has a
  published count.

**Caveats to show in the UI:** the optimiser is a heuristic, not an optimal integer program;
counts are Medicare beneficiaries only; a high rate in a small county can be unstable; the
weights are policy choices, not data truths.

### 5.2 Next-month forecast with an honest backtest

**Where:** a new `forecast.py` (or `extras.py` section) in PySpark MLlib; export
`data/gold/forecast.json`; add a “Forecast” tab to the Action planner or a small section on
the Electricity page.

**Why it wins:** It is the missing “predict” step in an otherwise descriptive project. It
also gives you a real model-evaluation story: MAE/RMSE/WAPE against a naive baseline, by
county size, with intervals and a limitation.

**Data and features:**

- `county_month`, 24 months, 3,228 counties, published `dependent`.
- Features available before the forecast month: `lag1`, `lag2`, `lag3`, 3-month and 6-month
  rolling means, `medicare`, `dependency_rate`, calendar month.
- Target: next month’s `dependent`.
- Split: train on 2022-01 to 2023-09, test on 2023-10 to 2023-12. Or expanding-window
  one-step-ahead from 2023-04 to 2023-12; document the choice.

**Models:**

- Naive baseline: last observed value.
- `LinearRegression` with the features above.
- `GBTRegressor` (and optionally `RandomForestRegressor`).
- Use a `Pipeline` with `VectorAssembler`, `StandardScaler` (linear model) and the regressor.
- Evaluate with `RegressionEvaluator` for RMSE/MAE/R² and compute WAPE yourself.
- Persist the chosen model and the metrics.

**Uncertainty:**

- Compute residual quantiles (10th/90th) on the test set, by county-size decile, and show a
  fan for the selected county. Label it “empirical error band from the backtest,” not a
  confidence interval.
- If the model does not beat the naive baseline, say so and use the naive forecast as the
  product. That is a stronger result than a misleading “accurate” claim.

**UI:**

- County selector (default Lake, CO and Los Angeles, CA).
- Fan chart: history + next-month forecast + error band.
- Table: top 20 counties by projected count and by projected growth.
- Metric cards: MAE, RMSE, WAPE, “beats naive by X%” (or “naive is hard to beat”).
- A “forecast error by county size” chart; small counties will be noisy, and that is a
  finding, not a failure.

**Caveats:** 24 months is short; this is a one-step-ahead stability model, not a 2025
projection. Reporting lags and suppression mean the target itself is uncertain.

### 5.3 Data-backed scenario presets + after-action scorecard

**Presets (read from `county_december.json`):**

| Preset | Why it is memorable | Real numbers |
|---|---|---|
| Lake County, CO | Highest dependency rate; small denominator | 273 beneficiaries, 1,124 Medicare, 24.3%, High-rate profile |
| Los Angeles County, CA | Largest volume; low rate | 53,614 beneficiaries, 3.36% rate, Highest-volume profile |
| El Paso County, CO | Large volume and high rate; a useful middle case | 15,672 beneficiaries (from the report) |
| A rural county with suppressed data | Teaches “unknown is not zero” | Show the null and the suppression note |

**Data context panel (always visible on the simulation):**

- County, state, December 2023, beneficiaries, Medicare base, dependency rate, profile.
- BRFSS state context: any disability %, cost barrier % (state level, clearly labelled).
- Scale sentence: “This fictional city has 10 residents. Each resident icon represents about
  27 beneficiaries in Lake County; the city is a teaching model, not a sample.”
- Source chips: HHS emPOWER December 2023; CDC BRFSS 2023.

**After-action scorecard (extend `MissionSummary`):**

- Requests supported / total; urgent requests supported within 1 h and 4 h.
- Median and p90 time from request to arrival.
- Equity gap: response time by resident category; flag the largest gap in plain language.
- Resource use: dispatches per supported request; idle units; mismatched dispatch attempts.
- “What went well” / “What to improve” deterministic sentences driven by thresholds.
- Download Markdown/PDF; compare with the previous run stored in `localStorage`.
- A clear note: “This measures your decisions inside the simulation, not real response
  performance.”

This is the cheapest way to make the simulator feel like part of the research rather than a
separate game. It also gives the audience a reason to care about the people on screen.

### 5.4 Reproducible evidence layer

Create `data/gold/claims.json` (or `docs/claims.json`) with one entry per headline number:

```json
{
  "id": "ca_dec_2023_dependent",
  "claim": "California had 244,123 covered beneficiaries in December 2023.",
  "value": 244123,
  "unit": "beneficiaries",
  "source": "HHS emPOWER 2023",
  "period": "2023-12",
  "table": "q07",
  "query": "questions.py::Q7",
  "test": "tests/test_claims.py::test_ca_dec_2023_dependent"
}
```

- `tests/test_claims.py` loads the registry and asserts each value against the Gold JSON.
- The Insights page adds a “Verify” button per finding. The modal shows the claim, the value,
  the source and period, the query path, the row count and “matches saved output.”
- README and `report.pdf` cite the same IDs. If a rerun changes a number, the test fails and
  the docs are caught before a judge finds them.

This is a differentiator that most student projects do not have: **clickable provenance**.

### 5.5 Accessibility proof pack

- Add `@axe-core/playwright` to `web/devDependencies` and a `web/test/a11y.spec.js` that
  scans every route in dark and light themes, at desktop and mobile widths, plus the
  accessibility dock and the tour.
- Run it in CI. Keep the current 0-violation result and add a badge.
- Do a manual NVDA pass on Windows: Overview, Disability, Action planner, Ask the data.
  Record the steps and any issues in `docs/accessibility.md`.
- Publish a WCAG 2.2 AA table: criterion → evidence → status → notes. Do not claim full
  conformance; claim “tested, with known gaps.”
- Add a keyboard-only walkthrough video (2 minutes).
- Add `prefers-contrast` / `forced-colors` checks; the app already supports high contrast.
- Optional: Spanish summaries for the four key pages, with `lang="es"` on the translated
  blocks. Emergency information in the US should not be English-only.
- Optional: chart sonification (pitch maps to value) with a caption. This is memorable but
  only if it is genuinely usable; test it first.

## 6. How to present it (this is half the win)

### 6.1 The one story

Use **Lake County, CO vs Los Angeles County, CA** throughout:

- Lake: 273 beneficiaries, 1,124 Medicare, **24.3%** dependency rate.
- Los Angeles: **53,614** beneficiaries, **3.36%** rate.

A volume-only list picks Los Angeles and misses Lake. A rate-only list picks Lake and misses
most of the 3.1 million. The project’s contribution is to make that trade-off visible and
let a planner choose it deliberately.

### 6.2 Seven-minute demo script

| Time | What to show | What to say |
|---|---|---|
| 0:00–0:45 | Title, then Overview with the Lake/LA comparison card | “In December 2023, 3.1 million Medicare beneficiaries depended on powered equipment. A planner with 50 teams can rank counties by volume and reach 21% of them, but only 4 of the 50 highest-rate counties. The people at highest risk are invisible to a volume-only list.” |
| 0:45–1:45 | Overview: filter a state, open the map, show the survey and power cards | “Two official sources, 1.7 million records, cleaned and validated in PySpark. BRFSS gives disability and cost barriers; emPOWER gives county-level power dependency. Different denominators, never added together.” |
| 1:45–2:45 | Action planner → County outreach: toggle volume/rate, then equity-balanced; set 50 teams; show the trade-off chart and KPI cards | “This is the decision. Volume-first: 21.4% coverage, 4 high-rate counties. Balanced: 16.3% coverage, 20 high-rate counties. Same 50 teams. The weights are a policy choice, not a hidden score.” |
| 2:45–4:15 | Rescue mission: load Lake County preset, power outage, play, dispatch an evacuation chair for Maya, open the data context, show the after-action scorecard | “The simulation is a training model, not a prediction. Every scenario is anchored to a real county profile. The scorecard measures response time, urgent coverage and equity gaps, then exports an action plan.” |
| 4:15–5:15 | Forecast tab: Lake and LA fan chart; MAE/WAPE vs naive; error by county size | “We backtest a next-month forecast against a naive baseline. If it does not beat naive, we say so. The useful output is the error band and the counties where the signal is weak.” |
| 5:15–6:00 | Insights → Verify a number; Data quality → suppression; accessibility dock; axe badge | “Every headline number has a source, a query and a test. Suppressed counts are null, not zero. The app passes automated WCAG A/AA checks and has a documented screen-reader pass.” |
| 6:00–6:45 | Limits slide | “Medicare only, historical 2023 data, no causal claims, no long-term forecast. With approval, ACS county disability and EIA outage reliability are the next datasets.” |
| 6:45–7:00 | Close with QR code | “AccessRescue turns 1.7 million records into an explainable, accessible action plan in under a minute. Try it here.” |

### 6.3 Slide outline (6 slides)

1. **Title + one sentence + QR code.** No agenda slide.
2. **The evidence:** 3.1M beneficiaries; Lake vs LA; the two datasets; one map.
3. **The gap:** volume vs rate vs balanced; the 21.4% / 4 vs 16.3% / 20 chart.
4. **The tool:** three screenshots — outreach optimiser, mission with data context,
   after-action scorecard. One sentence each.
5. **The proof:** backtest metrics, tests, axe badge, Verify modal, live link.
6. **Limits + next:** what you would add with 2024 data/ACS/EIA; ask for the win.

### 6.4 Judge Q&A cheat sheet

| Question | Answer |
|---|---|
| Why Spark for 1.7M rows? | Fixed-width parsing of 878k survey records, year-specific layouts, typed transforms, scalable aggregations; the same code scales to more years and ZIP-level data. Show the physical plan and timings. |
| Why K=3 when K=2 has a better silhouette? | K=2 separates the 95 largest counties from the rest; it is a size split, not a planning profile. We prefer at least three usable profiles, require every cluster ≥1% and ≥2 counties, and report the trade-off. Add stability/ARI and a log-feature sensitivity check so this is evidence, not assertion. |
| Is the simulator a prediction? | No. It is a teaching model on a fictional city, anchored to a real county profile. Every simulated element is labelled; the scorecard measures decisions, not real outcomes. |
| How do you stop the LLM hallucinating? | The model only chooses a tool and arguments; the numbers come from fixed tables; arguments are validated against ranges and state lists; it never writes the answer text. |
| What about suppressed or missing counts? | Null, never zero; excluded from rate denominators; a separate “not ranked” count; the data-quality page shows the tokens and coverage. |
| Why no confidence intervals? | BRFSS’s complex design is not fully modelled; we now add empirical error bands for the forecast and an approximate uncertainty note for survey estimates, and we avoid overinterpreting 1–2 point changes. |
| What is the impact? | With 50 teams, the balanced plan reaches 20 high-rate counties instead of 4, at a cost of about 5 percentage points of volume coverage. The trade-off is explicit and adjustable. |
| What would you do with more time? | Add 2024 data, ACS county disability and EIA outage reliability (with approval), formalise the optimiser as an integer program, and run a full WCAG/NVDA audit. |
| What is novel? | Accessibility-first crisis simulation tied to real county profiles, plus an equity-aware outreach optimiser and clickable provenance. |

### 6.5 Demo reliability checklist

- [ ] Start `server.py` and warm the facts **before** the demo; open the pages once.
- [ ] Build `web/dist` the day before; do not run `npm run build` on stage.
- [ ] Use light theme and 125% text for the projector; test the room’s contrast.
- [ ] Disable notifications, sleep and automatic updates.
- [ ] Have a 90-second screen recording and 6 screenshots as fallback.
- [ ] Use `?present=1` (add it) to hide the sidebar and enlarge text.
- [ ] Keep a terminal tab with `python server.py` and one with the static preview.
- [ ] Rehearse the click path three times; know the keyboard shortcuts.
- [ ] Have the QR code and a short URL on the first and last slide.
- [ ] Never debug live; if something fails, switch to the recording and keep talking.

## 7. Seven-day execution plan

| Day | Work | Output |
|---|---|---|
| 1 | Fix Q12, page counts, pytest markers/skips, README consistency; add `claims.json` skeleton; keep the axe fix. | Green fast tests, consistent claims. |
| 2 | Build the equity optimiser in `planner.py` + `ActionPlanner.jsx`; add tests; compute the headline numbers. | The 21.4/4 vs 16.3/20 demo. |
| 3 | Build the forecast/backtest in PySpark MLlib; export metrics; add the Forecast tab. | MAE/WAPE vs naive, fan chart, error by size. |
| 4 | Add scenario presets + data context + after-action scorecard. | The simulator is anchored to real counties. |
| 5 | CI, Docker, live deploy, OG/PWA, 3-minute quick tour, `?present=1`. | A public link and a reliable demo. |
| 6 | Update README/report/deck, record the 2-minute video, make the one-page judge handout. | Submission-quality artifacts. |
| 7 | Rehearse three times, run the Q&A, test the fallback, sleep. | Confidence. |

### If you only have 24 hours

1. Add **one** “Equity-balanced” mode to the existing Outreach tab: reserve 20 of 50 slots
   for the highest-rate counties, fill the rest by volume, show the two KPI cards next to
   volume-first. This is 3–4 hours and gives you the winning chart.
2. Add a **data context** card to the existing mission: county, beneficiaries, rate, profile,
   source, “each icon ≈ N people.” This is 2 hours and fixes the biggest conceptual gap.
3. Fix Q12 and the test markers; run axe again (already clean).
4. Write the seven-minute script and rehearse it twice. Record a backup video.
5. Make a one-page handout with the Lake/LA story, three numbers, the QR code and the
   limitations.

## 8. What not to add

- **More pages.** Ten is already too many for a seven-minute demo. Improve the five that
  carry the story.
- **A third dataset without approval.** The brief says one dataset per team; the README says
  two were permitted. ACS/EIA are high-upside but ask first.
- **LLM-written numbers.** Your current design is a strength. Keep the model as a router.
- **A hidden composite score.** Show weights and trade-offs; judges distrust a single
  “risk score” with no sensitivity analysis.
- **Long-term forecasts from 24 months.** Call it a next-month stability model.
- **Fake precision.** Do not report 0.1% differences as findings without uncertainty.
- **A feature you cannot explain under questioning.** Every chart must have a “why” and a
  “so what.”

## 9. Proof log (what I ran)

| Check | Result |
|---|---|
| `npm test` in `web/` | 14 of 14 passed. |
| `npm run build` in `web/` | Built without errors. |
| axe-core audit, 11 routes, WCAG 2.0/2.1/2.2 A/AA | 1 repeated serious issue before the fix; **0 violations after** the `table-wrap` focus fix. |
| `python -m pytest -q` | 82 passed, 16 failed. The failures are environmental: missing `data/raw/layout_*.html`, `data/silver/*`, `data/gold/integrated`, and Hadoop `winutils` on this Windows session. They are not logic failures, but a judge sees red; fix the test ergonomics. |
| Q12 audit | Resolved: `analysis.ipynb` has a Q12 section; the numbers were verified from the December 2023 county data (120 counties, 304,306 beneficiaries). |
| Page-count audit | Resolved: `dashboard.py` has 10 pages, and README, `report.pdf` and the notebook all say 10. |
| Visual review | Desktop and mobile screenshots of Overview, Disability, Preparedness; the layout, contrast and hierarchy are strong. The dark default is good on screen but risky on a projector; use the light theme for the demo. |

## 10. Bottom line

You do not need to rebuild this project. You need to **focus it, prove it, and anchor the
simulation to the data**. The equity optimiser is the single highest-leverage addition
because it creates a decision, a chart and a sentence that a judge can repeat after the
demo. The forecast is the strongest technical addition. The scenario presets and after-action
scorecard connect the memorable part of the product to the evidence. The claims registry,
CI and accessibility pack make it credible. Then rehearse a seven-minute story around Lake
County and Los Angeles County, and let the work speak.
