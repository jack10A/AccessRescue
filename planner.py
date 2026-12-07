"""Outreach ranking, outage what-if arithmetic, the state briefing and the page read-outs.

Everything here is plain pandas so it can be tested without Spark or Streamlit.
The data are historical Medicare beneficiary counts (HHS emPOWER) and BRFSS survey rates, so every
output is a planning aid and never a measured count of people at risk.
"""
import math

import pandas as pd

MIN_COUNTY_BENES = 1000   # same rule as questions.py: rates on smaller bases are too unstable to rank
VOLUME, RATE = 'Most beneficiaries', 'Highest rate'
MODES = (VOLUME, RATE)

BANNER = ('Data as of December {year}. This is a method demonstration on historical data. '
          'Use the live HHS emPOWER Map for current operations.')
LIMITS = (
    'emPOWER counts only Medicare beneficiaries who use electricity-dependent equipment, so it leaves out people with '
    'other coverage or none. County counts can be suppressed. BRFSS disability rates are survey estimates at state level, '
    'with no confidence intervals, and cannot be assigned to counties. Community profiles come from an exploratory '
    'K-Means grouping, not a prediction.')

PROMPTS = (  # (keyword in the profile name, planning prompt). First match wins.
    ('volume', 'Ask utilities and hospitals which of the largest provider and pharmacy sites need priority restoration, '
               'and whether a county-level registry of equipment users exists.'),
    ('rate', 'Ask local health departments how to reach a small, relatively dense group: home-health agencies, '
             'dialysis centers and pharmacies are common first contacts.'),
    ('growth', 'Check whether the recent rise reflects new equipment users and whether outreach lists are current.'),
)
DEFAULT_PROMPT = 'Ask the county emergency manager which providers and community groups already reach equipment users.'
HAZARD_PROMPTS = (
    'Review backup power and equipment support with utilities and medical providers.',
    'Test alternate communications in plain-language, visual and audio formats.',
    'Review accessible transport and evacuation help with disability-led organizations.',
)


def prompt_for(profile):
    name = str(profile).lower()
    return next((text for key, text in PROMPTS if key in name), DEFAULT_PROMPT)


def rank_counties(counties, mode=VOLUME):
    """Rank one December snapshot.

    Returns (ranked, summary). `counties` needs county_fips, county_label, state, dependent, medicare, dependency_rate
    and optionally profile. Ties break on county_fips so the order is stable.
    """
    published = counties[counties.dependent.notna()].copy()
    published['low_base'] = published.medicare.isna() | (published.medicare < MIN_COUNTY_BENES)
    total = float(published.dependent.sum())
    if mode == RATE:
        pool = published[~published.low_base & published.dependency_rate.notna()]
        ranked = pool.sort_values(['dependency_rate', 'county_fips'], ascending=[False, True])
    else:
        ranked = published.sort_values(['dependent', 'county_fips'], ascending=[False, True])
    ranked = ranked.reset_index(drop=True)
    ranked.insert(0, 'rank', ranked.index + 1)
    ranked['cumulative_share_pct'] = 100 * ranked.dependent.cumsum() / total if total else 0.0
    if 'profile' not in ranked:
        ranked['profile'] = None
    ranked['profile'] = ranked.profile.fillna('Not profiled')
    ranked['planning_prompt'] = ranked.profile.map(prompt_for)
    summary = dict(total=total, counties=len(published), ranked=len(ranked), excluded=len(published) - len(ranked),
                   suppressed=int(counties.dependent.isna().sum()))
    return ranked, summary


def coverage(ranked, total, n):
    """Share of all published beneficiaries held by the first n ranked counties."""
    return 0.0 if not total else 100 * float(ranked.dependent.head(n).sum()) / total


