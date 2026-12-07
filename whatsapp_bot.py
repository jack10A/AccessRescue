"""WhatsApp bot for AccessRescue, for the Twilio WhatsApp Sandbox. Standard library plus pandas, no Spark.

Run `python whatsapp_bot.py`, expose it with a tunnel and set the sandbox webhook (see docs/whatsapp.md).
Every answer comes from the data tools in assistant.py. The optional Groq model only chooses the tool (llm.py).
Message text and phone numbers are never logged.
"""
import base64
import functools
import hashlib
import hmac
import json
import os
import re
import secrets
import sys
import threading
import time
import urllib.request
from collections import OrderedDict, deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qsl, urlencode
from xml.sax.saxutils import escape

import pandas as pd

import assistant
import llm

GOLD = Path(__file__).resolve().parent / 'data' / 'gold'
MAX_BODY = 16_384
MAX_REPLY = 1_500
LLM_TIMEOUT = 8                      # Twilio gives a webhook 15 seconds
RATE_LIMIT, RATE_WINDOW = 10, 60
GREETINGS = {'hi', 'hello', 'hey', 'help', 'start', 'menu', '?', 'hola'}
WELCOME = (
    'AccessRescue helps emergency planners see where Medicare beneficiaries who depend on electric medical equipment live. '
    'Data is from December 2022 and 2023 and covers Medicare beneficiaries only, so figures are a floor. '
    'Your questions may be sent to Twilio, WhatsApp and the Groq model service. Do not send personal details.\n\n'
    'Try:\n- Which 5 counties in Texas should we contact first?\n- 48 hour outage in Ohio\n'
    '- Largest ZIP codes in Harris, TX\n- How reliable is the ranking?\n- Briefing for Georgia')
CONTROL = re.compile('[\x00-\x08\x0b\x0c\x0e-\x1f]')


# ---- data (pandas only) -----------------------------------------------------------------------------------------
def _json(name):
    return json.loads((GOLD / f'{name}.json').read_text(encoding='utf-8'))


class Facts(dict):
    """The same loader dict assistant.py gets from the dashboard, built without Spark and cached after the first read."""

    def __init__(self):
        super().__init__()
        self._lock = threading.Lock()
        self._counties, self._zips = {}, {}
        profiles = pd.DataFrame(_json('county_assignments'))[['county_fips', 'profile']]
        self.update(counties=self._county_snapshot, zips=self._zip_snapshot, backtest=lambda: _json('backtest'),
                    sim_states=lambda: _json('simulation_states'),
                    integrated=lambda year: pd.DataFrame(_json('integrated')).query('year == @year'),
                    annual=lambda year: pd.DataFrame(_json('state_annual')).query('year == @year'))
        self._profiles = profiles

    def _december(self, table, year, columns):
        frame = pd.read_parquet(GOLD / table, columns=['year', 'month', *columns])
        return frame[(frame.year == year) & (frame.month == 12)].drop(columns=['year', 'month'])

    def _county_snapshot(self, year):
        with self._lock:
            if year not in self._counties:
                rows = self._december('county_month', year, ['county_fips', 'county_label', 'state', 'dependent', 'medicare', 'dependency_rate'])
                self._counties[year] = rows.merge(self._profiles, on='county_fips', how='left')
            return self._counties[year]

    def _zip_snapshot(self, year, fips):
        with self._lock:
            if year not in self._zips:
                rows = self._december('zip_month', year, ['county_fips', 'zip', 'dependent', 'medicare', 'dependency_rate'])
                self._zips[year] = {key: group.drop(columns='county_fips') for key, group in rows.groupby('county_fips')}
            return self._zips[year].get(fips, pd.DataFrame(columns=['zip', 'dependent', 'medicare', 'dependency_rate']))

    def warm(self):
        for year in assistant.YEARS:
            self._county_snapshot(year)
            self._zip_snapshot(year, '')


# ---- Twilio signature ------------------------------------------------------------------------------------------
def sign(token, url, pairs):
    """Twilio's request signature: base64(HMAC-SHA1(token, url + every posted key and value, sorted by key))."""
    payload = url + ''.join(key + value for key, value in sorted(pairs))
    return base64.b64encode(hmac.new(token.encode(), payload.encode(), hashlib.sha1).digest()).decode()


def valid_signature(token, url, pairs, header):
    return bool(header) and hmac.compare_digest(sign(token, url, pairs), header)


# ---- reply text ------------------------------------------------------------------------------------------------
def to_plain(markdown):
    """WhatsApp shows raw Markdown, so turn the briefing into short plain lines."""
    lines = []
    for raw in markdown.splitlines():
        line = raw.strip().replace('`', '')
        if not line or set(line) <= set('|-: '):
            continue
        if line.startswith('|'):
            cells = [c.strip() for c in line.strip('|').split('|')]
            if cells[0].isdigit():
                line = f'{cells[0]}. {cells[1]} · {cells[2]} beneficiaries ({cells[4]} of state)'
            else:
                continue
        elif line.startswith('#'):
            line = line.lstrip('# ').strip()
            lines.append('')
        line = line.lstrip('> ').strip()
        lines.append(line)
    return '\n'.join(lines).strip()


