"""The interactive community scene: six people the plan is for, a responder who walks to whoever you pick.

Ported from the AccessRescue redesign canvas. It renders as a Streamlit v2 component (no iframe), so the
figures are real buttons on the page and a click can drive the dashboard's own controls.
"""

NEEDS = ('mobility', 'vision', 'hearing', 'cognitive', 'self_care', 'independent_living')

_SHADOW = '<ellipse cx="60" cy="196" rx="38" ry="5" fill="#000" opacity=".3"></ellipse>'
_RING = '<circle class="ring" cx="60" cy="110" r="84" fill="none" stroke="#FFC857" stroke-width="3" stroke-dasharray="3 8"></circle>'
_LEGS = ('<rect x="45" y="124" width="12" height="64" rx="6" fill="#13263B"></rect><rect x="63" y="124" width="12" height="64" rx="6" fill="#13263B"></rect>'
         '<rect x="41" y="184" width="19" height="9" rx="4.5" fill="#0B1726"></rect><rect x="60" y="184" width="19" height="9" rx="4.5" fill="#0B1726"></rect>')

FIGURES = {   # need -> (short label, accessible name, figure body)
    'mobility': ('Moving', 'Moving and climbing', (
        '<g class="wheel"><circle cx="56" cy="154" r="34" fill="none" stroke="#DCE6F0" stroke-width="5"></circle>'
        '<circle cx="56" cy="154" r="27" fill="none" stroke="#DCE6F0" stroke-width="1.5" opacity=".6"></circle>'
        '<path d="M56 122v64M24 154h64M33 131l46 46M79 131l-46 46" stroke="#DCE6F0" stroke-width="1.5" opacity=".7"></path>'
        '<circle cx="56" cy="154" r="4" fill="#DCE6F0"></circle></g>'
        '<rect x="30" y="76" width="7" height="50" rx="3.5" fill="#DCE6F0"></rect><rect x="34" y="120" width="52" height="8" rx="4" fill="#DCE6F0"></rect>'
        '<rect x="36" y="70" width="36" height="54" rx="16" fill="#0072B2"></rect><rect x="56" y="114" width="42" height="14" rx="7" fill="#13263B"></rect>'
        '<rect x="90" y="120" width="13" height="44" rx="6" fill="#13263B"></rect><rect x="88" y="162" width="28" height="9" rx="4.5" fill="#0B1726"></rect>'
        '<circle cx="104" cy="186" r="8" fill="#DCE6F0"></circle>'
        '<path d="M46 84C48 100 54 114 62 126" stroke="#0072B2" stroke-width="11" stroke-linecap="round" fill="none"></path>'
        '<circle cx="64" cy="129" r="5.5" fill="#C68E65"></circle>'
        '<g class="head"><circle cx="54" cy="50" r="16" fill="#C68E65"></circle>'
        '<path d="M38 48c0-12 8-19 17-19s16 6 16 16c-6-5-11-7-17-7s-11 3-16 10z" fill="#3B2A1E"></path>'
        '<circle class="eye" cx="61" cy="52" r="1.8" fill="#13263B"></circle></g>')),
    'vision': ('Seeing', 'Seeing', (
        _LEGS + '<rect x="38" y="68" width="44" height="64" rx="18" fill="#E69F00"></rect>'
        '<path d="M42 80C36 96 36 110 40 124" stroke="#E69F00" stroke-width="12" stroke-linecap="round" fill="none"></path>'
        '<circle cx="40" cy="127" r="6" fill="#8D5A3B"></circle>'
        '<path d="M78 80C88 92 92 100 92 106" stroke="#E69F00" stroke-width="12" stroke-linecap="round" fill="none"></path>'
        '<g class="cane"><line x1="93" y1="108" x2="108" y2="194" stroke="#F8FAFC" stroke-width="4" stroke-linecap="round"></line>'
        '<line x1="105" y1="168" x2="107" y2="180" stroke="#EF4444" stroke-width="4"></line></g>'
        '<circle cx="93" cy="108" r="6" fill="#8D5A3B"></circle>'
        '<g class="head"><circle cx="60" cy="46" r="17" fill="#8D5A3B"></circle>'
        '<path d="M43 44c0-12 8-19 18-19s17 7 17 18c-6-6-12-8-18-8s-12 2-17 9z" fill="#1F1A17"></path>'
        '<rect x="46" y="42" width="13" height="9" rx="3" fill="#0B1726"></rect><rect x="62" y="42" width="13" height="9" rx="3" fill="#0B1726"></rect>'
        '<rect x="58" y="44" width="5" height="2.5" fill="#0B1726"></rect></g>')),
    'hearing': ('Hearing', 'Hearing', (
        _LEGS + '<rect x="38" y="68" width="44" height="64" rx="18" fill="#009E73"></rect>'
        '<path d="M42 82C28 86 22 76 22 62" stroke="#009E73" stroke-width="12" stroke-linecap="round" fill="none"></path>'
        '<circle cx="22" cy="56" r="6" fill="#F1C9A5"></circle>'
        '<g class="wave"><path d="M80 82C94 80 99 70 99 56" stroke="#009E73" stroke-width="12" stroke-linecap="round" fill="none"></path>'
        '<circle cx="99" cy="50" r="6" fill="#F1C9A5"></circle>'
        '<path d="M108 40q6 8 0 16M113 36q9 12 0 24" stroke="#FFC857" stroke-width="2.5" fill="none" stroke-linecap="round"></path></g>'
        '<g class="head"><circle cx="60" cy="46" r="17" fill="#F1C9A5"></circle>'
        '<path d="M43 46c-2-14 6-22 17-22s20 8 17 22c-4-8-9-11-17-11s-13 3-17 11z" fill="#5A3A22"></path>'
        '<circle cx="60" cy="22" r="7" fill="#5A3A22"></circle><circle cx="77" cy="48" r="3.5" fill="#13263B"></circle>'
        '<circle class="eye" cx="66" cy="49" r="1.8" fill="#13263B"></circle></g>')),
    'cognitive': ('Deciding', 'Remembering and deciding', (
        _LEGS + '<rect x="38" y="68" width="44" height="64" rx="18" fill="#CC79A7"></rect>'
        '<path d="M42 80C36 96 36 110 40 124" stroke="#CC79A7" stroke-width="12" stroke-linecap="round" fill="none"></path>'
        '<circle cx="40" cy="127" r="6" fill="#C68E65"></circle>'
        '<path d="M78 82C88 96 90 108 88 118" stroke="#CC79A7" stroke-width="12" stroke-linecap="round" fill="none"></path>'
        '<g class="card"><rect x="82" y="82" width="30" height="40" rx="5" fill="#F8FAFC"></rect>'
        '<path d="M88 92h18M88 100h12" stroke="#13263B" stroke-width="2.5" stroke-linecap="round"></path>'
        '<circle cx="93" cy="112" r="5" fill="#009E73"></circle>'
        '<path d="M90.5 112l2 2 3-4" stroke="#fff" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"></path></g>'
        '<circle cx="88" cy="120" r="6" fill="#C68E65"></circle>'
        '<g class="head"><circle cx="60" cy="46" r="17" fill="#C68E65"></circle>'
        '<circle cx="46" cy="32" r="8" fill="#2A1B14"></circle><circle cx="60" cy="27" r="9" fill="#2A1B14"></circle>'
        '<circle cx="74" cy="32" r="8" fill="#2A1B14"></circle><circle cx="43" cy="44" r="6" fill="#2A1B14"></circle>'
        '<circle cx="77" cy="44" r="6" fill="#2A1B14"></circle>'
        '<circle class="eye" cx="54" cy="49" r="1.8" fill="#13263B"></circle><circle class="eye" cx="66" cy="49" r="1.8" fill="#13263B"></circle></g>')),
    'self_care': ('Self-care', 'Dressing and bathing', (
        '<rect x="42" y="124" width="12" height="64" rx="6" fill="#13263B"></rect><rect x="60" y="124" width="12" height="64" rx="6" fill="#13263B"></rect>'
        '<rect x="38" y="184" width="19" height="9" rx="4.5" fill="#0B1726"></rect><rect x="57" y="184" width="19" height="9" rx="4.5" fill="#0B1726"></rect>'
        '<g transform="rotate(7 58 130)"><rect x="34" y="70" width="44" height="64" rx="18" fill="#56B4E9"></rect>'
        '<path d="M56 74v56" stroke="#2D86B8" stroke-width="2"></path>'
        '<g class="head"><circle cx="56" cy="48" r="17" fill="#E3B48C"></circle>'
        '<path d="M39 46c-1-13 7-21 17-21s18 8 17 21c-4-7-9-10-17-10s-13 3-17 10z" fill="#E8EEF4"></path>'
        '<circle cx="51" cy="48" r="4.5" fill="none" stroke="#13263B" stroke-width="1.6"></circle>'
        '<circle cx="62" cy="48" r="4.5" fill="none" stroke="#13263B" stroke-width="1.6"></circle></g>'
        '<path d="M74 82C82 92 86 98 90 102" stroke="#56B4E9" stroke-width="12" stroke-linecap="round" fill="none"></path></g>'
        '<g class="walker"><path d="M84 100V186M108 100V186M84 100H108" stroke="#DCE6F0" stroke-width="4" stroke-linecap="round" fill="none"></path>'
        '<circle cx="84" cy="188" r="5" fill="#0B1726"></circle><circle cx="108" cy="188" r="5" fill="#0B1726"></circle>'
        '<circle cx="92" cy="102" r="6" fill="#E3B48C"></circle></g>')),
    'independent_living': ('Errands', 'Running errands alone', (
        _LEGS + '<rect x="38" y="68" width="44" height="64" rx="18" fill="#D55E00"></rect>'
        '<path d="M42 80C36 96 36 110 40 124" stroke="#D55E00" stroke-width="12" stroke-linecap="round" fill="none"></path>'
        '<circle cx="40" cy="127" r="6" fill="#5C3A27"></circle>'
        '<path d="M78 80C88 92 92 102 94 112" stroke="#D55E00" stroke-width="12" stroke-linecap="round" fill="none"></path>'
        '<g class="bag"><rect x="98" y="96" width="9" height="30" rx="4.5" fill="#E69F00" transform="rotate(14 102 110)"></rect>'
        '<path d="M86 126l4-10h22l4 10v32a4 4 0 0 1-4 4h-22a4 4 0 0 1-4-4z" fill="#F4E4C1"></path>'
        '<path d="M93 116c0-10 16-10 16 0" stroke="#13263B" stroke-width="2.5" fill="none"></path></g>'
        '<circle cx="95" cy="114" r="6" fill="#5C3A27"></circle>'
        '<g class="head"><circle cx="60" cy="46" r="17" fill="#5C3A27"></circle>'
        '<path d="M43 44c0-12 8-19 18-19s17 7 17 18c-6-5-12-7-18-7s-12 2-17 8z" fill="#14100E"></path>'
        '<circle class="eye" cx="54" cy="50" r="1.8" fill="#F1E6DA"></circle><circle class="eye" cx="66" cy="50" r="1.8" fill="#F1E6DA"></circle></g>'
        '<g class="house"><path d="M8 52l14-12 14 12v18h-28z" fill="none" stroke="#FFC857" stroke-width="3" stroke-linejoin="round"></path>'
        '<path d="M17 70V58h10v12" stroke="#FFC857" stroke-width="3" fill="none"></path></g>')),
}

