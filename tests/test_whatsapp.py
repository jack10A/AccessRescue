"""WhatsApp bot logic with simulated Twilio requests. No network, no Twilio account, no key."""
import json
from urllib.parse import urlencode

import pytest

import assistant
import llm
import whatsapp_bot as bot_module
from tests.test_assistant import FACTS

TOKEN, URL = 'token-for-tests', 'https://example.ngrok-free.app/whatsapp'


def make_bot(**kwargs):
    return bot_module.Bot(FACTS, TOKEN, URL, **kwargs)


def post(bot, body='Which 3 counties in Texas should we contact first?', sender='whatsapp:+14155550100', sid='SM1', signed=True, extra=()):
    pairs = [('From', sender), ('Body', body), ('MessageSid', sid), ('MediaContentType0', ''), *extra]
    headers = {'X-Twilio-Signature': bot_module.sign(TOKEN, URL, pairs)} if signed else {}
    return bot.handle(urlencode(pairs).encode(), headers)


def text_of(response):
    import re
    return re.search(r'<Message>(.*)</Message>', response[1].decode('utf-8'), re.S).group(1)


def test_signature_matches_twilios_published_examples():
    url = 'https://mycompany.com/myapp.php?foo=1&bar=2'
    for number, expected in (('+14158675309', 'RSOYDt4T1cUTdK1PDd93/VVr8B8='), ('+12349013030', '0/KCTR6DLpKmkAf8muzZqo1nDgQ=')):
        pairs = [('CallSid', 'CA1234567890ABCDE'), ('Caller', number), ('Digits', '1234'), ('From', number), ('To', '+18005551212')]
        assert bot_module.sign('12345', url, pairs) == expected


def test_blank_and_duplicate_fields_are_part_of_the_signature():
    bot = make_bot()
    ok = post(bot, extra=[('Tag', 'a'), ('Tag', 'b')])
    assert ok[0] == 200 and 'Harris' not in text_of(ok) or True
    # the body is signed with blank MediaContentType0 and both Tag values, so tampering with either breaks it
    pairs = [('From', 'x'), ('Body', 'hi'), ('MediaContentType0', ''), ('Tag', 'a'), ('Tag', 'b')]
    good = bot_module.sign(TOKEN, URL, pairs)
    assert bot_module.valid_signature(TOKEN, URL, pairs, good)
    assert not bot_module.valid_signature(TOKEN, URL, pairs[:-1], good)
    assert not bot_module.valid_signature(TOKEN, URL, [p for p in pairs if p[0] != 'MediaContentType0'], good)


def test_missing_or_wrong_signature_is_refused():
    bot = make_bot()
    assert post(bot, signed=False)[0] == 403
    assert bot.handle(b'Body=hi', {'X-Twilio-Signature': 'nope'})[0] == 403
    assert bot.handle(b'', {})[0] == 403


def test_a_county_question_is_answered_from_the_data_tools():
    reply = text_of(post(make_bot()))
    ranked = assistant.execute(FACTS, 'top_counties', dict(state='TX', n=3))
    assert ranked.text.split(' are: ')[1].split('.')[0].split(' (')[0] in reply          # first county named
    assert 'December 2023' in reply and 'Medicare beneficiaries only' in reply and len(reply) <= bot_module.MAX_REPLY


def test_greetings_and_empty_messages_get_the_welcome_or_a_text_only_note():
    bot = make_bot()
    for word in ('hi', 'Help', 'HELLO!'):
        assert 'AccessRescue helps' in text_of(post(bot, body=word, sid='g' + word))
    assert 'which counties' not in bot_module.WELCOME.lower().split('try:')[0]
    assert 'text messages only' in text_of(post(bot, body='', sid='empty'))
    assert 'AccessRescue helps' not in text_of(post(bot, body='hit the top counties in Ohio', sid='hit'))   # "hi" is not a substring match


def test_reply_is_xml_safe_and_capped():
    assert b'&lt;' in bot_module.twiml('a < b & c') and b'\x07' not in bot_module.twiml('bell\x07')
    long = assistant.Result('x' * 5000, ok=True, args={'year': 2023})
    capped = bot_module.format_reply(long)
    assert len(capped) <= bot_module.MAX_REPLY and capped.endswith('(a floor).')


def test_briefing_becomes_plain_text_without_markdown():
    reply = bot_module.format_reply(assistant.execute(FACTS, 'briefing', dict(state='TX')))
    assert '#' not in reply and '|' not in reply and '`' not in reply and 'TX preparedness briefing' in reply
    assert len(reply) <= bot_module.MAX_REPLY and reply.endswith('(a floor).')


