"""Run with streamlit run dashboard.py after python pipeline.py."""
import calendar
import html
import json
import os
import re
from pathlib import Path

import pandas as pd
import plotly.express as px
import plotly.graph_objects as go
import streamlit as st
from pyspark.sql import functions as F

import assistant
import community
import llm
import planner
import visuals
from evidence import findings, load
from pipeline import AGE, INCOME, DISABILITY, GOLD, METRICS, add_rates, read, spark_session

os.environ.setdefault('ACCESSRESCUE_SPARK_MEMORY', '768m')   # small hosts: every page was checked inside a 1 GB container
llm.load_env()   # picks up ACCESSRESCUE_LLM_KEY from .env when present

PAGES = (   # grouped in the sidebar: Situation (1-4), Planning (5-8), Reference (9-10)
    'Overview', 'Disability', 'Electricity', 'Healthcare',
    'Action planner', 'Preparedness explorer', 'Community clusters', 'Ask the data',
    'Insights and actions', 'Data quality',
)
NAMES = {
    'any_disability': 'Any disability', 'multiple': 'Multiple disabilities',
    'hearing': 'Hearing', 'vision': 'Vision', 'cognitive': 'Cognitive', 'mobility': 'Mobility',
    'self_care': 'Self-care', 'independent_living': 'Independent living', 'cost_barrier': 'Cost barrier',
    'dependent': 'Power-dependent beneficiaries', 'dependency_rate': 'Dependency rate (%)',
    'medicare': 'Medicare beneficiaries', 'avg_dependent': 'Average monthly dependent count',
    'avg_rate': 'Average monthly dependency rate (%)', 'state': 'State / territory',
    'date': 'Reporting month', 'age_group': 'Age group', 'income_group': 'Household income',
    'cost_barrier_pct': 'Weighted cost barrier (%)', 'county_label': 'County',
    'any_disability_pct': 'Weighted disability prevalence (%)', 'mobility_pct': 'Weighted mobility difficulty (%)',
    'annual_growth_pct': 'December-to-December growth (%)', 'change': 'Change in beneficiaries',
    'top5_share_pct': 'Share of published county counts (%)', 'profile': 'Community profile',
    'silhouette': 'Silhouette score', 'k': 'Number of clusters (K)', 'size': 'Geographies',
    'year': 'Release year', 'prevalence_pct': 'Weighted prevalence (%)',
    'segment': 'Group', 'indicator': 'Difficulty', 'disability_status': 'Reported disability status',
    'selected': 'Model', 'n': 'Counties reached (N)', 'share': 'Share of beneficiaries (%)', 'list': 'List',
    'p50': 'Typical beneficiaries needing support', 'zip': 'ZIP code',
}
INK, MUTED, GRID = '#13263B', '#56657A', '#E1E6EC'
NEUTRAL, ACCENT = '#6B7785', '#B45309'
CAT = ['#0072B2', '#D55E00', '#009E73', '#CC79A7', '#E69F00', '#56B4E9']   # colour-blind-safe series colours
SEQ = ['#F5EEE6', '#E9B27A', ACCENT, '#6E2A0A']   # light to deep amber: more beneficiaries, more urgency
SOURCES = {
    'Overview': 'BRFSS + emPOWER', 'Action planner': 'emPOWER December + BRFSS state context', 'Ask the data': 'emPOWER December + BRFSS + saved Spark outputs', 'Disability': 'BRFSS', 'Electricity': 'emPOWER', 'Healthcare': 'BRFSS',
    'Preparedness explorer': 'BRFSS + emPOWER December', 'Community clusters': 'emPOWER 2022 to 2023 monthly series',
    'Data quality': 'BRFSS and emPOWER, Bronze to Silver', 'Insights and actions': 'Full published scope',
}
FILTERS = {  # which sidebar filters each page reads
    'Overview': {'year', 'state', 'age', 'income', 'month'}, 'Disability': {'year', 'state', 'age', 'income'},
    'Electricity': {'year', 'state', 'month'}, 'Healthcare': {'year', 'state', 'age', 'income'},
    'Preparedness explorer': {'year', 'state'}, 'Community clusters': {'state'},
    'Data quality': set(), 'Insights and actions': set(), 'Action planner': {'year', 'state'}, 'Ask the data': {'year'},
}
PAGE_KIND = {'Overview': 'community', 'Disability': 'people', 'Electricity': 'power', 'Healthcare': 'health',
             'Action planner': 'ops', 'Preparedness explorer': 'explore', 'Community clusters': 'community',
             'Ask the data': 'quiet', 'Insights and actions': 'ops', 'Data quality': 'quiet'}
TAGLINES = {
    'Overview': 'Turn disability and power-dependency data into practical emergency action.',
    'Disability': 'Plan with people, not around them. Every difficulty below is a different way to reach safety.',
    'Electricity': 'For some neighbors, a power cut is a medical emergency. See where backup power matters most.',
    'Healthcare': 'Care that stays within reach when the lights go out, the roads close or the costs climb.',
    'Action planner': 'Choose where your teams go first, then test how long an outage could stretch them.',
    'Preparedness explorer': 'Link each kind of crisis to the communities and actions that need attention first.',
    'Community clusters': 'Counties that share a profile can share a plan.',
    'Ask the data': 'Ask a plain question. Every answer shows the table it came from.',
    'Insights and actions': 'What the data supports, who can act on it and what to do next.',
    'Data quality': 'Know what each number counts, and what it cannot tell you.',
}
SURVEY_PAGES = {'Overview', 'Disability', 'Healthcare'}
DATA = []   # (title, frame) of every chart drawn in this run, shown in one expander per page
def braille(fill, size=24, on='#FFFFFF', off=None, cell='r'):
    """The signature: one braille cell. Dots 1-2-3 and 5 spell 'r' for rescue."""
    raised = {'r': (1, 2, 3, 5)}[cell]
    pts = {1: (0, 0), 2: (0, 1), 3: (0, 2), 4: (1, 0), 5: (1, 1), 6: (1, 2)}
    dots = ''.join(f'<circle cx="{8 + 8 * x}" cy="{6 + 6 * y + 1}" r="2.6" fill="{on if n in raised else (off or "none")}"/>'
                   for n, (x, y) in pts.items())
    return f'<rect width="24" height="26" rx="6" fill="{fill}"/>{dots}' if size else dots


def braille_uri(color):
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="16" height="26" viewBox="0 0 24 26">'
           + braille('none', on=color, off=color + '33').replace('<rect width="24" height="26" rx="6" fill="none"/>', '') + '</svg>')
    return 'url("data:image/svg+xml,' + svg.replace('#', '%23').replace('"', "'") + '")'


