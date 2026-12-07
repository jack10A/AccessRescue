"""Deterministic answers for the "Ask the data" page.

Every number shown comes from a tool in this module, which calls planner.py or the saved Gold tables.
A language model, when one is connected (llm.py), only chooses a tool and its arguments. It never writes an answer.
"""
import re
from dataclasses import dataclass, field

import pandas as pd

import planner

YEARS = (2022, 2023)
STATES = {
    'alabama': 'AL', 'alaska': 'AK', 'arizona': 'AZ', 'arkansas': 'AR', 'california': 'CA', 'colorado': 'CO',
    'connecticut': 'CT', 'delaware': 'DE', 'district of columbia': 'DC', 'florida': 'FL', 'georgia': 'GA',
    'hawaii': 'HI', 'idaho': 'ID', 'illinois': 'IL', 'indiana': 'IN', 'iowa': 'IA', 'kansas': 'KS', 'kentucky': 'KY',
    'louisiana': 'LA', 'maine': 'ME', 'maryland': 'MD', 'massachusetts': 'MA', 'michigan': 'MI', 'minnesota': 'MN',
    'mississippi': 'MS', 'missouri': 'MO', 'montana': 'MT', 'nebraska': 'NE', 'nevada': 'NV', 'new hampshire': 'NH',
    'new jersey': 'NJ', 'new mexico': 'NM', 'new york': 'NY', 'north carolina': 'NC', 'north dakota': 'ND', 'ohio': 'OH',
    'oklahoma': 'OK', 'oregon': 'OR', 'pennsylvania': 'PA', 'rhode island': 'RI', 'south carolina': 'SC',
    'south dakota': 'SD', 'tennessee': 'TN', 'texas': 'TX', 'utah': 'UT', 'vermont': 'VT', 'virginia': 'VA',
    'washington': 'WA', 'west virginia': 'WV', 'wisconsin': 'WI', 'wyoming': 'WY', 'puerto rico': 'PR',
    'guam': 'GU', 'virgin islands': 'VI',
}
CODES = set(STATES.values())
AMBIGUOUS = {'IN', 'OR', 'OK', 'ME', 'HI', 'AS', 'ID', 'LA', 'DE', 'PA', 'MA', 'OH', 'AL'}   # also common words
NAME_BY_CODE = {code: name.title() for name, code in STATES.items()}
DEFAULTS = dict(hours=24, area_pct=50, no_backup_pct=30, runtime=8, interval=12, minutes=10)
LIMITS_NOTE = 'emPOWER counts Medicare beneficiaries only, so every figure is a floor. See the limitations on the Action planner page.'
EXAMPLES = (
    'Which 5 counties in Texas should we contact first?',
    'Which counties in Florida have the highest rate?',
    'How many beneficiaries would need support in a 48 hour outage in Ohio?',
    'Show the largest ZIP codes in Harris, TX',
    'How reliable is the county ranking?',
    'Give me a briefing for Georgia',
)
HELP = ('I can answer questions about county ranking, state numbers, outage what-ifs, ZIP codes, the backtest and the '
        'simulated range. Try one of the examples. I do not give advice about a specific home or person and I do not predict real events.')
PERSONAL = re.compile(r"\b(my|our)\s+(house|home|mother|mom|father|dad|wife|husband|son|daughter|family|neighbou?r)\b|"
                      r"\b(will|would) (it|there|we|i)\b.*\b(tonight|tomorrow|next week)\b|\b(predict|forecast)\b|\bshould i (?:evacuate|stay|leave|go|buy|take)\b", re.I)


@dataclass
class Result:
    text: str
    table: pd.DataFrame | None = None
    sources: list = field(default_factory=list)
    args: dict = field(default_factory=dict)
    ok: bool = True


def refuse(text):
    return Result(text, ok=False)


def place(state):
    return 'the United States' if state == 'All' else NAME_BY_CODE.get(state, state)