RESPONDER = (
    '<svg class="rfig" viewBox="0 0 120 200" aria-hidden="true">' + _SHADOW +
    '<g class="leg-l"><rect x="46" y="124" width="12" height="64" rx="6" fill="#13263B"></rect>'
    '<rect x="42" y="184" width="19" height="9" rx="4.5" fill="#0B1726"></rect></g>'
    '<g class="leg-r"><rect x="62" y="124" width="12" height="64" rx="6" fill="#1B3350"></rect>'
    '<rect x="60" y="184" width="19" height="9" rx="4.5" fill="#0B1726"></rect></g>'
    '<path d="M42 80C36 96 36 110 40 124" stroke="#F59E0B" stroke-width="12" stroke-linecap="round" fill="none"></path>'
    '<circle cx="40" cy="127" r="6" fill="#C68E65"></circle>'
    '<rect x="38" y="68" width="44" height="64" rx="18" fill="#F59E0B"></rect>'
    '<rect x="38" y="92" width="44" height="7" fill="#FDE68A"></rect><rect x="38" y="106" width="44" height="5" fill="#FDE68A"></rect>'
    '<g class="r-arm"><path d="M78 80C90 90 94 100 96 110" stroke="#F59E0B" stroke-width="12" stroke-linecap="round" fill="none"></path>'
    '<rect x="90" y="104" width="22" height="28" rx="3" fill="#F8FAFC"></rect><path d="M95 113h12M95 120h8" stroke="#13263B" stroke-width="2" stroke-linecap="round"></path>'
    '<circle cx="96" cy="112" r="6" fill="#C68E65"></circle></g>'
    '<g class="head"><circle cx="60" cy="46" r="17" fill="#C68E65"></circle>'
    '<circle class="eye" cx="66" cy="49" r="1.8" fill="#13263B"></circle>'
    '<path d="M40 42a20 20 0 0 1 40 0z" fill="#FFC857"></path><rect x="37" y="39" width="46" height="5" rx="2.5" fill="#FFC857"></rect></g>'
    '</svg>')