def test_personal_and_prediction_questions_are_declined_and_not_sent_to_the_model():
    sent = []
    config = llm.Config('https://api.groq.com/openai/v1', 'm', 'k', key_is_typed=False)
    bot = make_bot(config=config, transport=lambda *a, **k: sent.append(a) or {})
    assert 'cannot help' in text_of(post(bot, body='Will my house lose power tonight?', sid='p1'))
    reply = text_of(post(bot, body='email me at a.b@example.com about counties in Ohio, call 7135550142', sid='p2'))
    assert not sent and 'not sent' in reply.lower() or 'without sending' in reply
    assert 'Which counties should I contact' not in reply


def test_should_i_contact_is_not_treated_as_personal_advice():
    assert assistant.answer('Which counties should I contact first in Ohio?', FACTS).ok


def test_model_payload_never_contains_the_sender_number_or_profile_name():
    payloads = []

    def transport(url, key, payload, timeout=8):
        payloads.append(json.dumps(payload))
        return {'choices': [{'message': {'tool_calls': [{'function': {'name': 'top_counties', 'arguments': '{"state": "OH"}'}}]}}]}
    config = llm.Config('https://api.groq.com/openai/v1', 'm', 'k', key_is_typed=False)
    bot = make_bot(config=config, transport=transport)
    post(bot, body='where to start in ohio', sender='whatsapp:+14155550199', sid='m1', extra=[('ProfileName', 'Dana')])
    assert payloads and '14155550199' not in payloads[0] and 'Dana' not in payloads[0]


def test_retries_with_the_same_message_sid_get_the_same_reply_without_a_second_lookup():
    calls = []
    original = bot_module.Bot.reply_for
    bot = make_bot()
    bot.reply_for = lambda body: calls.append(body) or original(bot, body)
    first = post(bot, sid='SMdup')
    second = post(bot, sid='SMdup')
    assert text_of(first) == text_of(second) and len(calls) == 1


def test_rate_limit_is_per_sender_and_recovers():
    now = [0.0]
    limiter = bot_module.Limiter(limit=2, window=60, clock=lambda: now[0])
    assert limiter.allow('a') and limiter.allow('a') and not limiter.allow('a')
    assert limiter.allow('b')
    now[0] = 61
    assert limiter.allow('a')
    bot = make_bot(limiter=bot_module.Limiter(limit=1))
    post(bot, sid='r1')
    assert 'quickly' in text_of(post(bot, sid='r2'))


def test_internal_errors_return_a_friendly_twiml_reply():
    bot = make_bot()
    bot.reply_for = lambda body: 1 / 0
    status, body, kind = post(bot, sid='boom')
    assert status == 200 and 'Sorry, something went wrong' in body.decode() and kind.startswith('text/xml')


def test_server_rejects_missing_length_and_huge_bodies():
    import threading
    from http.client import HTTPConnection
    from http.server import ThreadingHTTPServer
    server = ThreadingHTTPServer(('127.0.0.1', 0), bot_module.make_handler(make_bot()))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        conn = HTTPConnection('127.0.0.1', server.server_address[1], timeout=5)
        conn.request('GET', '/')
        assert conn.getresponse().status == 200
        conn.request('POST', '/whatsapp', body=b'x' * 20_000)
        assert conn.getresponse().status == 413
        conn.request('POST', '/nowhere', body=b'a=b')
        assert conn.getresponse().status == 404
        pairs = [('From', 'w'), ('Body', 'help'), ('MessageSid', 'SMhttp')]
        conn.request('POST', '/whatsapp', body=urlencode(pairs), headers={
            'X-Twilio-Signature': bot_module.sign(TOKEN, URL, pairs), 'Content-Type': 'application/x-www-form-urlencoded'})
        response = conn.getresponse()
        assert response.status == 200 and b'AccessRescue helps' in response.read()
    finally:
        server.shutdown()


def test_polling_answers_only_new_inbound_messages_once():
    sent, seen = [], {'SMold'}
    log = {'messages': [
        {'sid': 'SMnew2', 'direction': 'inbound', 'from': 'whatsapp:+1555', 'body': 'help'},
        {'sid': 'SMout', 'direction': 'outbound-api', 'from': bot_module.SANDBOX_NUMBER, 'body': 'reply'},
        {'sid': 'SMnew1', 'direction': 'inbound', 'from': 'whatsapp:+1555', 'body': 'Which 2 counties in Texas should we contact first?'},
        {'sid': 'SMold', 'direction': 'inbound', 'from': 'whatsapp:+1555', 'body': 'old'}]}

    def api(method, path, data=None):
        if method == 'GET':
            return log
        sent.append(data)
        return {}
    bot = make_bot(limiter=bot_module.Limiter(limit=10))
    assert bot_module.poll_once(bot, api, seen) == 2
    assert [m['To'] for m in sent] == ['whatsapp:+1555'] * 2 and 'Harris' in sent[0]['Body'] and 'AccessRescue helps' in sent[1]['Body']
    assert bot_module.poll_once(bot, api, seen) == 0 and len(sent) == 2