# Argument checks. A model is steered by the user's text, so nothing it returns is trusted.
TOOLS = {
    'top_counties': dict(state='state', n='int:1:25', mode='mode', year='year'),
    'state_facts': dict(state='state!', year='year'),
    'outage': dict(state='state', year='year', hours='int:1:720', area_pct='int:1:100', no_backup_pct='int:0:100',
                   runtime='int:1:720', interval='int:1:168', minutes='int:1:120'),
    'reliability': dict(),
    'simulated_range': dict(state='state'),
    'zip_top': dict(county='text', state='state', n='int:1:25', year='year'),
    'briefing': dict(state='state!', year='year'),
}


def validate(tool, args, default_year=2023):
    """Return (clean_args, None) or (None, reason). Unknown tools and keys are rejected."""
    spec = TOOLS.get(tool)
    if spec is None:
        return None, f'Unknown tool {tool!r}.'
    unknown = set(args or {}) - set(spec)
    if unknown:
        return None, f'Unknown arguments: {sorted(unknown)}.'
    clean = {}
    for key, kind in spec.items():
        value = (args or {}).get(key)
        required = kind.endswith('!')
        kind = kind.rstrip('!')
        if value in (None, ''):
            if required:
                return None, f'{key} is required.'
            if key == 'year':
                clean[key] = default_year
            continue
        if kind == 'state':
            value = str(value).strip().upper() if str(value).strip().upper() in CODES | {'ALL'} else STATES.get(str(value).strip().lower())
            if value is None:
                return None, 'That is not a state or territory I have data for.'
            value = 'All' if value == 'ALL' else value
            if required and value == 'All':
                return None, f'{key} must be a single state.'
        elif kind == 'year':
            if value not in YEARS and str(value) not in map(str, YEARS):
                return None, 'Only 2022 and 2023 are available.'
            value = int(value)
        elif kind == 'mode':
            if value not in ('volume', 'rate'):
                return None, 'mode must be volume or rate.'
        elif kind == 'text':
            value = str(value).strip()[:80]
        elif kind.startswith('int'):
            _, low, high = kind.split(':')
            try:
                value = int(float(value))
            except (TypeError, ValueError):
                return None, f'{key} must be a number.'
            if not int(low) <= value <= int(high):
                return None, f'{key} must be between {low} and {high}.'
        clean[key] = value
    return clean, None


def money(value):
    return f'{value:,.0f}'


def scope_counties(facts, state, year):
    snapshot = facts['counties'](year)
    return snapshot if state == 'All' else snapshot[snapshot.state == state]


def top_counties(facts, state='All', n=5, mode='volume', year=2023):
    ranked, summary = planner.rank_counties(scope_counties(facts, state, year),
                                            planner.RATE if mode == 'rate' else planner.VOLUME)
    if ranked.empty:
        return refuse(f'No county counts are published for {place(state)}.')
    n = min(n, len(ranked))
    top = ranked.head(n)
    share = planner.coverage(ranked, summary['total'], n)
    lead = ', '.join(f'{row.county_label} ({money(row.dependent)})' for row in top.itertuples())
    label = 'highest dependency rate' if mode == 'rate' else 'most beneficiaries'
    skipped = (f' Counties under 1,000 Medicare beneficiaries are left out of rate rankings ({summary["excluded"]} skipped).'
               if mode == 'rate' else '')
    text = (f'In {place(state)} (December {year}), the {n} counties with the {label} are: {lead}. '
            f'Together they hold {share:.1f}% of published power-dependent beneficiaries.{skipped}')
    table = top[['rank', 'county_label', 'dependent', 'dependency_rate', 'cumulative_share_pct', 'profile']].rename(columns={
        'rank': 'Rank', 'county_label': 'County', 'dependent': 'Beneficiaries', 'dependency_rate': 'Rate (%)',
        'cumulative_share_pct': 'Cumulative share (%)', 'profile': 'Community profile'})
    return Result(text, table, ['emPOWER county-month table (December)', 'county_assignments profiles'])


