"""Twenty preparedness questions using small aggregates of the two sources."""
from pyspark.sql import Window, functions as F

from pipeline import DISABILITY, GOLD, METRICS, add_rates, read, save, survey_stats, table

MIN_SURVEY_N = 100
MIN_COUNTY_BENES = 1000

# Title, interpretation guide, planning action and chart columns.
QUESTIONS = {
    1: ('Which states and territories report the most disability?', 'Compare estimates among respondents with known status in the same release.', 'Review accessibility plans with local disability organizations.', 'state', 'any_disability_pct'),
    2: ('Which difficulties are most common by age?', 'Each difficulty has its own valid-response denominator.', 'Adapt outreach and exercise design for different age groups.', 'segment', 'prevalence_pct'),
    3: ('Where is multiple disability most prevalent?', 'Two known positive items establish multiple disability even with other missing items.', 'Test whether emergency services can coordinate more than one accommodation.', 'state', 'multiple_pct'),
    4: ('How does mobility difficulty vary with household income?', 'Income is self-reported and unknown income is excluded.', 'Review affordability of accessible evacuation options.', 'income_group', 'mobility_pct'),
    5: ('Where do disabled respondents report the highest cost barriers?', 'This uses respondents who report at least one difficulty and answer the cost question.', 'Discuss continuity of care with health departments and clinics.', 'state', 'cost_barrier_pct'),
    6: ('How do disability indicators vary by reported sex?', 'This descriptive comparison does not adjust for age or other characteristics.', 'Check whether outreach reaches all groups represented in the survey.', 'segment', 'prevalence_pct'),
    7: ('Which states and territories have the largest covered power-dependent populations?', 'Counts refer to the December snapshot and HHS claims definition.', 'Scope discussions with utilities and medical equipment providers.', 'state', 'dependent'),
    8: ('Which counties have the highest published dependency rate?', 'Minimum denominator 1,000. The rate applies to Medicare beneficiaries.', 'Use these counties as a starting point for backup-power exercises.', 'county_label', 'dependency_rate'),
    9: ('How did monthly electricity dependency change?', 'Each point is one covered snapshot. The line does not count unique people over time.', 'Check whether contingency plans reflect changes in scale.', 'date', 'dependent'),
    10: ('Which states had the biggest December-to-December increase?', 'Compare the same calendar month in consecutive years.', 'Review preparedness capacity in states with large observed increases.', 'state', 'change'),
    11: ('How concentrated are published dependent counts in the top counties?', 'The numerator is the five largest published county counts. The denominator is the sum of all published county counts in the same state and month.', 'Decide where to begin county-level coordination.', 'state', 'top5_share_pct'),
    12: ('Which counties have both high dependency counts and rates?', 'High means at or above both December 2023 upper quartiles among counties with at least 1,000 beneficiaries.', 'Review geographic coverage before allocating backup power.', 'county_label', 'dependent'),
    13: ('Which five states lead each disability indicator?', 'Ranks partition by release and indicator and require at least 100 usable responses.', 'Tailor state-level outreach using the observed type of difficulty.', 'state', 'prevalence_pct'),
    14: ('Which counties saw the largest month-to-month increases?', 'Lag is used only for consecutive months with published counts.', 'Check whether the jump reflects a reporting or coverage change before acting.', 'county_label', 'change'),
    15: ('How did disability prevalence change between releases?', 'Use geographies in both releases. The difference is in percentage points.', 'Review whether the pattern warrants updated accessibility outreach.', 'state', 'change_pp'),
    16: ('Which states have both high mobility and high cost barriers?', 'High means at least the within-year median on both indicators.', 'Plan accessible transport with healthcare access partners.', 'state', 'mobility_pct'),
    17: ('Do cost barriers differ by reported disability status?', 'Estimate within each known disability-status group.', 'Review financial navigation and medical continuity services.', 'disability_status', 'cost_barrier_pct'),
    18: ('Which states have both high disability and high power-dependency rates?', 'Compare both indicators to the matched state-year medians. Denominators differ.', 'Coordinate accessibility and backup-power planning across agencies.', 'state', 'dependency_rate'),
    19: ('How closely are the two state-level indicators associated?', 'Pearson correlations describe geographic patterns by release. They do not establish causation.', 'Assess whether both source signals should be tracked independently.', 'year', 'correlation'),
    20: ('What county preparedness profiles appear in K-Means?', 'Profiles describe complete surveyed monthly HHS series at the county level.', 'Use profiles to start conversations about local plans.', 'profile', 'size'),
}


