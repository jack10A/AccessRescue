"""Serve the AccessRescue web platform (web/dist) and its small data API. Standard library only.

    python webdata.py          # once, after the pipeline: exports the Gold layer for the browser
    cd web && npm install && npm run build
    python server.py           # http://127.0.0.1:8765

API (JSON):
    GET  /api/health                         -> {"ok": true, "llm": bool}
    POST /api/ask   {"question", "year"}     -> the Ask-the-data answer from assistant.py (the model, if any, only picks the tool)
    POST /api/zips  {"county_fips", "year"}  -> planner.rank_zips for one county's December ZIP codes
    POST /api/briefing {"state", "year"}     -> assistant.briefing, the Action planner's plain-text briefing
    POST /api/examples {}                    -> assistant.EXAMPLES and HELP

The data loaders are whatsapp_bot.Facts: the same pandas reads the WhatsApp bot uses, built without Spark.
"""
import json
import mimetypes
import os
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pandas as pd

import assistant
import llm
import planner
from whatsapp_bot import Facts

ROOT = Path(__file__).resolve().parent
DIST = ROOT / 'web' / 'dist'
MAX_BODY = 8_192
mimetypes.add_type('application/javascript', '.js')
mimetypes.add_type('application/json', '.json')
mimetypes.add_type('image/svg+xml', '.svg')


def table_json(frame):
    if frame is None:
        return None
    frame = frame.copy()
    for col in frame.columns:
        if pd.api.types.is_float_dtype(frame[col]):
            frame[col] = frame[col].astype(object).where(frame[col].notna(), None)
    return dict(columns=[str(c) for c in frame.columns], rows=json.loads(frame.to_json(orient='values')))


def llm_config():
    key = os.getenv('ACCESSRESCUE_LLM_KEY', '')
    if not key or os.getenv('ACCESSRESCUE_WEB_LLM') == '0':
        return None
    base, model, _ = llm.PRESETS.get(os.getenv('ACCESSRESCUE_LLM_PROVIDER', 'Groq'), llm.PRESETS['Groq'])
    return llm.Config(base, os.getenv('ACCESSRESCUE_LLM_MODEL', model), key, key_is_typed=False)


class Api:
    def __init__(self, facts=None, config=None):
        self.facts = facts if facts is not None else Facts()
        self.config = config
        self.breaker = llm.Breaker()

    def ask(self, body):
        question = str(body.get('question', '')).strip()[:500]
        year = body.get('year', 2023)
        year = int(year) if str(year) in {str(y) for y in assistant.YEARS} else 2023
        if not question:
            return dict(ok=False, text=assistant.HELP, sources=[], args={}, note='', table=None)
        result, note = llm.ask(question, self.facts, self.config, self.breaker, default_year=year)
        return dict(ok=result.ok, text=result.text, table=table_json(result.table), sources=result.sources,
                    args={k: v for k, v in result.args.items()}, note=note)

    def zips(self, body):
        fips = str(body.get('county_fips', ''))[:5]
        year = int(body.get('year', 2023)) if str(body.get('year', 2023)) in {str(y) for y in assistant.YEARS} else 2023
        if not fips.isdigit():
            return dict(ok=False, error='county_fips must be a five-digit FIPS code.')
        ranked = planner.rank_zips(self.facts['zips'](year, fips))
        cols = ['rank', 'zip', 'dependent', 'medicare', 'dependency_rate', 'share_pct', 'cumulative_share_pct']
        return dict(ok=True, county_fips=fips, year=year, table=table_json(ranked[cols] if len(ranked) else ranked.reindex(columns=cols)))

    def briefing(self, body):
        state = str(body.get('state', '')).strip().upper()
        year = int(body.get('year', 2023)) if str(body.get('year', 2023)) in {str(y) for y in assistant.YEARS} else 2023
        if len(state) != 2 or not state.isalpha():
            return dict(ok=False, error='state must be a two-letter postal code.')
        result = assistant.briefing(self.facts, state, year)
        return dict(ok=result.ok, text=result.text, state=state, year=year)

    def examples(self, body):
        return dict(ok=True, examples=list(assistant.EXAMPLES), help=assistant.HELP)


def make_handler(api, dist=DIST):
    routes = {'/api/ask': api.ask, '/api/zips': api.zips, '/api/briefing': api.briefing, '/api/examples': api.examples}

    class Handler(BaseHTTPRequestHandler):
        server_version = 'AccessRescue'

        def log_message(self, *args):   # no client addresses or request lines in the console
            pass

        def _send(self, status, body, content_type, cache='no-store'):
            self.send_response(status)
            self.send_header('Content-Type', content_type)
            self.send_header('Content-Length', str(len(body)))
            self.send_header('Cache-Control', cache)
            self.send_header('X-Content-Type-Options', 'nosniff')
            self.end_headers()
            self.wfile.write(body)

        def _json(self, status, payload):
            self._send(status, json.dumps(payload, ensure_ascii=False).encode('utf-8'), 'application/json; charset=utf-8')

        def do_GET(self):
            path = self.path.split('?', 1)[0].split('#', 1)[0]
            if path == '/api/health':
                return self._json(200, dict(ok=True, llm=api.config is not None))
            if path.startswith('/api/'):
                return self._json(404, dict(ok=False, error='Unknown endpoint.'))
            root = dist.resolve()
            target = (root / path.lstrip('/')).resolve()
            if root not in target.parents and target != root:
                return self._json(403, dict(ok=False, error='Forbidden.'))
            if target.is_dir():
                target = target / 'index.html'
            if not target.is_file():
                target = root / 'index.html'      # single-page app: unknown paths load the shell
            if not target.is_file():
                return self._send(503, b'web/dist is missing. Run: cd web && npm install && npm run build', 'text/plain; charset=utf-8')
            kind = mimetypes.guess_type(target.name)[0] or 'application/octet-stream'
            cache = 'public, max-age=31536000, immutable' if '/assets/' in target.as_posix() else 'no-cache'
            self._send(200, target.read_bytes(), kind, cache)

        def do_POST(self):
            handler = routes.get(self.path.split('?', 1)[0])
            if handler is None:
                return self._json(404, dict(ok=False, error='Unknown endpoint.'))
            length = int(self.headers.get('Content-Length') or 0)
            if length > MAX_BODY:
                return self._json(413, dict(ok=False, error='Request too large.'))
            try:
                body = json.loads(self.rfile.read(length) or b'{}')
                if not isinstance(body, dict):
                    raise ValueError
            except ValueError:
                return self._json(400, dict(ok=False, error='Send a JSON object.'))
            try:
                return self._json(200, handler(body))
            except Exception:   # never leak a traceback to the page
                return self._json(500, dict(ok=False, error='The data tools could not answer that request.'))

    return Handler


def main():
    llm.load_env()
    host = os.getenv('ACCESSRESCUE_WEB_HOST', '127.0.0.1')
    # Hosting services (Render, Hugging Face, Railway) say which port to use through PORT.
    port = int(os.getenv('ACCESSRESCUE_WEB_PORT') or os.getenv('PORT') or '8765')
    api = Api(config=llm_config())
    print('Loading December county and ZIP tables...', flush=True)
    api.facts.warm()
    if not DIST.is_dir():
        print('web/dist not found: the API runs, but build the site with  cd web && npm install && npm run build', file=sys.stderr)
    server = ThreadingHTTPServer((host, port), make_handler(api))
    print(f'AccessRescue web platform on http://{host}:{port}  (Ctrl+C to stop)', flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()