def state_facts(facts, state, year=2023):
    joint = facts['integrated'](year)
    row = joint[joint.state == state]
    if row.empty:
        return refuse(f'There is no matched survey and emPOWER row for {place(state)} in {year}.')
    row = row.iloc[0]
    annual = facts['annual'](year)
    change = annual[annual.state == state].annual_growth_pct
    published = scope_counties(facts, state, year).dependent    # same total the planner page uses
    parts = [f'{money(published.sum())} power-dependent Medicare beneficiaries in December {year}',
             f'a dependency rate of {row.dependency_rate:.2f}%',
             f'{row.any_disability_pct:.1f}% of surveyed adults reporting any disability (state estimate)',
             f'{row.cost_barrier_pct:.1f}% skipping care because of cost (state estimate)']
    if len(change) and pd.notna(change.iloc[0]):
        parts.append(f'a {change.iloc[0]:+.1f}% change since December {year - 1}')
    return Result(f'{place(state)} has ' + '; '.join(parts) + '.', None, ['BRFSS state aggregates', 'emPOWER December snapshot'])


def outage(facts, state='All', year=2023, **given):
    p = {**DEFAULTS, **given}
    scope = scope_counties(facts, state, year)
    total = float(scope.dependent.sum())
    if not total:
        return refuse(f'No county counts are published for {place(state)}.')
    cases = planner.scenario(total, p['hours'], p['area_pct'] / 100, p['no_backup_pct'] / 100, p['runtime'], p['interval'], p['minutes'])
    central = cases[cases.Case == 'Central'].iloc[0]
    low, high = cases[cases.Case == 'Low'].iloc[0], cases[cases.Case == 'High'].iloc[0]
    text = (f'Hypothetical: a {p["hours"]}-hour outage with {p["area_pct"]}% of the area without power, {p["no_backup_pct"]}% of '
            f'beneficiaries with no backup and a {p["runtime"]}-hour typical backup runtime in {place(state)} would leave about '
            f'{money(central.exposed)} of {money(total)} beneficiaries needing support (range {money(low.exposed)} to '
            f'{money(high.exposed)} if the affected area is half or one and a half times as large). That is roughly '
            f'{money(central.calls)} check-in calls and {central.staff_hours:,.0f} staff hours at one call every {p["interval"]} hours '
            f'and {p["minutes"]} minutes per call. Only the beneficiary count is data. Everything else is an assumption.')
    table = cases.rename(columns={'area': 'Area without power', 'exposed': 'Beneficiaries needing support',
                                  'calls': 'Check-in calls', 'staff_hours': 'Staff hours'})
    table['Area without power'] = (100 * table['Area without power']).round(0).astype(int).astype(str) + '%'
    return Result(text, table, ['emPOWER county-month table (December)', 'planner.scenario'])


def reliability(facts):
    test = facts['backtest']()
    top = {row['n']: row for row in test['volume_top_n']}
    model = test['models'][1]
    base = test['models'][0]
    text = (f'{planner.reliability_sentence(test)} Rank agreement between the two years is {test["volume_spearman"]:.3f}. '
            f'A Spark MLlib forecast of December 2023 counts has {model["wape_pct"]:.1f}% weighted error on held-out counties, '
            f'against {base["wape_pct"]:.1f}% for repeating December 2022. This is one year pair only.')
    table = pd.DataFrame([{'Top N': n, 'Overlap (%)': 100 * r['overlap'], 'Share reached by 2022 list (%)': r['picked_share'],
                           'Best possible (%)': r['best_share']} for n, r in top.items()])
    return Result(text, table, ['backtest.json (extras.py)'])


