"""Use MLlib K-Means to group counties and matched states, never respondents."""
from collections import Counter

from pyspark.ml.clustering import KMeans
from pyspark.ml.evaluation import ClusteringEvaluator
from pyspark.ml.feature import StandardScaler, VectorAssembler
from pyspark.sql import functions as F

from pipeline import GOLD, save, table, rows_json

COUNTY_FEATURES = ['avg_dependent', 'avg_rate', 'peak_dependent', 'std_dependent', 'growth_pct']
STATE_FEATURES = ['mobility_pct', 'hearing_pct', 'vision_pct', 'cognitive_pct', 'cost_barrier_pct',
                  'dependency_rate', 'annual_growth_pct']
LABELS = {
    'avg_dependent': 'Average demand', 'avg_rate': 'Dependency rate', 'peak_dependent': 'Peak demand',
    'std_dependent': 'Monthly variation', 'growth_pct': 'Dependency growth', 'mobility_pct': 'Mobility difficulty',
    'hearing_pct': 'Hearing difficulty', 'vision_pct': 'Vision difficulty', 'cognitive_pct': 'Cognitive difficulty',
    'cost_barrier_pct': 'Care cost barrier', 'dependency_rate': 'Power dependency',
    'annual_growth_pct': 'Annual power-dependency growth',
}


MIN_PROFILES = 3


def mean_z(center, features, names):
    return sum(center[features.index(name)] for name in names) / len(names)


def county_name(center, features):
    """Business name from the standardized center of a county cluster."""
    volume = mean_z(center, features, ['avg_dependent', 'peak_dependent', 'std_dependent'])
    rate = mean_z(center, features, ['avg_rate'])
    growth = mean_z(center, features, ['growth_pct'])
    if volume >= 5:
        return 'Highest-volume counties'
    if volume >= 1:
        return 'High-volume counties'
    if rate >= .5:
        return 'High-rate, smaller-volume counties'
    if growth >= .5:
        return 'Fast-growing counties'
    return 'Typical counties'


def state_name(center, features):
    """Business name from the standardized center of a state cluster."""
    burden = mean_z(center, features, ['mobility_pct', 'hearing_pct', 'vision_pct', 'cognitive_pct', 'cost_barrier_pct'])
    power = mean_z(center, features, ['dependency_rate'])
    if abs(burden) < .4 and abs(power) < .4:
        return 'Mid-range states'
    level = lambda z, high, low: high if z >= .4 else low if z <= -.4 else 'Mid-range'
    return f"{level(burden, 'Higher', 'Lower')} disability burden, {level(power, 'higher', 'lower').lower()} power dependency"


NAMERS = {'county': county_name, 'state': state_name}


def county_features(county):
    return (county.groupBy('county_fips', 'county_label', 'state').agg(
        F.count('dependency_rate').alias('months'), F.avg('dependent').alias('avg_dependent'),
        F.avg('dependency_rate').alias('avg_rate'), F.max('dependent').alias('peak_dependent'),
        F.stddev('dependent').alias('std_dependent'),
        F.max(F.when((F.col('year') == 2022) & (F.col('month') == 12), F.col('dependent'))).alias('base'),
        F.max(F.when((F.col('year') == 2023) & (F.col('month') == 12), F.col('dependent'))).alias('end'),
    ).filter('months = 24 AND base > 0')
        .withColumn('growth_pct', 100 * F.try_divide(F.col('end') - F.col('base'), 'base')))


def fit_profiles(df, key, features, scope):
    # Sort and use one partition so K-Means starts from the same rows on every run.
    ordered = df.dropna(subset=features).orderBy(key).coalesce(1)
    prepared = VectorAssembler(inputCols=features, outputCol='assembled').transform(ordered)
    scaled = StandardScaler(inputCol='assembled', outputCol='features', withMean=True, withStd=True)
    scaled = scaled.fit(prepared).transform(prepared).cache()
    n = scaled.count()
    scores, models = [], {}
    evaluator = ClusteringEvaluator()
    for k in (2, 3, 4, 5):
        model = KMeans(k=k, seed=42, maxIter=35).fit(scaled)
        predictions = model.transform(scaled)
        sizes = {int(r.prediction): r['count'] for r in predictions.groupBy('prediction').count().collect()}
        score = evaluator.evaluate(predictions)
        scores.append(dict(k=k, silhouette=score, smallest=min(sizes.values()), largest=max(sizes.values()),
                           nonempty=len(sizes), sizes=sizes))
        models[k] = model
    # A cluster smaller than 1% is hard to explain as a general community profile.
    eligible = [row for row in scores if row['nonempty'] == row['k']
                and row['smallest'] >= max(2, n * .01)]
    # K=2 can only separate the few largest communities from the rest, so planning profiles
    # need at least three groups whenever such a model passes the size checks.
    pool = [row for row in eligible if row['k'] >= MIN_PROFILES] or eligible or scores
    chosen = max(pool, key=lambda row: row['silhouette'])
    model = models[chosen['k']]
    alternate = KMeans(k=chosen['k'], seed=17, maxIter=35).fit(scaled)
    predictions = model.transform(scaled)
    comparison = (predictions.select(key, 'prediction').join(
        alternate.transform(scaled).select(key, F.col('prediction').alias('alternate')), key)
        .groupBy('prediction', 'alternate').count().collect())
    agreement = sum(max(row['count'] for row in comparison if row.prediction == cluster)
                    for cluster in chosen['sizes']) / n
    names = [NAMERS[scope](list(center), features) for center in model.clusterCenters()]
    counts = Counter(names)
    names = [f'{name} · {i + 1}' if counts[name] > 1 else name for i, name in enumerate(names)]
    profile = F.element_at(F.array(*[F.lit(name) for name in names]), F.col('prediction') + 1)
    assignments = predictions.drop('features', 'assembled').withColumn('profile', profile)
    profiles = (assignments.groupBy('prediction', 'profile').agg(F.count('*').alias('size'),
                *[F.avg(name).alias(name) for name in features]).orderBy(F.desc('size')))
    profile_rows = table(profiles, f'{scope}_profiles')
    table(assignments, f'{scope}_assignments')
    rows_json(scores, f'{scope}_scores')
    rows_json(dict(k=chosen['k'], n=n, silhouette=chosen['silhouette'], seed_agreement=agreement,
                   features=features, selection='Highest silhouette among fully populated models with each cluster at least 1% and at least two entities, preferring K of at least 3 so profiles separate more than size. Highest score overall if none qualify.'),
              f'{scope}_model')
    model.write().overwrite().save(str(GOLD / f'{scope}_kmeans_model'))
    centers = [dict(profile=names[i], **dict(zip(features, map(float, center))))
               for i, center in enumerate(model.clusterCenters())]
    rows_json(centers, f'{scope}_centers')
    scaled.unpersist()
    return profile_rows


def build_clusters(county, integrated):
    features = county_features(county)
    save(features, GOLD / 'community_features')
    rows_json(fit_profiles(features, 'county_fips', COUNTY_FEATURES, 'county'), 'q20')
    states = integrated.filter('year = 2023').select('state', *STATE_FEATURES)
    if states.dropna().count() >= 20:
        fit_profiles(states, 'state', STATE_FEATURES, 'state')