def long_rates(df, metrics, keys):
    return df.select(*keys, F.explode(F.array(*[
        F.struct(F.lit(name).alias('indicator'), F.col(f'{name}_pct').alias('prevalence_pct'),
                 F.col(f'{name}_n').alias('valid_responses')) for name in metrics
    ])).alias('metric')).select(*keys, 'metric.*').filter(F.col('valid_responses') >= MIN_SURVEY_N)


def snapshots(e):
    base = e.filter("level = 'state' OR level = 'county'")
    w = Window.partitionBy('level', 'state_fips', 'county_fips').orderBy('date')
    months = (base.withColumn('previous', F.lag('dependent').over(w))
              .withColumn('previous_date', F.lag('date').over(w)))
    return months.withColumns({
        'change': F.when(F.add_months('previous_date', 1) == F.col('date'),
                         F.col('dependent') - F.col('previous')),
        'growth_pct': F.when(F.add_months('previous_date', 1) == F.col('date'),
                             100 * F.try_divide(F.col('dependent') - F.col('previous'), 'previous')),
        'county_label': F.concat_ws(', ', 'county', 'state'),
    })


def county_concentration(dec_counties):
    ranking = Window.partitionBy('state').orderBy(F.desc('dependent'), 'county_fips')
    ranked = dec_counties.filter(F.col('dependent').isNotNull()).withColumn('position', F.row_number().over(ranking))
    ranked = ranked.withColumn('cumulative', F.sum('dependent').over(
        ranking.rowsBetween(Window.unboundedPreceding, Window.currentRow)))
    return (ranked.groupBy('state').agg(
        F.max(F.when(F.col('position') <= 5, F.col('cumulative'))).alias('top5'),
        F.sum('dependent').alias('dependent'),
        F.count('*').alias('counties_reporting'),
    ).withColumn('top5_share_pct', 100 * F.try_divide('top5', 'dependent')))


