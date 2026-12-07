# Methodology and data dictionary

## CDC BRFSS

| Original field | Standardized field or use |
|---|---|
| `_STATE`, `SEQNO`, `IDATE` | Two-character state FIPS and annual respondent key, date in MMDDYYYY. The key is release year, state FIPS and sequence. |
| `_LLCPWT` | Final raking weight for landline and cellular core responses. Weight must be positive. |
| `DEAF`, `BLIND`, `DECIDE` | Serious hearing, vision and cognitive difficulty |
| `DIFFWALK`, `DIFFDRES`, `DIFFALON` | Mobility, self-care and independent-living difficulty |
| `MEDCOST1` | Needed a doctor in the past 12 months and could not afford to see one |
| `_AGEG5YR`, `INCOME3`, `_SEX` | Age band, reported household income and calculated sex categories |
| `HTM4`, `WTKG3`, `_BMI5`, `_BMI5CAT` | CDC calculated height, weight and BMI (two implied decimal places), and published BMI category |

A valid respondent key is sufficient for release-level analysis. Six 2022 rows report July with day 00. Their interview date remains null and their other responses remain eligible. Core yes/no fields use 1 for yes and 2 for no. Codes 7 and 9 and blank responses become null. Income codes 77 and 99 become null. Age category 14 becomes null. Published calculated height and weight are checked against CDC ranges, and BMI must be in the documented non-sentinel range. Individual estimates exclude unusable responses only for the indicator being calculated.

Any disability is 1 when at least one of six known items is positive, and 0 only when all six are negative. Multiple disability is 1 with at least two known positive items, and 0 when all six are known and fewer than two are positive. Remaining cases are unknown. `disability_count` requires all six items. `known_disabilities` is the number of known positive answers and is a lower bound. These are descriptive constructs based on six survey items. Survey weights are used within release years and represent survey estimates. The minimum of 100 valid responses is an analytical display threshold for ranked disability comparisons and does not guarantee precision.

## HHS emPOWER

| Field | Meaning |
|---|---|
| `state_fips`, `county_fips`, `zip` | Geography identifiers stored as strings; keys also include level and month |
| `medicare` | Alive Medicare beneficiaries in valid ZIP codes, as defined in the historical workbook dictionary |
| `dependent` | Alive covered beneficiaries with eligible claims for specified powered devices, at-home dialysis or cardiac devices under HHS lookback windows |
| `dependency_rate` | Published dependent count divided by Medicare beneficiary count, expressed as a percentage |
| `change`, `growth_pct` | Change versus the previous calendar month; percentage growth needs a positive baseline |

The workbook’s unaltered values are preserved in Bronze. Published zero remains zero. Blank or nonnumeric cells remain unknown, and invalid counts are set to null. Row keys preserve leading zeros. State, county and ZIP are overlapping reporting levels and are analyzed on their own. In Q11, published county counts can differ from independently published state totals. The top-five share uses the sum of published county counts in the state and month as its denominator. The joined state-year table uses the December HHS snapshot as a consistent year-end reference and joins separately aggregated sources one to one.

## Quality and model

IQR uses PySpark `approxQuantile` with relative error 0.001. Reported quartiles, fences and counts reflect each stage’s available numeric values. Each percentage uses non-null numeric observations as its denominator. Box plots use the nearest observed in-fence extremes for whiskers. Documented validity rules, rather than IQR flags, determine cleaning; large valid communities and large valid survey weights remain.

County features are average dependent count, average monthly dependency rate, peak count, standard deviation of monthly counts and December-to-December growth. Counties need all 24 published rates and a positive baseline. The state model uses seven matched indicators and complete 2023 features. MLlib standardizes feature scales before K-Means. K = 2 to 5 are compared. A model qualifies when every cluster is populated and holds at least 1% of entities and at least two entities. Among qualifying models, K of at least 3 is preferred because K = 2 mainly separates the largest counties from the rest, and the highest silhouette decides. Rows are sorted and held in one partition before fitting so the result does not depend on read order. Profile names come from rules on the standardized centers. For counties: volume is the mean z-score of average, peak and volatility of the monthly count. Volume of 5 or more is *Highest-volume*, 1 or more is *High-volume*, otherwise an average-rate z-score of 0.5 or more is *High-rate, smaller-volume*, otherwise a growth z-score of 0.5 or more is *Fast-growing*, and every remaining cluster is *Typical*. For states, the mean z-score of the five disability indicators and the dependency-rate z-score are each labelled higher, lower or mid-range at a threshold of 0.4. Names depend on K, so a rerun that selects a different K can produce different names. Results hold for the pinned Spark version and the fixed seeds. Variables such as peak and average counts are correlated, which may amplify demand scale in the model. Seed agreement maps each selected-model cluster to the most frequent alternate label match. It describes this comparison rather than long-term stability.

