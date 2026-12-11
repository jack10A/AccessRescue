"""Export the Gold layer to compact JSON for the AccessRescue web platform (web/).

Run after python pipeline.py (and python extras.py). Uses pandas and pyarrow only, so no Spark or Java is needed.
No figure is computed here that the dashboard does not already compute: the browser receives the same weighted
sums the Spark survey cube holds and recomputes prevalence with the same formula as pipeline.add_rates
(100 * sum of yes weights / sum of valid weights, rounded to 4 decimals, null when the denominator is 0).

    python webdata.py            # writes web/public/data/*.json and web/test/fixtures.json
"""
import json
import math
from datetime import date
from pathlib import Path

import pandas as pd

import planner
from evidence import findings
from pipeline import AGE, INCOME, METRICS
from sources import GOLD

ROOT = Path(__file__).resolve().parent
OUT = ROOT / 'web' / 'public' / 'data'
FIXTURES = ROOT / 'web' / 'test' / 'fixtures.json'
DIGITS = 6   # weighted sums keep 6 decimals, so recomputed percentages agree to the 4th published decimal

SOURCES = [
    dict(name='CDC BRFSS 2022 release', url='https://www.cdc.gov/brfss/annual_data/annual_2022.html', kind='survey'),
    dict(name='CDC BRFSS 2023 release', url='https://www.cdc.gov/brfss/annual_data/annual_2023.html', kind='survey'),
    dict(name='HHS emPOWER program', url='https://empowerprogram.hhs.gov/about-empowermap.html', kind='claims'),
    dict(name='HHS emPOWER 2022 historical workbook', url='https://empowerprogram.hhs.gov/2022_HHSemPOWERMapHistoricalDataset.xlsx', kind='claims'),
    dict(name='HHS emPOWER 2023 historical workbook', url='https://empowerprogram.hhs.gov/2023_HHSemPOWERMapHistoricalDataset.xlsx', kind='claims'),
    dict(name='HHS emPOWER historical data dictionary', url='https://empowerprogram.hhs.gov/HHSemPOWERMap_HistoricalDataset_Dictionary.xlsx', kind='claims'),
]


def gold_json(name):
    return json.loads((GOLD / f'{name}.json').read_text(encoding='utf-8'))


def clean(value):
    """JSON-safe scalar: NaN and NA become null, numpy types become Python types."""
    if value is None or (isinstance(value, float) and math.isnan(value)) or value is pd.NA:
        return None
    if hasattr(value, 'item'):
        value = value.item()
        if isinstance(value, float) and math.isnan(value):
            return None
    return value


def records(df, columns=None, digits=None):
    df = df if columns is None else df[columns]
    out = []
    for row in df.itertuples(index=False):
        values = [clean(v) for v in row]
        if digits is not None:
            values = [round(v, digits) if isinstance(v, float) else v for v in values]
        out.append(dict(zip(df.columns, values)))
    return out


def columnar(df, digits=None):
    """{"columns": [...], "rows": [[...], ...]}: about a third of the size of a list of dicts."""
    rows = []
    for row in df.itertuples(index=False):
        values = [clean(v) for v in row]
        if digits is not None:
            values = [round(v, digits) if isinstance(v, float) else v for v in values]
        rows.append(values)
    return dict(columns=list(df.columns), rows=rows)


def write(name, payload):
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / f'{name}.json').write_text(json.dumps(payload, separators=(',', ':'), ensure_ascii=False), encoding='utf-8')


# ---- survey ------------------------------------------------------------------------------------------------------
SURVEY_SUMS = ['respondents', *[f'{m}_{part}' for m in METRICS for part in ('yes', 'weight', 'n')]]


def survey_cube():
    cube = pd.read_parquet(GOLD / 'survey_cube')
    return cube[['year', 'state', 'age_group', 'income_group', *SURVEY_SUMS]]


def rates(sums):
    """pipeline.add_rates on one row of sums."""
    out = {}
    for m in METRICS:
        weight = sums[f'{m}_weight']
        out[f'{m}_pct'] = None if not weight else round(100 * sums[f'{m}_yes'] / weight, 4)
    return out


