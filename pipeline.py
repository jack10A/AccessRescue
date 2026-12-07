"""Build AccessRescue Parquet layers, quality checks and dashboard tables."""
import calendar
import json
import os
from functools import reduce

from pyspark.sql import SparkSession, functions as F, Window
from pyspark import StorageLevel

from sources import (
    BRONZE, SILVER, GOLD, YEARS, SHEETS, brfss_release, empower_sheet, layout, prepare_sources,
)

DISABILITY = dict(DEAF='hearing', BLIND='vision', DECIDE='cognitive', DIFFWALK='mobility',
                  DIFFDRES='self_care', DIFFALON='independent_living')
METRICS = ('any_disability', 'multiple', *DISABILITY.values(), 'cost_barrier')
AGE = ('18–34', '35–49', '50–64', '65+')
INCOME = ('Under $25k', '$25k–<$50k', '$50k–<$100k', '$100k+')
B_CODES = {**{col: [1, 2, 7, 9] for col in (*DISABILITY, 'MEDCOST1')},
           'INCOME3': [*range(1, 12), 77, 99], '_AGEG5YR': list(range(1, 15)),
           '_SEX': [1, 2], '_BMI5CAT': [1, 2, 3, 4]}
B_NUMBERS = {'height_m': ('HTM4', .91, 2.44, 100), 'weight_kg': ('WTKG3', 23, 295, 100),
             'bmi': ('_BMI5', .01, 99.98, 100), 'survey_weight': ('_LLCPWT', 0, None, 1)}
B_KEY = ['year', '_STATE', 'SEQNO']
E_KEY = ['level', 'state_fips', 'county_fips', 'zip', 'date']


def spark_session():
    spark = (SparkSession.builder.appName('AccessRescue')
             .master(os.getenv('ACCESSRESCUE_SPARK_MASTER', 'local[2]'))
             .config('spark.driver.memory', os.getenv('ACCESSRESCUE_SPARK_MEMORY', '2g'))
             .config('spark.sql.shuffle.partitions', os.getenv('ACCESSRESCUE_SHUFFLE', '8'))
             .config('spark.ui.enabled', 'false')
             .config('spark.ui.showConsoleProgress', 'false')
             .config('spark.driver.bindAddress', '127.0.0.1')
             .config('spark.driver.host', '127.0.0.1')
             .getOrCreate())
    spark.sparkContext.setLogLevel('ERROR')
    return spark


def union(frames):
    return reduce(lambda left, right: left.unionByName(right), frames)


def save(df, path):
    df.write.mode('overwrite').parquet(str(path))


def read(spark, folder, name):
    return spark.read.parquet(str(folder / name))


def rows_json(rows, name):
    with (GOLD / f'{name}.json').open('w', encoding='utf-8') as out:
        json.dump(rows, out, default=str, ensure_ascii=False, indent=2)


def table(df, name, limit=5000, parquet=True):
    if parquet:
        save(df, GOLD / name)
        df = read(df.sparkSession, GOLD, name)
    rows = [row.asDict() for row in df.limit(limit + 1).collect()]
    if len(rows) > limit:
        raise ValueError(f'{name} exceeds {limit} rows')
    rows_json(rows, name)
    return rows


def info(df, source, year=None, level=None, original_columns=None):
    return dict(source=source, year=year, level=level, rows=df.count(), columns=len(df.columns),
                original_columns=original_columns, partitions=df.rdd.getNumPartitions(),
                schema=df.schema.simpleString())


def parse_brfss(raw):
    values = {name: F.col(name).try_cast('int') for name in B_CODES}
    numeric = {name: F.col(field).try_cast('double') / scale
               for name, (field, _, _, scale) in B_NUMBERS.items()}
    return raw.withColumns({
        'interview_date': F.try_to_timestamp('IDATE', F.lit('MMddyyyy')).cast('date'),
        **{f'code_{name}': code for name, code in values.items()},
        **numeric,
    })


def valid_numeric(name):
    _, lower, upper, _ = B_NUMBERS[name]
    col = F.col(name)
    if upper is None:
        return col > lower
    return col.between(lower, upper)


