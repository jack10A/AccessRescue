"""Check the published backtest and simulation tables are internally consistent."""
import json

import pytest

from pipeline import GOLD

pytestmark = pytest.mark.skipif(not (GOLD / 'backtest.json').exists(), reason='run python extras.py first')


def load(name):
    return json.loads((GOLD / f'{name}.json').read_text(encoding='utf-8'))


def test_backtest_metrics_are_valid_and_the_forecast_beats_repeating_2022():
    result = load('backtest')
    assert result['train'] + result['test'] == result['counties'] and result['test'] > 300
    repeat, model = result['models']
    assert model['wape_pct'] < repeat['wape_pct'] and 0 < model['r2'] <= 1
    assert -1 <= result['volume_spearman'] <= 1 and -1 <= result['rate_spearman'] <= 1
    assert all(0 <= row['overlap'] <= 1 for row in result['volume_top_n'] + result['rate_top_n'])
    # Only the volume list has a best-possible bound: the top N by 2023 count reaches at least as much as any other N counties.
    assert all(row['picked_share'] <= row['best_share'] + 1e-6 for row in result['volume_top_n'])


def test_simulation_percentiles_are_ordered_and_totals_match():
    sim = load('simulation_states')
    assert sim['scenarios'] >= 1000
    for row in sim['rows']:
        assert row['p10'] <= row['p50'] <= row['p90'] <= row['dependent'] + 1
    counties = load('simulation_counties')
    assert all(c['p10'] <= c['p50'] <= c['p90'] <= c['dependent'] and 0 <= c['top50_probability'] <= 1 for c in counties)
    national = next(r for r in sim['rows'] if r['state'] == 'All')
    assert abs(national['dependent'] - sum(c['dependent'] for c in counties)) < 1