def _avatar(i, key):
    short, name, body = FIGURES[key]
    return (f'<button type="button" class="av" data-k="{key}" style="--i:{i}" role="radio" aria-checked="false" tabindex="-1" '
            f'aria-label="{name}"><span class="badge">Check first</span><span class="bob">'
            f'<svg class="fig" viewBox="0 0 120 200" aria-hidden="true">{_SHADOW}{_RING}{body}</svg></span>'
            f'<span class="lab">{short}</span></button>')


HTML = (
    '<div class="ar">'
    '<div class="stage">'
    '<div class="sky"></div><div class="orb"></div><div class="weather" aria-hidden="true"></div>'
    '<div class="city" aria-hidden="true"></div><div class="scrim" aria-hidden="true"></div><div class="ground" aria-hidden="true"></div>'
    '<div class="top"><p class="eyebrow">Scene · illustration only</p>'
    '<div class="pills" role="group" aria-label="Scene"></div><p class="note" aria-live="polite"></p></div>'
    '<div class="crowd" role="radiogroup" aria-label="People the plan is for">'
    + ''.join(_avatar(i, k) for i, k in enumerate(NEEDS)) +
    '<div class="responder" aria-hidden="true"><p class="bubble"></p>' + RESPONDER + '</div>'
    '</div></div>'
    '<div class="detail" aria-live="polite">'
    '<div class="figure-box"><p class="count">Need <span class="n"></span> of 6</p><p class="big"></p><p class="big-note"></p></div>'
    '<div class="words"><h3 class="title"></h3><p class="action"></p>'
    '<p class="ask-label">Question for partners · not a finding</p><p class="ask"></p>'
    '<div class="steps"><button type="button" class="step prev">Previous</button><button type="button" class="step next">Next</button></div></div>'
    '</div></div>'
)

