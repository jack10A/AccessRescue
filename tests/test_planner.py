"""Pure tests for planner.py: ranking, coverage, what-if arithmetic, briefing and read-outs."""
import pandas as pd

import planner

COUNTIES = pd.DataFrame({
    'county_fips': ['01001', '01003', '01005', '01007', '01009'],
    'county_label': ['A, AL', 'B, AL', 'C, AL', 'D, AL', 'E, AL'],
    'state': ['AL'] * 5,
    'dependent': [100.0, 400.0, 400.0, None, 50.0],
    'medicare': [5000.0, 8000.0, 900.0, 4000.0, 1500.0],
    'dependency_rate': [2.0, 5.0, 44.4, None, 3.3],
    'profile': ['Typical counties', 'Highest-volume counties', None, None, 'High-rate, smaller-volume counties'],
})


def test_volume_ranking_keeps_small_bases_and_breaks_ties_by_fips():
    ranked, summary = planner.rank_counties(COUNTIES)
    assert list(ranked.county_fips) == ['01003', '01005', '01001', '01009']
    assert summary['suppressed'] == 1 and summary['excluded'] == 0 and summary['total'] == 950


def test_rate_ranking_drops_low_base_counties_and_reports_them():
    ranked, summary = planner.rank_counties(COUNTIES, planner.RATE)
    assert '01005' not in set(ranked.county_fips) and ranked.county_fips.iloc[0] == '01003'
    assert summary['excluded'] == 1


def test_cumulative_share_is_monotone_and_ends_at_100():
    ranked, summary = planner.rank_counties(COUNTIES)
    assert ranked.cumulative_share_pct.is_monotonic_increasing
    assert abs(ranked.cumulative_share_pct.iloc[-1] - 100) < 1e-9
    assert abs(planner.coverage(ranked, summary['total'], 2) - 100 * 800 / 950) < 1e-9


def test_unprofiled_counties_get_a_label_and_a_default_prompt():
    ranked, _ = planner.rank_counties(COUNTIES)
    row = ranked[ranked.county_fips == '01005'].iloc[0]
    assert row.profile == 'Not profiled' and row.planning_prompt == planner.DEFAULT_PROMPT
    assert 'priority restoration' in ranked.iloc[0].planning_prompt   # keyed on "volume"


def test_empty_scope_is_safe():
    ranked, summary = planner.rank_counties(COUNTIES.iloc[0:0])
    assert ranked.empty and summary['total'] == 0 and planner.coverage(ranked, 0, 5) == 0.0


def test_scenario_arithmetic_and_duration_effect():
    short = planner.scenario(1000, 4, 0.5, 0.3, 8, 12, 10).set_index('Case')
    long = planner.scenario(1000, 24, 0.5, 0.3, 8, 12, 10).set_index('Case')
    assert short.loc['Central', 'exposed'] == 150            # 1000 x 0.5 x 0.3
    assert long.loc['Central', 'exposed'] == 500             # backups run out, so everyone in the area is exposed
    assert long.loc['Central', 'calls'] == 1000              # 500 x ceil(24 / 12)
    assert long.loc['Central', 'staff_hours'] == round(1000 * 10 / 60, 1)
    assert short.loc['Low', 'exposed'] < short.loc['Central', 'exposed'] < short.loc['High', 'exposed']


def test_scenario_caps_high_case_at_the_whole_area():
    result = planner.scenario(100, 1, 0.8, 1.0, 8, 12, 10).set_index('Case')
    assert result.loc['High', 'area'] == 1.0 and result.loc['High', 'exposed'] == 100
    assert result.loc['Low', 'exposed'] == 40


def test_briefing_has_banner_numbers_limits_and_marks_missing_values():
    ranked, _ = planner.rank_counties(COUNTIES)
    text = planner.build_briefing('AL', 2023, dict(dependent=950, rate=5.1, disability=None, cost_barrier=12.3),
                                  ranked, planner.profile_mix(COUNTIES), change_pct=2.5)
    assert 'Data as of December 2023' in text and 'B, AL' in text and 'not published' in text
    assert 'Change since December 2022: +2.5%' in text and planner.LIMITS in text
    assert 'Planning prompts' in text and 'not findings' in text
    assert 'Change since' not in planner.build_briefing('AL', 2022, {}, ranked, planner.profile_mix(COUNTIES))


def test_readouts_are_factual_and_never_causal():
    ages = pd.DataFrame({'age_group': ['18-44', '65+'], 'any_disability_pct': [20.0, 45.0]})
    incomes = pd.DataFrame({'income_group': ['Under $25k', '$100k+'], 'cost_barrier_pct': [20.0, 5.0]})
    locations = pd.DataFrame({'state': ['A', 'B', 'C', 'D'], 'dependent': [100, 50, 30, 20]})
    profiles = pd.DataFrame({'profile': ['Typical', 'Volume'], 'size': [90, 10], 'avg_dependent': [100.0, 1000.0]})
    q18 = pd.DataFrame({'state': ['AL', 'MS'], 'dependency_rate': [5.5, 6.1]})
    texts = [planner.readout_disability(ages), planner.readout_healthcare(incomes),
             planner.readout_electricity(locations, 'December 2023'), planner.readout_clusters(profiles),
             planner.readout_overview(q18, 2023)]
    assert all(texts)
    assert '65+' in texts[0] and '4.0 times' in texts[1] and '90%' in texts[2] and 'MS' in texts[4]
    for text in texts:
        assert not any(word in text.lower() for word in (' will ', ' cause', 'because', 'ensure', 'guarantee'))


def test_readouts_return_nothing_without_data():
    assert planner.readout_disability(pd.DataFrame(columns=['age_group', 'any_disability_pct'])) == ''
    assert planner.readout_overview(pd.DataFrame(columns=['state', 'dependency_rate']), 2023) == ''


def test_zip_ranking_and_concentration():
    zips = pd.DataFrame({'zip': ['10003', '10001', '10002', '10004'], 'dependent': [30, 50, 50, None],
                         'medicare': [500, 900, 800, 50], 'dependency_rate': [6.0, 5.5, 6.2, None]})
    ranked = planner.rank_zips(zips)
    assert list(ranked.zip) == ['10001', '10002', '10003']          # equal counts break on ZIP code
    assert abs(ranked.cumulative_share_pct.iloc[-1] - 100) < 1e-9
    assert abs(planner.zip_concentration(ranked, 2) - 100 * 100 / 130) < 1e-9
    assert planner.zip_concentration(ranked, 50) == 100.0 and planner.zip_concentration(planner.rank_zips(zips.iloc[0:0])) == 0.0


def test_reliability_sentence_is_hedged_and_safe_without_data():
    text = planner.reliability_sentence({'volume_top_n': [{'n': 25, 'overlap': 0.96}]})
    assert '96%' in text and 'one year pair' in text and 'not that every county is certain' in text
    assert planner.reliability_sentence({}) == '' and planner.reliability_sentence(None) == ''