def clip(text, footer):
    """Fit text and footer inside the message cap, cutting at a line boundary so the footer always survives."""
    room = MAX_REPLY - len(footer) - 2
    if len(text) > room:
        head = text[:room - 2]
        text = (head.rsplit('\n', 1)[0] if '\n' in head else head).rstrip() + '\n…'
    return f'{text}\n\n{footer}' if footer else text


def format_reply(result, note=''):
    args = result.args or {}
    text = to_plain(result.text) if result.text.startswith('# ') else result.text
    if not result.ok:
        return clip(text, '')
    year = args.get('year')
    footer = f'Data: December {year}, Medicare beneficiaries only (a floor).' if year else 'Medicare beneficiaries only (a floor).'
    if note.startswith('This looks like'):          # tells the sender nothing was passed on to the model
        footer = note + '\n' + footer
    return clip(text, footer)


def twiml(text):
    return ('<?xml version="1.0" encoding="UTF-8"?><Response><Message>' + escape(CONTROL.sub('', text))
            + '</Message></Response>').encode('utf-8')


class Limiter:
    """At most RATE_LIMIT messages per sender per RATE_WINDOW seconds. Senders are kept as salted hashes only."""

    def __init__(self, limit=RATE_LIMIT, window=RATE_WINDOW, clock=time.monotonic):
        self.limit, self.window, self.clock = limit, window, clock
        self.salt, self.seen, self.lock = secrets.token_bytes(16), {}, threading.Lock()

    def allow(self, sender):
        key = hashlib.sha256(self.salt + sender.encode()).hexdigest()
        now = self.clock()
        with self.lock:
            for stale in [k for k, q in self.seen.items() if not q or now - q[-1] > self.window]:
                del self.seen[stale]
            queue = self.seen.setdefault(key, deque())
            while queue and now - queue[0] > self.window:
                queue.popleft()
            if len(queue) >= self.limit:
                return False
            queue.append(now)
            return True


class Bot:
    def __init__(self, facts, token, public_url, config=None, breaker=None, transport=None, limiter=None):
        self.facts, self.token, self.public_url = facts, token, public_url
        self.config, self.breaker = config, breaker or llm.Breaker()
        self.transport = transport or functools.partial(llm.post_json, timeout=LLM_TIMEOUT)
        self.limiter = limiter or Limiter()
        self.sids, self.sid_lock = OrderedDict(), threading.Lock()

    def reply_for(self, body):
        text = (body or '').strip()
        if not text:
            return 'I can read text messages only. Send a question, or "help" for examples.'
        if re.sub(r'[^\w?]', '', text.lower()) in GREETINGS:
            return WELCOME
        result, note = llm.ask(text, self.facts, self.config, self.breaker, transport=self.transport)
        return format_reply(result, note)

    def handle(self, raw, headers):
        """Return (status, body bytes, content type). Never raises."""
        try:
            pairs = parse_qsl(raw.decode('utf-8', 'replace'), keep_blank_values=True)
            if self.token and not valid_signature(self.token, self.public_url, pairs, headers.get('X-Twilio-Signature', '')):
                return 403, b'forbidden', 'text/plain'
            form = dict(pairs)
            sid = form.get('MessageSid', '')
            with self.sid_lock:
                if sid and sid in self.sids:
                    return 200, twiml(self.sids[sid]), 'text/xml; charset=utf-8'
            if not self.limiter.allow(form.get('From', '')):
                return 200, twiml('You are sending messages quickly. Please wait a minute and try again.'), 'text/xml; charset=utf-8'
            reply = self.reply_for(form.get('Body', ''))
            if sid:
                with self.sid_lock:
                    self.sids[sid] = reply
                    while len(self.sids) > 500:
                        self.sids.popitem(last=False)
            return 200, twiml(reply), 'text/xml; charset=utf-8'
        except Exception:                                   # a generic apology beats Twilio error 11200
            return 200, twiml('Sorry, something went wrong. Please try again.'), 'text/xml; charset=utf-8'


def make_handler(bot):
    class Handler(BaseHTTPRequestHandler):
        timeout = 10

        def log_message(self, *args):          # the default logs client addresses and request lines
            pass

        def log_error(self, *args):
            pass

        def _send(self, status, body, content_type):
            self.send_response(status)
            self.send_header('Content-Type', content_type)
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            self._send(200, b'ok', 'text/plain')

        def do_POST(self):
            if self.path.split('?')[0] != '/whatsapp':
                return self._send(404, b'not found', 'text/plain')
            length = self.headers.get('Content-Length')
            if not length or not length.isdigit():
                return self._send(411, b'length required', 'text/plain')
            if int(length) > MAX_BODY:
                return self._send(413, b'too large', 'text/plain')
            raw = self.rfile.read(int(length))
            self._send(*bot.handle(raw, self.headers))

        def handle_error(self, *args):
            pass
    return Handler


SANDBOX_NUMBER = 'whatsapp:+14155238886'


