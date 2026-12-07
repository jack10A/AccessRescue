"""Backtest and simulation tables for the action planner, built with Spark from the existing Gold layer.

Run `python extras.py` after `python pipeline.py` (the packaged Gold data already contains the outputs).
  backtest.json            Does a county list built from 2022 data match what happened in 2023?
  simulation_counties      Distribution of beneficiaries needing support per county across simulated outages.
  simulation_states.json   The same distribution summed per state and for the whole country.
"""
import json

from pyspark.ml.evaluation import RegressionEvaluator
from pyspark.ml.feature import VectorAssembler
from pyspark.ml.regression import LinearRegression
from pyspark.ml.stat import Correlation
from pyspark.sql import Window, functions as F

from pipeline import GOLD, read, rows_json, spark_session, table

TOP_N = (10, 25, 50, 100, 250)
MIN_BENES = 1000           # same rate-ranking rule as the dashboard
SCENARIOS = 1000
# Simulated outage ranges. Every one is an assumption, written into simulation_states.json.
RANGES = dict(outage_hours=(6, 120), backup_runtime_hours=(2, 24), no_backup_share=(0.1, 0.6), severity=(0.1, 0.9))


def uniform(*parts):
    """Deterministic pseudo-random number in [0, 1) from hashed keys, so results do not depend on partitioning."""
    return F.pmod(F.xxhash64(*parts), F.lit(1_000_000)) / 1_000_000.0


def between(low, high, *parts):
    return F.lit(low) + (high - low) * uniform(*parts)


def backtest_frame(spark):
    """One row per county: what was known in 2022 and what 2023 showed."""
    cm = read(spark, GOLD, 'county_month')
    keep = ['county_fips', 'county_label', 'state', 'year', 'month', 'dependent', 'medicare', 'dependency_rate']
    cm = cm.select(*keep).filter(F.col('dependent').isNotNull())
    y22 = (cm.filter('year = 2022').groupBy('county_fips', 'county_label', 'state')
           .agg(F.count('*').alias('months'), F.mean('dependent').alias('mean22'),
                F.max(F.when(F.col('month') == 1, F.col('dependent'))).alias('jan22'),
                F.max(F.when(F.col('month') == 12, F.col('dependent'))).alias('dec22'),
                F.max(F.when(F.col('month') == 12, F.col('medicare'))).alias('medicare22'),
                F.max(F.when(F.col('month') == 12, F.col('dependency_rate'))).alias('rate22')))
    y23 = (cm.filter('year = 2023 AND month = 12')
           .select('county_fips', F.col('dependent').alias('dec23'), F.col('medicare').alias('medicare23'),
                   F.col('dependency_rate').alias('rate23')))
    return (y22.filter('months = 12 AND dec22 IS NOT NULL AND jan22 IS NOT NULL')
            .join(y23, 'county_fips').filter('dec23 IS NOT NULL'))


def rank_overlap(frame, ordering_old, ordering_new, tie='county_fips'):
    """Spearman correlation of two orderings, and top-N overlap between them."""
    old_w = Window.orderBy(F.desc(ordering_old), tie)
    new_w = Window.orderBy(F.desc(ordering_new), tie)
    ranked = frame.withColumn('rank_old', F.row_number().over(old_w)).withColumn('rank_new', F.row_number().over(new_w))
    ranked = ranked.cache()
    vec = VectorAssembler(inputCols=['rank_old', 'rank_new'], outputCol='r').transform(ranked).select('r')
    spearman = float(Correlation.corr(vec, 'r', 'pearson').head()[0].toArray()[0][1])   # Pearson of ranks
    total_new = ranked.agg(F.sum('dec23')).first()[0]
    rows = []
    for n in TOP_N:
        if n > ranked.count():
            continue
        picked = ranked.filter(F.col('rank_old') <= n)
        best = ranked.filter(F.col('rank_new') <= n)
        overlap = picked.filter(F.col('rank_new') <= n).count() / n
        rows.append(dict(n=n, overlap=overlap,
                         picked_share=100 * picked.agg(F.sum('dec23')).first()[0] / total_new,
                         best_share=100 * best.agg(F.sum('dec23')).first()[0] / total_new))
    return spearman, rows