CSS = f"""
<style>
.block-container {{max-width: 1440px; padding-top: 2rem;}}
h1, h2, h3 {{font-weight: 500; letter-spacing: 0;}}
h1 {{font-size: 2rem; margin-bottom: .25rem; display: flex; align-items: center; gap: 12px; padding-bottom: 0;}}
h1::before {{content: ''; width: 22px; height: 36px; background: {braille_uri(ACCENT)} no-repeat center / contain; flex: none;}}
h3 {{font-size: 1.15rem; margin-top: 2rem; padding-bottom: 8px; border-bottom: 1px solid rgba(27,31,35,.1);}}
.takeaway {{border-left: 3px solid {ACCENT}; padding: 4px 0 4px 12px; margin: 0 0 1.5rem; color: {INK}; font-size: .95rem;}}
.notice {{background: #F4F5F6; border: 1px solid rgba(27,31,35,.1); border-radius: 8px; padding: 12px 16px; margin: 0 0 1rem; font-size: .9rem; color: {INK};}}
.stamp {{font: 13px ui-monospace, Consolas, monospace; color: {MUTED}; margin: 0 0 1.5rem;}}
[data-testid=stSidebar] {{border-right: 1px solid rgba(27,31,35,.1);}}
[data-testid=stSidebar] [data-testid=stSidebarUserContent] {{padding-top: 1rem;}}
.brand-row {{display: flex; align-items: center; gap: 10px; margin: 0 0 4px;}}
.brand {{font-size: 1.2rem; font-weight: 500; color: {INK}; margin: 0;}}
.brand-sub, [data-testid=stSidebar] p.brand-sub {{font-size: .8rem; color: {MUTED}; margin: 0 0 24px; line-height: 1.4;}}
.side-label {{font-size: .8rem; color: {MUTED}; margin: 24px 0 8px; padding-top: 16px; border-top: 1px solid rgba(27,31,35,.1);}}
[data-testid=stSidebar] [role=radiogroup] {{gap: 2px;}}
[data-testid=stSidebar] [role=radiogroup] > label {{padding: 4px 10px; border-radius: 8px; border: 1px solid transparent; position: relative; margin: 0;}}
[data-testid=stSidebar] [role=radiogroup] > label > div:first-child {{display: none;}}
[data-testid=stSidebar] [role=radiogroup] > label:hover {{background: rgba(27,31,35,.05);}}
[data-testid=stSidebar] [role=radiogroup] > label:has(input:checked) {{background: #FFFFFF; border-color: rgba(27,31,35,.1);}}
[data-testid=stSidebar] [role=radiogroup] > label:has(input:checked) p {{color: {INK}; font-weight: 500;}}
[data-testid=stSidebar] [role=radiogroup] > label:has(input:checked)::before {{content: ''; position: absolute; left: -1px; top: 8px; bottom: 8px; width: 3px; border-radius: 2px; background: {ACCENT};}}
[data-testid=stSidebar] [role=radiogroup] > label p {{color: {MUTED}; font-size: .92rem;}}
[data-testid=stSidebar] [role=radiogroup] > label:nth-child(1), [data-testid=stSidebar] [role=radiogroup] > label:nth-child(5),
[data-testid=stSidebar] [role=radiogroup] > label:nth-child(9) {{margin-top: 28px;}}
[data-testid=stSidebar] [role=radiogroup] > label:nth-child(1) {{margin-top: 20px;}}
[data-testid=stSidebar] [role=radiogroup] > label:nth-child(1)::after, [data-testid=stSidebar] [role=radiogroup] > label:nth-child(5)::after,
[data-testid=stSidebar] [role=radiogroup] > label:nth-child(9)::after {{position: absolute; left: 10px; top: -22px; font-size: .78rem; color: {MUTED}; opacity: .85;}}
[data-testid=stSidebar] [role=radiogroup] > label:nth-child(1)::after {{content: 'Situation';}}
[data-testid=stSidebar] [role=radiogroup] > label:nth-child(5)::after {{content: 'Planning';}}
[data-testid=stSidebar] [role=radiogroup] > label:nth-child(9)::after {{content: 'Reference';}}
[data-testid=stMetric] {{background: #FFFFFF; border: 1px solid rgba(27,31,35,.1); border-radius: 12px; padding: 16px 20px; min-height: 128px;}}
[data-testid=stMetricValue] {{font-variant-numeric: tabular-nums; font-weight: 500; color: {INK}; font-size: 1.85rem;}}
[data-testid=stMetricLabel] {{color: {MUTED};}}
[data-testid=stMetricLabel] p {{font-size: .85rem;}}
[data-testid=stMetricDelta] {{font-size: .8rem;}}
.situation {{background: {INK}; color: #F4F5F6; border-radius: 16px; padding: 24px 28px; margin: 0 0 24px; display: grid;
  grid-template-columns: minmax(0, 1.4fr) repeat(3, minmax(0, 1fr)); gap: 32px; align-items: end;}}
.situation .lead-label {{display: flex; align-items: center; gap: 8px; font-size: .85rem; color: #A9B0B7; margin: 0 0 8px;}}
.situation .lead-label::before {{content: ''; width: 12px; height: 20px; background: {braille_uri('#E9A05A')} no-repeat center / contain;}}
.situation .lead-figure {{font-size: 3.25rem; line-height: 1.05; font-weight: 500; font-variant-numeric: tabular-nums; margin: 0 0 8px; color: #FFFFFF;}}
.situation .lead-note {{font-size: .85rem; color: #A9B0B7; margin: 0;}}
.situation .cell {{border-left: 1px solid rgba(255,255,255,.12); padding-left: 24px;}}
.situation .cell-label {{font-size: .85rem; color: #A9B0B7; margin: 0 0 4px;}}
.situation .cell-figure {{font-size: 1.6rem; font-weight: 500; font-variant-numeric: tabular-nums; margin: 0 0 4px; color: #FFFFFF;}}
.situation .cell-note {{font-size: .8rem; color: #A9B0B7; margin: 0;}}
@media (max-width: 900px) {{.situation {{grid-template-columns: 1fr 1fr;}} .situation .lead {{grid-column: 1 / -1;}}}}
@media (max-width: 640px) {{.situation {{grid-template-columns: 1fr; gap: 20px; padding: 20px;}} .situation .lead-figure {{font-size: 2.6rem;}}
  [data-testid=stMetric] {{min-height: 0;}}}}
:focus-visible {{outline: 2px solid {ACCENT} !important; outline-offset: 2px;}}
.plans {{display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 16px; margin: 0 0 24px;}}
.plan {{background: #FFFFFF; border: 1px solid rgba(19,38,59,.1); border-top: 3px solid {ACCENT}; border-radius: 12px; padding: 20px;
  transition: transform .15s ease, border-color .15s ease;}}
.plan:hover, .plan:focus-visible {{transform: translateY(-3px); border-color: {ACCENT};}}
.plan-title {{font-size: 1rem; font-weight: 500; color: {INK}; margin: 12px 0 8px;}}
.plan-text {{font-size: .88rem; line-height: 1.45; color: {MUTED}; margin: 0 0 12px;}}
.plan-signal {{font-size: .78rem; color: {INK}; margin: 0; padding-top: 12px; border-top: 1px solid rgba(19,38,59,.1);}}
.st-key-need [role=radiogroup] {{gap: 8px;}}
.st-key-need [role=radiogroup] > label {{margin: 0; padding: 6px 14px; border-radius: 999px; background: #FFFFFF;
  border: 1px solid rgba(19,38,59,.14); transition: border-color .15s ease;}}
.st-key-need [role=radiogroup] > label > div:first-child {{display: none;}}
.st-key-need [role=radiogroup] > label:hover {{border-color: {ACCENT};}}
.st-key-need [role=radiogroup] > label:has(input:checked) {{background: {INK}; border-color: {INK};}}
.st-key-need [role=radiogroup] > label:has(input:checked) p {{color: #FFFFFF;}}
.st-key-need [role=radiogroup] > label:has(input:focus-visible) {{outline: 2px solid {ACCENT}; outline-offset: 2px;}}
@media (max-width: 1100px) {{.plans {{grid-template-columns: repeat(2, minmax(0, 1fr));}}}}
@media (max-width: 640px) {{.plans {{grid-template-columns: 1fr;}}}}
@media (prefers-reduced-motion: reduce) {{* {{animation: none !important; transition: none !important;}}}}
</style>
"""

BRAND = (
    '<div class="brand-row"><svg width="28" height="30" viewBox="0 0 24 26" aria-hidden="true">'
    + braille(ACCENT, on='#FFFFFF', off='rgba(255,255,255,.28)') +
    '</svg><p class="brand">AccessRescue</p></div><p class="brand-sub">Disability-inclusive emergency preparedness</p>'
)

DOTS = visuals.uri('<svg xmlns="http://www.w3.org/2000/svg" width="28" height="36"><g fill="#13263B" opacity=".07">'
                   '<circle cx="9" cy="8" r="2.2"/><circle cx="19" cy="8" r="2.2"/><circle cx="9" cy="18" r="2.2"/><circle cx="19" cy="18" r="2.2"/>'
                   '<circle cx="9" cy="28" r="2.2"/><circle cx="19" cy="28" r="2.2"/></g></svg>')


def backdrop_css(page, scenario, motion=True):
    """The illustrated page background: a scene across the top of the scrolling area, then paper with a faint braille-dot tile."""
    scene = visuals.uri(visuals.scene(PAGE_KIND[page], scenario, motion))
    return f"""<style>
[data-testid=stApp] {{background: {visuals.PAPER};}}
[data-testid=stHeader] {{background: transparent;}}
[data-testid=stHeader] button, [data-testid=stHeader] a, [data-testid=stHeader] span {{color: #FFFFFF;}}
[data-testid=stMainMenu], [data-testid=stAppDeployButton], [data-testid=stToolbarActions] {{display: none;}}
[data-testid=stMain], [data-testid=stAppScrollToBottomContainer] {{background-color: {visuals.PAPER}; background-image: url("{scene}"), url("{DOTS}"); background-repeat: no-repeat, repeat;
  background-size: 1600px 440px, 28px 36px; background-position: 0 0, 0 0; background-attachment: local, local;}}
@media (max-width: 900px) {{[data-testid=stMain], [data-testid=stAppScrollToBottomContainer] {{background-position: 72% 0, 0 0;}} h1, .tagline {{text-shadow: 0 1px 8px rgba(8,16,28,.8);}}}}
@media (min-width: 1900px) {{[data-testid=stMain], [data-testid=stAppScrollToBottomContainer] {{background-size: 100% auto, 28px 36px; background-position: 0 0, 0 0;}}}}
h1, [data-testid=stHeading] h1 {{color: #FFFFFF !important;}}
h1::before {{background-color: transparent;}}
.stamp {{color: #D5E0EC; margin-bottom: 8px;}}
.st-key-clear_filters button, .st-key-clear_filters button p {{color: #FFFFFF; min-height: 0; padding: 0;}}
.st-key-clear_filters button:hover p {{text-decoration: underline;}}
.tagline {{color: #FFFFFF; text-shadow: 0 1px 6px rgba(8,16,28,.7); font-size: 1.2rem; line-height: 1.45; max-width: 480px; margin: 0 0 148px;}}
[data-testid=stPlotlyChart], [data-testid=stDataFrame] {{background: #FFFFFF; border: 1px solid rgba(19,38,59,.1); border-radius: 12px; padding: 8px;}}
</style>"""


NEEDS = {  # key -> (title, what responders can do)
    'mobility': ('Moving and climbing', 'Step-free routes, accessible transport and trained lift help'),
    'vision': ('Seeing', 'Audio and large-print alerts, guided evacuation, tactile signs'),
    'hearing': ('Hearing', 'Visual alerts, captions and sign-language communication'),
    'cognitive': ('Remembering and deciding', 'Plain language, familiar caregivers, quiet spaces'),
    'self_care': ('Dressing and bathing', 'Personal-care help while sheltering'),
    'independent_living': ('Running errands alone', 'Welfare checks and errand support'),
}


SCENE = st.components.v2.component('accessrescue_community', html=community.HTML, css=community.CSS, js=community.JS)


def take_need(key):
    """Scene-click callback: the person picked in the scene becomes the page's chosen need."""
    picked = (st.session_state.get(key) or {}).get('picked')
    if picked in NEEDS:
        st.session_state['need'] = picked


def community_scene(row, year, state, key, link=False):
    """The interactive people scene. link=True ties its selection to the page's need buttons."""
    stats = {k: None if pd.isna(row.get(f'{k}_pct')) else round(float(row[f'{k}_pct']), 1) for k in NEEDS}
    who = ['adults' + ('' if state == 'All' else f' in {state}')]
    for name in ('age', 'income'):
        if st.session_state.get(name, 'All') != 'All':
            who.append(f'{name} {st.session_state[name]}')
    if os.environ.get('ACCESSRESCUE_STATIC_SCENE'):   # Streamlit 1.52 AppTest cannot render v2 components
        st.caption('Community scene: ' + ', '.join(f'{NEEDS[k][0]} {val(v, "%", 1)}' for k, v in stats.items()))
        return
    data = dict(id=key, stats=stats, place=f"{', '.join(who)} in {year}", link=link,
                selected=st.session_state.get('need') if link else None,
                scenario=st.session_state.get('backdrop', 'Calm day'),
                motion=st.session_state.get('motion', True), contrast=st.session_state.get('high_contrast', False))
    SCENE(key=key, data=data, on_picked_change=(lambda: take_need(key)) if link else (lambda: None))


ICONS = {
    'evac': '<path d="M3 17h10l4-6h4M7 17a2 2 0 1 0 0 .01M17 17a2 2 0 1 0 0 .01M13 11V6h-3"/>',
    'power': '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>',
    'device': '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.4A4 4 0 0 1 19 10c0 5.6-7 10-7 10zM7 11h3l1.5-2.5L13 13l1-2h3"/>',
    'comms': '<path d="M4 5h16v11H9l-5 4zM8 9h8M8 12h5"/>',
    'check': '<path d="M3 11l9-7 9 7v9H3zM8 14l3 3 5-6"/>',
}
PLAN_CARDS = (
    ('evac', 'Accessible evacuation', 'Step-free transport and trained helpers for people who cannot walk far or climb.', 'Mobility difficulty'),
    ('power', 'Backup power', 'Generators and charging points where people depend on electricity at home.', 'Power-dependent beneficiaries'),
    ('device', 'Medical-device continuity', 'Plans with utilities and care providers so equipment keeps running.', 'Dependency rate and care cost barrier'),
    ('comms', 'Accessible communication', 'Alerts in text, visual, audio and plain-language formats.', 'Hearing, vision and cognitive difficulty'),
    ('check', 'Welfare checks', 'Calls and visits for people who live alone or cannot easily ask for help.', 'Independent-living difficulty'),
)