def simulated_range(facts, state='All'):
    sim = facts['sim_states']()
    row = next((r for r in sim['rows'] if r['state'] == state), None)
    if row is None:
        return refuse(f'No simulated range is available for {place(state)}.')
    text = (f'Across {sim["scenarios"]:,} simulated outages, beneficiaries needing support in {place(state)} would be about '
            f'{money(row["p50"])} in a typical outage, {money(row["p10"])} in a mild one and {money(row["p90"])} in a severe one, '
            f'out of {money(row["dependent"])} published beneficiaries. The ranges for outage length, backup and severity are assumptions.')
    return Result(text, None, ['simulation_states.json (extras.py)'])


def zip_top(facts, county='', state='All', n=5, year=2023):
    snapshot = scope_counties(facts, state, year)
    name = county.lower().strip()
    hits = snapshot[snapshot.county_label.str.lower().str.startswith(name + ',') | (snapshot.county_label.str.lower() == name)] if name else snapshot.iloc[0:0]
    if hits.empty:
        return refuse('Name a county, for example "Harris, TX", so I can look up its ZIP codes.')
    if len(hits) > 1:
        names = ', '.join(hits.county_label.head(6))
        return refuse(f'More than one county matches: {names}. Add the state, for example "{hits.county_label.iloc[0]}".')
    row = hits.iloc[0]
    ranked = planner.rank_zips(facts['zips'](year, row.county_fips))
    if ranked.empty:
        return refuse(f'No ZIP counts are published for {row.county_label}.')
    n = min(n, len(ranked))
    lead = ', '.join(f'{r.zip} ({money(r.dependent)})' for r in ranked.head(n).itertuples())
    text = (f'The {n} largest ZIP codes in {row.county_label} (December {year}) are {lead}. They hold '
            f'{planner.zip_concentration(ranked, n):.1f}% of the county\'s {money(ranked.dependent.sum())} published beneficiaries.')
    table = ranked.head(n)[['rank', 'zip', 'dependent', 'medicare', 'dependency_rate']].rename(columns={
        'rank': 'Rank', 'zip': 'ZIP', 'dependent': 'Beneficiaries', 'medicare': 'Medicare beneficiaries', 'dependency_rate': 'Rate (%)'})
    return Result(text, table, ['emPOWER ZIP-month table (December)'])


def briefing(facts, state, year=2023):
    scope = scope_counties(facts, state, year)
    ranked, _ = planner.rank_counties(scope, planner.VOLUME)
    joint = facts['integrated'](year)
    row = joint[joint.state == state]
    headline = dict(dependent=scope.dependent.sum() if scope.dependent.notna().any() else None)
    if len(row):
        headline.update(rate=row.iloc[0].dependency_rate, disability=row.iloc[0].any_disability_pct, cost_barrier=row.iloc[0].cost_barrier_pct)
    annual = facts['annual'](year)
    change = annual[annual.state == state].annual_growth_pct
    text = planner.build_briefing(state, year, headline, ranked, planner.profile_mix(scope),
                                  change.iloc[0] if len(change) else None,
                                  stamp=f'emPOWER December {year} · BRFSS {year} · {state}',
                                  reliability=planner.reliability_sentence(facts['backtest']()))
    return Result(text, None, ['Action planner briefing'])


RUN = dict(top_counties=top_counties, state_facts=state_facts, outage=outage, reliability=reliability,
           simulated_range=simulated_range, zip_top=zip_top, briefing=briefing)


def execute(facts, tool, args, default_year=2023):
    """Validate then run one tool. Always returns a Result whose `args` echoes what was actually run."""
    clean, problem = validate(tool, args, default_year)
    if problem:
        return refuse(f'{problem} {HELP}')
    result = RUN[tool](facts, **clean)
    result.args = {'tool': tool, **clean}
    if result.ok and LIMITS_NOTE not in result.sources:
        result.sources = [*result.sources, LIMITS_NOTE]
    return result


