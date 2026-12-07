"""Official downloads and source-format adapters."""
import csv
import re
import shutil
from pathlib import Path
from urllib.request import urlretrieve
from zipfile import ZipFile

from openpyxl import load_workbook
from pyspark.sql import functions as F

ROOT = Path(__file__).resolve().parent
DATA = ROOT / 'data'
RAW, BRONZE, SILVER, GOLD = (DATA / layer for layer in ('raw', 'bronze', 'silver', 'gold'))
YEARS = (2022, 2023)
CDC = 'https://www.cdc.gov/brfss/annual_data'
HHS = 'https://empowerprogram.hhs.gov'
SHEETS = {'State': 'state', 'County': 'county', 'Zip Code': 'zip'}
FIELDS = (
    '_STATE IDATE SEQNO DEAF BLIND DECIDE DIFFWALK DIFFDRES DIFFALON MEDCOST1 '
    'INCOME3 _AGEG5YR _SEX _LLCPWT HTM4 WTKG3 _BMI5 _BMI5CAT'
).split()


def download(name, url):
    path = RAW / name
    if not path.exists():
        temp = path.with_suffix('.partial')
        urlretrieve(url, temp)
        temp.replace(path)
    return path


def prepare_sources():
    RAW.mkdir(parents=True, exist_ok=True)
    for year in YEARS:
        archive = download(f'LLCP{year}ASC.zip', f'{CDC}/{year}/files/LLCP{year}ASC.zip')
        layout = f'llcp_varlayout_{year % 100}_onecolumn.html'
        download(f'layout_{year}.html', f'{CDC}/{year}/{layout}')
        codebook = f'codebook{year % 100}_llcp-v2-508.zip'
        download(f'codebook_{year}.zip', f'{CDC}/{year}/zip/{codebook}')
        name = f'{year}_HHSemPOWERMapHistoricalDataset.xlsx'
        workbook = download(name, f'{HHS}/{name}')
        ascii_path = RAW / f'LLCP{year}.asc'
        if not ascii_path.exists():
            temp = ascii_path.with_suffix('.partial')
            with ZipFile(archive) as zipped, zipped.open(zipped.namelist()[0]) as source:
                with temp.open('wb') as target:
                    shutil.copyfileobj(source, target)
            temp.replace(ascii_path)
        workbook_csv(workbook, year)
    name = 'HHSemPOWERMap_HistoricalDataset_Dictionary.xlsx'
    download('empower_dictionary.xlsx', f'{HHS}/{name}')


def workbook_csv(path, year):
    """Copy tabular cells as CSV, with source row order and headers intact."""
    if all((RAW / f'{year}_{level}.csv').exists() for level in SHEETS.values()):
        return
    workbook = load_workbook(path, read_only=True, data_only=True)
    try:
        for sheet, level in SHEETS.items():
            target = RAW / f'{year}_{level}.csv'
            temp = target.with_suffix('.partial')
            with temp.open('w', newline='', encoding='utf-8') as stream:
                csv.writer(stream).writerows(workbook[sheet].values)
            temp.replace(target)
    finally:
        workbook.close()


def layout(year):
    html = (RAW / f'layout_{year}.html').read_text(encoding='utf-8')
    cells = re.findall(
        r'<td[^>]*>(\d+)</td>\s*<td[^>]*>([A-Z0-9_]+)</td>\s*<td[^>]*>(\d+)</td>', html
    )
    return {name: (int(start), int(width)) for start, name, width in cells}


def brfss_release(spark, year):
    positions = layout(year)
    name = f'LLCP{year}.asc'
    return spark.read.text(str(RAW / name)).select(
        *[F.trim(F.substring('value', *positions[name])).alias(name) for name in FIELDS],
        F.lit(year).alias('year'), F.lit(f'LLCP{year}ASC.zip').alias('source_file'),
        F.current_date().alias('ingested_on'),
    )


def empower_sheet(spark, year, level):
    return spark.read.option('header', True).option('mode', 'FAILFAST').csv(
        str(RAW / f'{year}_{level}.csv')
    )
