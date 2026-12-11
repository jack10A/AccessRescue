"""Original vector illustrations for the dashboard: a community panorama per page and portrait tiles per need.

Everything is drawn here as SVG text, so the app ships no image files and needs no network request.
"""
import base64
import random
from functools import lru_cache

PAPER = '#EDF1F5'
SKINS = ['#F1C9A5', '#C68E65', '#8D5A3B', '#5C3A27', '#E3B48C']
CLOTHES = ['#14B8A6', '#F59E0B', '#E6EEF7', '#FB7185', '#7DD3FC', '#A7F3D0']
NAVY = '#10263D'

SCENARIOS = ('Calm day', 'Power outage', 'Flood', 'Wildfire', 'Winter storm')   # illustration only; no scenario data exists
# sky top, horizon, building tint, windows lit share
SKY = {
    'Calm day': ('#1B3558', '#F0B27A', '#16304F', .55),
    'Flood': ('#14263F', '#6C8BA8', '#17304A', .5),
    'Hurricane': ('#141E33', '#5B6E88', '#14263F', .35),
    'Wildfire': ('#2A1C2D', '#E8742C', '#2A2438', .45),
    'Heatwave': ('#5A2E1B', '#F2A04C', '#4A2B22', .25),
    'Winter storm': ('#1D324B', '#B3C4D6', '#243C58', .5),
    'Power outage': ('#0A1422', '#1F3350', '#0F1F35', .06),
}


def uri(svg):
    return 'data:image/svg+xml;base64,' + base64.b64encode(svg.encode()).decode()


def figure(x, y, kind, skin, cloth, s=1.0, flip=False):
    """One flat figure with its feet at (x, y). Heads and clothes carry colour, accessories carry the story."""
    f = -1 if flip else 1
    out = [f'<g transform="translate({x} {y}) scale({s * f} {s})">']
    if kind == 'wheelchair':
        out.append(f'<circle cx="0" cy="-17" r="16" fill="none" stroke="#DCE6F0" stroke-width="3"/>'
                   f'<circle cx="0" cy="-17" r="2.5" fill="#DCE6F0"/><circle cx="21" cy="-5" r="5" fill="none" stroke="#DCE6F0" stroke-width="2.5"/>'
                   f'<rect x="-14" y="-58" width="4" height="26" rx="2" fill="#DCE6F0"/>'
                   f'<rect x="-12" y="-36" width="28" height="5" rx="2.5" fill="#DCE6F0"/>'
                   f'<rect x="-10" y="-54" width="17" height="22" rx="7" fill="{cloth}"/>'
                   f'<rect x="4" y="-36" width="19" height="7" rx="3.5" fill="{NAVY}"/><rect x="19" y="-36" width="6" height="22" rx="3" fill="{NAVY}"/>'
                   f'<circle cx="-2" cy="-65" r="7.5" fill="{skin}"/>')
    elif kind == 'elder':
        out.append(f'<g transform="rotate(10)"><rect x="-8" y="-52" width="17" height="30" rx="7" fill="{cloth}"/>'
                   f'<circle cx="2" cy="-60" r="7.5" fill="{skin}"/><path d="M-5 -66 q7 -8 14 0" fill="#E8EEF4"/></g>'
                   f'<rect x="-6" y="-24" width="5" height="24" rx="2" fill="{NAVY}"/><rect x="3" y="-24" width="5" height="24" rx="2" fill="{NAVY}"/>'
                   f'<path d="M14 -40 v40 M32 -40 v40 M14 -40 h18" stroke="#DCE6F0" stroke-width="3" fill="none" stroke-linecap="round"/>')
    else:
        out.append(f'<rect x="-7.5" y="-26" width="6" height="26" rx="3" fill="{NAVY}"/><rect x="1.5" y="-26" width="6" height="26" rx="3" fill="{NAVY}"/>'
                   f'<rect x="-10" y="-56" width="20" height="33" rx="8" fill="{cloth}"/><circle cx="0" cy="-65" r="7.5" fill="{skin}"/>')
        if kind == 'cane':
            out.append('<path d="M9 -40 L26 0" stroke="#F8FAFC" stroke-width="3" stroke-linecap="round"/>'
                       '<path d="M21 -14 L24 -8" stroke="#EF4444" stroke-width="3.2"/>'
                       '<circle cx="-4" cy="-66" r="0" fill="none"/><rect x="-6" y="-69" width="12" height="3.5" rx="1.7" fill="#0B1626" opacity=".75"/>')
        elif kind == 'signing':
            out.append(f'<path d="M9 -46 L21 -60" stroke="{skin}" stroke-width="5" stroke-linecap="round"/><circle cx="23" cy="-63" r="4" fill="{skin}"/>'
                       f'<path d="M-9 -46 L-19 -56" stroke="{skin}" stroke-width="5" stroke-linecap="round"/><circle cx="-21" cy="-59" r="4" fill="{skin}"/>'
                       '<circle cx="-8" cy="-64" r="2.6" fill="#2DD4BF"/>')
        elif kind == 'responder':
            out.append('<path d="M-9 -68 a9 9 0 0 1 18 0z" fill="#F59E0B"/><rect x="-11" y="-68" width="22" height="3" rx="1.5" fill="#F59E0B"/>'
                       '<rect x="-10" y="-44" width="20" height="5" fill="#FDE68A"/><rect x="-10" y="-36" width="20" height="3" fill="#FDE68A"/>')
        elif kind == 'child':
            out = [f'<g transform="translate({x} {y}) scale({s * f * .62} {s * .62})">'
                   f'<rect x="-7.5" y="-26" width="6" height="26" rx="3" fill="{NAVY}"/><rect x="1.5" y="-26" width="6" height="26" rx="3" fill="{NAVY}"/>'
                   f'<rect x="-10" y="-56" width="20" height="33" rx="8" fill="{cloth}"/><circle cx="0" cy="-66" r="9" fill="{skin}"/>']
    out.append('</g>')
    return ''.join(out)


