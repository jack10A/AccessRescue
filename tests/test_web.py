"""The web platform's data export and API: same numbers as the Spark outputs, same answers as the dashboard."""
import json
import threading
import urllib.request
from http.server import ThreadingHTTPServer

import pandas as pd
import pytest

import assistant
import planner
import server
import webdata
from pipeline import GOLD, METRICS

pytestmark = pytest.mark.skipif(not (GOLD / 'county_model.json').exists(), reason='Gold layer not built')


@pytest.fixture(scope='module')
def cube():
    return webdata.survey_cube()


def test_survey_cube_reproduces_published_state_rates(cube):
    """The browser formula (sum of yes weights / sum of valid weights) gives the Spark-published state estimates."""
    integrated = pd.DataFrame(webdata.gold_json('integrated'))
    for year in (2022, 2023):
        for row in integrated[integrated.year == year].itertuples():
            got = webdata.survey_totals(cube, year, row.state)
            for m in METRICS:
                expected = getattr(row, f'{m}_pct')
                assert got[f'{m}_pct'] == pytest.approx(expected, abs=1e-4), (year, row.state, m)


def test_survey_cube_reproduces_income_question(cube):
    for row in webdata.gold_json('q04'):
        got = webdata.survey_totals(cube, row['year'], income=row['income_group'])
        assert got['mobility_pct'] == pytest.approx(row['mobility_pct'], abs=1e-4)


def test_power_totals_match_published_state_counts():
    sm, annual = webdata.state_month(), pd.DataFrame(webdata.gold_json('state_annual'))
    for row in webdata.gold_json('q07'):
        got = webdata.power_totals(sm, annual, row['year'], 12, row['state'])
        assert got['dependent'] == row['dependent']


def test_export_round_trip(tmp_path, monkeypatch):
    monkeypatch.setattr(webdata, 'OUT', tmp_path / 'data')
    monkeypatch.setattr(webdata, 'FIXTURES', tmp_path / 'fixtures.json')
    webdata.main()
    names = {p.stem for p in (tmp_path / 'data').glob('*.json')}
    assert {'survey', 'power_state', 'county_december', 'clusters', 'quality', 'tables', 'findings', 'meta'} <= names
    survey = json.loads((tmp_path / 'data' / 'survey.json').read_text(encoding='utf-8'))
    assert len(survey['rows']) == len(webdata.survey_cube())
    fixtures = json.loads((tmp_path / 'fixtures.json').read_text(encoding='utf-8'))
    assert fixtures['survey'] and fixtures['power'] and fixtures['scenario'] and fixtures['rank']


@pytest.fixture(scope='module')
def api_url():
    api = server.Api(config=None)
    httpd = ThreadingHTTPServer(('127.0.0.1', 0), server.make_handler(api))
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    yield f'http://127.0.0.1:{httpd.server_address[1]}', api
    httpd.shutdown()


def post(url, payload):
    request = urllib.request.Request(url, json.dumps(payload).encode(), {'Content-Type': 'application/json'}, method='POST')
    with urllib.request.urlopen(request, timeout=120) as response:
        return json.loads(response.read())


def test_ask_endpoint_uses_the_deterministic_tools(api_url):
    url, api = api_url
    reply = post(url + '/api/ask', dict(question='Which 5 counties in Texas should we contact first?', year=2023))
    assert reply['ok'] and reply['args']['tool'] == 'top_counties' and reply['args']['state'] == 'TX'
    ranked, _ = planner.rank_counties(api.facts['counties'](2023).query("state == 'TX'"))
    assert reply['table']['rows'][0][1] == ranked.county_label.iloc[0]
    refused = post(url + '/api/ask', dict(question='Should I evacuate my house tonight?'))
    assert not refused['ok']


def test_zip_endpoint_and_guards(api_url):
    url, _ = api_url
    reply = post(url + '/api/zips', dict(county_fips='48201', year=2023))
    assert reply['ok'] and reply['table']['rows']
    assert not post(url + '/api/zips', dict(county_fips='../x'))['ok']
    with urllib.request.urlopen(url + '/api/health') as response:
        assert json.loads(response.read())['ok']


def test_briefing_and_examples_endpoints(api_url):
    url, api = api_url
    reply = post(url + '/api/briefing', dict(state='tx', year=2023))
    assert reply['ok'] and reply['state'] == 'TX'
    assert reply['text'] == assistant.briefing(api.facts, 'TX', 2023).text
    assert not post(url + '/api/briefing', dict(state='Texas'))['ok']
    assert post(url + '/api/examples', {})['examples'] == list(assistant.EXAMPLES)