def valid_brfss_key():
    return F.col('_STATE').rlike(r'^\d{2}$') & F.col('SEQNO').rlike(r'^\d{10}$')


def clean_brfss(parsed, state_lookup):
    def yes_no(name):
        code = F.col(f'code_{name}')
        return F.when(code == 1, 1).when(code == 2, 0)

    age = F.col('code__AGEG5YR')
    income = F.col('code_INCOME3')
    binary = {label: yes_no(field) for field, label in DISABILITY.items()}
    base = (parsed.filter(valid_brfss_key()).dropDuplicates(B_KEY)
            .join(F.broadcast(state_lookup), parsed['_STATE'] == state_lookup['state_fips'], 'inner')
            .select('year', 'state_fips', 'state', 'SEQNO', 'source_file', 'interview_date', 'ingested_on',
                    *[F.when(valid_numeric(name), F.col(name)).alias(name) for name in B_NUMBERS],
                    *[expr.alias(label) for label, expr in binary.items()],
                    yes_no('MEDCOST1').alias('cost_barrier'),
                    F.when(age.between(1, 3), AGE[0]).when(age.between(4, 6), AGE[1])
                    .when(age.between(7, 9), AGE[2]).when(age.between(10, 13), AGE[3]).alias('age_group'),
                    F.when(income.between(1, 4), INCOME[0]).when(income.between(5, 6), INCOME[1])
                    .when(income.between(7, 8), INCOME[2]).when(income.between(9, 11), INCOME[3])
                    .alias('income_group'),
                    F.when(F.col('code__SEX') == 1, 'Male').when(F.col('code__SEX') == 2, 'Female').alias('sex'),
                    F.when(F.col('code__BMI5CAT') == 1, 'Underweight')
                    .when(F.col('code__BMI5CAT') == 2, 'Normal')
                    .when(F.col('code__BMI5CAT') == 3, 'Overweight')
                    .when(F.col('code__BMI5CAT') == 4, 'Obese').alias('bmi_category')))
    answered = sum(F.col(name).isNotNull().cast('int') for name in DISABILITY.values())
    positive = sum(F.coalesce(F.col(name), F.lit(0)) for name in DISABILITY.values())
    complete = answered == len(DISABILITY)
    return base.withColumns({
        'answered_disabilities': answered, 'known_disabilities': positive,
        'disability_count': F.when(complete, positive),
        'any_disability': F.when(positive >= 1, 1).when(complete, 0),
        'multiple': F.when(positive >= 2, 1).when(complete, 0),
        'interview_month': F.month('interview_date'), 'interview_quarter': F.quarter('interview_date'),
    })


def empower_months(wide, year, level):
    monthly = []
    for month in range(1, 13):
        prefix = f'{calendar.month_name[month]}_{year}'
        monthly.append(F.struct(
            F.make_date(F.lit(year), F.lit(month), F.lit(1)).alias('date'),
            F.col(f'{prefix}_Medicare_Benes').alias('medicare_raw'),
            F.col(f'{prefix}_Power_Dependent_Devices_DME').alias('dependent_raw'),
        ))
    return wide.select(
        F.lit(level).alias('level'), F.lit(year).alias('year'),
        F.col('State_FIPS_Code').alias('state_fips'), F.col('State').alias('state'),
        (F.col('FIPS_Code') if level != 'state' else F.lit(None).cast('string')).alias('county_fips'),
        (F.col('County') if level != 'state' else F.lit(None).cast('string')).alias('county'),
        (F.col('Zip_Code') if level == 'zip' else F.lit(None).cast('string')).alias('zip'),
        F.lit(f'{year}_HHSemPOWERMapHistoricalDataset.xlsx').alias('source_file'),
        F.current_date().alias('ingested_on'),
        F.explode(F.array(*monthly)).alias('snapshot'),
    ).select('*', 'snapshot.*').drop('snapshot')