def building(x, w, h, base, lit, rnd, y=380):
    out = [f'<rect x="{x}" y="{y - h}" width="{w}" height="{h}" fill="{base}"/>']
    for wy in range(y - h + 14, y - 22, 22):
        for wx in range(x + 8, x + w - 10, 16):
            on = rnd.random() < lit
            out.append(f'<rect x="{wx}" y="{wy}" width="7" height="10" rx="1" fill="{"#FCD34D" if on else "#FFFFFF"}" opacity="{.9 if on else .06}"/>')
    return ''.join(out)


def landmark(kind, x, lit):
    if kind == 'hospital':
        glow = '#FCD34D' if lit else '#FFFFFF'
        return (f'<rect x="{x}" y="250" width="150" height="130" rx="4" fill="#E6EEF7"/><rect x="{x + 54}" y="266" width="42" height="42" rx="6" fill="#EF4444"/>'
                f'<path d="M{x + 75} 272 v30 M{x + 60} 287 h30" stroke="#fff" stroke-width="8"/>'
                + ''.join(f'<rect x="{x + 12 + i * 28}" y="322" width="16" height="22" rx="2" fill="{glow}" opacity="{.95 if lit else .35}"/>' for i in range(5))
                + f'<rect x="{x + 58}" y="348" width="34" height="32" rx="3" fill="{NAVY}"/>')
    if kind == 'shelter':
        return (f'<path d="M{x} 380 L{x + 60} 322 L{x + 120} 380z" fill="#F59E0B"/><path d="M{x + 60} 322 L{x + 60} 380" stroke="#B45309" stroke-width="3"/>'
                f'<path d="M{x + 44} 380 v-22 q16 -14 32 0 v22z" fill="{NAVY}"/>')
    if kind == 'bus':
        return (f'<rect x="{x}" y="338" width="150" height="42" rx="9" fill="#14B8A6"/>'
                + ''.join(f'<rect x="{x + 12 + i * 32}" y="346" width="24" height="16" rx="3" fill="#E6FFFA"/>' for i in range(4))
                + f'<circle cx="{x + 34}" cy="380" r="10" fill="{NAVY}"/><circle cx="{x + 116}" cy="380" r="10" fill="{NAVY}"/>'
                f'<path d="M{x + 150} 380 l30 0 l-30 -14z" fill="#DCE6F0"/>')
    if kind == 'generator':
        return (f'<rect x="{x}" y="354" width="64" height="26" rx="4" fill="#F59E0B"/><rect x="{x + 8}" y="344" width="48" height="12" rx="3" fill="#B45309"/>'
                f'<path d="M{x + 36} 360 l-8 12 h8 l-4 10 12 -14 h-8z" fill="#FFF7E0"/>')
    if kind == 'pole':
        return (f'<path d="M{x} 380 V220" stroke="#08101C" stroke-width="7"/><path d="M{x - 26} 236 H{x + 26}" stroke="#08101C" stroke-width="6"/>')
    return ''