CSS = """
.ar{--lab:32px;--ink:#13263B;--muted:#56657A;--accent:#B45309;--gold:#FFC857;--ease:cubic-bezier(.2,.7,.3,1);font-family:inherit;color:var(--ink)}
.ar *{box-sizing:border-box}
.ar p,.ar h3{margin:0}
.ar button{font:inherit;color:inherit;cursor:pointer}
.stage{position:relative;overflow:hidden;height:clamp(320px,36vw,420px);border-radius:16px 16px 0 0;background:#1B3558}
.sky{position:absolute;inset:0;background:var(--sky);transition:background .8s ease}
.orb{position:absolute;transition:all .8s ease}
.city{position:absolute;left:0;right:0;bottom:36px;height:62%;display:flex;align-items:flex-end;gap:6px}
.bld{flex:0 0 auto;position:relative;background:var(--tint);transition:background .8s ease}
.bld i{position:absolute;left:8px;right:6px;top:12px;bottom:0;opacity:var(--lit);
  background:repeating-linear-gradient(90deg,#FCD34D 0 7px,transparent 7px 16px);transition:opacity .8s ease}
.bld b{position:absolute;left:8px;right:6px;top:12px;bottom:0;background:repeating-linear-gradient(0deg,transparent 0 10px,var(--tint) 10px 22px)}
.bld.hospital::after{content:'';position:absolute;left:50%;top:-28px;width:30px;height:30px;margin-left:-15px;border-radius:7px;
  background:#EF4444 url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20'%3E%3Cpath d='M10 3v14M3 10h14' stroke='%23fff' stroke-width='4'/%3E%3C/svg%3E") center/18px no-repeat}
.scrim{position:absolute;inset:0;background:linear-gradient(90deg,rgba(8,16,28,.72) 0%,rgba(8,16,28,.35) 40%,rgba(8,16,28,0) 65%)}
.ground{position:absolute;left:0;right:0;bottom:0;height:36px;background:rgba(7,16,28,.92)}
.top{position:absolute;left:24px;top:20px;right:24px;display:flex;flex-direction:column;gap:8px;max-width:520px;z-index:3}
.eyebrow{font-size:.8rem;color:#C9D4E2}
.pills{display:flex;flex-wrap:wrap;gap:8px}
.ar .pill{min-height:36px;padding:0 14px;border-radius:999px;border:1px solid rgba(255,255,255,.35);background:rgba(8,16,28,.45);color:#fff;font-size:.85rem;
  transition:background-color .15s ease,color .15s ease}
.ar .pill:hover{background:rgba(255,255,255,.18)}
.ar .pill[aria-pressed="true"]{background:#fff;color:var(--ink);border-color:#fff}
.note{font-size:.9rem;line-height:1.45;color:#E6EEF7;min-height:2.6em}
.weather{position:absolute;inset:0;pointer-events:none;z-index:1}
.p{position:absolute}
.p-rain{top:-20px;width:2px;height:18px;background:#B8D4EA;opacity:.55;animation:fall linear infinite}
.p-snow{top:-10px;width:5px;height:5px;border-radius:50%;background:#fff;opacity:.85;animation:fall linear infinite}
.p-ember{bottom:40px;width:3px;height:3px;border-radius:50%;background:#FDBA74;animation:rise ease-out infinite}
.p-star{width:2px;height:2px;border-radius:50%;background:#fff;opacity:.7}
@keyframes fall{to{transform:translateY(460px)}}
@keyframes rise{from{transform:translateY(0);opacity:.95}to{transform:translateY(-300px);opacity:0}}

.crowd{position:absolute;left:0;right:0;bottom:4px;display:flex;justify-content:flex-end;align-items:flex-end;gap:4px;padding:0 4% 0 38%;z-index:2}
.av{position:relative;flex:0 1 112px;min-width:44px;display:flex;flex-direction:column;align-items:center;background:none;border:0;padding:0;z-index:2}
.bob{display:block;width:100%;animation:breathe 4.2s ease-in-out infinite;animation-delay:calc(var(--i) * -.7s)}
.fig{width:100%;height:auto;display:block;overflow:visible;transition:transform .3s var(--ease),opacity .3s ease}
.av:hover .fig,.av:focus-visible .fig{transform:translateY(-6px)}
.av.sel .fig{transform:translateY(-10px) scale(1.08)}
.ring{opacity:0;transition:opacity .2s}
.av.sel .ring{opacity:.95}
.av.hot .ring{opacity:.55}
.badge{position:absolute;top:-6px;left:50%;transform:translateX(-50%);background:var(--gold);color:var(--ink);font-size:.72rem;font-weight:600;
  padding:2px 8px;border-radius:999px;opacity:0;white-space:nowrap;transition:opacity .2s;z-index:3}
.av.hot .badge{opacity:1}
.lab{height:var(--lab);display:flex;align-items:center;font-size:.8rem;color:#C9D4E2;border-bottom:3px solid transparent}
.av.sel .lab{color:#fff;font-weight:600;border-bottom-color:var(--gold)}
.av:focus-visible{outline:3px solid var(--gold);outline-offset:2px;border-radius:12px}
.head{transform-box:fill-box;transform-origin:50% 100%;animation:nod 6s ease-in-out infinite;animation-delay:calc(var(--i) * -1.3s)}
.eye{transform-box:fill-box;transform-origin:center;animation:blink 5s infinite;animation-delay:calc(var(--i) * -.9s)}
.wheel{transform-origin:56px 154px}
.cane{transform-origin:93px 108px}
.wave{transform-origin:80px 80px}
.av:hover .wheel,.av.sel .wheel{animation:spin 2.4s linear infinite}
.av:hover .cane,.av.sel .cane{animation:tap 1.3s ease-in-out infinite}
.av:hover .wave,.av.sel .wave{animation:wave 1s ease-in-out infinite}
.av:hover .card,.av.sel .card{animation:floaty 1.6s ease-in-out infinite}
.av:hover .walker,.av.sel .walker{animation:shuffle 1.4s ease-in-out infinite}
.av:hover .house,.av.sel .house,.av:hover .bag,.av.sel .bag{animation:floaty 1.6s ease-in-out infinite}
.av.hop .bob{animation:hop .55s var(--ease) 2}
.enter .av{animation:walkin 1.5s var(--ease) both;animation-delay:calc(var(--i) * 140ms)}
.enter .av .fig{animation:step .3s ease-in-out 5 alternate;animation-delay:calc(var(--i) * 140ms)}
.enter .av .wheel{animation:spin 1.5s var(--ease) 1;animation-delay:calc(var(--i) * 140ms)}

.responder{position:absolute;bottom:var(--lab);left:0;z-index:1;transition:left var(--walk,1.2s) ease-in-out}
.rfig{width:100%;height:auto;display:block;overflow:visible;transition:transform .2s ease}
.responder.left .rfig{transform:scaleX(-1)}
.leg-l{transform-box:fill-box;transform-origin:50% 0}
.leg-r{transform-box:fill-box;transform-origin:50% 0}
.responder.walking .leg-l{animation:swing .36s ease-in-out infinite alternate}
.responder.walking .leg-r{animation:swing .36s ease-in-out infinite alternate-reverse}
.responder.walking .rfig{animation:step .18s ease-in-out infinite alternate}
.r-arm{transform-box:fill-box;transform-origin:0 0}
.responder.here .r-arm{animation:note 1.4s ease-in-out infinite}
.bubble{position:absolute;bottom:100%;left:50%;transform:translate(-50%,-6px);background:#fff;color:var(--ink);font-size:.72rem;font-weight:600;
  padding:4px 10px;border-radius:10px;white-space:nowrap;opacity:0;transition:opacity .25s ease}
.bubble::after{content:'';position:absolute;left:50%;bottom:-5px;margin-left:-5px;border:5px solid transparent;border-bottom:0;border-top-color:#fff}
.responder.talk .bubble{opacity:1}

@keyframes breathe{0%,100%{transform:translateY(0)}50%{transform:translateY(-2px)}}
@keyframes nod{0%,88%,100%{transform:rotate(0)}92%{transform:rotate(-5deg)}96%{transform:rotate(3deg)}}
@keyframes blink{0%,94%,100%{transform:scaleY(1)}96%{transform:scaleY(.1)}}
@keyframes spin{to{transform:rotate(360deg)}}
@keyframes tap{0%,100%{transform:rotate(0)}50%{transform:rotate(-9deg)}}
@keyframes wave{0%,100%{transform:rotate(0)}50%{transform:rotate(-14deg)}}
@keyframes floaty{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}
@keyframes shuffle{0%,100%{transform:translateX(0)}50%{transform:translateX(3px)}}
@keyframes hop{0%,100%{transform:translateY(0)}40%{transform:translateY(-14px)}}
@keyframes walkin{from{transform:translateX(70vw);opacity:0}25%{opacity:1}to{transform:translateX(0);opacity:1}}
@keyframes step{from{transform:translateY(0)}to{transform:translateY(-3px)}}
@keyframes swing{from{transform:rotate(14deg)}to{transform:rotate(-14deg)}}
@keyframes note{0%,100%{transform:rotate(0)}50%{transform:rotate(-6deg)}}

.detail{display:flex;flex-wrap:wrap;gap:24px;background:#fff;border:1px solid rgba(19,38,59,.1);border-top:0;border-radius:0 0 16px 16px;padding:24px}
.figure-box{flex:0 1 260px;display:flex;flex-direction:column;gap:4px;padding:16px 20px;border-radius:12px;background:#F4F6F9}
.count{font-size:.85rem;color:var(--muted)}
.big{font-size:2.4rem;line-height:1.1;font-weight:600;color:var(--accent)}
.big-note{font-size:.85rem;line-height:1.45;color:var(--muted)}
.words{flex:1 1 320px;display:flex;flex-direction:column;gap:8px;min-width:0}
.title{font-size:1.5rem;line-height:1.2;font-weight:600}
.action{font-size:1rem;line-height:1.5;color:#2B3B50}
.ask-label{font-size:.8rem;font-weight:600;color:var(--muted);margin-top:4px}
.ask{font-size:.95rem;line-height:1.5}
.steps{display:flex;gap:8px;margin-top:8px}
.step{min-height:40px;padding:0 16px;border-radius:10px;border:1px solid rgba(19,38,59,.2);background:#fff;font-weight:500;font-size:.9rem;
  transition:background-color .15s ease,color .15s ease}
.step:hover{background:var(--ink);color:#fff}
.step:focus-visible,.pill:focus-visible{outline:3px solid var(--gold);outline-offset:2px}

.still *,.still *::before,.still *::after{animation:none !important;transition:none !important}
.still .weather{display:none}
.hc .detail,.hc .figure-box{border:2px solid #000}
.hc .count,.hc .big-note,.hc .ask-label{color:#000}
.hc .big{color:#7A3606}
@media (max-width:900px){.crowd{padding:0 3% 0 3%;justify-content:center}.top{right:24px}.scrim{background:linear-gradient(180deg,rgba(8,16,28,.75) 0%,rgba(8,16,28,0) 55%)}}
@media (max-width:640px){.ar{--lab:28px}.stage{height:360px}.lab{font-size:.7rem}.badge{font-size:.62rem;padding:1px 5px}.big{font-size:2rem}.detail{padding:16px;gap:16px}}
@media (prefers-reduced-motion:reduce){.ar *,.ar *::before,.ar *::after{animation:none !important;transition:none !important}.weather{display:none}}
"""