def survey_totals(cube, year, state='All', age='All', income='All'):
    rows = cube[cube.year == year]
    if age != 'All':
        rows = rows[rows.age_group == age]
    if income != 'All':
        rows = rows[rows.income_group == income]
    if state != 'All':
        rows = rows[rows.state == state]
    sums = rows[SURVEY_SUMS].sum()
    return dict(respondents=int(sums.respondents), **rates(sums))


# ---- emPOWER -----------------------------------------------------------------------------------------------------
def state_month():
    df = pd.DataFrame(gold_json('state_month'))
    return df[['state', 'year', 'month', 'medicare', 'dependent']].sort_values(['year', 'month', 'state'])


def power_totals(sm, annual, year, month, state='All'):
    """dashboard.power_view's cards, in pandas."""
    rows = sm[(sm.year == year) & (sm.month == month)]
    if state != 'All':
        rows = rows[rows.state == state]
    dependent = rows.dependent.dropna()
    both = rows[rows.medicare.notna() & rows.dependent.notna()]
    rate = None if not both.medicare.sum() else 100 * both.dependent.sum() / both.medicare.sum()
    dec = annual[annual.year == year]
    if state != 'All':
        dec = dec[dec.state == state]
    paired = dec[dec.dependent.notna() & dec.previous_december.notna()]
    growth = None if not paired.previous_december.sum() else 100 * (paired.dependent - paired.previous_december).sum() / paired.previous_december.sum()
    return dict(dependent=clean(dependent.sum()) if len(dependent) else None, reporting=int(len(dependent)),
                rate=clean(rate), growth=clean(growth))


def county_month():
    columns = ['county_fips', 'county_label', 'state', 'year', 'month', 'dependent', 'medicare', 'dependency_rate']
    return pd.read_parquet(GOLD / 'county_month', columns=columns)


def main():
    cube = survey_cube()
    write('survey', dict(columns=list(cube.columns), rows=columnar(cube, DIGITS)['rows'],
                         metrics=list(METRICS), age=list(AGE), income=list(INCOME)))

    sm = state_month()
    annual = pd.DataFrame(gold_json('state_annual'))[['state', 'year', 'dependent', 'previous_december', 'annual_growth_pct']]
    write('power_state', dict(month=columnar(sm), annual=columnar(annual)))

    cm = county_month()
    profiles = pd.DataFrame(gold_json('county_assignments'))[['county_fips', 'profile']]
    december = cm[cm.month == 12].merge(profiles, on='county_fips', how='left').drop(columns='month')
    write('county_december', columnar(december.sort_values(['year', 'county_fips']), 4))
    labels = cm.drop_duplicates('county_fips').set_index('county_fips')[['county_label', 'state']]
    eligible = cm[(cm.medicare >= planner.MIN_COUNTY_BENES) & cm.dependency_rate.notna()]
    for year in sorted(cm.year.unique()):
        rows = eligible[eligible.year == year][['county_fips', 'month', 'dependent', 'medicare', 'dependency_rate']]
        write(f'county_month_{year}', dict(labels={k: [v.county_label, v.state] for k, v in labels.iterrows()},
                                           **columnar(rows, 4)))

    assignments = pd.DataFrame(gold_json('county_assignments'))
    write('clusters', dict(
        county=dict(model=gold_json('county_model'), scores=gold_json('county_scores'), profiles=gold_json('county_profiles'),
                    centers=gold_json('county_centers'),
                    assignments=columnar(assignments[['county_fips', 'county_label', 'state', 'avg_dependent', 'avg_rate', 'growth_pct', 'profile']], 3)),
        state=dict(model=gold_json('state_model'), scores=gold_json('state_scores'), profiles=gold_json('state_profiles'),
                   centers=gold_json('state_centers'), assignments=gold_json('state_assignments'))))

    write('quality', dict(cleaning=gold_json('cleaning'), inventory=gold_json('inventory'), iqr=gold_json('iqr'),
                          quality=gold_json('quality'), survey_coverage=gold_json('survey_coverage'),
                          empower_coverage=gold_json('empower_coverage')))

    keep = ['state', 'year', *[f'{m}_pct' for m in METRICS], 'medicare', 'dependent', 'dependency_rate', 'annual_growth_pct']
    q16 = pd.DataFrame(gold_json('q16'))
    q18 = pd.DataFrame(gold_json('q18'))
    sim_c = pd.DataFrame(gold_json('simulation_counties'))
    write('tables', dict(
        integrated=records(pd.DataFrame(gold_json('integrated'))[keep], digits=4),
        q06=gold_json('q06'), q11=gold_json('q11'), q17=gold_json('q17'),
        q16=records(q16[['year', 'state', 'mobility_pct', 'cost_barrier_pct', 'mobility_median', 'cost_median']], digits=4),
        q18=records(q18[['year', 'state', 'any_disability_pct', 'dependency_rate', 'dependent']], digits=4),
        q09=gold_json('q09'), q19=gold_json('q19'),
        backtest=gold_json('backtest'), simulation_states=gold_json('simulation_states'),
        simulation_counties=columnar(sim_c[['county_fips', 'county_label', 'state', 'dependent', 'p10', 'p50', 'p90']])))

    write('findings', [dict(title=t, observation=o, action=a, stakeholder=s, limitation=lim) for t, o, a, s, lim in findings()])
    survey_cov = {r['year']: r for r in gold_json('survey_coverage')}
    write('meta', dict(
        generated=date.today().isoformat(), sources=SOURCES, banner=planner.BANNER, limits=planner.LIMITS,
        prompts=dict(volume=planner.PROMPTS[0][1], rate=planner.PROMPTS[1][1], growth=planner.PROMPTS[2][1], default=planner.DEFAULT_PROMPT),
        hazard_prompts=list(planner.HAZARD_PROMPTS), min_county_benes=planner.MIN_COUNTY_BENES,
        states=sorted(sm.state.unique()), years=[int(y) for y in sorted(sm.year.unique(), reverse=True)],
        periods=dict(
            brfss={str(y): f"BRFSS {y} release, interviews {survey_cov[y]['from_date']} to {survey_cov[y]['to_date']}" for y in survey_cov},
            empower='HHS emPOWER monthly snapshots, January 2022 to December 2023')))

    write_fixtures(cube, sm, annual, december)
    print(f'Wrote {len(list(OUT.glob("*.json")))} files to {OUT} and fixtures to {FIXTURES}')