def twilio_api(sid, token, method, path, data=None, timeout=20):
    """Minimal Twilio REST call with basic auth. Returns parsed JSON."""
    url = f'https://api.twilio.com/2010-04-01/Accounts/{sid}/{path}'
    body = urlencode(data).encode() if data else None
    request = urllib.request.Request(url, data=body, method=method, headers={
        'Authorization': 'Basic ' + base64.b64encode(f'{sid}:{token}'.encode()).decode(), 'User-Agent': 'AccessRescue/1.0'})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return json.loads(response.read().decode('utf-8'))


def poll_once(bot, api, seen, number=SANDBOX_NUMBER):
    """Answer new inbound messages found in the Twilio message log. `api(method, path, data)` returns parsed JSON.

    This needs no public URL and no webhook, so it works when the sandbox inbound URL cannot be saved.
    Returns how many messages were answered.
    """
    listing = api('GET', 'Messages.json?' + urlencode({'To': number, 'PageSize': 20}))
    answered = 0
    for message in reversed(listing.get('messages', [])):          # oldest first
        if message.get('direction') != 'inbound' or message['sid'] in seen:
            continue
        seen.add(message['sid'])
        sender = message.get('from', '')
        if not bot.limiter.allow(sender):
            reply = 'You are sending messages quickly. Please wait a minute and try again.'
        else:
            try:
                reply = bot.reply_for(message.get('body', ''))
            except Exception:
                reply = 'Sorry, something went wrong. Please try again.'
        api('POST', 'Messages.json', {'From': number, 'To': sender, 'Body': CONTROL.sub('', reply)})
        answered += 1
    return answered


def poll_forever(bot, sid, token, interval=3):
    api = lambda method, path, data=None: twilio_api(sid, token, method, path, data)
    seen = {m['sid'] for m in api('GET', 'Messages.json?' + urlencode({'To': SANDBOX_NUMBER, 'PageSize': 20})).get('messages', [])}
    print('Polling the Twilio message log every', interval, 'seconds. Messages sent before now are ignored.', flush=True)
    while True:
        try:
            poll_once(bot, api, seen)
        except Exception:
            pass                                            # a network blip should not stop the bot
        time.sleep(interval)


def build_config():
    key = os.getenv('ACCESSRESCUE_LLM_KEY', '')
    if key and os.getenv('ACCESSRESCUE_BOT_LLM') != '0':
        base, model, _ = llm.PRESETS.get(os.getenv('ACCESSRESCUE_LLM_PROVIDER', 'Groq'), llm.PRESETS['Groq'])
        return llm.Config(base, os.getenv('ACCESSRESCUE_LLM_MODEL', model), key, key_is_typed=False)
    return None


def run_poll(token):
    sid = os.getenv('TWILIO_ACCOUNT_SID', '')
    if not sid or not token:
        sys.exit('Set TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN in .env for --poll mode.')
    facts = Facts()
    facts.warm()
    config = build_config()
    print(f'AccessRescue WhatsApp bot in polling mode ({"model routing on" if config else "keyword matcher only"})', flush=True)
    poll_forever(Bot(facts, '', '', config), sid, token)


def main():
    llm.load_env()
    token, url = os.getenv('TWILIO_AUTH_TOKEN', ''), os.getenv('ACCESSRESCUE_BOT_URL', '')
    if '--poll' in sys.argv:
        return run_poll(token)
    insecure = os.getenv('ACCESSRESCUE_BOT_INSECURE') == '1'
    if not token and not insecure:
        sys.exit('Set TWILIO_AUTH_TOKEN (and ACCESSRESCUE_BOT_URL) so requests can be verified. '
                 'For local tests only, set ACCESSRESCUE_BOT_INSECURE=1 with no ACCESSRESCUE_BOT_URL.')
    if insecure and url:
        sys.exit('ACCESSRESCUE_BOT_INSECURE=1 cannot be combined with a public ACCESSRESCUE_BOT_URL.')
    if token and not url:
        sys.exit('Set ACCESSRESCUE_BOT_URL to the exact webhook URL shown in the Twilio console, for example https://abc.ngrok-free.app/whatsapp')
    key = os.getenv('ACCESSRESCUE_LLM_KEY', '')
    config = None
    if key and os.getenv('ACCESSRESCUE_BOT_LLM') != '0':
        base, model, _ = llm.PRESETS.get(os.getenv('ACCESSRESCUE_LLM_PROVIDER', 'Groq'), llm.PRESETS['Groq'])
        config = llm.Config(base, os.getenv('ACCESSRESCUE_LLM_MODEL', model), key, key_is_typed=False)
    facts = Facts()
    facts.warm()
    bot = Bot(facts, token, url, config)
    port = int(os.getenv('PORT', '5000'))
    print(f'AccessRescue WhatsApp bot on http://127.0.0.1:{port}/whatsapp '
          f'({"model routing on" if config else "keyword matcher only"}, signatures {"checked" if token else "NOT checked"})', flush=True)
    ThreadingHTTPServer(('127.0.0.1', port), make_handler(bot)).serve_forever()


if __name__ == '__main__':
    main()