MOTION = """<style>
.fall {animation: fall 9s linear infinite;}
.rain {animation: fall 4s linear infinite;}
.sway {animation: sway 9s ease-in-out infinite alternate;}
.rise {animation: rise 11s linear infinite;}
@keyframes fall {from {transform: translateY(-440px);} to {transform: translateY(0);}}
@keyframes sway {from {transform: translateX(-60px);} to {transform: translateX(0);}}
@keyframes rise {from {transform: translateY(0); opacity: .9;} to {transform: translateY(-180px); opacity: 0;}}
@media (prefers-reduced-motion: reduce) {* {animation: none !important;}}
</style>"""


def falling(drops, cls):
    """A layer of drops drawn twice, 440px apart, so a 440px downward loop has no visible seam."""
    return f'<g class="{cls}">{drops}<g transform="translate(0 440)">{drops}</g></g>'


def weather(scenario, rnd):
    out = []
    if scenario == 'Flood':
        out.append(falling(''.join(f'<path d="M{(i * 53) % 1600} {(i * 37) % 440} l-8 22" stroke="#B8D4EA" stroke-width="1.6" opacity=".45"/>'
                                   for i in range(110)), 'rain'))
        out.append('<path class="sway" d="M-100 372 ' + 'q50 -12 100 0 ' + 't100 0 ' * 17 + 'V440 H-100z" fill="#4C7FA8" opacity=".78"/>')
    elif scenario == 'Hurricane':
        out += [f'<path d="M{(i * 71) % 1600} {(i * 41) % 320} l-26 16" stroke="#C7D7E8" stroke-width="1.6" opacity=".4"/>' for i in range(90)]
        out.append('<path d="M1180 150 a90 90 0 1 1 -60 84 M1180 150 a54 54 0 1 1 -40 50" stroke="#DCE6F0" stroke-width="5" fill="none" opacity=".35" stroke-linecap="round"/>')
    elif scenario == 'Wildfire':
        out.append('<ellipse cx="1180" cy="330" rx="420" ry="90" fill="#F97316" opacity=".38"/>')
        out += [f'<circle class="rise" style="animation-delay:-{rnd.random() * 11:.1f}s" cx="{rnd.randint(700, 1600)}" cy="{rnd.randint(200, 360)}" '
                f'r="{rnd.choice([1.5, 2, 2.5])}" fill="#FDBA74" opacity=".8"/>' for _ in range(60)]
        out.append('<ellipse cx="820" cy="120" rx="260" ry="40" fill="#3A2B3F" opacity=".5"/><ellipse cx="1300" cy="90" rx="300" ry="36" fill="#3A2B3F" opacity=".45"/>')
    elif scenario == 'Heatwave':
        out.append('<circle cx="1230" cy="210" r="110" fill="#FDE68A" opacity=".95"/><circle cx="1230" cy="210" r="170" fill="#FDBA74" opacity=".25"/>')
        out += [f'<path d="M{x} 352 q10 -8 20 0 t20 0 t20 0" stroke="#FFE8B0" stroke-width="2" fill="none" opacity=".4"/>' for x in range(900, 1500, 90)]
    elif scenario == 'Winter storm':
        out.append(falling(''.join(f'<circle cx="{rnd.randint(0, 1600)}" cy="{rnd.randint(0, 440)}" r="{rnd.choice([1.5, 2, 3])}" fill="#FFFFFF" opacity=".75"/>'
                                   for _ in range(160)), 'fall'))
        out.append('<path d="M0 384 q80 -16 160 -4 t160 0 t160 0 t160 0 t160 0 t160 0 t160 0 t160 0 t160 0 t160 0 V440 H0z" fill="#EAF2FA" opacity=".9"/>')
    elif scenario == 'Power outage':
        out += [f'<circle cx="{rnd.randint(0, 1600)}" cy="{rnd.randint(0, 150)}" r="1.4" fill="#fff" opacity=".7"/>' for _ in range(70)]
        out.append('<circle cx="1320" cy="90" r="34" fill="#E6EEF7" opacity=".85"/><path d="M1130 224 l-14 30 h18 l-10 28 30 -38 h-18 l12 -20z" fill="#F59E0B"/>')
    else:
        out.append('<circle cx="1180" cy="290" r="150" fill="#FDE9C4" opacity=".4"/><circle cx="1180" cy="300" r="64" fill="#FFF3D6" opacity=".9"/>')
    return ''.join(out)


