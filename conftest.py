"""Pytest configuration shared by the project tests.

The official data layers are produced by ``python pipeline.py``:

* ``data/raw/layout_*.html`` (CDC field layouts, used by ``sources.layout``)
* ``data/silver/*.parquet`` (cleaned BRFSS and emPOWER tables)

Spark parquet reads also need Hadoop native I/O, which on Windows requires
``winutils.exe`` on PATH.
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def raw_layout_ready():
    """True when the CDC layout files for both releases exist."""
    return ((ROOT / 'data' / 'raw' / 'layout_2022.html').exists()
            and (ROOT / 'data' / 'raw' / 'layout_2023.html').exists())


def silver_ready():
    """True when the cleaned silver parquet tables exist."""
    return ((ROOT / 'data' / 'silver' / 'brfss_cleaned.parquet').exists()
            and (ROOT / 'data' / 'silver' / 'empower_cleaned.parquet').exists())


def hadoop_ready():
    """True when Spark's Hadoop native I/O works (winutils.exe on Windows)."""
    import sys
    if sys.platform == 'win32':
        import shutil
        return shutil.which('winutils.exe') is not None
    return True


def spark_data_ready():
    """True when the silver layer exists and Spark parquet reads can work."""
    return silver_ready() and hadoop_ready()