def planning_cards():
    cards = ''.join(
        f'<div class="plan" tabindex="0"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="{ACCENT}" stroke-width="1.7" '
        f'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{ICONS[icon]}</svg><p class="plan-title">{html.escape(title)}</p>'
        f'<p class="plan-text">{html.escape(text)}</p><p class="plan-signal">Data signal · {html.escape(signal)}</p></div>'
        for icon, title, text, signal in PLAN_CARDS)
    st.markdown(f'<div class="plans">{cards}</div>', unsafe_allow_html=True)


LARGE_TEXT = "<style>html {font-size: 118%;} .situation .lead-figure {font-size: 3.5rem;}</style>"
HIGH_CONTRAST = f"""<style>
[data-testid=stMetric], .notice, .situation, [data-testid=stSidebar] [role=radiogroup] > label:has(input:checked) {{border: 2px solid #000 !important;}}
[data-testid=stSidebar] {{border-right: 2px solid #000;}}
[data-testid=stMetricLabel], .stamp, .brand-sub, .side-label, [data-testid=stSidebar] [role=radiogroup] > label p,
[data-testid=stCaptionContainer] {{color: #000 !important; opacity: 1 !important;}}
h3 {{border-bottom: 2px solid #000;}}
h1 {{color: #000 !important;}}
.stamp, .tagline {{color: #000 !important;}}
.tagline {{margin-bottom: 24px !important;}}
</style>"""

CHAT_CSS = f"""<style>
.stamp, .tagline {{display: none;}}
h1 {{position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0);}}
.block-container {{max-width: 880px;}}
.ask-hero {{padding: 250px 0 28px;}}
[data-testid=stAppScrollToBottomContainer] {{background-attachment: scroll, local !important; background-position: 0 -120px, 0 0 !important;}}
[data-testid=stChatMessage]:not(:has([data-testid=stChatMessageAvatarUser])) {{background: #FFFFFF; border: 1px solid rgba(19,38,59,.1); border-radius: 16px; padding: 12px 16px;}}
.ask-mark {{display: block; margin: 0 0 16px;}}
[data-testid=stMarkdownContainer] p.ask-hello {{font-size: 2.75rem; line-height: 1.15; font-weight: 500; margin: 0; color: {INK};}}
[data-testid=stMarkdownContainer] p.ask-sub {{font-size: 1.35rem; line-height: 1.3; color: {MUTED}; margin: 8px 0 0; max-width: 560px;}}
[class*="st-key-example_"] button {{min-height: 104px; align-items: flex-start; justify-content: flex-start; text-align: left; padding: 16px;
  background: #FFFFFF; border: 1px solid rgba(19,38,59,.12); border-radius: 12px; color: {INK}; transition: border-color .15s ease, transform .15s ease;}}
[class*="st-key-example_"] button:hover {{border-color: {ACCENT}; color: {INK}; transform: translateY(-2px);}}
[class*="st-key-example_"] button > div {{width: 100%; justify-content: flex-start;}}
[class*="st-key-example_"] button p {{text-align: left; font-size: .95rem; line-height: 1.4;}}
[class*="st-key-next_"] button {{border-radius: 999px; background: #FFFFFF; border: 1px solid rgba(19,38,59,.14); padding: 4px 14px; min-height: 0;}}
[class*="st-key-next_"] button:hover {{border-color: {ACCENT}; color: {INK};}}
[class*="st-key-next_"] button p {{font-size: .85rem;}}
.next-label {{font-size: .8rem; color: {MUTED}; margin: 8px 0 4px;}}
[data-testid=stChatInput] {{border-radius: 28px; background: #FFFFFF; border: 1px solid rgba(19,38,59,.16); box-shadow: none;}}
[data-testid=stChatInput]:focus-within {{border-color: {ACCENT};}}
[data-testid=stChatInput] > div, [data-testid=stChatInput] textarea {{background: transparent; border: none; box-shadow: none;}}
[data-testid=stChatInput] textarea {{font-size: 1rem; padding: 14px 8px;}}
[data-testid=stChatInput] button {{border-radius: 50%; background: {ACCENT}; color: #fff;}}
[data-testid=stBottom] > div {{background: transparent;}}
[data-testid=stBottomBlockContainer] {{max-width: 880px;}}
[data-testid=stChatMessage] {{background: transparent; padding: 8px 0; gap: 16px;}}
[data-testid=stChatMessageAvatarAssistant] {{background: transparent; border: none; color: {ACCENT};}}
[data-testid=stChatMessage]:has([data-testid=stChatMessageAvatarUser]) {{flex-direction: row-reverse; justify-content: flex-start;}}
[data-testid=stChatMessage]:has([data-testid=stChatMessageAvatarUser]) > :first-child {{display: none;}}
[data-testid=stChatMessage]:has([data-testid=stChatMessageAvatarUser]) [data-testid=stChatMessageContent] {{
  background: #F3EBE2; border-radius: 20px 20px 6px 20px; padding: 12px 20px; max-width: 75%; width: fit-content; margin: 0;}}
[data-testid=stChatMessage]:has([data-testid=stChatMessageAvatarUser]) {{width: 100%;}}
.notice {{background: transparent; border: none; border-left: 3px solid #D4D8DD; border-radius: 0; color: #5B6773; font-size: .85rem; padding: 2px 0 2px 12px;}}
</style>"""

HERO = (
    '<div class="ask-hero"><svg class="ask-mark" width="34" height="37" viewBox="0 0 24 26" aria-hidden="true">'
    + braille(ACCENT, on='#FFFFFF', off='rgba(255,255,255,.28)') +
    '</svg><p class="ask-hello">Ask about your communities</p><p class="ask-sub">Counties to reach first, outage what-ifs, '
    'ZIP codes and how far to trust a ranking. Every answer names the table it came from.</p></div>'
)

CONTEXTS = {
    'Power outage': (['dependency_rate'], 'Review backup power and equipment support with utilities and medical providers.'),
    'Flood': (['mobility_pct', 'independent_living_pct'], 'Review accessible transport and evacuation assistance with disability-led organizations.'),
    'Fire': (['mobility_pct', 'hearing_pct', 'vision_pct'], 'Test accessible evacuation and warnings in visual, audio and other formats.'),
    'Communication disruption': (['hearing_pct', 'vision_pct', 'cognitive_pct'], 'Test alternate communications with plain-language, visual and audio channels.'),
    'Healthcare service disruption': (['cost_barrier_pct', 'independent_living_pct', 'dependency_rate'],
                                      'Coordinate care navigation, continuity of medication, and equipment support.'),
}


@st.cache_resource
def spark():
    return spark_session()


@st.cache_data(show_spinner=False)
def published(name):
    return pd.DataFrame(load(name))


def frame(df, limit=4000):
    return df.limit(limit).toPandas()


@st.cache_data(show_spinner=False)
def survey_view(year, state, age, income):
    base = read(spark(), GOLD, 'survey_cube').filter(F.col('year') == year)
    for key, value in [('age_group', age), ('income_group', income)]:
        if value != 'All':
            base = base.filter(F.col(key) == value)
    chosen = base if state == 'All' else base.filter(F.col('state') == state)
    measures = [name for name in base.columns if name not in ('year', 'state', 'age_group', 'income_group')]

    def totals(df, *keys):
        return add_rates(df.groupBy(*keys).agg(*[F.sum(name).alias(name) for name in measures]))

    # Cards and age/income charts follow the state filter. State rankings keep every state so they stay comparable.
    return (frame(totals(chosen)), frame(totals(base, 'state').orderBy(F.desc('any_disability_pct'))),
            frame(totals(chosen, 'age_group').filter('age_group IS NOT NULL')),
            frame(totals(chosen, 'income_group').filter('income_group IS NOT NULL')))


@st.cache_data(show_spinner=False)
def power_view(year, state, month):
    everywhere = read(spark(), GOLD, 'state_month').filter(F.col('year') == year)
    county = read(spark(), GOLD, 'county_month').filter((F.col('year') == year) & (F.col('month') == month))
    all_months = everywhere if state == 'All' else everywhere.filter(F.col('state') == state)
    if state != 'All':
        county = county.filter(F.col('state') == state)
    current = all_months.filter(F.col('month') == month)
    metrics = current.agg(
        F.sum('dependent').alias('dependent'), F.count('dependent').alias('reporting'),
        (100 * F.try_divide(F.sum(F.when(F.col('medicare').isNotNull(), F.col('dependent'))),
         F.sum(F.when(F.col('dependent').isNotNull(), F.col('medicare'))))).alias('rate'),
    )
    trend = all_months.groupBy('date').agg(F.sum('dependent').alias('dependent')).orderBy('date')
    eligible = county.filter('medicare >= 1000 AND dependency_rate IS NOT NULL')
    ranked = eligible.orderBy(F.desc('dependency_rate'), 'county_fips').limit(15)
    scatter = eligible.orderBy(F.desc('medicare'), 'county_fips').limit(500)
    december = read(spark(), GOLD, 'state_annual').filter(F.col('year') == year)
    if state != 'All':
        december = december.filter(F.col('state') == state)
    paired = december.filter('dependent IS NOT NULL AND previous_december IS NOT NULL')
    annual_growth = paired.agg(
        (100 * F.try_divide(F.sum(F.col('dependent') - F.col('previous_december')),
                            F.sum('previous_december'))).alias('growth')
    ).first().growth
    # The state ranking and map keep every state, so a selected state can be compared with the rest.
    locations = everywhere.filter(F.col('month') == month).orderBy(F.desc('dependent'))
    return (annual_growth, frame(metrics), frame(locations), frame(trend), frame(ranked), frame(scatter))


def plain(text):
    return text.replace('$', r'\$')


def val(value, suffix='', decimals=0):
    return '—' if pd.isna(value) else f'{value:,.{decimals}f}{suffix}'


RATES = {'dependency_rate', 'avg_rate'}   # two decimals: small percentages where a tenth matters
NAME_COLS = {'state', 'county_label', 'zip', 'indicator'}   # columns a ranking can name its bars by
STATES = []   # every state and territory code the sidebar offers, filled in main()


def value_format(col):
    """(d3 number format, unit suffix) for a measure column, shared by hover text, ticks and labels."""
    if col in RATES:
        return ',.2f', '%'
    if col == 'silhouette':
        return '.3f', ''
    if col and (col.endswith('_pct') or col == 'share'):
        return ',.1f', '%'
    return ',.0f', ''


def show(value, col):
    fmt, unit = value_format(col)
    return '—' if pd.isna(value) else f'{value:{fmt}}{unit}'


def headline(finding, title):
    """A chart title that states the result, with the descriptive title underneath."""
    return f'{finding}<br><span style="font-size:13px;color:{MUTED}">{title}</span>'


