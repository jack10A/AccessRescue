# AccessRescue

**Big Data Analytics for Disability-Inclusive Crisis Management and Emergency Resource Planning Using PySpark**

Emy Bassem (231005873) and Jack Ashraf (231006166)

AccessRescue uses historical U.S. indicators to help emergency managers plan accessible communications, evacuation assistance, backup power and continuity of care. The preparedness explorer links five crisis contexts to observed indicators using explicit rules.

## Run locally

Use Python 3.11 or 3.12, Java 17 or 21, and about 5 GB of free disk space for a clean rebuild. The project was executed with Python 3.12 and Java 21. At least 4 GB of available RAM is recommended for the default Spark configuration.

```bash
python -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements-dev.txt   # requirements.txt alone is enough to run the dashboard

# Rebuild from the official downloads, including both clustering models.
python pipeline.py

# Use the included aggregate tables to open the dashboard right away.
streamlit run dashboard.py

# Open both notebooks from this directory.
jupyter notebook

# Run after a complete pipeline rebuild.
python -m pytest -q
```

On Windows, activate the virtual environment with `.venv\Scripts\activate`. Set `JAVA_HOME` to your Java install if Java is absent from the shell. Spark on native Windows also needs the Hadoop `winutils.exe` and `hadoop.dll` files (point `HADOOP_HOME` at them), or run everything under WSL or Docker. The first rebuild downloads about 119 MB and expands the CDC ASCII files to about 1.8 GB. Set `ACCESSRESCUE_SPARK_MASTER`, `ACCESSRESCUE_SPARK_MEMORY` and `ACCESSRESCUE_SHUFFLE` to tune local processing. Defaults are `local[2]`, `2g` and `8`.

## Interactive web platform

The Streamlit dashboard stays as the classic research dashboard. The `web/` folder adds an interactive, disability-inclusive preparedness platform (React and Vite) that reads the same Gold layer. It needs Node.js 20 or later. Spark and Java are not needed to run it.

```bash
python webdata.py                    # export the Gold layer to web/public/data (pandas only)
cd web && npm install && npm run build && cd ..
python server.py                     # http://127.0.0.1:8765, serves the site and the data API
```

On Windows, `run-web.cmd` runs these steps in order. For development, run `python server.py` and `npm run dev` in `web/` together; Vite proxies `/api` to the Python server. The fourteen pages, the charts and the simulation also work from any static host (for example `npm run preview`). Ask the data, ZIP drill-down and state briefings need `server.py`. Set `ACCESSRESCUE_LLM_KEY` only if a language model should choose the data tool for Ask the data; answers always come from the fixed tools.

Highlights: a Decision Lab that turns the findings into planning decisions (coverage, blind spots, time to harm, resident stories, cost of exclusion and a cross-dataset disagreement finder, with CSV and PNG exports), a shareable scenario link for the simulation, a county card, and a large-type shelter kiosk that keeps working offline from saved data (a service worker caches the app shell and the saved exports; Ask the data is never cached and always needs the server).

**Presenting it.** The top bar has two walkthroughs. **Experience AccessRescue** (Alt + E) is the eight-chapter story of a power outage. **Flood demo** (Alt + D, about five minutes) follows one resident, Walter Hughes, through one flood: the warning, the river rising, a rescue vehicle and charger dispatched to him, and the before-and-after comparison. Both save the visitor's own simulation when they start and give it back when they exit. Open `/#/overview?present=flood` to start the flood demo from a link or QR code. Start `python server.py` and click through the pages once before presenting so the data is warm; a free hosted copy sleeps when idle (see `docs/deploy.md`).

**Checks.** `cd web && npm test` runs the simulation and data tests. With `python server.py` running, `npm run e2e` drives the real site in a browser: accessibility audit, scenario sharing, offline kiosk, the Ask the data robot, before-and-after, and the flood demo. Set `E2E_BROWSER` to `firefox` or `webkit` for the other engines. See `docs/web_testing.md`.

Tests: `python -m pytest tests/test_web.py` checks the export and the API, and `npm test` in `web/` checks that the browser calculations match the Python ones. Results and known limitations are in [docs/web_testing.md](docs/web_testing.md); the design is in [docs/web_platform_plan.md](docs/web_platform_plan.md).