def empower_numbers(raw):
    return raw.withColumns({
        name: F.when(F.trim(F.col(f'{name}_raw')).rlike(r'^-?\d+$'),
                     F.trim(F.col(f'{name}_raw')).try_cast('long'))
        for name in ('medicare', 'dependent')
    })


def clean_empower(parsed):
    trimmed = parsed.select(
        *[F.trim(col).alias(col) if col in ('state_fips', 'state', 'county_fips', 'county', 'zip')
          else F.col(col) for col in parsed.columns]
    )
    keys = F.col('state_fips').rlike(r'^\d{2}$') & F.col('state').rlike(r'^[A-Z]{2}$')
    keys &= ((F.col('level') == 'state') | (F.col('county_fips').rlike(r'^\d{5}$')
                                           & (F.substring('county_fips', 1, 2) == F.col('state_fips'))))
    keys &= ((F.col('level') != 'zip') | F.col('zip').rlike(r'^\d{5}$'))
    valid = (trimmed.filter(keys).dropDuplicates(E_KEY)
             .withColumn('medicare', F.when(F.col('medicare') >= 0, F.col('medicare')))
             .withColumn('dependent', F.when(
                 (F.col('dependent') >= 0)
                 & (F.col('medicare').isNull() | (F.col('dependent') <= F.col('medicare'))),
                 F.col('dependent'))))
    return valid.withColumns({
        'month': F.month('date'), 'quarter': F.quarter('date'),
        'dependency_rate': 100 * F.try_divide('dependent', 'medicare'),
        'medicare_unpublished': F.col('medicare').isNull(),
        'dependent_unpublished': F.col('dependent').isNull(),
    })


def missing(col):
    return F.col(col).isNull() | (F.trim(F.col(col).cast('string')) == '')


def count_if(condition):
    return F.count(F.when(condition, 1))


def quality(df, source, stage, invalid=None, special=None):
    invalid, special = invalid or {}, special or {}
    cases = [F.struct(
        F.lit(name).alias('field'), count_if(missing(name)).alias('missing'),
        count_if(invalid.get(name, F.lit(False))).alias('invalid'),
        count_if(special.get(name, F.lit(False))).alias('special'),
    ) for name in df.columns]
    return (df.agg(F.count('*').alias('rows'), F.array(*cases).alias('fields'))
            .select('rows', F.explode('fields').alias('item'))
            .select(F.lit(source).alias('source'), F.lit(stage).alias('stage'), 'rows', 'item.*')
            .withColumn('missing_pct', 100 * F.try_divide('missing', 'rows'))
            .withColumn('special_pct', 100 * F.try_divide('special', 'rows')))


def iqr(df, fields, source, stage):
    """Summaries for box plots use Spark quartiles and actual in-fence whiskers."""
    quartiles = df.approxQuantile(fields, [.25, .5, .75], .001)
    output = []
    for name, (low, median, high) in zip(fields, quartiles):
        spread = high - low
        lower, upper = low - 1.5 * spread, high + 1.5 * spread
        col = F.col(name)
        inside = col.between(lower, upper)
        result = df.agg(
            F.count(col).alias('valid'), F.min(col).alias('minimum'), F.max(col).alias('maximum'),
            F.avg(col).alias('mean'), F.stddev(col).alias('stddev'),
            F.min(F.when(inside, col)).alias('lower_whisker'),
            F.max(F.when(inside, col)).alias('upper_whisker'),
            count_if(~inside).alias('outliers'),
        ).first().asDict()
        output.append(dict(source=source, stage=stage, field=name, q1=low, median=median, q3=high,
                           iqr=spread, lower=lower, upper=upper,
                           outlier_pct=100 * result['outliers'] / result['valid'], **result))
    return output


def survey_stats(df, keys, metrics=METRICS):
    expressions = [F.count('*').alias('respondents')]
    for name in metrics:
        expressions.extend([
            F.sum(F.when(F.col(name) == 1, F.col('survey_weight')).otherwise(0)).alias(f'{name}_yes'),
            F.sum(F.when(F.col(name).isNotNull(), F.col('survey_weight')).otherwise(0)).alias(f'{name}_weight'),
            count_if(F.col(name).isNotNull() & F.col('survey_weight').isNotNull()).alias(f'{name}_n'),
        ])
    return df.groupBy(*keys).agg(*expressions)