def picked(event, axis):
    """The value a reader clicked in a Plotly selection event, or None. axis is 'x', 'y' or 'location'."""
    points = ((event or {}).get('selection') or {}).get('points') or []
    return points[0].get(axis) if points else None


def take_pick(key, axis, target, options):
    """Chart-click callback: runs before the rerun, so it may set a widget's value directly."""
    value = picked(st.session_state.get(key), axis)
    if value is not None and str(value) in options:
        st.session_state[target] = str(value)


def style(fig, title):
    fig.update_layout(template='plotly_white', title=dict(text=title, font=dict(size=16, color=INK), x=0),
                      paper_bgcolor='rgba(0,0,0,0)', plot_bgcolor='rgba(0,0,0,0)', font=dict(color=INK, size=13),
                      margin=dict(l=40, r=56, t=88, b=44), bargap=.32, bargroupgap=.08, barcornerradius=4,
                      hoverlabel=dict(bgcolor='#FFFFFF', bordercolor=GRID, font=dict(color=INK, size=13)),
                      legend=dict(orientation='h', yanchor='bottom', y=1.01, x=0, title_text=''),
                      legend_title_text='')
    fig.update_xaxes(gridcolor=GRID, linecolor=GRID, zerolinecolor=GRID)
    fig.update_yaxes(gridcolor=GRID, linecolor=GRID, zerolinecolor=GRID)
    fig.update_geos(bgcolor='rgba(0,0,0,0)', landcolor='#ECECE8', subunitcolor='#FFFFFF')
    fig.update_coloraxes(colorbar=dict(thickness=10, len=.7, title=None))
    return fig


def chart(fig, title, meaning='', pick=None, key=None):
    """Draw a styled figure. pick=(widget key, valid values, axis) makes a click on a mark set that widget."""
    config = {'topojsonURL': '/app/static/', 'displaylogo': False,
              'modeBarButtonsToRemove': ['select2d', 'lasso2d', 'zoomIn2d', 'zoomOut2d', 'autoScale2d', 'toggleSpikelines'],
              'toImageButtonOptions': {'filename': 'accessrescue_' + re.sub(r'\W+', '_', (key or 'chart').lower()), 'scale': 2}}
    if pick:
        target, options, axis = pick
        # The key carries the current value, so a new choice draws a fresh chart and no stale selection lingers.
        widget = f'pick_{target}_{re.sub(r"[^A-Za-z0-9]+", "_", key or title)}_{st.session_state.get(target)}'
        st.plotly_chart(style(fig, title), width='stretch', config=config, key=widget, selection_mode='points',
                        on_select=lambda: take_pick(widget, axis, target, options))
        what = 'a state on the map' if axis == 'location' else 'a bar'
        meaning = (meaning + ' ' if meaning else '') + (f'Select {what} to focus the page on that state.' if target == 'state'
                                                       else 'Select a bar to open that county in the ZIP view below.')
    else:
        st.plotly_chart(style(fig, title), width='stretch', config=config)
    if meaning:
        st.caption(meaning)


def data_table(df, key):
    DATA.append((key, df))


def data_panel():
    if not DATA:
        return
    with st.expander('Chart data and downloads'):
        names = [title for title, _ in DATA]
        choice = st.selectbox('Chart', names)
        table = dict(DATA)[choice]
        st.dataframe(table, hide_index=True)
        st.download_button('Download CSV', table.to_csv(index=False), 'accessrescue_chart_data.csv', on_click='ignore')


def ranking(df, x, y, selected, top):
    """The bars to draw and a title stating the result. A chosen entry outside the top is appended so it stays visible."""
    full = df.dropna(subset=[y]).sort_values(y, ascending=False, kind='stable').reset_index(drop=True)
    full[x] = full[x].astype(str)
    shown = full.head(top)
    tied = int((full[y] == full[y].iloc[0]).sum())
    finding = (f'{full[x].iloc[0]} is highest at {show(full[y].iloc[0], y)}' if tied == 1 else
               f'{tied} places tie for highest at {show(full[y].iloc[0], y)}')
    if selected is not None and str(selected) in set(full[x]):
        rank = int(full.index[full[x] == str(selected)][0]) + 1
        finding = f'{selected} ranks #{rank} of {len(full)} at {show(full[y].iloc[rank - 1], y)}'
        if rank > top:
            shown = pd.concat([shown, full.iloc[[rank - 1]]])
    return shown, finding