def write_fixtures(cube, sm, annual, december):
    """Golden values computed by the Python code paths, which the JavaScript ports are tested against (node --test)."""
    survey = []
    for year in (2022, 2023):
        for state in ('All', 'CA', 'TX', 'AK', 'PR', 'GU', 'WV'):
            for age in ('All', AGE[0], AGE[-1]):
                for income in ('All', INCOME[0], INCOME[-1]):
                    survey.append(dict(args=[year, state, age, income], out=survey_totals(cube, year, state, age, income)))
    power = [dict(args=[year, month, state], out=power_totals(sm, annual, year, month, state))
             for year in (2022, 2023) for month in (1, 6, 12) for state in ('All', 'CA', 'FL', 'AS', 'GU')]
    scenarios = []
    for args in [(120000, 24, .5, .3, 8, 12, 10), (5000, 6, .25, 0, 8, 4, 5), (987654, 168, 1, 1, 72, 1, 30), (2500, 72, .05, .6, 1, 24, 2)]:
        frame = planner.scenario(*args)
        scenarios.append(dict(args=list(args), out=records(frame)))
    ranks = []
    for year in (2022, 2023):
        for state in ('All', 'TX', 'VT'):
            for mode in planner.MODES:
                scope = december[december.year == year]
                scope = scope if state == 'All' else scope[scope.state == state]
                ranked, summary = planner.rank_counties(scope, mode)
                ranks.append(dict(args=[year, state, mode], summary={k: clean(v) for k, v in summary.items()},
                                  top=records(ranked.head(12), ['rank', 'county_fips', 'dependent', 'cumulative_share_pct', 'profile', 'planning_prompt'], 6)))
    FIXTURES.parent.mkdir(parents=True, exist_ok=True)
    FIXTURES.write_text(json.dumps(dict(survey=survey, power=power, scenario=scenarios, rank=ranks), indent=1), encoding='utf-8')


if __name__ == '__main__':
    main()