## Limits and SHAABOLA

Self-reported survey responses, nonresponse and the complex sample design affect comparability. We did not calculate design-adjusted confidence intervals or use the survey estimates as a census. HHS claims describe covered beneficiaries and reporting definitions, and monthly counts can include the same people. Geographic correlations cannot establish individual associations or effects. County boundaries and reporting coverage may differ by source. Results are historical U.S. evidence for planning. They can inform accessibility questions and future scenario design for SHAABOLA if checked against appropriate local data.

## Action planner (dashboard)

- **Ranking.** One December county snapshot per release year. "Most beneficiaries" orders by published dependent count; "Highest rate" orders by dependency rate and skips counties whose Medicare base is below 1,000 (the same threshold as the county rate ranking). Ties break on county FIPS. Cumulative share divides by all counties in scope with a published count, so suppressed counties are not in the denominator and are reported separately. No composite score is used: volume and rate pull in different directions in this data and any weights would be a judgement call. BRFSS disability prevalence is state level and appears only as context in the briefing.
- **Outage what-if.** exposed = beneficiaries × area share × (no-backup share + backup share × 1 if outage hours exceed backup runtime, else 0). Calls = exposed × ceil(outage hours / check-in interval). Staff hours = calls × minutes per call / 60. Low and High cases halve and raise by half the area share. Every input except the beneficiary count is an assumption. emPOWER covers Medicare beneficiaries only, so the output is a floor, not a count of people at risk.
- **Briefing and prompts.** The briefing reuses the ranking, the BRFSS state estimates and December change. Planning prompts are keyed on community profile name keywords and are questions to ask partners, not findings. Profiles come from an exploratory K-Means grouping.
- **Data age.** The released data end in December 2023, so the page is a method demonstration, not a current operations tool.
- **ZIP drill-down.** December rows of `zip_month` for the chosen county, ranked by published beneficiaries with ties broken on ZIP code. Shares divide by the county total of published ZIP counts.
- **Backtest (`extras.py`).** Counties with all twelve 2022 months and a December 2023 count. December 2022 predicts December 2023. Rank agreement is Pearson correlation of Spark row-number ranks (Spearman). Top-N overlap compares the top N by 2022 and by 2023 values, and the share columns show the 2023 beneficiaries each list reaches. A Spark MLlib linear regression (features: December, mean and January 2022 counts and December 2022 Medicare count) is fitted on about 70% of counties chosen by hashing the county code and scored on the rest, next to a "repeat December 2022" baseline. Only one year pair exists, so it shows stability, not future accuracy.
- **Simulation (`extras.py`).** 1,000 scenarios x 3,228 counties. Each scenario draws outage hours (6 to 120), backup runtime (2 to 24 hours), no-backup share (10% to 60%) and a severity (10% to 90%). Each county's affected share is severity x (0.5 to 1.5), capped at 100%. Exposed = beneficiaries x affected share x (no-backup share + backup share if hours exceed runtime). Draws come from hashed keys, so reruns are identical. The ranges are assumptions and results are a floor.
- **Ask the data (`assistant.py`, `llm.py`).** Seven tools (top counties, state facts, outage what-if, reliability, simulated range, ZIP codes, briefing) call `planner.py` and the saved Gold tables. Arguments are validated against fixed ranges and state lists whoever supplies them, and the arguments that ran are shown under every answer. The optional model receives the question and the tool list and returns one tool call. It never writes text shown to the user, so no figure can come from it. Requests use HTTPS only, do not follow redirects, send the environment key only to the preset hosts, and are skipped for questions that look like they contain contact details. After a provider error the model is paused for five minutes and the keyword matcher answers. Questions about a specific home or person, or that ask for a prediction, are declined.