def add_rates(df, metrics=METRICS):
    return df.withColumns({
        f'{name}_pct': F.round(100 * F.try_divide(f'{name}_yes', f'{name}_weight'), 4)
        for name in metrics
    })


def build():
    prepare_sources()
    spark = spark_session()
    GOLD.mkdir(parents=True, exist_ok=True)
    try:
        build_layers(spark)
    finally:
        spark.stop()


def build_layers(spark):
    from questions import build_questions
    from clustering import build_clusters

    print('BRONZE — parse releases', flush=True)
    brfss = []
    empower = []
    inventory = []
    for year in YEARS:
        raw_survey = brfss_release(spark, year)
        save(raw_survey, BRONZE / f'brfss_{year}')
        raw_survey = read(spark, BRONZE, f'brfss_{year}')
        brfss.append(raw_survey)
        inventory.append(info(raw_survey, 'CDC BRFSS', year, original_columns=len(layout(year))))
        for level in SHEETS.values():
            wide = empower_sheet(spark, year, level)
            inventory.append(info(wide, 'HHS emPOWER', year, level, len(wide.columns)))
            parsed = empower_months(wide, year, level)
            save(parsed, BRONZE / f'empower_{year}_{level}')
            empower.append(read(spark, BRONZE, f'empower_{year}_{level}'))
    survey_raw = parse_brfss(union(brfss)).persist(StorageLevel.MEMORY_AND_DISK)
    empower_raw = empower_numbers(union(empower)).persist(StorageLevel.MEMORY_AND_DISK)
    inventory += [info(survey_raw, 'CDC BRFSS Bronze unified'), info(empower_raw, 'HHS emPOWER Bronze monthly')]
    print('SILVER — harmonize, validate and compare', flush=True)
    e = clean_empower(empower_raw)
    save(e, SILVER / 'empower_cleaned.parquet')
    e = read(spark, SILVER, 'empower_cleaned.parquet').cache()
    lookup = e.filter("level = 'state'").select('state_fips', 'state').distinct()
    assert lookup.count() == lookup.select('state_fips').distinct().count()
    b = clean_brfss(survey_raw, lookup)
    save(b, SILVER / 'brfss_cleaned.parquet')
    b = read(spark, SILVER, 'brfss_cleaned.parquet').cache()
    inventory += [info(b, 'CDC BRFSS Silver'), info(e, 'HHS emPOWER Silver monthly')]
    rows_json(inventory, 'inventory')
    b_raw_dups = survey_raw.count() - survey_raw.select(*B_KEY).distinct().count()
    e_raw_dups = empower_raw.count() - empower_raw.select(*E_KEY).distinct().count()
    assert b.count() >= 500000 and b.count() == b.select('year', 'state_fips', 'SEQNO').distinct().count()
    assert e.count() == e.select(*E_KEY).distinct().count()
    assert not b.filter(~F.col('state_fips').rlike(r'^\d{2}$')).count()
    assert b.schema['interview_date'].dataType.typeName() == 'date'
    assert not e.filter((F.col('medicare') < 0) | (F.col('dependent') < 0)
                        | (F.col('dependent') > F.col('medicare')) | (F.year('date') != F.col('year'))).count()
    assert not b.filter(reduce(lambda a, c: a | c,
                               [~F.col(name).isin(0, 1) for name in METRICS])).count()
    assert not b.filter(reduce(lambda a, c: a | c, [~valid_numeric(name) for name in B_NUMBERS])).count()
    rows_json([
        dict(source='CDC BRFSS', bronze=survey_raw.count(), silver=b.count(), duplicate_keys=b_raw_dups,
             invalid_identity=survey_raw.filter(~F.coalesce(valid_brfss_key(), F.lit(False))).count(),
             invalid_dates=survey_raw.filter(~missing('IDATE') & F.col('interview_date').isNull()).count()),
        dict(source='HHS emPOWER monthly', bronze=empower_raw.count(), silver=e.count(), duplicate_keys=e_raw_dups),
    ], 'cleaning')
    b_invalid = {
        name: ~missing(name) & ~F.coalesce(F.col(f'code_{name}').isin(valid), F.lit(False))
        for name, valid in B_CODES.items()
    }
    b_invalid |= {field: ~missing(field) & ~F.coalesce(valid_numeric(name), F.lit(False))
                  for name, (field, _, _, _) in B_NUMBERS.items()}
    b_invalid['_BMI5'] = b_invalid['_BMI5'] & (F.col('_BMI5') != '9999')
    b_invalid['IDATE'] = ~missing('IDATE') & F.col('interview_date').isNull()
    b_special = {name: F.col(f'code_{name}').isin(7, 9) for name in (*DISABILITY, 'MEDCOST1')}
    b_special |= {'_BMI5': F.col('_BMI5') == '9999', 'INCOME3': F.col('code_INCOME3').isin(77, 99), '_AGEG5YR': F.col('code__AGEG5YR') == 14}
    e_invalid = {'medicare_raw': F.col('medicare') < 0,
                 'dependent_raw': (F.col('dependent') < 0) | (F.col('dependent') > F.col('medicare'))}
    e_special = {f'{name}_raw': ~missing(f'{name}_raw') & F.col(name).isNull()
                 for name in ('medicare', 'dependent')}
    quality_frames = [quality(survey_raw, 'BRFSS', 'Bronze', b_invalid, b_special),
                      quality(b, 'BRFSS', 'Silver'), quality(empower_raw, 'emPOWER', 'Bronze', e_invalid, e_special),
                      quality(e, 'emPOWER', 'Silver')]
    for year in YEARS:
        quality_frames.append(quality(survey_raw.filter(F.col('year') == year), f'BRFSS {year}',
                                      'Bronze', b_invalid, b_special))
        for level in SHEETS.values():
            subset = empower_raw.filter((F.col('year') == year) & (F.col('level') == level))
            quality_frames.append(quality(subset, f'emPOWER {year} {level}', 'Bronze', e_invalid, e_special))
    table(union(quality_frames), 'quality')
    numeric = ['height_m', 'weight_kg', 'bmi', 'survey_weight']
    e_num = ['medicare', 'dependent']
    summaries = (iqr(survey_raw, numeric, 'BRFSS', 'Bronze') + iqr(b, numeric, 'BRFSS', 'Silver')
                 + iqr(empower_raw.filter("level = 'county'"), e_num, 'emPOWER county', 'Bronze')
                 + iqr(e.filter("level = 'county'"), e_num, 'emPOWER county', 'Silver'))
    rows_json(summaries, 'iqr')
    table(b.groupBy('year').agg(F.min('interview_date').alias('from_date'),
          F.max('interview_date').alias('to_date'), F.countDistinct('state').alias('geographies')), 'survey_coverage')
    table(e.groupBy('year', 'level').agg(F.min('date').alias('from_date'), F.max('date').alias('to_date'),
          F.countDistinct('state').alias('geographies'), F.count('*').alias('snapshots')), 'empower_coverage')
    category_tables = [
        b.groupBy('year', F.coalesce(F.col(name).cast('string'), F.lit('Unknown')).alias('category'))
        .count().withColumn('field', F.lit(name)) for name in ('age_group', 'income_group', 'sex', 'bmi_category', *METRICS)
    ]
    table(union(category_tables), 'categories')
    table(empower_raw.select('level', 'year', F.trim('dependent_raw').alias('token'))
          .filter(F.col('token').isNotNull() & ~F.col('token').rlike(r'^-?\d+$'))
          .groupBy('level', 'year', 'token').count(), 'empower_tokens')
    survey_raw.unpersist()
    empower_raw.unpersist()

    print('GOLD — questions and dashboard aggregates', flush=True)
    integrated, county = build_questions(b, e)
    print('BONUS — fit county and supplementary state models', flush=True)
    build_clusters(county, integrated)
    print('AccessRescue pipeline complete', flush=True)


if __name__ == '__main__':
    build()