def figure(df, title, meaning, kind='bar', x=None, y=None, color=None, key=None, lead=False, selected=None,
           top=15, pick=None, **kwargs):
    """One chart. lead=True on a bar named by state, county, ZIP or difficulty draws a sorted horizontal ranking
    whose title states the leader, or the rank of the selected entry. pick=(widget key, valid values) makes it clickable."""
    if df.empty or (y and df[y].isna().all()):
        st.info(f'{title} has no published values for these filters.')
        return
    fmt, unit = value_format(y if kind != 'map' else color)
    label = NAMES.get(y if kind != 'map' else color, '')
    heading = title
    if kind == 'bar' and color is None and lead and x in NAME_COLS:
        shown, finding = ranking(df, x, y, selected, top)
        heading = headline(finding, title)
        names = list(shown[x])
        marks, text = [NEUTRAL] * len(names), [''] * len(names)
        focus = names.index(str(selected)) if str(selected) in names else 0
        marks[focus] = ACCENT
        for i in {0, focus}:                    # label the leader and the reader's choice, not every bar
            text[i] = show(shown[y].iloc[i], y)
        fig = px.bar(shown, x=y, y=x, orientation='h', labels=NAMES, **kwargs)
        fig.update_traces(marker_color=marks, text=text, textposition='outside', cliponaxis=False,
                          textfont=dict(color=INK, size=12),
                          hovertemplate=f'<b>%{{y}}</b><br>{label}: %{{x:{fmt}}}{unit}<extra></extra>')
        fig.update_yaxes(autorange='reversed', type='category', showgrid=False, title=None)
        fig.update_xaxes(ticksuffix=unit, title=label)
        if shown[y].min() >= 0:
            fig.update_xaxes(range=[0, shown[y].max() * 1.16])
        fig.update_layout(height=max(300, 26 * len(names) + 150), margin=dict(l=8))
        df, axis = shown, 'y'
    else:
        render = {'bar': px.bar, 'line': px.line, 'scatter': px.scatter, 'map': px.choropleth}[kind]
        options = dict(labels=NAMES, color_discrete_sequence=CAT, **kwargs)
        if kind == 'map':
            options.update(color=color, color_continuous_scale=SEQ, scope='usa')
        else:
            options.update(x=x, y=y, color=color)
        fig = render(df, **options)
        axis = 'location' if kind == 'map' else 'x'
        if kind == 'bar':
            fig.update_xaxes(showgrid=False)
            fig.update_yaxes(ticksuffix=unit, hoverformat=fmt)
            if color is None:
                marks = [NEUTRAL] * len(df)
                names = list(df[x])
                if selected in names:
                    marks[names.index(selected)] = ACCENT
                fig.update_traces(marker_color=marks, hovertemplate=f'<b>%{{x}}</b><br>{label}: %{{y:{fmt}}}{unit}<extra></extra>')
                if len(df) <= 6:                # few bars: print each value and keep the bars slim
                    fig.update_traces(text=[show(v, y) for v in df[y]], textposition='outside', cliponaxis=False,
                                      textfont=dict(color=INK, size=12), width=.5 if len(df) > 3 else .32)
        elif kind == 'line':
            fig.update_traces(line=dict(width=2), marker=dict(size=8, line=dict(width=2, color='#FFFFFF')))
            fig.update_yaxes(ticksuffix=unit, hoverformat=fmt)
            fig.update_layout(hovermode='x unified')
            if color is None:
                fig.update_traces(line_color=ACCENT, marker_color=ACCENT, hovertemplate=f'%{{y:{fmt}}}{unit}<extra>{label}</extra>')
                last = df.dropna(subset=[y]).iloc[-1]
                fig.add_annotation(x=last[x], y=last[y], text=show(last[y], y), showarrow=False, xanchor='left', xshift=10,
                                   font=dict(color=INK, size=12))
        elif kind == 'scatter':
            fig.update_traces(marker=dict(size=9, line=dict(width=1.5, color='#FFFFFF')))
            fig.update_xaxes(hoverformat=value_format(x)[0])
            fig.update_yaxes(hoverformat=fmt)
            if color is None:
                fig.update_traces(marker_color=NEUTRAL, opacity=.8)
        elif kind == 'map' and pd.api.types.is_numeric_dtype(df[color]):
            fig.update_traces(hovertemplate=f'<b>%{{location}}</b><br>{label}: %{{z:{fmt}}}{unit}<extra></extra>')
            fig.update_coloraxes(colorbar=dict(ticksuffix=unit, orientation='h', x=.5, xanchor='center', y=-.02,
                                               yanchor='top', len=.5, thickness=8))
            fig.update_layout(margin=dict(b=56))
            if selected in set(df.get('state', [])):    # outline the reader's state
                fig.add_trace(go.Choropleth(locations=[selected], z=[0], locationmode='USA-states', showscale=False,
                                            colorscale=[[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0)']],
                                            marker_line=dict(color=INK, width=2.5), hoverinfo='skip'))
    choose = (pick[0], pick[1], axis) if pick else None
    chart(fig, heading, meaning, choose, key or title)
    columns = list(dict.fromkeys(c for c in (x, y, color, 'state', 'county_label', 'year')
                                 if c and c in df.columns))
    data_table(df[columns] if columns else df, key or title)


def state_map(df, metric, title, use, selected=None):
    figure(df, title, use, 'map', color=metric, locations='state', locationmode='USA-states',
           selected=selected, pick=('state', STATES))


def rates_long(df, category, metrics):
    cols = [f'{name}_pct' for name in metrics]
    long = df.melt(id_vars=category, value_vars=cols, var_name='indicator', value_name='prevalence_pct')
    long['indicator'] = long.indicator.str.removesuffix('_pct').map(NAMES)
    return long


def metrics_row(items, columns=None):
    """Each item is (label, value, help) or (label, value, help, delta). Deltas are descriptive, never good or bad."""
    for column, (name, value, help_text, *delta) in zip(st.columns(columns or len(items)), items):
        column.metric(name, value, delta=delta[0] if delta else None, delta_color='off', help=help_text)


def points(now, before, year):
    return None if pd.isna(now) or pd.isna(before) else f'{now - before:+.1f} pp vs {year - 1}'


def percent(now, before, year):
    return None if pd.isna(now) or pd.isna(before) or not before else f'{100 * (now / before - 1):+.1f}% vs {year - 1}'


def survey_cards(row, before=None, year=2023):
    def change(key):
        return points(row[f'{key}_pct'], before[f'{key}_pct'], year) if before is not None else None

    note = 'Weighted yes divided by valid-response survey weights. Descriptive, with no confidence intervals.'
    items = [('Survey responses', val(row.respondents), 'Unweighted respondent count after filters.')]
    items += [(title, val(row[f'{key}_pct'], '%', 1), note, change(key))
              for title, key in [('Any disability', 'any_disability'), ('Mobility difficulty', 'mobility'),
                                 ('Multiple disabilities', 'multiple'), ('Care cost barrier', 'cost_barrier')]]
    metrics_row(items)


def power_cards(row, growth, before=None, year=2023, columns=None):
    metrics_row([
        ('Power-dependent', val(row.dependent), 'Published HHS beneficiary counts for the month.',
         percent(row.dependent, before.dependent, year) if before is not None else None),
        ('Dependency rate', val(row.rate, '%', 2), 'Dependent divided by Medicare beneficiaries in geographies publishing both.',
         points(row.rate, before.rate, year) if before is not None else None),
        ('Geographies reporting', val(row.reporting), 'State and territory rows with a published dependent count.'),
        ('Dec-to-Dec growth', val(growth, '%', 2), 'December change divided by the prior December count, using geographies publishing both snapshots.'),
    ], columns)


def situation(row, growth, before=None, year=2023):
    """The Overview's lead: how many people depend on power, and the three numbers that frame it."""
    change = percent(row.dependent, before.dependent, year) if before is not None else None
    cells = [
        ('Dependency rate', val(row.rate, '%', 2), points(row.rate, before.rate, year) if before is not None else 'Of Medicare beneficiaries'),
        ('Geographies reporting', val(row.reporting), 'States and territories with a count'),
        ('Dec-to-Dec growth', val(growth, '%', 2), 'Same geographies'),
    ]
    cell_html = ''.join(f'<div class="cell"><p class="cell-label">{html.escape(a)}</p><p class="cell-figure">{html.escape(b)}</p>'
                        f'<p class="cell-note">{html.escape(c or "")}</p></div>' for a, b, c in cells)
    st.markdown(f'<div class="situation"><div class="lead"><p class="lead-label">Power-dependent beneficiaries</p>'
                f'<p class="lead-figure">{html.escape(val(row.dependent))}</p>'
                f'<p class="lead-note">{html.escape(change or "Published HHS emPOWER counts for the month")}</p></div>{cell_html}</div>',
                unsafe_allow_html=True)


def readout(text):
    if text:
        st.markdown(f'<p class="takeaway">{html.escape(text)}</p>', unsafe_allow_html=True)


@st.cache_data(show_spinner=False)
def county_snapshot(year):
    """December county rows with their community profile, for the action planner."""
    columns = ['county_fips', 'county_label', 'state', 'dependent', 'medicare', 'dependency_rate']
    rows = frame(read(spark(), GOLD, 'county_month').filter((F.col('year') == year) & (F.col('month') == 12)).select(*columns),
                 limit=10000)
    profiles = published('county_assignments')[['county_fips', 'profile']]
    return rows.merge(profiles, on='county_fips', how='left')


@st.cache_data(show_spinner=False)
def zip_snapshot(year, county_fips):
    """December ZIP rows of one county, read from the Spark ZIP-month table."""
    rows = read(spark(), GOLD, 'zip_month').filter(
        (F.col('year') == year) & (F.col('month') == 12) & (F.col('county_fips') == county_fips)
    ).select('zip', 'dependent', 'medicare', 'dependency_rate')
    return frame(rows, limit=2000)


def pick_state(df, state):
    return df if state == 'All' else df[df.state == state]


def published_year(name, year, state):
    df = published(name)
    return pick_state(df[df.year == year], state) if 'state' in df else df[df.year == year]


def priority_table(year):
    df = published('q18')
    df = df[df.year == year].sort_values('dependency_rate', ascending=False)
    if df.empty:
        return
    view = df[['state', 'any_disability_pct', 'dependency_rate', 'dependent']].rename(columns={
        'state': 'State', 'any_disability_pct': 'Disability prevalence (%)', 'dependency_rate': 'Power dependency rate (%)',
        'dependent': 'Power-dependent beneficiaries'})
    st.subheader('Where both signals are high')
    st.caption(f'{len(view)} states and territories at or above the {year} median for both disability prevalence and power dependency. '
               'This list covers all states and ignores the state filter.')
    st.dataframe(view, hide_index=True, height=360, column_config={
        'Disability prevalence (%)': st.column_config.NumberColumn(format='%.1f'),
        'Power dependency rate (%)': st.column_config.ProgressColumn(
            format='%.1f', min_value=0, max_value=float(view['Power dependency rate (%)'].max())),
        'Power-dependent beneficiaries': st.column_config.NumberColumn(format='localized')})
    data_table(view, 'States above both medians')


def overview(year, state, month, survey, power, earlier_survey=None, earlier_power=None):
    summary, states, _, _ = survey
    growth, totals, locations, trend, _, _ = power
    before_survey = earlier_survey[0].iloc[0] if earlier_survey is not None and len(earlier_survey[0]) else None
    before_power = earlier_power[1].iloc[0] if earlier_power is not None and len(earlier_power[1]) else None
    situation(totals.iloc[0], growth, before_power, year)
    st.subheader('Disability and healthcare · BRFSS')
    survey_cards(summary.iloc[0], before_survey, year)
    left, right = st.columns(2)
    with left:
        state_map(states, 'any_disability_pct', 'Weighted disability prevalence', 'Review accessibility plans where prevalence is elevated.', state)
    with right:
        figure(trend, 'Monthly power-dependent beneficiaries', 'Use monthly snapshots to review backup-power coordination.',
               'line', 'date', 'dependent', markers=True)
    readout(planner.readout_overview(published('q18').query('year == @year'), year))
    st.subheader('Meet the people the plan is for')
    community_scene(summary.iloc[0], year, state, 'scene_overview')
    st.subheader('Plan for')
    planning_cards()
    priority_table(year)
    for title, observation, action, _, _ in findings()[:3]:
        st.markdown(plain(f'**{title}** · {observation} {action}'))


def disability(year, state, survey):
    summary, states, ages, incomes = survey
    survey_cards(summary.iloc[0])
    st.subheader('Who this plan is for')
    need = st.radio('Choose a need to see where it is most common', list(NEEDS), format_func=lambda k: NEEDS[k][0],
                    horizontal=True, key='need')
    community_scene(summary.iloc[0], year, state, 'scene_disability', link=True)
    figure(states, f'Where difficulty {NEEDS[need][0].lower()} is most common', f'Plan for: {NEEDS[need][1].lower()}.',
           'bar', 'state', f'{need}_pct', lead=True, selected=state, pick=('state', STATES), key=f'need_{need}')
    readout(planner.readout_disability(ages))
    overall = rates_long(summary.assign(group='Selected survey'), 'group', DISABILITY.values())
    figure(overall, 'Prevalence by difficulty', 'Choose accessible formats, transport and assistance with community partners.',
           'bar', 'indicator', 'prevalence_pct', lead=True)
    figure(rates_long(ages, 'age_group', DISABILITY.values()), 'Difficulties by age group',
           'Test preparedness messages with people across age groups.', 'bar', 'age_group', 'prevalence_pct',
           'indicator', barmode='group', category_orders={'age_group': list(AGE)})
    figure(states, 'State disability ranking', 'Confirm differences locally before changing resource allocations.',
           'bar', 'state', 'any_disability_pct', lead=True, selected=state, pick=('state', STATES))
    figure(incomes, 'Mobility by household income', 'Consider the cost of accessing evacuation transportation.',
           'bar', 'income_group', 'mobility_pct', category_orders={'income_group': list(INCOME)})
    if not states.empty:
        matrix = states.head(15).set_index('state')[[f'{key}_pct' for key in DISABILITY.values()]]
        heat = px.imshow(matrix, x=[NAMES[x] for x in DISABILITY.values()], labels={'color': 'Prevalence (%)'},
                         aspect='auto', color_continuous_scale=SEQ)
        heat.update_traces(xgap=2, ygap=2, hovertemplate='<b>%{y}</b> · %{x}<br>%{z:.1f}% of adults<extra></extra>')
        heat.update_coloraxes(colorbar=dict(ticksuffix='%'))
        chart(heat, 'Disability profile by state', 'A single overall rate can hide differences in specific accessibility needs.',
              key='disability_heat')
        data_table(matrix.reset_index(), 'disability_heat')
    demographic = published_year('q06', year, 'All')
    demographic = demographic[demographic.indicator.isin(DISABILITY.values())].copy()
    demographic['indicator'] = demographic.indicator.map(NAMES)
    st.caption('Sex breakdown uses all available BRFSS geographies in the selected release.')
    figure(demographic, 'Difficulty prevalence by reported sex', 'Check whether outreach reaches groups across the survey.',
           'bar', 'indicator', 'prevalence_pct', 'segment', barmode='group')
    figure(states, 'Multiple disability by state', 'Practice coordination across accommodations.',
           'bar', 'state', 'multiple_pct', lead=True, selected=state, pick=('state', STATES))


def electricity(year, state, power, month):
    growth, totals, locations, trend, ranked, scatter = power
    annual = published_year('state_annual', year, state)
    power_cards(totals.iloc[0], growth)
    readout(planner.readout_electricity(locations, f'{calendar.month_name[month]} {year}'))
    state_map(locations, 'dependency_rate', 'Medicare electricity dependency by state',
              'Identify places to review equipment and utility contingency plans.', state)
    figure(locations, 'State count ranking', 'Published counts provide scale for local planning.',
           'bar', 'state', 'dependent', lead=True, selected=state, pick=('state', STATES))
    figure(trend, 'Within-year monthly trend', 'Check changing demand across the reporting year.',
           'line', 'date', 'dependent', markers=True)
    figure(ranked, 'Highest county rates · at least 1,000 beneficiaries', 'Compare rates with published counts before acting.',
           'bar', 'county_label', 'dependency_rate', lead=True)
    figure(scatter, 'County rate versus dependent count · up to 500 largest denominators',
           'Large count and high rate describe different planning considerations.',
           'scatter', 'dependent', 'dependency_rate', hover_name='county_label')
    if year == 2023:
        figure(annual.sort_values('annual_growth_pct', ascending=False).head(15),
               'Annual growth · December 2022 to December 2023', 'Validate large changes with local partners.',
               'bar', 'state', 'annual_growth_pct', lead=True, selected=state)
        figure(pick_state(published('q11'), state).head(15), 'December 2023 top-five county concentration',
               'Use concentration to organize county-level coordination.', 'bar', 'state', 'top5_share_pct', lead=True, selected=state)


def healthcare(year, state, survey):
    summary, states, _, incomes = survey
    survey_cards(summary.iloc[0])
    readout(planner.readout_healthcare(incomes))
    figure(states, 'Cost barriers by state', 'Bring local health providers into continuity planning.',
           'bar', 'state', 'cost_barrier_pct', lead=True, selected=state, pick=('state', STATES))
    figure(incomes, 'Cost barriers by income', 'Review affordable options for continued care.', 'bar', 'income_group',
           'cost_barrier_pct', category_orders={'income_group': list(INCOME)})
    st.caption('Disability-status comparison uses all geographies for the selected release.')
    figure(published_year('q17', year, 'All'), 'Cost barrier by disability status',
           'Coordinate financial navigation and accessible medical services.',
           'bar', 'disability_status', 'cost_barrier_pct')
    st.caption('The high-barrier segment uses state-level aggregates for the selected release.')
    figure(published_year('q16', year, state), 'States above both mobility and care-barrier medians',
           'Coordinate accessible transport and healthcare continuity plans.',
           'scatter', 'mobility_pct', 'cost_barrier_pct', hover_name='state')


def explorer(year, state):
    context = st.selectbox('Crisis context', list(CONTEXTS))
    indicators, planning = CONTEXTS[context]
    st.info('The explorer uses rules to highlight historical indicators. It does not predict incidents or impacts.')
    st.markdown(f'**Planning response** · {planning}')
    joint = published_year('integrated', year, state)
    st.caption('Matched state-year aggregates pair BRFSS survey release indicators with HHS December snapshots.')
    for key in indicators:
        label = NAMES.get(key, NAMES.get(key.removesuffix('_pct'), key) + ' (%)')
        figure(joint, label, '', 'bar', 'state', key, lead=True, selected=state, pick=('state', STATES))


@st.cache_data(show_spinner=False)
def county_geometry():
    path = Path(__file__).resolve().parent / 'assets' / 'counties.geojson'
    return json.loads(path.read_text(encoding='utf-8')) if path.is_file() else None


def clusters(state):
    scope = st.radio('Community model', ['County', 'State'], horizontal=True).lower()
    if not (GOLD / f'{scope}_model.json').exists():
        st.info('This model was unavailable after completeness checks.')
        return
    model = load(f'{scope}_model')
    assigned = published(f'{scope}_assignments')
    profiles = published(f'{scope}_profiles')
    selected = st.selectbox('Community profile', ['All', *sorted(profiles.profile)])
    filtered = pick_state(assigned, state)
    if selected != 'All':
        filtered = filtered[filtered.profile == selected]
    metrics_row([('Selected K', model['k'], model['selection']),
                 ('Silhouette', val(model['silhouette'], decimals=3), 'Spark squared-Euclidean silhouette.'),
                 ('Entities in filter', len(filtered), 'Assigned geographic entities.'),
                 ('Alternate-seed agreement', val(100 * model['seed_agreement'], '%', 1),
                  'Matches after best label mapping from the alternate run to the selected model.')])
    readout(planner.readout_clusters(profiles))
    scores = published(f'{scope}_scores')
    scores['selected'] = scores.k.eq(model['k']).map({True: 'Selected', False: 'Compared'})
    scores['k'] = scores.k.astype(str)
    figure(scores, 'Silhouette by K',
           'The highest score is not always chosen. A model needs at least three profiles when possible and no cluster under 1% of entities (and at least two entities), so the selected K can score below a smaller K.',
           'bar', 'k', 'silhouette', 'selected', color_discrete_map={'Selected': ACCENT, 'Compared': '#B8C0CA'})
    assignments = read(spark(), GOLD, f'{scope}_assignments')
    if state != 'All':
        assignments = assignments.filter(F.col('state') == state)
    if selected != 'All':
        assignments = assignments.filter(F.col('profile') == selected)
    sizes = frame(assignments.groupBy('profile').agg(F.count('*').alias('size')))
    figure(sizes, 'Community profile sizes', 'Use large recurring profiles to organize planning conversations.',
           'bar', 'profile', 'size')
    f1, f2 = ('avg_dependent', 'avg_rate') if scope == 'county' else ('mobility_pct', 'dependency_rate')
    label = 'county_label' if scope == 'county' else 'state'
    st.subheader('Geography')
    options = dict(log_x=True) if scope == 'county' else {}   # counties span several orders of magnitude, as in the notebook
    figure(filtered, 'Community profiles by two model features' + (' (log scale)' if options else ''),
           'Similar profiles can share planning examples.', 'scatter', f1, f2, 'profile', hover_name=label, **options)
    geo = county_geometry()
    if scope == 'county' and geo and not filtered.empty:
        available = {item['id'] for item in geo['features']}
        mappable = filtered[filtered.county_fips.isin(available)]
        if not mappable.empty:
            figure(mappable, 'County profiles by geography',
                   'Review contiguous areas for joint preparedness exercises.', 'map', color='profile',
                   geojson=geo, locations='county_fips')
            st.caption(f'{len(mappable):,} of {len(filtered):,} counties in this view have map outlines. '
                       'Outlines are unavailable for some workbook FIPS codes. The size and scatter charts retain those counties.')
    elif scope == 'state' and not filtered.empty:
        figure(filtered, 'State profiles by geography', 'Compare profiles before coordinating across states.',
               'map', color='profile', locations='state', locationmode='USA-states')
    centers = published(f'{scope}_centers').set_index('profile')
    heat = px.imshow(centers, aspect='auto', color_continuous_scale=['#0072B2', '#E6E8EB', ACCENT],
                     color_continuous_midpoint=0, labels={'color': 'Standardized center'})
    heat.update_traces(xgap=2, ygap=2, hovertemplate='<b>%{y}</b> · %{x}<br>%{z:+.2f} SD from the average<extra></extra>')
    chart(heat, 'Profile feature centers', 'Blue is below the modeled average and amber above it. '
          'Read names as relative comparisons to the modeled communities.', key='profile_centers')
    data_table(profiles, 'cluster_profiles')
    st.caption('Model scores, profile centers and profile means describe the full training data.')
    st.caption('Clustering uses both years for counties and 2023 for the supplementary state model. County inclusion requires 24 complete snapshots and a positive December 2022 baseline.')
    for row in profiles.itertuples():
        use = ('Review backup power capacity with utilities and local care providers.'
               if scope == 'county' else 'Review accessibility and power-continuity priorities with state partners.')
        st.markdown(f'**{row.profile}** · {row.size:,} geographies. {use}')


def quality_page():
    cleaning = published('cleaning')
    figure(cleaning.melt(id_vars='source', value_vars=['bronze', 'silver'], var_name='layer', value_name='records'),
           'Records before and after cleaning', 'Use actual retained coverage to judge how widely results apply.',
           'bar', 'source', 'records', 'layer', barmode='group')
    st.dataframe(published('inventory'), hide_index=True)
    group = st.selectbox('Outlier field', published('iqr').field.unique())
    selected = published('iqr').query('field == @group')
    fig = go.Figure()
    for row in selected.itertuples():
        fig.add_trace(go.Box(name=row.stage, q1=[row.q1], median=[row.median], q3=[row.q3],
                             lowerfence=[row.lower_whisker], upperfence=[row.upper_whisker],
                             marker_color=ACCENT if row.stage == 'Silver' else NEUTRAL))
    chart(fig, f'{group}: before and after validation', 'Extreme valid observations can signal legitimate local needs.')
    data_table(selected, 'iqr_selected')
    quality = published('quality')
    source = st.selectbox('Quality summary source', sorted(quality.source.unique()))
    data_table(quality[quality.source == source], 'quality_selected')
    st.markdown('BRFSS uses final raking weights for each valid indicator response. No design-adjusted intervals are calculated. '
                'HHS provides covered claims snapshots. Missing or unpublished counts are excluded from rate denominators where applicable. '
                'The state-year join uses December HHS snapshots and keeps each source’s denominator.')


def insights():
    st.caption('These findings use the full published analysis scope and are independent of sidebar filters.')
    for title, observation, action, stakeholder, limitation in findings():
        st.subheader(title)
        st.write(plain(observation))
        if action:
            st.markdown(plain(f'**{stakeholder}** · {action}'))
            st.caption(limitation)


def zip_drilldown(year, view):
    st.subheader('ZIP codes inside a county')
    labels = dict(zip(view.county_label, view.county_fips))
    choice = st.selectbox('County', list(labels), key='zip_county',
                          help='Choose from the counties you can reach. ZIP counts are published for every ZIP in the December snapshot.')
    ranked = planner.rank_zips(zip_snapshot(year, labels[choice]))
    if ranked.empty:
        st.info(f'No ZIP counts are published for {choice}.')
        return
    top = min(5, len(ranked))
    metrics_row([('ZIP codes', len(ranked), 'ZIP codes with a published December count.'),
                 ('Beneficiaries', val(ranked.dependent.sum()), 'Sum of published ZIP counts in this county.'),
                 (f'Top {top} ZIP share', val(planner.zip_concentration(ranked, top), '%', 1),
                  'Share of the county total held by its largest ZIP codes.')])
    figure(ranked, f'Largest ZIP codes in {choice}', 'ZIP counts show where to send teams inside a county.',
           'bar', 'zip', 'dependent', lead=True)
    st.dataframe(ranked[['rank', 'zip', 'dependent', 'medicare', 'dependency_rate', 'cumulative_share_pct']].rename(columns={
        'rank': 'Rank', 'zip': 'ZIP', 'dependent': 'Beneficiaries', 'medicare': 'Medicare beneficiaries',
        'dependency_rate': 'Rate (%)', 'cumulative_share_pct': 'Cumulative share (%)'}), hide_index=True, height=260,
        column_config={'Beneficiaries': st.column_config.NumberColumn(format='localized'),
                       'Medicare beneficiaries': st.column_config.NumberColumn(format='localized'),
                       'Rate (%)': st.column_config.NumberColumn(format='%.2f'),
                       'Cumulative share (%)': st.column_config.ProgressColumn(format='%.1f', min_value=0, max_value=100)})
    data_table(ranked[['zip', 'dependent', 'medicare', 'dependency_rate']], f'ZIP codes in {choice}')


def reliability_panel(state):
    test = load('backtest')
    st.subheader('Does a 2022 list still work in 2023?')
    st.caption(f'Backtest on {test["counties"]:,} counties with all twelve 2022 months published. One year pair only, so treat it as '
               'evidence of stability, not a guarantee. The forecast is a Spark MLlib linear regression fitted on '
               f'{test["train"]:,} counties and scored on {test["test"]:,} held-out counties.')
    top25 = next(r for r in test['volume_top_n'] if r['n'] == 25)
    best = test['models'][1]
    base = test['models'][0]
    metrics_row([('Rank agreement', val(test['volume_spearman'], decimals=3), 'Spearman correlation between the December 2022 and December 2023 county rankings by beneficiaries.'),
                 ('Top-25 overlap', val(100 * top25['overlap'], '%'), 'Share of the December 2023 top 25 counties already in the December 2022 top 25.'),
                 ('Forecast error', val(best['wape_pct'], '%', 1), f'Weighted absolute percentage error of the MLlib forecast on held-out counties. Repeating December 2022 scores {base["wape_pct"]:.1f}%.'),
                 ('Rate-ranking overlap, top 25', val(100 * next(r for r in test['rate_top_n'] if r['n'] == 25)['overlap'], '%'),
                  'Same check for the highest-rate ranking, counties with at least 1,000 Medicare beneficiaries.')])
    readout(planner.reliability_sentence(test))
    reach = pd.DataFrame(test['volume_top_n']).melt(id_vars='n', value_vars=['picked_share', 'best_share'], var_name='list',
                                                    value_name='share')
    reach['list'] = reach['list'].map({'picked_share': 'List built from 2022', 'best_share': 'Best possible list for 2023'})
    reach['n'] = reach.n.astype(str)
    figure(reach, 'Share of 2023 beneficiaries reached by the top N counties',
           'The two lists reach almost the same share, so the 2022 ranking lost little.', 'bar', 'n', 'share', 'list',
           barmode='group', color_discrete_map={'List built from 2022': NEUTRAL, 'Best possible list for 2023': ACCENT})
    st.dataframe(pd.DataFrame(test['models']).rename(columns={
        'model': 'Forecast', 'rmse': 'RMSE', 'mae': 'MAE', 'r2': 'R²', 'wape_pct': 'Weighted error (%)'}),
        hide_index=True, column_config={c: st.column_config.NumberColumn(format='%.3f') for c in ('RMSE', 'MAE', 'R²', 'Weighted error (%)')})
    st.subheader('Simulated range for a power outage')
    sim = load('simulation_states')
    place = 'the United States' if state == 'All' else state
    row = next(r for r in sim['rows'] if r['state'] == state) if any(r['state'] == state for r in sim['rows']) else None
    ranges = sim['ranges']
    st.caption(f'{sim["scenarios"]:,} simulated outages across every county, run in Spark. Each draws an outage length '
               f'({ranges["outage_hours"][0]} to {ranges["outage_hours"][1]} hours), backup runtime '
               f'({ranges["backup_runtime_hours"][0]} to {ranges["backup_runtime_hours"][1]} hours), no-backup share '
               f'({100 * ranges["no_backup_share"][0]:.0f}% to {100 * ranges["no_backup_share"][1]:.0f}%) and a severity, then '
               'scatters the share of each county without power around that severity. These ranges are assumptions, and the '
               'result is a floor because emPOWER covers Medicare beneficiaries only.')
    if row:
        metrics_row([('Beneficiaries in scope', val(row['dependent']), f'December 2023 published count for {place}.'),
                     ('Needing support, typical', val(row['p50']), 'Median across simulated outages.'),
                     ('Needing support, mild', val(row['p10']), '10th percentile: 9 in 10 simulated outages were worse.'),
                     ('Needing support, severe', val(row['p90']), '90th percentile: 1 in 10 simulated outages were worse.')])
    counties = published('simulation_counties')
    counties = counties if state == 'All' else counties[counties.state == state]
    top = counties.sort_values(['p50', 'county_fips'], ascending=[False, True]).head(10)
    top = top.assign(p10_to_p90=top.p10.map('{:,.0f}'.format) + ' to ' + top.p90.map('{:,.0f}'.format))
    figure(top, f'Typical beneficiaries needing support by county, {place}', 'Counties are ranked by the median across simulated outages.',
           'bar', 'county_label', 'p50', lead=True)
    view = top[['county_label', 'dependent', 'p50', 'p10_to_p90']].rename(columns={
        'county_label': 'County', 'dependent': 'Beneficiaries', 'p50': 'Typical', 'p10_to_p90': 'Mild to severe'})
    st.dataframe(view, hide_index=True, column_config={
        'Beneficiaries': st.column_config.NumberColumn(format='localized'),
        'Typical': st.column_config.NumberColumn(format='localized')})
    data_table(view, 'Simulated outage range by county')


def chat_facts():
    """Cached loaders the question tools use. The same tables the pages read, so answers match what is on screen."""
    return dict(counties=county_snapshot, zips=zip_snapshot, backtest=lambda: load('backtest'),
                sim_states=lambda: load('simulation_states'),
                integrated=lambda year: published('integrated').query('year == @year'),
                annual=lambda year: published('state_annual').query('year == @year'))


def llm_config():
    """Build the optional model config from the page controls. Returns (config, message)."""
    with st.expander('Connect a free language model (optional)'):
        st.caption('Without a model, a built-in keyword matcher picks the tool. With one, the model only chooses which tool '
                   'to run and with what settings. The answer text and every number still come from the data tools.')
        use = st.checkbox('Let a language model interpret my questions', key='llm_on',
                          help='Sends your question text to the provider you choose. Do not type personal details.')
        names = list(llm.PRESETS)
        provider = st.selectbox('Provider', names, key='llm_provider', disabled=not use)
        url, model, note = llm.PRESETS[provider]
        st.caption(f'{note} Free-tier model names change, so edit the model if it is rejected.')
        model = st.text_input('Model', model, key=f'llm_model_{provider}', disabled=not use)
        typed = st.text_input('API key', type='password', key='llm_key_widget', disabled=not use,
                              help='Kept in this browser session only. Never saved or shown.')
        if typed:
            st.session_state['llm_key'] = typed
        elif 'llm_key_widget' in st.session_state and not st.session_state['llm_key_widget']:
            st.session_state.pop('llm_key', None)
        with st.popover('Advanced', disabled=not use):
            url = st.text_input('Base URL (https only)', url, key=f'llm_url_{provider}')
        st.caption('Some free tiers may use prompts to improve their products. Questions that look like they contain contact '
                   'or address details are never sent.')
    if not use:
        return None
    key = st.session_state.get('llm_key') or os.getenv('ACCESSRESCUE_LLM_KEY', '')
    return llm.Config(url, model, key, key_is_typed=bool(st.session_state.get('llm_key')))


def ask_data(year):
    st.session_state.setdefault('chat', [])
    st.session_state.setdefault('breaker', llm.Breaker())
    top, thread, foot = st.container(), st.container(), st.container()
    with foot:
        st.markdown(f'<p class="notice">{html.escape(planner.BANNER.format(year=year))}</p>', unsafe_allow_html=True)
        config = llm_config()
    if not st.session_state['chat']:
        with top:
            st.markdown(HERO, unsafe_allow_html=True)
            columns = st.columns(3)
            for i, example in enumerate(assistant.EXAMPLES):
                if columns[i % 3].button(example, key=f'example_{i}', width='stretch'):
                    st.session_state['pending'] = example
        foot.caption('Answers are built from the saved Spark tables by fixed tools, so no number is generated by a model.')
    typed = st.chat_input('Ask about counties, outages, ZIP codes or how reliable the ranking is')
    question = st.session_state.pop('pending', None) or typed
    if question:
        with st.spinner('Reading the Spark tables'):
            result, note = llm.ask(question, chat_facts(), config, st.session_state['breaker'], default_year=year)
        st.session_state['chat'] = [*st.session_state['chat'],
                                    dict(role='user', text=question),
                                    dict(role='assistant', text=result.text, table=result.table, sources=result.sources,
                                         args=result.args, note=note, ok=result.ok)][-40:]
        st.rerun()
    with thread:
        chat_thread()
        if st.session_state['chat']:
            asked = {m['text'] for m in st.session_state['chat'] if m['role'] == 'user'}
            fresh = [(i, e) for i, e in enumerate(assistant.EXAMPLES) if e not in asked][:3]
            if fresh:
                st.markdown('<p class="next-label">Try next</p>', unsafe_allow_html=True)
                row = st.container(horizontal=True)
                for i, example in fresh:
                    row.button(example, key=f'next_{i}', on_click=st.session_state.__setitem__, args=('pending', example))
    if st.session_state['chat'] and foot.button('Clear conversation', key='clear_chat'):
        st.session_state['chat'] = []
        st.rerun()


def chat_thread():
    for message in st.session_state['chat']:
        with st.chat_message(message['role'], avatar=':material/auto_awesome:' if message['role'] == 'assistant' else None):
            if message['role'] == 'user':
                st.write(message['text'])
                continue
            long = message['text'].startswith('# ')
            if long:
                with st.expander('Briefing', expanded=True):
                    st.markdown(plain(re.sub(r'^(#+) ', lambda m: '#' * (len(m[1]) + 2) + ' ', message['text'], flags=re.M)))
                st.download_button('Download briefing (Markdown)', message['text'], 'accessrescue_briefing.md',
                                   on_click='ignore', key=f'dl_{id(message)}')
            else:
                st.markdown(plain(message['text']))
            if message.get('table') is not None:
                formats = {'Beneficiaries': 'localized', 'Medicare beneficiaries': 'localized', 'Beneficiaries needing support': 'localized',
                           'Check-in calls': 'localized', 'Rate (%)': '%.2f', 'Cumulative share (%)': '%.1f', 'Overlap (%)': '%.0f',
                           'Share reached by 2022 list (%)': '%.1f', 'Best possible (%)': '%.1f', 'Staff hours': '%.0f'}
                st.dataframe(message['table'], hide_index=True, column_config={
                    name: st.column_config.NumberColumn(format=fmt) for name, fmt in formats.items() if name in message['table']})
            if message['ok'] and message.get('args'):
                ran = ', '.join(f'{k}={v}' for k, v in message['args'].items() if k != 'tool')
                st.caption(f"Ran {message['args']['tool']}({ran}) · Sources: {'; '.join(message['sources'])}")
            if message.get('note'):
                st.caption(message['note'])


def action_planner(year, state):
    st.markdown(f'<p class="notice">{html.escape(planner.BANNER.format(year=year))}</p>', unsafe_allow_html=True)
    snapshot = county_snapshot(year)
    scope = snapshot if state == 'All' else snapshot[snapshot.state == state]
    place = 'the United States' if state == 'All' else state
    plan_tab, trust_tab, brief_tab = st.tabs(['Outreach and outage what-if', 'Reliability and range', 'State briefing'])
    with trust_tab:
        reliability_panel(state)
    with plan_tab:
        mode = st.radio('Rank counties by', planner.MODES, horizontal=True, key=f'mode_{state}',
                        help='Most beneficiaries shows scale. Highest rate shows intensity and skips counties with under 1,000 Medicare beneficiaries.')
        ranked, summary = planner.rank_counties(scope, mode)
        if ranked.empty:
            st.info(f'No county counts are published for {place}.')
            return
        most = len(ranked)
        reach = most if most < 2 else st.slider('Counties your teams can reach', 1, min(100, most), min(10, most),
                                               key=f'reach_{state}_{mode}')
        share = planner.coverage(ranked, summary['total'], reach)
        metrics_row([
            ('Counties reached', f'{reach} of {summary["counties"]}', 'Counties with a published beneficiary count.'),
            ('Beneficiaries in those counties', val(ranked.dependent.head(reach).sum()), 'Sum of published county counts, December snapshot.'),
            ('Share of published counts', val(share, '%', 1), f'Compared with all counties in {place} that publish a count.'),
            ('Counties not ranked', val(summary['excluded'] + summary['suppressed']),
             'Suppressed counts, plus counties under 1,000 Medicare beneficiaries when ranking by rate.')])
        readout(f'The first {reach} counties by {mode.lower()} hold {share:.0f}% of published power-dependent beneficiaries in {place}. '
                'Share and rate answer different questions, so check both before assigning teams.')
        view = ranked.head(reach)
        figure(view, f'Top counties by {mode.lower()}', 'Scale and rate answer different planning questions.',
               'bar', 'county_label', 'dependent' if mode == planner.VOLUME else 'dependency_rate', lead=True,
               selected=st.session_state.get('zip_county'), pick=('zip_county', list(view.county_label)))
        table = view[['rank', 'county_label', 'dependent', 'dependency_rate', 'cumulative_share_pct', 'profile', 'planning_prompt']].rename(columns={
            'rank': 'Rank', 'county_label': 'County', 'dependent': 'Beneficiaries', 'dependency_rate': 'Rate (%)',
            'cumulative_share_pct': 'Cumulative share (%)', 'profile': 'Community profile', 'planning_prompt': 'Planning prompt'})
        st.dataframe(table.drop(columns='Planning prompt'), hide_index=True, height=360, column_config={
            'Beneficiaries': st.column_config.NumberColumn(format='localized'),
            'Rate (%)': st.column_config.NumberColumn(format='%.2f'),
            'Cumulative share (%)': st.column_config.ProgressColumn(format='%.1f', min_value=0, max_value=100)})
        prompts = view.drop_duplicates('profile')[['profile', 'planning_prompt']]
        st.markdown('**Planning prompts by community profile.** Questions to take to partners, not findings from the data.')
        for row in prompts.itertuples():
            st.markdown(plain(f'- **{row.profile}** · {row.planning_prompt}'))
        zip_drilldown(year, view)
        st.download_button('Download ranked counties', table.to_csv(index=False), f'accessrescue_outreach_{state}_{year}.csv',
                           on_click='ignore', key='planner_csv')
        data_table(table, 'Outreach ranking')
        st.subheader('Outage what-if')
        st.caption(f'An illustration for {place}. Only the beneficiary count comes from emPOWER. Every other input is your assumption, and the result is a floor because emPOWER covers Medicare beneficiaries only.')
        one, two, three = st.columns(3)
        hours = one.slider('Outage length (hours)', 1, 168, 24, key='sc_hours')
        area = two.slider('Share of the area without power (%)', 5, 100, 50, 5, key='sc_area')
        no_backup = three.slider('Beneficiaries with no backup of their own (%)', 0, 100, 30, 5, key='sc_backup')
        four, five, six = st.columns(3)
        runtime = four.slider('Typical backup runtime (hours)', 1, 72, 8, key='sc_runtime')
        interval = five.slider('Check-in interval (hours)', 1, 24, 12, key='sc_interval')
        minutes = six.slider('Minutes per check-in call', 2, 30, 10, key='sc_minutes')
        result = planner.scenario(summary['total'], hours, area / 100, no_backup / 100, runtime, interval, minutes)
        central = result[result.Case == 'Central'].iloc[0]
        metrics_row([('Beneficiaries needing support (central)', val(central.exposed),
                      'Beneficiaries x area share x (no-backup share + backup share if the outage outlasts the backup runtime).'),
                     ('Check-in calls (central)', val(central.calls), 'Exposed beneficiaries x one call at the start of each check-in interval.'),
                     ('Staff hours (central)', val(central.staff_hours, decimals=1), 'Calls x minutes per call / 60.')])
        shown = result.rename(columns={'area': 'Area without power (%)', 'exposed': 'Beneficiaries needing support',
                                       'calls': 'Check-in calls', 'staff_hours': 'Staff hours'})
        shown['Area without power (%)'] = 100 * shown['Area without power (%)']
        st.caption('Low and High halve and raise by half the share of the area without power, the least certain input.')
        st.dataframe(shown, hide_index=True, column_config={
            'Area without power (%)': st.column_config.NumberColumn(format='%.0f'),
            'Beneficiaries needing support': st.column_config.NumberColumn(format='localized'),
            'Check-in calls': st.column_config.NumberColumn(format='localized'),
            'Staff hours': st.column_config.NumberColumn(format='localized')})
        data_table(shown, 'Outage what-if')
    with brief_tab:
        if state == 'All':
            st.info('Choose a state in the sidebar to build a briefing.')
            return
        text = assistant.briefing(chat_facts(), state, year).text
        st.markdown(plain(re.sub(r'^(#+) ', lambda m: '#' * (len(m[1]) + 2) + ' ', text, flags=re.M)))   # smaller headings under the page title
        st.download_button('Download briefing (Markdown)', text, f'accessrescue_briefing_{state}_{year}.md',
                           on_click='ignore', key='brief_md')


def stamp(page, year, state, age, income, month):
    """One mono line under the title that says what data and filters the page is showing."""
    active = FILTERS[page]
    parts = [SOURCES[page]]
    if page in SURVEY_PAGES or page == 'Preparedness explorer':
        parts[0] = parts[0].replace('BRFSS', f'BRFSS {year}', 1)
    if 'month' in active:
        parts.append(f'{calendar.month_name[month]} {year}')
    elif page in ('Electricity', 'Overview', 'Action planner', 'Ask the data'):
        parts.append(str(year))
    if 'state' in active and state != 'All':
        parts.append(state)
    if 'age' in active and age != 'All':
        parts.append(f'Age {age}')
    if 'income' in active and income != 'All':
        parts.append(f'Income {income}')
    st.markdown(f'<p class="stamp">{" · ".join(parts)}</p>', unsafe_allow_html=True)


def main():
    st.set_page_config(page_title='AccessRescue · Preparedness analytics', layout='wide')
    st.markdown(CSS, unsafe_allow_html=True)
    DATA.clear()
    if not (GOLD / 'county_model.json').exists():
        st.info('Run python pipeline.py from the project directory to build the data layers.')
        st.stop()
    st.sidebar.markdown(BRAND, unsafe_allow_html=True)
    page = st.sidebar.radio('Page', PAGES, label_visibility='collapsed')
    st.sidebar.markdown('<p class="side-label">Filters</p>', unsafe_allow_html=True)
    active = FILTERS[page]
    states = sorted(published('state_month').state.unique())
    STATES[:] = states

    def pick(label, options, key, applies, **kwargs):
        on = key in active
        return st.sidebar.selectbox(label, options, key=key, disabled=not on,
                                    help=applies if on else 'Not used on this page.', **kwargs)

    year = pick('Release year', [2023, 2022], 'year', 'Selects the BRFSS release and emPOWER year.')
    state = pick('State or territory', ['All', *states], 'state', 'Narrows cards and trends. State rankings keep every state and mark yours.')
    age = pick('Age group · BRFSS', ['All', *AGE], 'age', 'Applies to survey cards and charts.')
    income = pick('Household income · BRFSS', ['All', *INCOME], 'income', 'Applies to survey cards and charts.')
    month = pick('Reporting month · HHS', list(range(12, 0, -1)), 'month', 'Selects the emPOWER monthly snapshot.',
                 format_func=lambda x: calendar.month_name[x])
    with st.sidebar.expander('Display and accessibility', icon=':material/visibility:'):
        if st.toggle('Larger text', key='large_text', help='Raises the base text size by about 18 percent.'):
            st.markdown(LARGE_TEXT, unsafe_allow_html=True)
        contrast = st.toggle('High contrast', key='high_contrast', help='Black text, heavier borders and a plain background.')
        motion = st.toggle('Animated scene', value=True, key='motion',
                           help='Slow weather movement in the page illustration. Off also when your system asks for reduced motion.')
        scenario = st.selectbox('Scene', visuals.SCENARIOS, key='backdrop',
                                help='Illustration only. It sets the mood of the picture and does not change any data.')
    if contrast:
        st.markdown(HIGH_CONTRAST, unsafe_allow_html=True)
    else:
        st.markdown(backdrop_css(page, scenario, motion), unsafe_allow_html=True)
    if page == 'Ask the data':
        st.markdown(CHAT_CSS, unsafe_allow_html=True)
    st.title(page)
    stamp(page, year, state, age, income, month)
    narrowed = [k for k in ('state', 'age', 'income') if k in active and st.session_state.get(k, 'All') != 'All']
    if narrowed:
        st.button('Clear filters', key='clear_filters', icon=':material/filter_alt_off:', type='tertiary',
                  on_click=lambda: st.session_state.update({k: 'All' for k in narrowed}))
    st.markdown(f'<p class="tagline">{html.escape(TAGLINES[page])}</p>', unsafe_allow_html=True)
    with st.spinner('Reading the Spark tables'):
        if page in SURVEY_PAGES:
            s = survey_view(year, state, age, income)
        if page in ('Overview', 'Electricity'):
            p = power_view(year, state, month)
    if page == 'Overview':
        bundle = os.environ.get('ACCESSRESCUE_BUNDLE')
        if bundle and Path(bundle).is_file():
            st.download_button('Download project ZIP', Path(bundle).read_bytes(), 'AccessRescue.zip',
                               mime='application/zip', type='primary')
        earlier_s = survey_view(year - 1, state, age, income) if year == 2023 else None
        earlier_p = power_view(year - 1, state, month) if year == 2023 else None
        overview(year, state, month, s, p, earlier_s, earlier_p)
    elif page == 'Action planner':
        action_planner(year, state)
    elif page == 'Ask the data':
        ask_data(year)
    elif page == 'Disability':
        disability(year, state, s)
    elif page == 'Electricity':
        electricity(year, state, p, month)
    elif page == 'Healthcare':
        healthcare(year, state, s)
    elif page == 'Preparedness explorer':
        explorer(year, state)
    elif page == 'Community clusters':
        clusters(state)
    elif page == 'Data quality':
        quality_page()
    else:
        insights()
    data_panel()


if __name__ == '__main__':
    main()