# ---- Layer 1: keyword router -------------------------------------------------------------------------------------
def find_states(question):
    """Return the set of state codes mentioned. Full names win over codes, and ambiguous codes need context."""
    lowered = ' ' + re.sub(r'[^a-z ]', ' ', question.lower()) + ' '
    found = set()
    for name in sorted(STATES, key=len, reverse=True):
        if f' {name} ' in lowered:
            found.add(STATES[name])
            lowered = lowered.replace(f' {name} ', ' ')
    for match in re.finditer(r'(?<![A-Za-z])([A-Z]{2})(?![A-Za-z])', question):
        code = match.group(1)
        if code not in CODES:
            continue
        before = question[:match.start()].lower().rstrip(' ,')
        in_context = before.endswith((' in', ' for', ' of', ' from', ' near')) or ',' in question[max(0, match.start() - 2):match.start()]
        if code in AMBIGUOUS and not in_context:
            continue
        found.add(code)
    return found


def parse(question, default_year=2023):
    """Pick a tool and arguments from keywords. Crude on purpose: it is the safe fallback, not the clever path."""
    if PERSONAL.search(question):
        return None, refuse(f'I cannot help with a specific home, person or prediction. {HELP}')
    q = question.lower()
    years = [int(y) for y in re.findall(r'\b(20\d\d)\b', q)]
    if any(y not in YEARS for y in years):
        return None, refuse('Only 2022 and 2023 are available.')
    year = years[0] if years else default_year
    q_noyear = re.sub(r'\b20\d\d\b', ' ', q)
    states = find_states(question)
    if len(states) > 1:
        return None, refuse(f'Please ask about one state at a time. I found {", ".join(sorted(states))}.')
    state = next(iter(states), 'All')
    numbers = [int(x) for x in re.findall(r'\b(\d{1,3})\b', q_noyear)]
    hours = re.search(r'(\d+)\s*(hour|hr)', q_noyear)
    days = re.search(r'(\d+)\s*day', q_noyear)
    n = next((x for x in numbers if not (hours and x == int(hours.group(1))) and not (days and x == int(days.group(1)))), 5)
    if re.search(r'brief', q):
        return ('briefing', dict(state=None if state == 'All' else state, year=year)), None
    if re.search(r'outage|blackout|power cut|lose power|without power|grid|power (?:goes|is) (?:out|down)|hours', q):
        args = dict(state=state, year=year)
        if hours:
            args['hours'] = int(hours.group(1))
        elif days:
            args['hours'] = int(days.group(1)) * 24
        elif 'week' in q:
            args['hours'] = 168
        return ('outage', args), None
    if re.search(r'reliab|backtest|stable|accura|trust|how good|2022 list', q):
        return ('reliability', {}), None
    if re.search(r'range|simulat|scenario|monte', q):
        return ('simulated_range', dict(state=state)), None
    if re.search(r'\bzip', q):
        county = re.search(r'(?:in|for|of)\s+([a-z .\'-]+?)(?:,|\s+county|\s+[a-z]{2}\b|$)', q_noyear.strip())
        name = county.group(1).strip() if county else ''
        return ('zip_top', dict(county=name, state=state, n=min(n, 25), year=year)), None
    if re.search(r'count(y|ies)|contact|first|priorit|rank|top|most|highest|largest|biggest', q):
        mode = 'rate' if re.search(r'\brate\b|per capita|dens', q) else 'volume'
        return ('top_counties', dict(state=state, n=min(max(n, 1), 25), mode=mode, year=year)), None
    if re.search(r'fact|how many|statistic|tell me about|summary', q):
        if state == 'All':
            return None, refuse(f'Which state? For example "Facts for Ohio". {HELP}')
        return ('state_facts', dict(state=state, year=year)), None
    return None, refuse(HELP)


def answer(question, facts, default_year=2023):
    """Layer 1: parse the question with keywords, then run the chosen tool."""
    call, failure = parse(question, default_year)
    if failure:
        return failure
    tool, args = call
    if tool == 'briefing' and not args.get('state'):
        return refuse('Which state should the briefing cover? For example "Briefing for Georgia".')
    return execute(facts, tool, args, default_year)