def backtest(spark):
    base = backtest_frame(spark).cache()
    count = base.count()
    split = F.pmod(F.xxhash64('county_fips'), F.lit(10)) < 7          # about 70% train, 30% test, fixed by county code
    train, test = base.filter(split), base.filter(~split)
    features = ['dec22', 'mean22', 'jan22', 'medicare22']
    assembler = VectorAssembler(inputCols=features, outputCol='features')
    model = LinearRegression(featuresCol='features', labelCol='dec23', regParam=0.0).fit(assembler.transform(train))
    scored = (model.transform(assembler.transform(test))
              .withColumn('repeat', F.col('dec22').cast('double')).withColumn('dec23', F.col('dec23').cast('double')).cache())
    actual = scored.agg(F.sum('dec23')).first()[0]
    models = []
    for name, column in [('Repeat December 2022', 'repeat'), ('MLlib linear regression', 'prediction')]:
        errors = scored.withColumn('err', F.abs(F.col(column) - F.col('dec23')))
        evaluator = RegressionEvaluator(labelCol='dec23', predictionCol=column)
        models.append(dict(model=name, rmse=evaluator.setMetricName('rmse').evaluate(scored),
                           mae=evaluator.setMetricName('mae').evaluate(scored),
                           r2=evaluator.setMetricName('r2').evaluate(scored),
                           wape_pct=100 * errors.agg(F.sum('err')).first()[0] / actual))
    volume = rank_overlap(base, 'dec22', 'dec23')
    eligible = base.filter(f'medicare22 >= {MIN_BENES} AND medicare23 >= {MIN_BENES} AND rate22 IS NOT NULL AND rate23 IS NOT NULL')
    rate = rank_overlap(eligible, 'rate22', 'rate23')
    result = dict(counties=count, train=train.count(), test=test.count(), features=features,
                  models=models, volume_spearman=volume[0], volume_top_n=volume[1],
                  rate_spearman=rate[0], rate_top_n=rate[1], rate_counties=eligible.count(),
                  note='Rankings use December 2022 values to predict the December 2023 ranking. '
                       'Share columns show what share of December 2023 beneficiaries the 2022 list actually reaches, '
                       'next to the best possible list for the same N.')
    rows_json(result, 'backtest')
    return result


def simulation(spark):
    """Monte Carlo outages. Each scenario draws outage length, backup runtime, no-backup share and an overall severity.
    Each county then loses power for a share of its area that scatters around the severity."""
    counties = (read(spark, GOLD, 'county_month').filter('year = 2023 AND month = 12 AND dependent IS NOT NULL')
                .select('county_fips', 'county_label', 'state', F.col('dependent').cast('double').alias('dependent')))
    scenarios = spark.range(SCENARIOS).withColumnRenamed('id', 'scenario')
    scenarios = (scenarios
                 .withColumn('hours', between(*RANGES['outage_hours'], F.lit(1), F.col('scenario')))
                 .withColumn('runtime', between(*RANGES['backup_runtime_hours'], F.lit(2), F.col('scenario')))
                 .withColumn('no_backup', between(*RANGES['no_backup_share'], F.lit(3), F.col('scenario')))
                 .withColumn('severity', between(*RANGES['severity'], F.lit(4), F.col('scenario'))))
    grid = counties.crossJoin(scenarios)
    area = F.least(F.lit(1.0), F.col('severity') * (F.lit(0.5) + uniform(F.lit(5), F.col('scenario'), F.col('county_fips'))))
    exposed = F.col('dependent') * area * (F.col('no_backup') + (1 - F.col('no_backup')) * F.when(F.col('hours') > F.col('runtime'), 1.0).otherwise(0.0))
    grid = grid.withColumn('exposed', exposed).cache()
    rank = Window.partitionBy('scenario').orderBy(F.desc('exposed'), 'county_fips')
    top = grid.withColumn('rank', F.row_number().over(rank))
    per_county = (top.groupBy('county_fips', 'county_label', 'state', 'dependent')
                  .agg(F.percentile_approx('exposed', 0.1).alias('p10'), F.percentile_approx('exposed', 0.5).alias('p50'),
                       F.percentile_approx('exposed', 0.9).alias('p90'),
                       F.mean(F.when(F.col('rank') <= 50, 1.0).otherwise(0.0)).alias('top50_probability'))
                  .withColumn('p10', F.round('p10')).withColumn('p50', F.round('p50')).withColumn('p90', F.round('p90')))
    table(per_county.orderBy(F.desc('p50'), 'county_fips'), 'simulation_counties')
    by_state = grid.groupBy('scenario', 'state').agg(F.sum('exposed').alias('exposed'))
    national = grid.groupBy('scenario').agg(F.sum('exposed').alias('exposed')).withColumn('state', F.lit('All'))
    summary = (by_state.unionByName(national.select('scenario', 'state', 'exposed')).groupBy('state')
               .agg(F.percentile_approx('exposed', 0.1).alias('p10'), F.percentile_approx('exposed', 0.5).alias('p50'),
                    F.percentile_approx('exposed', 0.9).alias('p90'))
               .join(counties.groupBy('state').agg(F.sum('dependent').alias('dependent'))
                     .unionByName(counties.agg(F.sum('dependent').alias('dependent')).withColumn('state', F.lit('All'))
                                  .select('state', 'dependent')), 'state'))
    rows = [{k: (round(v) if isinstance(v, float) else v) for k, v in row.asDict().items()} for row in summary.orderBy('state').collect()]
    rows_json(dict(scenarios=SCENARIOS, ranges=RANGES, rows=rows,
                   note='Hash-seeded and deterministic. Only the beneficiary counts come from emPOWER; every range is an assumption.'),
              'simulation_states')
    grid.unpersist()
    return rows


def main():
    spark = spark_session()
    try:
        print('Backtest', flush=True)
        result = backtest(spark)
        print(json.dumps(result['models'], indent=1))
        print('Simulation', flush=True)
        simulation(spark)
    finally:
        spark.stop()


if __name__ == '__main__':
    main()
