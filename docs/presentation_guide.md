# Presentation guide

## Emy Bassem

Show the four downloads, the change in the 2022 and 2023 field positions, and the actual row counts. Explain Spark DataFrame actions, the null rules, duplicate keys and IQR before/after comparison. Walk through Q1–Q10 and the difference between weighted survey prevalence and monthly beneficiary snapshots.

## Jack Ashraf

Show the state-year join, the county and state models, and Q11–Q20. Demo the dashboard filters, a crisis context, the profile page and the action planner (rank counties, drill into a county's ZIP codes, move the outage-length slider, open the Reliability tab to show the backtest and simulated range, download a state briefing). Finish with the Ask the data page: click an example, show the "Ran ..." line and sources under the answer, and explain that a free language model can optionally pick the tool but never writes a number. Explain the silhouette/size trade-off and how one recommendation follows from a chart. Both members should be able to explain the whole sequence.

| Likely viva question | Answer |
|---|---|
| Why Spark? | The fixed-width survey files expand to about 1.8 GB. Spark projects the needed fields and runs typed transformations and aggregation in partitions. |
| Why these sources? | BRFSS reports disability and affordability. emPOWER adds a separately measured, claims-based power continuity planning signal. |
| Why convert to Pandas only at the end? | Plotly needs a small plotting table. Raw and analytical operations remain in Spark. |
| How are unknowns handled? | Use variable-specific CDC codes and preserve unpublished HHS counts as null. Each indicator has its own valid denominator. |
| Why IQR? | It exposes extreme values without assuming a normal distribution. Verify plausibility against source definitions before taking any action. |
| How does the join work? | Aggregate BRFSS by state and release, use HHS December per state and year, verify uniqueness, then join. |
| How is K selected? | Compare K=2–5. Exclude clusters under 1% of counties, prefer K of at least 3, then take the best silhouette. K=2 scores 0.916 but only separates the 95 largest counties, and K=4 has a 15-county cluster, so K=3 (0.361) is chosen. A second seed agrees on 98.9% of counties. |
| Why cluster geographies? | County signatures support planning discussions without assigning a profile to an individual. |
| How do the results help? | The size of the HHS dependent group can guide who should review backup-power plans. BRFSS difficulties can inform accessibility checks. |
| What are the limitations? | Descriptive survey estimates and Medicare claims have different populations, dates, and uncertainty. They do not predict outcomes. |
