"""Check invariants on official released data and the generated results."""
import pytest
from pyspark.sql import functions as F

from conftest import hadoop_ready, raw_layout_ready, spark_data_ready
from evidence import findings, load
from pipeline import GOLD, SILVER, add_rates, spark_session, survey_stats
from questions import QUESTIONS
from sources import layout


@pytest.fixture(scope='module')
def spark():
    instance = spark_session()
    yield instance
    instance.stop()


@pytest.mark.skipif(not raw_layout_ready(), reason='Official raw layout files are missing; run `python pipeline.py` first.')
def test_year_specific_layout():
    assert len(layout(2022)) == 326 and len(layout(2023)) == 345
    assert layout(2022)['DIFFWALK'] == (200, 1)
    assert layout(2023)['DIFFWALK'] == (218, 1)


@pytest.mark.skipif(not spark_data_ready(), reason='Official silver layer or Hadoop native I/O is missing; run `python pipeline.py` first.')
def test_verified_releases_and_unique_keys(spark):
    b = spark.read.parquet(str(SILVER / 'brfss_cleaned.parquet'))
    e = spark.read.parquet(str(SILVER / 'empower_cleaned.parquet'))
    releases = {r['year']: r['count'] for r in b.groupBy('year').count().collect()}
    assert releases == {2022: 445132, 2023: 433323}
    assert b.select('year', 'state_fips', 'SEQNO').distinct().count() == b.count()
    assert e.select('level', 'state_fips', 'county_fips', 'zip', 'date').distinct().count() == e.count()
    assert not e.filter('dependency_rate < 0 OR dependency_rate > 100').limit(1).count()
    assert b.filter('interview_date IS NULL').count() == 6
    assert b.schema['interview_date'].dataType.typeName() == 'date'


@pytest.mark.skipif(not spark_data_ready(), reason='Official silver layer or Hadoop native I/O is missing; run `python pipeline.py` first.')
def test_weights_and_missing_responses(spark):
    b = spark.read.parquet(str(SILVER / 'brfss_cleaned.parquet'))
    by_year = add_rates(survey_stats(b, ['year'], ('hearing',)), ('hearing',))
    assert not b.filter('disability_count IS NOT NULL AND answered_disabilities < 6').limit(1).count()
    assert not b.filter('any_disability = 0 AND answered_disabilities < 6').limit(1).count()
    published = {2022: (38946, 7.09), 2023: (38735, 6.75)}
    actual_counts = {r.year: r['count'] for r in b.filter('hearing = 1').groupBy('year').count().collect()}
    for row in by_year.collect():
        n, pct = published[row.year]
        assert actual_counts[row.year] == n
        # CDC frequency table includes unknown/refused in its displayed denominator.
        assert row.hearing_pct == pytest.approx(pct, abs=.08)


@pytest.mark.skipif(not hadoop_ready(), reason='Hadoop winutils is missing on Windows; Spark parquet reads will fail.')
def test_join_preserves_state_year(spark):
    joint = spark.read.parquet(str(GOLD / 'integrated'))
    assert joint.count() == joint.select('year', 'state').distinct().count()
    assert not joint.filter(F.col('dependency_rate') > 100).limit(1).count()


def test_questions_and_numerical_recommendations():
    assert all(load(f'q{number:02}') for number in QUESTIONS)
    result = findings()
    assert len(result) >= 10 and sum(bool(row[2]) for row in result) >= 6
    assert all(0 <= row['top5_share_pct'] <= 100 for row in load('q11') if row['top5_share_pct'] is not None)
    q12 = load('q12')
    assert all(r['dependent'] >= r['count_threshold'] and r['dependency_rate'] >= r['rate_threshold'] for r in q12)


def test_models_have_valid_profiles():
    for scope in ('county', 'state'):
        scores = load(f'{scope}_scores')
        selected = load(f'{scope}_model')
        profiles = load(f'{scope}_profiles')
        assert {row['k'] for row in scores} == {2, 3, 4, 5}
        assert all(-1 <= row['silhouette'] <= 1 for row in scores)
        assert sum(row['size'] for row in profiles) == selected['n']
        assert len(profiles) == selected['k']


def test_county_profiles_have_business_names():
    model = load('county_model')
    profiles = load('county_profiles')
    names = [row['profile'] for row in profiles]
    assert model['k'] >= 3 and len(set(names)) == len(names)
    assert any('volume' in name.lower() for name in names)
    assert all(row['size'] >= 0.01 * model['n'] for row in profiles)
