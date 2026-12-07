"""The deterministic tools and the keyword router. Answers must equal what planner.py itself produces."""
import pandas as pd
import pytest

import assistant
import planner


def counties(year):
    rows = []
    for state, base in (('TX', 100), ('OH', 60), ('GA', 40), ('WV', 20), ('VA', 30)):
        for i in range(8):
            rows.append(dict(county_fips=f'{assistant.CODES and 10 + len(rows):05d}', county_label=f'{state}{i} , {state}'.replace(' ,', ','),
                             state=state, dependent=float(base * (i + 1)), medicare=float(1500 + 700 * i),
                             dependency_rate=2.0 + i * 0.7, profile='Typical counties' if i < 6 else 'Highest-volume counties'))
    rows.append(dict(county_fips='99001', county_label='Harris, TX', state='TX', dependent=900.0, medicare=9000.0,
                     dependency_rate=10.0, profile='Highest-volume counties'))
    rows.append(dict(county_fips='99002', county_label='Harris, GA', state='GA', dependent=50.0, medicare=1500.0,
                     dependency_rate=3.3, profile='Typical counties'))
    return pd.DataFrame(rows)


FACTS = dict(
    counties=counties,
    zips=lambda year, fips: pd.DataFrame({'zip': ['77001', '77002', '77003'], 'dependent': [30, 50, 20],
                                          'medicare': [500, 900, 300], 'dependency_rate': [6.0, 5.5, 6.6]}),
    integrated=lambda year: pd.DataFrame({'state': ['TX', 'OH'], 'year': [year] * 2, 'dependency_rate': [4.5, 5.0],
                                          'dependent': [1, 1], 'any_disability_pct': [30.0, 33.0], 'cost_barrier_pct': [18.0, 12.0]}),
    annual=lambda year: pd.DataFrame({'state': ['TX', 'OH'], 'annual_growth_pct': [4.6, float('nan')]}),
    backtest=lambda: dict(counties=100, train=70, test=30, volume_spearman=0.99,
                          volume_top_n=[dict(n=25, overlap=0.96, picked_share=14.0, best_share=14.1)],
                          models=[dict(model='Repeat', wape_pct=4.0), dict(model='MLlib', wape_pct=2.7)]),
    sim_states=lambda: dict(scenarios=1000, ranges={}, rows=[dict(state='TX', p10=10, p50=50, p90=90, dependent=200)]),
)


def route(question):
    return assistant.parse(question)


def test_top_counties_matches_the_planner_for_the_same_state():
    result = assistant.answer('Which 3 counties in Texas should we contact first?', FACTS)
    ranked, summary = planner.rank_counties(counties(2023).query("state == 'TX'"))
    assert result.ok and list(result.table.County) == list(ranked.head(3).county_label)
    assert f'{planner.coverage(ranked, summary["total"], 3):.1f}%' in result.text
    assert result.args == dict(tool='top_counties', state='TX', n=3, mode='volume', year=2023)


def test_rate_mode_skips_small_bases_and_uses_planner_order():
    result = assistant.answer('Which counties in OH have the highest rate?', FACTS)
    ranked, _ = planner.rank_counties(counties(2023).query("state == 'OH'"), planner.RATE)
    assert list(result.table.County) == list(ranked.head(5).county_label) and 'skipped' in result.text


def test_outage_equals_planner_scenario_and_states_assumptions():
    result = assistant.answer('How many beneficiaries would need support in a 48 hour outage in Ohio?', FACTS)
    total = counties(2023).query("state == 'OH'").dependent.sum()
    cases = planner.scenario(total, 48, .5, .3, 8, 12, 10).set_index('Case')
    assert f'{cases.loc["Central", "exposed"]:,.0f}' in result.text and 'Hypothetical' in result.text and 'assumption' in result.text
    assert result.args['hours'] == 48 and result.args['state'] == 'OH'


def test_days_and_hours_do_not_leak_into_the_county_count():
    call, _ = route('top counties in a 2 day outage in Texas')
    assert call[0] == 'outage' and call[1]['hours'] == 48
    call, _ = route('top 7 counties in Texas')
    assert call == ('top_counties', dict(state='TX', n=7, mode='volume', year=2023))


def test_zip_lookup_handles_ambiguous_and_exact_counties():
    exact = assistant.answer('Show the largest ZIP codes in Harris, TX', FACTS)
    assert exact.ok and exact.table.ZIP.tolist()[0] == '77002'
    vague = assistant.answer('largest zip codes in Harris', FACTS)
    assert not vague.ok and 'More than one county' in vague.text


def test_reliability_simulation_facts_and_briefing():
    assert '96%' in assistant.answer('How reliable is the ranking?', FACTS).text
    assert '50' in assistant.answer('What is the simulated range for TX?', FACTS).text
    facts = assistant.answer('Facts about Texas', FACTS)
    assert facts.ok and '+4.6%' in facts.text and '30.0%' in facts.text
    brief = assistant.answer('Give me a briefing for Texas', FACTS)
    assert brief.ok and brief.text.startswith('# TX preparedness briefing') and planner.BANNER.format(year=2023) in brief.text
    assert not assistant.answer('Give me a briefing', FACTS).ok


@pytest.mark.parametrize('text,expected', [
    ('best counties in West Virginia', {'WV'}), ('counties in Virginia', {'VA'}), ('counties in New York', {'NY'}),
    ('top counties in OH', {'OH'}), ('what is the top rate in or around me', set()), ('help me in the OK corral', set()),
    ('compare TX and CA', {'TX', 'CA'}), ('Harris, TX', {'TX'}), ('counties in IN', {'IN'}),
])
def test_state_detection_avoids_common_words(text, expected):
    assert assistant.find_states(text) == expected


def test_multiple_states_wrong_years_and_personal_questions_are_refused():
    assert 'one state at a time' in assistant.answer('compare TX and CA counties', FACTS).text
    assert 'Only 2022 and 2023' in assistant.answer('top counties in Texas in 2030', FACTS).text
    for text in ('Will my house lose power tonight?', 'Should I evacuate my mother in Ohio?', 'Predict the next blackout'):
        result = assistant.answer(text, FACTS)
        assert not result.ok and 'cannot help' in result.text


def test_gibberish_gets_help_not_a_guess():
    result = assistant.answer('blue banana purple', FACTS)
    assert not result.ok and 'Try one of the examples' in result.text


def test_validation_rejects_bad_arguments_from_any_caller():
    bad = [('outage', dict(state='TX', hours=100000)), ('outage', dict(interval=0)), ('top_counties', dict(n=500)),
           ('top_counties', dict(state='Narnia')), ('top_counties', dict(mode='worst')), ('top_counties', dict(year=2030)),
           ('delete_everything', {}), ('reliability', dict(extra=1)), ('briefing', dict(state='All')), ('briefing', {})]
    for tool, args in bad:
        result = assistant.execute(FACTS, tool, args)
        assert not result.ok, (tool, args)
    ok = assistant.execute(FACTS, 'top_counties', dict(state='texas', n='3'))
    assert ok.ok and ok.args['state'] == 'TX' and ok.args['n'] == 3


def test_every_good_answer_names_its_sources_and_the_floor_note():
    result = assistant.answer('Which counties in Texas should we contact first?', FACTS)
    assert assistant.LIMITS_NOTE in result.sources and len(result.sources) >= 2


def test_off_topic_text_with_the_word_about_is_not_treated_as_a_facts_question():
    result = assistant.answer('write me a poem about cats', FACTS)
    assert not result.ok and 'Try one of the examples' in result.text
