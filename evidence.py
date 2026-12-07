"""Turn verified Spark outputs into report and dashboard text."""
import json

from sources import GOLD


def load(name):
    return json.loads((GOLD / f'{name}.json').read_text(encoding='utf-8'))


def findings():
    state = next(row for row in load('q01') if row['year'] == 2023)
    multi = next(row for row in load('q03') if row['year'] == 2023)
    incomes = {row['income_group']: row for row in load('q04') if row['year'] == 2023}
    low = incomes['Under $25k']['mobility_pct']
    high = incomes['$100k+']['mobility_pct']
    cost = next(row for row in load('q05') if row['year'] == 2023)
    power = next(row for row in load('q07') if row['year'] == 2023)
    county = load('q08')[0]
    annual = load('q10')[0]
    groups = {r['disability_status']: r for r in load('q17') if r['year'] == 2023}
    cost_yes = groups['Reported disability']['cost_barrier_pct']
    cost_no = groups['No reported disability']['cost_barrier_pct']
    trend = load('q09')
    corr = next(row for row in load('q19') if row['year'] == 2023)
    model = load('county_model')
    profiles = load('county_profiles')
    biggest = max(profiles, key=lambda row: row['avg_dependent'])
    rate = max(profiles, key=lambda row: row['avg_rate'])
    same = biggest is rate
    profile_total = sum(row['size'] * row['avg_dependent'] for row in profiles)
    return [
        ('Disability prevalence', f"{state['state']} had the highest eligible 2023 estimate at {state['any_disability_pct']:.1f}% ({state['any_disability_n']:,} usable responses).",
         'Invite disability-led groups to review alerting, shelter and evacuation plans.', 'State emergency management', 'Descriptive weighted estimate. Sampling uncertainty is not calculated.'),
        ('Multiple disabilities', f"{multi['state']} led 2023 multiple-disability prevalence at {multi['multiple_pct']:.1f}%.",
         'Exercise coordination across transportation, shelter and communication teams.', 'State emergency management', 'The indicator captures six self-reported difficulties.'),
        ('Mobility and income', f'In the 2023 survey, mobility difficulty was {low:.1f}% below $25,000 and {high:.1f}% at $100,000 or above, a {low-high:.1f}-point gap.',
         'Evaluate no-cost accessible evacuation options and how residents learn about them.', 'Transit and disability service agencies', 'Income categories are self-reported. Other characteristics may explain part of the difference.'),
        ('Affordability and disability', f"{cost['state']} had a {cost['cost_barrier_pct']:.1f}% 2023 cost-barrier estimate among adults who reported a disability.",
         'Include care navigation and accessible prescription continuity in disruption plans.', 'State health department and clinics', 'The survey measures past-year cost barriers to seeing a doctor.'),
        ('Power-dependent population', f"{power['state']} had {power['dependent']:,} covered beneficiaries in December 2023, the largest published count.",
         'Review backup power coordination with utilities and durable medical equipment providers.', 'Emergency managers and utilities', 'Claims counts use HHS lookback windows and Medicare coverage.'),
        ('County dependency rate', f"{county['county_label']} reached {county['dependency_rate']:.1f}% in December 2023, with {county['dependent']:,} covered dependent beneficiaries among {county['medicare']:,} Medicare beneficiaries.",
         'Include local care providers and county emergency managers in backup-power exercises.', 'County emergency management', 'The ranking requires at least 1,000 Medicare beneficiaries.'),
        ('Annual dependency growth', f"{annual['state']} had the largest absolute December-to-December increase, {annual['change']:+,} beneficiaries ({annual['annual_growth_pct']:+.1f}%).",
         'Validate local capacity assumptions against the newer footprint.', 'State health preparedness office', 'Changes can reflect enrollment, reporting or claims patterns.'),
        ('Cost barrier by disability status', f'In 2023, cost barriers were {cost_yes:.1f}% among adults reporting disability and {cost_no:.1f}% among adults reporting none.',
         '', '', ''),
        ('Covered monthly trend', f"The sum of reported state and territory rows was {trend[0]['dependent']:,} in {trend[0]['date'][:7]} and {trend[-1]['dependent']:,} in {trend[-1]['date'][:7]}.", '', '', ''),
        ('Association across states', f"The 2023 Pearson correlation was {corr['correlation']:.2f} across {corr['geographies']} geographies with published rates.", '', '', ''),
        ('Community profiles', f"The county model used K={model['k']} across {model['n']:,} counties (silhouette {model['silhouette']:.3f}). The {biggest['size']:,} {biggest['profile'].lower()} average {biggest['avg_dependent']:,.0f} dependents a month and hold about {100 * biggest['size'] * biggest['avg_dependent'] / profile_total:.0f}% of the total." + ('' if same else f" The {rate['size']:,} {rate['profile'].lower()} average a {rate['avg_rate']:.1f}% dependency rate."),
         'Use utility account coordination where volume is highest' + ('.' if same else ' and household outreach where the dependency rate is highest.'), 'County and utility emergency managers', 'Profiles are exploratory groupings, not predictions.'),
    ]