def scenario(dependent, outage_hours, area_share, no_backup_share, backup_runtime, interval, minutes_per_call):
    """Illustrative what-if. Shares are fractions between 0 and 1.

    Beneficiaries with their own backup are exposed only once the outage outlasts its runtime.
    The Low and High cases halve and raise by half the share of the area without power.
    Calls are one per exposed beneficiary at the start of every check-in interval.
    """
    def one(area):
        exposed = dependent * area * (no_backup_share + (1 - no_backup_share) * (1.0 if outage_hours > backup_runtime else 0.0))
        calls = exposed * math.ceil(outage_hours / interval)
        return dict(area=area, exposed=round(exposed), calls=round(calls),
                    staff_hours=round(calls * minutes_per_call / 60, 1))

    # How much of an area loses power is the least certain input, so the range varies it.
    rows = {'Low': one(area_share / 2), 'Central': one(area_share), 'High': one(min(1.0, area_share * 1.5))}
    return pd.DataFrame(rows).T.rename_axis('Case').reset_index()


def rank_zips(zips):
    """Rank the ZIP codes of one county by published beneficiaries. Needs zip, dependent, medicare, dependency_rate."""
    ranked = zips[zips.dependent.notna()].sort_values(['dependent', 'zip'], ascending=[False, True]).reset_index(drop=True)
    total = float(ranked.dependent.sum())
    ranked.insert(0, 'rank', ranked.index + 1)
    ranked['share_pct'] = 100 * ranked.dependent / total if total else 0.0
    ranked['cumulative_share_pct'] = ranked.share_pct.cumsum()
    ranked['low_base'] = ranked.medicare.isna() | (ranked.medicare < 100)
    return ranked


def zip_concentration(ranked, k=5):
    """Share of a county's published beneficiaries held by its k largest ZIP codes."""
    return 0.0 if ranked.empty else float(ranked.cumulative_share_pct.iloc[min(k, len(ranked)) - 1])


def reliability_sentence(backtest, n=25):
    """One hedged sentence describing the 2022-to-2023 backtest, or '' when it is unavailable."""
    row = next((r for r in backtest.get('volume_top_n', []) if r['n'] == n), None) if backtest else None
    if not row:
        return ''
    return (f'In a backtest on one year pair, a top-{n} county list built from December 2022 kept {100 * row["overlap"]:.0f}% '
            f'of the December 2023 top {n}. Counts change slowly, so this shows the ranking is stable, not that every county is certain.')


def profile_mix(counties_with_profile):
    mix = counties_with_profile.profile.fillna('Not profiled').value_counts()
    return mix.rename_axis('profile').reset_index(name='counties')


def build_briefing(state, year, headline, ranked, mix, change_pct=None, stamp='', reliability=''):
    """Markdown for one state. `headline` holds dependent, rate, disability, cost_barrier (any may be NaN)."""
    def fmt(value, suffix='', decimals=0):
        return 'not published' if value is None or pd.isna(value) else f'{value:,.{decimals}f}{suffix}'

    lines = [f'# {state} preparedness briefing, {year}', '', f'> {BANNER.format(year=year)}', '']
    if stamp:
        lines += [f'`{stamp}`', '']
    lines += ['## Headline numbers', '',
              f'- Power-dependent Medicare beneficiaries (December): {fmt(headline.get("dependent"))}',
              f'- Dependency rate: {fmt(headline.get("rate"), "%", 2)}',
              f'- Adults reporting any disability (BRFSS, state estimate): {fmt(headline.get("disability"), "%", 1)}',
              f'- Adults skipping care because of cost (BRFSS, state estimate): {fmt(headline.get("cost_barrier"), "%", 1)}']
    if change_pct is not None and not pd.isna(change_pct):
        lines.append(f'- Change since December {year - 1}: {change_pct:+.1f}%')
    lines += ['', '## Counties to contact first (most beneficiaries)', '']
    top = ranked.head(5)
    if top.empty:
        lines.append('No county counts are published for this state.')
    else:
        lines += ['| Rank | County | Beneficiaries | Rate | Share of state |', '|---|---|---|---|---|']
        previous = 0.0
        for _, row in top.iterrows():
            share = row.cumulative_share_pct - previous
            previous = row.cumulative_share_pct
            rate = '—' if pd.isna(row.dependency_rate) else f'{row.dependency_rate:.2f}%'
            lines.append(f'| {row["rank"]} | {row.county_label} | {int(row.dependent):,} | {rate} | {share:.1f}% |')
        lines.append('')
        lines.append(f'These five counties hold {top.cumulative_share_pct.iloc[-1]:.1f}% of published county counts.')
    if len(mix):
        lines += ['', '## Community profiles in this state', '']
        lines += [f'- {row.profile}: {row.counties} {"county" if row.counties == 1 else "counties"}' for row in mix.itertuples()]
    prompts = list(dict.fromkeys([prompt_for(top.profile.iloc[0])] if len(top) else []))
    prompts += [text for text in HAZARD_PROMPTS if text not in prompts]
    if reliability:
        lines += ['', '## How stable is this list?', '', reliability]
    lines += ['', '## Planning prompts', '', 'Questions to take to partners. They are not findings from the data.', '']
    lines += [f'{i}. {text}' for i, text in enumerate(prompts[:3], 1)]
    lines += ['', '## Limitations', '', LIMITS, '']
    return '\n'.join(lines)