JS = r"""
const NEEDS = {
  mobility: {short: 'Moving', title: 'Moving and climbing', action: 'Step-free routes, accessible transport and trained lift help.',
    ask: 'Which accessible transport can reach households that cannot pay for it?', noun: 'mobility difficulty'},
  vision: {short: 'Seeing', title: 'Seeing', action: 'Audio and large-print alerts, guided evacuation, tactile signs.',
    ask: 'Do your alerts also reach people in audio and large print?', noun: 'vision difficulty'},
  hearing: {short: 'Hearing', title: 'Hearing', action: 'Visual alerts, captions and sign-language communication.',
    ask: 'Can a warning be understood with the sound off?', noun: 'hearing difficulty'},
  cognitive: {short: 'Deciding', title: 'Remembering and deciding', action: 'Plain language, familiar caregivers, quiet spaces.',
    ask: 'Is there a short plain-language version of every instruction?', noun: 'cognitive difficulty'},
  self_care: {short: 'Self-care', title: 'Dressing and bathing', action: 'Personal-care help while sheltering.',
    ask: 'Who provides personal care when people shelter away from home?', noun: 'self-care difficulty'},
  independent_living: {short: 'Errands', title: 'Running errands alone', action: 'Welfare checks and errand support.',
    ask: 'Which providers and community groups already reach people who live alone?', noun: 'independent-living difficulty'}
};
const KEYS = Object.keys(NEEDS);
const SCEN = {
  'Calm day': {sky: 'linear-gradient(180deg,#1B3558 0%,#F0B27A 78%)', tint: '#16304F', lit: .55, hot: [],
    note: 'A calm day. Choose a scene to see who to check on first.',
    orb: 'left:64%;top:38%;width:130px;height:130px;border-radius:50%;background:radial-gradient(circle,#FFF3D6 0 42%,rgba(253,233,196,.3) 43% 100%)'},
  'Power outage': {sky: 'linear-gradient(180deg,#0A1422 0%,#1F3350 78%)', tint: '#0F1F35', lit: .06, hot: ['mobility', 'self_care', 'independent_living'],
    note: 'Power outage. People who need daily help or depend on equipment at home come first.',
    orb: 'left:82%;top:10%;width:56px;height:56px;border-radius:50%;background:#E6EEF7;opacity:.85'},
  'Flood': {sky: 'linear-gradient(180deg,#14263F 0%,#6C8BA8 78%)', tint: '#17304A', lit: .5, hot: ['mobility', 'independent_living'],
    note: 'Flood. Step-free evacuation and errand support come first.', orb: 'display:none'},
  'Wildfire': {sky: 'linear-gradient(180deg,#2A1C2D 0%,#E8742C 78%)', tint: '#2A2438', lit: .45, hot: ['mobility', 'hearing', 'vision'],
    note: 'Wildfire. Warnings must reach people who cannot see, hear or move quickly.',
    orb: 'left:66%;top:46%;width:240px;height:110px;border-radius:50%;background:#F97316;opacity:.38'},
  'Winter storm': {sky: 'linear-gradient(180deg,#1D324B 0%,#B3C4D6 78%)', tint: '#243C58', lit: .5, hot: ['mobility', 'self_care', 'independent_living'],
    note: 'Winter storm. Closed roads and cold reach people who cannot manage alone.', orb: 'display:none'}
};
const rnd = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };

function store(key, value) {
  try { if (value === undefined) return window.sessionStorage.getItem(key); window.sessionStorage.setItem(key, value); } catch (e) { return null; }
  return null;
}

function controller(root) {
  const s = {sel: 'mobility', scen: null, stats: {}, place: '', link: false, motion: true, id: 'scene', trigger: null, picked: false};
  const stage = root.querySelector('.stage');
  const crowd = root.querySelector('.crowd');
  const avs = Array.from(root.querySelectorAll('.av'));
  const resp = root.querySelector('.responder');
  const bubble = root.querySelector('.bubble');
  const pills = root.querySelector('.pills');
  const weather = root.querySelector('.weather');
  let walkTimer = null;

  const city = root.querySelector('.city');
  for (let i = 0; i < 24; i++) {
    const b = document.createElement('div');
    b.className = 'bld' + (i === 9 ? ' hospital' : '');
    b.style.width = Math.round(54 + rnd(i, 5) * 56) + 'px';
    b.style.height = Math.round(30 + rnd(i, 6) * 70) + '%';
    b.style.setProperty('--litk', (0.4 + rnd(i, 7) * 1.3).toFixed(2));
    b.innerHTML = '<i></i><b></b>';
    city.appendChild(b);
  }

  Object.keys(SCEN).forEach((name) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'pill'; b.textContent = name; b.dataset.scen = name;
    b.addEventListener('click', () => setScen(name, true));
    pills.appendChild(b);
  });

  function setScen(name, hop) {
    if (!SCEN[name]) name = 'Calm day';
    const sc = SCEN[name];
    s.scen = name;
    root.style.setProperty('--sky', sc.sky);
    root.style.setProperty('--tint', sc.tint);
    root.querySelector('.orb').setAttribute('style', 'position:absolute;' + sc.orb);
    city.querySelectorAll('.bld').forEach((b) => {
      const lit = b.classList.contains('hospital') ? .95 : Math.min(1, sc.lit * parseFloat(b.style.getPropertyValue('--litk')));
      b.style.setProperty('--lit', lit.toFixed(2));
    });
    root.querySelector('.note').textContent = sc.note;
    pills.querySelectorAll('.pill').forEach((p) => p.setAttribute('aria-pressed', String(p.dataset.scen === name)));
    weather.innerHTML = '';
    const make = (cls, count, dmin, dspan) => {
      for (let i = 0; i < count; i++) {
        const d = document.createElement('div');
        const dur = dmin + rnd(i, 3) * dspan;
        d.className = 'p ' + cls;
        d.style.left = Math.round(rnd(i, 1) * 100) + '%';
        if (cls === 'p-star') d.style.top = Math.round(rnd(i, 2) * 40) + '%';
        d.style.animationDuration = dur.toFixed(2) + 's';
        d.style.animationDelay = (-rnd(i, 2) * dur).toFixed(2) + 's';
        weather.appendChild(d);
      }
    };
    if (name === 'Flood') make('p-rain', 44, .7, .6);
    if (name === 'Winter storm') make('p-snow', 38, 6, 5);
    if (name === 'Wildfire') make('p-ember', 30, 3, 4);
    if (name === 'Power outage') make('p-star', 40, 1, 1);
    avs.forEach((a) => {
      const hot = sc.hot.indexOf(a.dataset.k) >= 0;
      a.classList.toggle('hot', hot);
      if (hot && hop && s.motion) {
        a.classList.remove('hop'); void a.offsetWidth; a.classList.add('hop');
      }
    });
  }

  function size() {
    const w = avs[0].getBoundingClientRect().width || 80;
    resp.style.width = Math.round(w * .82) + 'px';
  }

  function targetX(k) {
    const a = avs.find((x) => x.dataset.k === k);
    const crowdBox = crowd.getBoundingClientRect();
    const box = a.getBoundingClientRect();
    const w = resp.getBoundingClientRect().width;
    let x = box.left - crowdBox.left + box.width * .62;
    if (x + w > crowdBox.width) x = box.left - crowdBox.left - w * .55;   // no room on the right: stand on the left
    return Math.max(0, x);
  }

  function walkTo(k, animate) {
    size();
    const to = targetX(k);
    const from = parseFloat(resp.style.left);
    clearTimeout(walkTimer);
    const name = NEEDS[k].short.toLowerCase();
    if (!animate || !s.motion || isNaN(from)) {
      resp.style.setProperty('--walk', '0s');
      resp.style.left = to + 'px';
      resp.classList.remove('walking', 'left');
      resp.classList.add('here', 'talk');
      bubble.textContent = 'Checking in';
      return;
    }
    const dist = Math.abs(to - from);
    const secs = Math.min(2.2, .45 + dist / 320);
    resp.classList.toggle('left', to < from);
    resp.classList.remove('here');
    resp.classList.add('walking', 'talk');
    bubble.textContent = 'On my way';
    resp.style.setProperty('--walk', secs.toFixed(2) + 's');
    void resp.offsetWidth;
    resp.style.left = to + 'px';
    walkTimer = setTimeout(() => {
      resp.classList.remove('walking', 'left');
      resp.classList.add('here');
      bubble.textContent = 'Checking in';
    }, secs * 1000);
  }

  function render() {
    const k = s.sel, n = NEEDS[k];
    avs.forEach((a) => {
      const on = a.dataset.k === k;
      a.classList.toggle('sel', on);
      a.setAttribute('aria-checked', String(on));
      a.tabIndex = on ? 0 : -1;
    });
    root.querySelector('.n').textContent = KEYS.indexOf(k) + 1;
    const v = s.stats[k];
    root.querySelector('.big').textContent = (v === null || v === undefined) ? '—' : v.toFixed(1) + '%';
    root.querySelector('.big-note').textContent = (v === null || v === undefined)
      ? 'No published estimate for these filters.' : 'of ' + s.place + ' report ' + n.noun + '. Weighted BRFSS estimate.';
    root.querySelector('.title').textContent = n.title;
    root.querySelector('.action').textContent = n.action;
    root.querySelector('.ask').textContent = n.ask;
  }

  function select(k, fromUser) {
    if (!NEEDS[k]) return;
    const moved = k !== s.sel;
    s.sel = k;
    render();
    if (moved || fromUser) walkTo(k, true);
    if (fromUser && s.link && s.trigger) s.trigger('picked', k);
  }

  avs.forEach((a, i) => {
    a.addEventListener('click', () => select(a.dataset.k, true));
    a.addEventListener('keydown', (e) => {
      const d = {ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1}[e.key];
      if (!d) return;
      e.preventDefault();
      const next = avs[(i + d + avs.length) % avs.length];
      next.focus();
      select(next.dataset.k, true);
    });
  });
  const go = (d) => () => select(KEYS[(KEYS.indexOf(s.sel) + d + KEYS.length) % KEYS.length], true);
  root.querySelector('.prev').addEventListener('click', go(-1));
  root.querySelector('.next').addEventListener('click', go(1));

  const ro = new ResizeObserver(() => walkTo(s.sel, false));
  ro.observe(stage);

  let started = false;
  function update(data) {
    s.stats = data.stats || {};
    s.place = data.place || 'adults';
    s.link = !!data.link;
    s.id = data.id || 'scene';
    s.motion = data.motion !== false && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    root.classList.toggle('still', !s.motion);
    root.classList.toggle('hc', !!data.contrast);
    if (data.scenario && data.scenario !== s.sceneFromSidebar) {
      s.sceneFromSidebar = data.scenario;
      setScen(data.scenario, started);
    } else if (!s.scen) {
      setScen('Calm day', false);
    }
    if (data.selected && NEEDS[data.selected] && data.selected !== s.sel) {
      s.sel = data.selected;
      if (started) walkTo(s.sel, true);
    }
    render();
    if (!started) {
      started = true;
      const seen = store('accessrescue-entered-' + s.id);
      if (s.motion && !seen) {
        store('accessrescue-entered-' + s.id, '1');
        root.classList.add('enter');
        size();
        resp.style.setProperty('--walk', '0s');
        resp.style.left = (crowd.getBoundingClientRect().width + 20) + 'px';
        setTimeout(() => { root.classList.remove('enter'); walkTo(s.sel, true); }, 1500 + avs.length * 140);
      } else {
        requestAnimationFrame(() => walkTo(s.sel, false));
      }
    }
  }
  return {update, cleanup: () => { ro.disconnect(); clearTimeout(walkTimer); }, set trigger(f) { s.trigger = f; }};
}

export default function (component) {
  const {data, parentElement, setTriggerValue} = component;
  const root = parentElement.querySelector('.ar');
  if (!root) return;
  if (!root.__ctl) root.__ctl = controller(root);
  root.__ctl.trigger = setTriggerValue;
  root.__ctl.update(data || {});
}
"""
