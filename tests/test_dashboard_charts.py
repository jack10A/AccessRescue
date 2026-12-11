"""Chart helpers that AppTest cannot reach: reading a Plotly click and building a ranking."""
import pandas as pd

from dashboard import picked, ranking, show
from visuals import scene


def test_picked_reads_the_clicked_value_on_the_right_axis():
    event = {'selection': {'points': [{'x': 12.5, 'y': 'TX', 'location': 'TX'}]}}
    assert picked(event, 'y') == 'TX'
    assert picked(event, 'location') == 'TX'


def test_picked_ignores_empty_and_missing_selections():
    assert picked(None, 'y') is None
    assert picked({}, 'y') is None
    assert picked({'selection': {'points': []}}, 'y') is None


def test_ranking_states_the_leader_and_keeps_the_top():
    df = pd.DataFrame({'state': list('ABCDE'), 'dependent': [5, 50, 20, None, 1]})
    shown, finding = ranking(df, 'state', 'dependent', None, 3)
    assert list(shown.state) == ['B', 'C', 'A']
    assert finding == 'B is highest at 50'


def test_ranking_appends_a_selected_entry_outside_the_top():
    df = pd.DataFrame({'state': list('ABCDE'), 'any_disability_pct': [5.0, 50.0, 20.0, 9.0, 1.0]})
    shown, finding = ranking(df, 'state', 'any_disability_pct', 'E', 2)
    assert list(shown.state) == ['B', 'C', 'E']
    assert finding == 'E ranks #5 of 5 at 1.0%'


def test_show_formats_rates_percentages_and_counts():
    assert show(1.234, 'dependency_rate') == '1.23%'
    assert show(12.34, 'mobility_pct') == '12.3%'
    assert show(12345, 'dependent') == '12,345'
    assert show(float('nan'), 'dependent') == '—'


def test_still_scene_has_no_animation():
    assert '@keyframes' in scene('power', 'Flood', True)
    assert '@keyframes' not in scene('power', 'Flood', False)


def test_ranking_names_a_tie_at_the_top():
    df = pd.DataFrame({'state': list('ABC'), 'top5_share_pct': [100.0, 100.0, 40.0]})
    assert ranking(df, 'state', 'top5_share_pct', None, 3)[1] == '2 places tie for highest at 100.0%'


def test_community_scene_has_six_people_a_responder_and_matching_needs():
    import community
    assert community.HTML.count('class="av"') == 6
    assert 'class="responder"' in community.HTML
    for key in community.NEEDS:
        assert f'data-k="{key}"' in community.HTML and f'{key}: {{' in community.JS
    assert '{{' not in community.HTML