def build_questions(b, e):
    # Additive weighted numerators and denominators allow correct dashboard rollups.
    save(survey_stats(b, ['year', 'state', 'age_group', 'income_group']), GOLD / 'survey_cube')
    state = add_rates(survey_stats(b, ['year', 'state'])).cache()
    s = snapshots(e)
    state_month = s.filter("level = 'state'").drop('medicare_raw', 'dependent_raw')
    county = s.filter("level = 'county'")
    table(state_month, 'state_month')
    save(county, GOLD / 'county_month')
    save(e.filter("level = 'zip'"), GOLD / 'zip_month')
    county = read(b.sparkSession, GOLD, 'county_month').cache()
    december = state_month.filter('month = 12')
    annual_win = Window.partitionBy('state').orderBy('year')
    annual = (december.withColumn('previous_december', F.lag('dependent').over(annual_win))
              .withColumns({'change': F.col('dependent') - F.col('previous_december'),
                            'annual_growth_pct': 100 * F.try_divide(
                                F.col('dependent') - F.col('previous_december'), 'previous_december')}))
    table(annual, 'state_annual')
    joined = (state.join(annual.select('state', 'year', 'medicare', 'dependent',
                                       'dependency_rate', 'annual_growth_pct'), ['state', 'year'], 'inner')
              .filter(F.col('any_disability_n') >= MIN_SURVEY_N)).cache()
    assert joined.count() == joined.select('state', 'year').distinct().count()
    table(joined, 'integrated')
    save(state, GOLD / 'state_survey')
    latest = 2023
    dec_counties = county.filter((F.col('year') == latest) & (F.col('month') == 12))
    eligible = dec_counties.filter((F.col('medicare') >= MIN_COUNTY_BENES) & F.col('dependency_rate').isNotNull())
    limits = eligible.approxQuantile(['dependent', 'dependency_rate'], [.75], .001)
    top_five = county_concentration(dec_counties)
    by_age = add_rates(survey_stats(b.filter('age_group IS NOT NULL'), ['year', 'age_group']))
    by_sex = add_rates(survey_stats(b.filter('sex IS NOT NULL'), ['year', 'sex']))
    by_income = add_rates(survey_stats(b.filter('income_group IS NOT NULL'), ['year', 'income_group']))
    cost_disabled = add_rates(survey_stats(b.filter('any_disability = 1'), ['year', 'state'], ('cost_barrier',)),
                              ('cost_barrier',))
    cost_status = add_rates(survey_stats(
        b.filter('any_disability IS NOT NULL').withColumn('disability_status',
            F.when(F.col('any_disability') == 1, 'Reported disability').otherwise('No reported disability')),
        ['year', 'disability_status'], ('cost_barrier',)), ('cost_barrier',))
    matched_states = state.groupBy('state').count().filter('count = 2').select('state')
    change = (state.join(matched_states, 'state')
              .withColumn('previous_pct', F.lag('any_disability_pct').over(annual_win))
              .withColumn('change_pp', F.col('any_disability_pct') - F.col('previous_pct')).filter('year = 2023'))
    medians = state.groupBy('year').agg(F.median('mobility_pct').alias('mobility_median'),
                                       F.median('cost_barrier_pct').alias('cost_median'))
    joint_medians = joined.groupBy('year').agg(F.median('any_disability_pct').alias('disability_median'),
                                              F.median('dependency_rate').alias('dependency_median'))
    indicators = tuple(DISABILITY.values())
    indicator_rank = Window.partitionBy('year', 'indicator').orderBy(F.desc('prevalence_pct'), 'state')

    # Use the course OLAP lab's SQL grouping pattern with Spark's SQL engine.
    state_month.createOrReplaceTempView('state_snapshots')
    trend = b.sparkSession.sql("""
        SELECT date, SUM(dependent) AS dependent, SUM(medicare) AS medicare,
               COUNT(dependent) AS states_reporting, COUNT(*) AS geographies
        FROM state_snapshots
        GROUP BY date
        ORDER BY date
    """)
    q = {
        1: state.filter('any_disability_n >= 100').orderBy('year', F.desc('any_disability_pct')),
        2: long_rates(by_age.withColumnRenamed('age_group', 'segment'), indicators, ['year', 'segment'])
        .orderBy('year', 'segment', F.desc('prevalence_pct')),
        3: state.filter('multiple_n >= 100').orderBy('year', F.desc('multiple_pct')),
        4: by_income.orderBy('year', 'income_group'),
        5: cost_disabled.filter('cost_barrier_n >= 100').orderBy('year', F.desc('cost_barrier_pct')),
        6: long_rates(by_sex.withColumnRenamed('sex', 'segment'), METRICS, ['year', 'segment'])
        .orderBy('year', 'segment', 'indicator'),
        7: annual.orderBy('year', F.desc('dependent')),
        8: eligible.orderBy(F.desc('dependency_rate'), 'county_fips').limit(30),
        9: trend,
        10: annual.filter('change IS NOT NULL').orderBy(F.desc('change')),
        11: top_five.orderBy(F.desc('top5_share_pct')),
        12: eligible.filter((F.col('dependent') >= limits[0][0]) & (F.col('dependency_rate') >= limits[1][0]))
        .withColumns({'count_threshold': F.lit(limits[0][0]), 'rate_threshold': F.lit(limits[1][0])})
        .orderBy(F.desc('dependent'), 'county_fips'),
        13: long_rates(state, indicators, ['year', 'state'])
        .withColumn('rank', F.row_number().over(indicator_rank)).filter('rank <= 5').orderBy('year', 'indicator', 'rank'),
        14: county.filter('change > 0').orderBy(F.desc('change'), 'date', 'county_fips').limit(30),
        15: change.orderBy(F.desc('change_pp')),
        16: state.join(medians, 'year').filter('mobility_pct >= mobility_median AND cost_barrier_pct >= cost_median')
        .orderBy('year', F.desc('mobility_pct')),
        17: cost_status.orderBy('year', 'disability_status'),
        18: joined.join(joint_medians, 'year')
        .filter('any_disability_pct >= disability_median AND dependency_rate >= dependency_median')
        .orderBy('year', F.desc('dependency_rate')),
        19: joined.groupBy('year').agg(F.corr('any_disability_pct', 'dependency_rate').alias('correlation'),
                                      F.count('dependency_rate').alias('geographies')).orderBy('year'),
    }
    for number, df in q.items():
        # Preserve Spark's ordering in the portable JSON for results and publication figures.
        table(df, f'q{number:02}', parquet=False)
    table(by_income, 'income_survey')
    table(cost_status, 'cost_status')
    return joined, county
