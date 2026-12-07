"""Assemble a Hugging Face Docker Space from this project.

Usage: python deploy/make_space.py ../AccessRescue-space
Copies only what the dashboard needs (code, static map files and the small Gold layer) plus a Dockerfile.
Secrets, raw downloads, notebooks, tests and the Bronze and Silver layers are left out.
"""
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CODE = ['dashboard.py', 'pipeline.py', 'sources.py', 'evidence.py', 'questions.py', 'clustering.py',
        'planner.py', 'assistant.py', 'llm.py']

REQUIREMENTS = """pyspark==4.0.1
streamlit==1.52.2
plotly==6.5.2
pandas==2.2.3
openpyxl==3.1.5
pyarrow
"""
DOCKERFILE = """FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends openjdk-21-jre-headless procps \
    && rm -rf /var/lib/apt/lists/*
RUN useradd -m -u 1000 user
USER user
ENV HOME=/home/user PATH=/home/user/.local/bin:$PATH \
    ACCESSRESCUE_SPARK_MASTER=local[2] ACCESSRESCUE_SPARK_MEMORY=3g \
    STREAMLIT_BROWSER_GATHER_USAGE_STATS=false PYTHONUNBUFFERED=1
WORKDIR /home/user/app
COPY --chown=user requirements.txt .
RUN pip install --no-cache-dir --default-timeout=120 --retries 8 -r requirements.txt
COPY --chown=user . .
EXPOSE 8501
CMD ["streamlit", "run", "dashboard.py", "--server.port=8501", "--server.address=0.0.0.0", "--server.headless=true"]
"""
README = """---
title: AccessRescue
sdk: docker
app_port: 8501
pinned: false
---

# AccessRescue

Disability-inclusive emergency preparedness analytics built with PySpark and Streamlit.
Data: CDC BRFSS 2022 and 2023 and HHS emPOWER 2022 and 2023, as saved Spark aggregates.
The data end in December 2023, so this is a method demonstration, not a live operations tool.
"""
DOCKERIGNORE = ".git\n__pycache__\n*.pyc\n.env\n"


def main(target):
    target = Path(target).resolve()
    if target == ROOT or ROOT in target.parents:
        sys.exit('Choose a folder outside the project so the submission ZIP stays clean.')
    if target.exists():
        shutil.rmtree(target)
    target.mkdir(parents=True)
    for name in CODE:
        shutil.copy2(ROOT / name, target / name)
    shutil.copytree(ROOT / 'static', target / 'static')
    shutil.copytree(ROOT / 'assets', target / 'assets')
    shutil.copytree(ROOT / '.streamlit', target / '.streamlit')
    shutil.copytree(ROOT / 'data' / 'gold', target / 'data' / 'gold', ignore=shutil.ignore_patterns('*.crc'))
    (target / 'requirements.txt').write_text(REQUIREMENTS, encoding='utf-8')
    (target / 'Dockerfile').write_text(DOCKERFILE, encoding='utf-8')
    (target / 'README.md').write_text(README, encoding='utf-8')
    (target / '.dockerignore').write_text(DOCKERIGNORE, encoding='utf-8')
    size = sum(f.stat().st_size for f in target.rglob('*') if f.is_file())
    print(f'Space folder ready: {target} ({size / 1e6:.1f} MB, {sum(1 for f in target.rglob("*") if f.is_file())} files)')


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else ROOT.parent / 'AccessRescue-space')