CAST = {  # kind of page -> [(x, figure kind, scale)]. Text sits over the left 600px, so people stand on the right.
    'community': [(640, 'wheelchair', 1.1), (720, 'cane', 1.1), (800, 'signing', 1.1), (880, 'elder', 1.1), (950, 'responder', 1.15), (1000, 'child', 1.1)],
    'people': [(640, 'wheelchair', 1.25), (730, 'cane', 1.25), (820, 'signing', 1.25), (920, 'elder', 1.25), (990, 'standing', 1.25),
               (1060, 'child', 1.25), (1130, 'wheelchair', 1.25)],
    'power': [(700, 'responder', 1.2), (1080, 'wheelchair', 1.15), (1160, 'standing', 1.15), (1220, 'child', 1.1)],
    'health': [(640, 'wheelchair', 1.2), (730, 'standing', 1.2), (810, 'cane', 1.2), (900, 'elder', 1.2), (960, 'responder', 1.2)],
    'ops': [(640, 'responder', 1.25), (720, 'responder', 1.25), (800, 'standing', 1.25), (900, 'wheelchair', 1.2), (1240, 'signing', 1.2)],
    'explore': [(640, 'wheelchair', 1.1), (720, 'cane', 1.1), (800, 'responder', 1.15), (1120, 'elder', 1.1), (1200, 'signing', 1.1)],
    'quiet': [(900, 'wheelchair', 1.0), (980, 'standing', 1.0), (1050, 'cane', 1.0)],
}
LANDMARKS = {
    'community': [('hospital', 1060), ('shelter', 1300)], 'people': [('shelter', 1300)],
    'power': [('pole', 620), ('pole', 900), ('generator', 780), ('hospital', 1300)],
    'health': [('hospital', 1040), ('hospital', 1230)], 'ops': [('shelter', 1000), ('shelter', 1120), ('bus', 1330)],
    'explore': [('shelter', 900), ('pole', 1000), ('hospital', 1300)], 'quiet': [('hospital', 1120)],
}