# Read-outs shown under each page title. Plain factual sentences, no causal claims.
def readout_overview(q18_rows, year):
    if q18_rows.empty:
        return ''
    top = q18_rows.sort_values('dependency_rate', ascending=False).iloc[0]
    return (f'{len(q18_rows)} states and territories sit above the {year} median for both disability prevalence and '
            f'power dependency. {top.state} has the highest dependency rate among them, at {top.dependency_rate:.1f}%.')


def readout_disability(ages):
    ages = ages.dropna(subset=['any_disability_pct'])
    if ages.empty:
        return ''
    top = ages.sort_values('any_disability_pct', ascending=False).iloc[0]
    low = ages.sort_values('any_disability_pct').iloc[0]
    return (f'Reported disability is highest in the {top.age_group} age group ({top.any_disability_pct:.1f}%) and lowest '
            f'in {low.age_group} ({low.any_disability_pct:.1f}%). Preparedness messages may need different formats by age.')


def readout_electricity(locations, month_label):
    published = locations.dropna(subset=['dependent'])
    total = published.dependent.sum()
    if published.empty or not total:
        return ''
    top = published.sort_values('dependent', ascending=False).head(3)
    share = 100 * top.dependent.sum() / total
    return (f'In {month_label}, {", ".join(top.state)} together hold {share:.0f}% of published power-dependent beneficiaries. '
            'Counts show scale and rates show intensity, so review both.')


def readout_healthcare(incomes):
    incomes = incomes.dropna(subset=['cost_barrier_pct'])
    if len(incomes) < 2:
        return ''
    lowest, highest = incomes.cost_barrier_pct.max(), incomes.cost_barrier_pct.min()
    if not highest:
        return ''
    top = incomes.sort_values('cost_barrier_pct', ascending=False).iloc[0]
    return (f'The cost-barrier rate is {lowest / highest:.1f} times higher in the {top.income_group} group than in the group '
            'with the lowest rate. Continuity-of-care plans may need cost support alongside access.')


def readout_clusters(profiles):
    if profiles.empty or 'avg_dependent' not in profiles:
        return ''
    holdings = profiles.assign(total=profiles['size'] * profiles['avg_dependent'])
    top = holdings.sort_values('total', ascending=False).iloc[0]
    share = 100 * top.total / holdings.total.sum()
    return (f'{top.profile} are {100 * top["size"] / holdings["size"].sum():.1f}% of geographies but hold about '
            f'{share:.0f}% of average power-dependent beneficiaries.')