## Source data and approval

- [CDC BRFSS 2022 release](https://www.cdc.gov/brfss/annual_data/annual_2022.html), [ASCII](https://www.cdc.gov/brfss/annual_data/2022/files/LLCP2022ASC.zip), [layout](https://www.cdc.gov/brfss/annual_data/2022/llcp_varlayout_22_onecolumn.html), [codebook](https://www.cdc.gov/brfss/annual_data/2022/zip/codebook22_llcp-v2-508.zip)
- [CDC BRFSS 2023 release](https://www.cdc.gov/brfss/annual_data/annual_2023.html), [ASCII](https://www.cdc.gov/brfss/annual_data/2023/files/LLCP2023ASC.zip), [layout](https://www.cdc.gov/brfss/annual_data/2023/llcp_varlayout_23_onecolumn.html), [codebook](https://www.cdc.gov/brfss/annual_data/2023/zip/codebook23_llcp-v2-508.zip)
- [HHS emPOWER program](https://empowerprogram.hhs.gov/about-empowermap.html), [2022 workbook](https://empowerprogram.hhs.gov/2022_HHSemPOWERMapHistoricalDataset.xlsx), [2023 workbook](https://empowerprogram.hhs.gov/2023_HHSemPOWERMapHistoricalDataset.xlsx), [historical dictionary](https://empowerprogram.hhs.gov/HHSemPOWERMap_HistoricalDataset_Dictionary.xlsx)
- [County outline geometry](https://github.com/plotly/datasets/blob/master/geojson-counties-fips.json) for display. Analytical denominators come from the official workbooks.
- [Local Plotly map topology](https://cdn.plot.ly/usa_110m.json) keeps dashboard maps available without an external chart request.

The [dataset proposal](docs/dataset_proposal.md) records verified dimensions and date coverage. BRFSS is the primary row-level dataset and independently satisfies the 500,000-record threshold. HHS emPOWER is a second official dataset that adds the county entity for clustering and the power-dependency measures. Using two datasets is permitted for this project.

## Project files

| File | Purpose |
|---|---|
| `analysis.ipynb` | EDA, cleaning, outliers and 20 business questions, each running live PySpark with output, interpretation and insight, then insights and numbered recommendations |
| `bonus_clustering.ipynb` | Live MLlib K-Means: features, scaling, K = 2–5, silhouette, K selection, named profiles and geography |
| `sources.py` | Downloads and source-format reading using CDC field positions and openpyxl |
| `pipeline.py` | Spark data layers, validation, IQR summaries and weighted aggregates |
| `questions.py` | Spark DataFrame, SQL and Window analyses |
| `clustering.py` | Spark MLlib county and supplementary state profiles |
| `dashboard.py` | Ten Streamlit views (including the action planner), per-page filters, charts and downloadable tables |
| `visuals.py` | Original vector illustrations (page backdrops and need portraits) drawn as SVG text, so the app ships no image files |
| `extras.py` | Spark backtest (2022 list vs 2023) and 1,000-scenario outage simulation, built from the Gold layer (`python extras.py`) |
| `assistant.py` / `llm.py` | The "Ask the data" page: fixed question tools with a keyword router, and an optional free language model that only chooses the tool |
| `whatsapp_bot.py` | Twilio WhatsApp sandbox bot that reuses the question tools (setup in `docs/whatsapp.md`) |
| `planner.py` | Outreach ranking, outage what-if arithmetic, state briefing text and page read-outs (pure pandas) |
| `report.pdf` | Verified findings, recommendations, model scores and dashboard screenshots |
| `docs/` | Methodology, field definitions, grading checklist and viva guide |

**Action planner.** The second dashboard page turns the data into a working aid. *Outreach*: rank counties by most beneficiaries or by highest rate (rate mode skips counties under 1,000 Medicare beneficiaries), choose how many counties your teams can reach, and see the share of published beneficiaries they hold, with a planning prompt per community profile and a CSV download. *Outage what-if*: set outage length, share of the area without power, share with no backup, backup runtime and check-in settings to get beneficiaries needing support, calls and staff hours as a low, central and high case. Only the beneficiary count comes from emPOWER and the result is a floor. *State briefing*: a Markdown summary per state to download. *ZIP drill-down*: pick a county and see its ZIP codes ranked from the ZIP-month table. *Reliability and range*: a backtest shows how well a December 2022 county list matches December 2023 (rank agreement, top-N overlap, MLlib forecast error), and a 1,000-scenario Spark simulation shows a mild, typical and severe range for beneficiaries needing support. The page is labelled a method demonstration on December data. Five other pages also show a one-sentence read-out computed from the data on screen.

**Ask the data.** A chat page that answers questions about counties, ZIP codes, outage what-ifs, the backtest and the simulated range. Seven fixed tools in `assistant.py` produce every answer from the saved tables, so the text and numbers never come from a language model. By default a keyword matcher picks the tool. Optionally, open "Connect a free language model", tick the box, choose Groq, OpenRouter or Google Gemini, and paste your own free API key (or set `ACCESSRESCUE_LLM_KEY`). The model then only chooses the tool and its settings, which are validated before anything runs. Free-tier model names change, so edit the model field if it is rejected. Questions that look like they contain contact details are never sent. No key is stored or shipped. The page works fully without one.

**Raw → Bronze → Silver → Gold.** Keep source downloads under `data/raw`. Spark slices year-specific fixed-width CDC records and reshapes HHS months. Silver stores typed, validated records by source. Gold contains one row per appropriate geography/period or survey filter group. The dashboard adds weighted numerators and denominators in Spark before converting small tables to Pandas. Its packaged Gold data includes only the aggregates needed for viewing and report results. The rebuild also creates the full county-month and ZIP-month Parquet tables and fitted models.

## Method in brief

The default dashboard reports the 2023 BRFSS release and December 2023 emPOWER snapshot. The year and state filters apply where documented. The age and income filters apply only to survey charts calculated from the survey filter table. The month selects emPOWER snapshots and the time-series chart shows its full selected year. Counts are observed records or published beneficiaries. They have different denominators.

- **Survey respondents** count cleaned interview records. **Weighted prevalence** divides the sum of final weights for yes answers by the sum of weights for valid yes/no answers. All six difficulty types, any disability, multiple disabilities and cost barrier each use their own denominator.
- **Power-dependent beneficiaries** sum same-month published state and territory snapshots. **Dependency rate** divides same-month dependent counts by Medicare beneficiary counts for geographies publishing both counts. **Geographies reporting** counts state and territory rows publishing the numerator. **Annual growth** uses December-to-December change divided by the prior sum across the same published geographies.
- **Clustering** standardizes county features, compares K = 2–5 with silhouette and minimum cluster size, prefers at least three profiles so groups separate more than size, and assesses agreement with a second seed. The county model selects K = 3 with the business names *Typical counties*, *High-rate, smaller-volume counties* and *Highest-volume counties*. Results are exploratory profiles. The [methodology](docs/methodology.md) documents response treatment, denominator choices, data limits and the optional SHAABOLA connection.

## Course references

The Section 6 retail lab informed the notebook flow from `printSchema()` and `count()` to `withColumn()`, grouped metrics and monthly charts. The CSV/JSON/XML lab informed source parsing and data-quality checks. The SQL OLAP lab informed the trend query. The charting lab informed aggregate-first visualizations. The Iris lab informed the scale–fit–compare–visualize workflow, implemented in Spark MLlib for this assignment. The introductory Python and NumPy/Pandas labs informed the straight-line notebook examples and display tables. [Course material](https://drive.google.com/drive/folders/1eg2EOXnIkI_7Krzad-l4-NHt0BtEb4p8)

## Verification

The delivered build was run against all four official downloads in a clean Python 3.12 and Java 17 environment. The full pipeline completed, both notebooks executed with their saved outputs, and the Pytest checks passed for layouts, row counts, keys, survey weights, question outputs, and MLlib models and profile names. The findings and numerical recommendations are generated from the saved Spark outputs.

