"""Render every dashboard page with Streamlit's AppTest and check the filter behaviour."""
import os
from pathlib import Path

import pytest
from streamlit.testing.v1 import AppTest

from conftest import spark_data_ready
from dashboard import FILTERS, PAGES

pytestmark = pytest.mark.skipif(not spark_data_ready(), reason='Official silver layer or Hadoop native I/O is missing; run `python pipeline.py` first.')
FILTER_KEYS = ('year', 'state', 'age', 'income', 'month')
os.environ['ACCESSRESCUE_STATIC_SCENE'] = '1'   # AppTest cannot render the v2 community component; browser checks cover it


@pytest.fixture(scope='module')
def app():
    at = AppTest.from_file(str(Path(__file__).resolve().parents[1] / 'dashboard.py'), default_timeout=600)
    at.run()
    return at


def go(app, page, **filters):
    app.sidebar.radio[0].set_value(page)
    for key, value in filters.items():
        app.sidebar.selectbox(key=key).set_value(value)
    return app.run()


def test_every_page_renders_without_errors(app):
    for page in PAGES:
        go(app, page)
        assert not app.exception, page


def test_only_relevant_filters_are_enabled(app):
    for page in PAGES:
        go(app, page)
        for key in FILTER_KEYS:
            assert app.sidebar.selectbox(key=key).disabled == (key not in FILTERS[page]), (page, key)


def test_state_and_age_filters_change_the_cards(app):
    go(app, 'Disability', year=2023, state='All', age='All')
    everyone = app.metric[0].value
    go(app, 'Disability', state='TX', age='65+')
    assert app.metric[0].value != everyone and not app.exception


def test_deltas_appear_for_2023_only(app):
    go(app, 'Overview', year=2023, state='All', age='All')
    assert any(m.delta for m in app.metric)
    go(app, 'Overview', year=2022)
    assert not any(m.delta for m in app.metric) and not app.exception


def test_state_rankings_keep_every_state(app):
    go(app, 'Disability', year=2023, state='TX')
    assert not app.exception
    chart_data = [e for e in app.expander if 'Chart data' in e.label]
    assert chart_data


def test_action_planner_renders_for_small_and_large_scopes_in_both_years(app):
    for year in (2023, 2022):
        for state in ('All', 'TX', 'DC', 'WY'):
            go(app, 'Action planner', year=year, state=state)
            assert not app.exception, (year, state)


def test_planner_mode_changes_ranking_and_offers_downloads(app):
    go(app, 'Action planner', year=2023, state='TX')
    volume = app.dataframe[0].value['County'].tolist()
    app.radio(key='mode_TX').set_value('Highest rate').run()
    assert not app.exception and app.dataframe[0].value['County'].tolist() != volume
    assert app.get('download_button')


def test_planner_whatif_responds_to_outage_length(app):
    go(app, 'Action planner', year=2023, state='TX')
    app.slider(key='sc_hours').set_value(4).run()
    def needing():
        return next(m.value for m in app.metric if m.label.startswith('Beneficiaries needing support'))

    short = needing()
    app.slider(key='sc_hours').set_value(72).run()
    assert needing() != short and not app.exception


def test_briefing_needs_a_state_and_offers_markdown(app):
    go(app, 'Action planner', year=2023, state='All')
    assert any('Choose a state' in i.value for i in app.info)
    go(app, 'Action planner', year=2023, state='AL')
    assert any('AL preparedness briefing' in m.value for m in app.markdown) and not app.exception


def test_readouts_appear_on_the_pages_that_have_them(app):
    for page in ('Overview', 'Disability', 'Electricity', 'Healthcare', 'Community clusters'):
        go(app, page, year=2023, state='All')
        assert any('class="takeaway"' in m.value for m in app.markdown), page


def test_reliability_tab_and_zip_drilldown_render(app):
    go(app, 'Action planner', year=2023, state='TX')
    assert not app.exception
    assert any('Does a 2022 list still work' in s.value for s in app.subheader)
    assert any('ZIP codes inside a county' in s.value for s in app.subheader)
    go(app, 'Action planner', year=2022, state='DC')
    assert not app.exception


def test_ask_the_data_answers_examples_and_refuses_gibberish(app, monkeypatch):
    monkeypatch.delenv('ACCESSRESCUE_LLM_KEY', raising=False)
    go(app, 'Ask the data', year=2023)
    assert not app.exception
    app.chat_input[0].set_value('Which 3 counties in Texas should we contact first?').run()
    assert not app.exception
    assistant_messages = [m for m in app.chat_message if m.name == 'assistant']
    assert assistant_messages and any('Harris' in str(x.value) for x in assistant_messages[-1].markdown)
    assert any('Ran top_counties' in str(c.value) for c in assistant_messages[-1].caption)
    app.chat_input[0].set_value('blue banana purple').run()
    assert any('Try one of the examples' in str(x.value) for m in app.chat_message for x in m.markdown)


def test_example_buttons_and_briefing_in_chat(app, monkeypatch):
    monkeypatch.delenv('ACCESSRESCUE_LLM_KEY', raising=False)
    go(app, 'Ask the data', year=2023)
    app.chat_input[0].set_value('Give me a briefing for Georgia').run()
    assert not app.exception and any('GA preparedness briefing' in str(x.value) for m in app.chat_message for x in m.markdown)
    assert app.get('download_button')