@lru_cache(maxsize=64)
def scene(kind='community', scenario='Calm day', motion=True):
    """The page backdrop: 1600x440, fading into the paper colour at the bottom. motion=False draws the same picture still."""
    top, horizon, tint, lit = SKY.get(scenario, SKY['Calm day'])
    rnd = random.Random(7)
    parts = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 440" preserveAspectRatio="xMidYMin slice">'
             f'<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{top}"/><stop offset=".72" stop-color="{horizon}"/></linearGradient>'
             f'<linearGradient id="l" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="{top}" stop-opacity=".88"/>'
             f'<stop offset=".55" stop-color="{top}" stop-opacity=".6"/><stop offset="1" stop-color="{top}" stop-opacity="0"/></linearGradient>'
             f'<linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{PAPER}" stop-opacity="0"/><stop offset=".45" stop-color="{PAPER}" stop-opacity=".9"/>'
             f'<stop offset="1" stop-color="{PAPER}"/></linearGradient></defs>{MOTION if motion else ""}<rect width="1600" height="440" fill="url(#s)"/>',
             weather(scenario, rnd), '<g transform="translate(0 -44)">']
    x = -20
    while x < 1600:                                                  # far skyline, then near skyline
        w = rnd.randint(50, 110)
        parts.append(f'<rect x="{x}" y="{380 - rnd.randint(120, 230)}" width="{w}" height="260" fill="{tint}" opacity=".55"/>')
        x += w + rnd.randint(0, 12)
    x = 0
    while x < 1600:
        w = rnd.randint(60, 120)
        clear = any(abs(x + w / 2 - lx - 75) < 130 for _, lx in LANDMARKS.get(kind, []))
        if not clear:
            parts.append(building(x, w, rnd.randint(70, 170), tint, lit, rnd))
        x += w + rnd.randint(4, 24)
    parts.append(f'<rect y="378" width="1600" height="62" fill="#0B1726" opacity=".55"/>')
    parts.append(f'<rect x="-20" width="820" height="440" fill="url(#l)"/>')   # calm space for the page title and tagline
    if kind in ('power', 'explore'):
        parts.append('<path d="M620 238 Q760 276 900 238 T1180 238" stroke="#08101C" stroke-width="2.4" fill="none"/>')
    parts.extend(landmark(k, lx, lit > .2) for k, lx in LANDMARKS.get(kind, []))
    for i, (fx, fk, fs) in enumerate(CAST.get(kind, CAST['community'])):
        parts.append(figure(fx, 380, fk, SKINS[i % len(SKINS)], CLOTHES[(i * 2 + 1) % len(CLOTHES)], fs * 1.3, flip=i % 3 == 2))
    parts.append('</g><rect y="340" width="1600" height="100" fill="url(#f)"/></svg>')
    return ''.join(parts)


PORTRAITS = {  # need -> (background, figure kind, extra svg)
    'mobility': ('#14B8A6', 'wheelchair', '<path d="M20 112 h60" stroke="#fff" stroke-width="3" opacity=".5"/>'),
    'vision': ('#F59E0B', 'cane', '<circle cx="44" cy="40" r="20" fill="none" stroke="#fff" stroke-width="3" opacity=".6"/><circle cx="44" cy="40" r="6" fill="#fff" opacity=".6"/>'),
    'hearing': ('#6366F1', 'signing', '<path d="M30 40 q10 -14 22 0 q-4 16 -10 18" stroke="#fff" stroke-width="3" fill="none" opacity=".6"/>'),
    'cognitive': ('#EC4899', 'standing', '<g fill="#fff" opacity=".55"><circle cx="34" cy="34" r="6"/><circle cx="52" cy="48" r="6"/><circle cx="34" cy="62" r="6"/></g>'),
    'self_care': ('#0EA5E9', 'elder', '<path d="M24 36 h40 M24 50 h28" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".55"/>'),
    'independent_living': ('#84CC16', 'standing', '<path d="M24 60 l20 -18 l20 18 v20 h-40z" fill="none" stroke="#fff" stroke-width="3" opacity=".6"/>'),
}


@lru_cache(maxsize=16)
def portrait(need):
    bg, kind, extra = PORTRAITS[need]
    i = list(PORTRAITS).index(need)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 140" role="img"><rect width="200" height="140" fill="{bg}"/>'
            f'<circle cx="150" cy="40" r="46" fill="#fff" opacity=".14"/>{extra}'
            f'<rect y="112" width="200" height="28" fill="#0B1726" opacity=".35"/>'
            f'{figure(132, 118, kind, SKINS[i % 5], CLOTHES[(i * 2 + 3) % 6], 1.35)}</svg>')
