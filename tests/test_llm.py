"""The language model only routes. A scripted transport stands in for the provider, so no network or key is needed."""
import json

import pytest

import assistant
import llm
from tests.test_assistant import FACTS

KEY = 'sk-test-SECRET-123'


def config(**kwargs):
    return llm.Config(**{'base_url': 'https://api.groq.com/openai/v1', 'model': 'm', 'key': KEY, **kwargs})


def reply(name, arguments):
    return {'choices': [{'message': {'tool_calls': [{'function': {'name': name, 'arguments': json.dumps(arguments)}}]}}]}


def scripted(*replies):
    calls = []

    def transport(url, key, payload, timeout=20):
        calls.append((url, key, payload))
        item = replies[min(len(calls) - 1, len(replies) - 1)]
        if isinstance(item, Exception):
            raise item
        return item
    transport.calls = calls
    return transport


def test_model_picks_the_tool_and_code_writes_the_answer():
    transport = scripted(reply('top_counties', dict(state='TX', n=2)))
    result, note = llm.ask('biggest places to start in the lone star state', FACTS, config(), llm.Breaker(), transport=transport)
    plain = assistant.execute(FACTS, 'top_counties', dict(state='TX', n=2))
    assert result.text == plain.text and result.args == plain.args and 'Tool chosen by m' in note
    url, key, payload = transport.calls[0]
    assert url == 'https://api.groq.com/openai/v1/chat/completions' and key == KEY
    assert payload['temperature'] == 0 and {t['function']['name'] for t in payload['tools']} == set(assistant.TOOLS)
    assert '<question>' in payload['messages'][1]['content'] and KEY not in json.dumps(payload['messages'])


def test_model_cannot_put_its_own_words_or_numbers_on_screen():
    text_only = {'choices': [{'message': {'content': 'Texas has exactly 999,999 beneficiaries.'}}]}
    result, note = llm.ask('top counties in Texas', FACTS, config(), llm.Breaker(), transport=scripted(text_only))
    assert '999,999' not in result.text and result.ok and 'chose no tool' in note


@pytest.mark.parametrize('bad', [reply('outage', dict(hours=100000)), reply('drop_tables', {}), reply('top_counties', dict(state='Narnia')),
                                 {'choices': [{'message': {'tool_calls': [{'function': {'name': 'outage', 'arguments': '{not json'}}]}}]},
                                 {'unexpected': True}])
def test_bad_tool_calls_fall_back_to_the_keyword_answer(bad):
    result, note = llm.ask('top counties in Texas', FACTS, config(), llm.Breaker(), transport=scripted(bad))
    assert result.ok and result.args['tool'] == 'top_counties' and note


def test_errors_fall_back_open_the_breaker_and_skip_later_calls():
    breaker = llm.Breaker(cooldown=60, clock=iter([0, 1, 100, 100]).__next__)
    transport = scripted(llm.LLMError('The free-tier limit was reached.'))
    first, note = llm.ask('top counties in Texas', FACTS, config(), breaker, transport=transport)
    assert first.ok and 'free-tier limit' in note and len(transport.calls) == 1
    second, note = llm.ask('top counties in Ohio', FACTS, config(), breaker, transport=transport)
    assert second.ok and 'paused' in note and len(transport.calls) == 1          # no second call while the breaker is open
    third, _ = llm.ask('top counties in Ohio', FACTS, config(), breaker, transport=scripted(reply('top_counties', dict(state='OH'))))
    assert third.ok and breaker.failed_at is None                                  # cooldown over, success resets it


def test_no_key_or_model_disabled_uses_the_keyword_matcher_without_calls():
    transport = scripted(reply('top_counties', {}))
    for cfg in (None, config(key='')):
        result, note = llm.ask('top counties in Texas', FACTS, cfg, llm.Breaker(), transport=transport)
        assert result.ok and note == ''
    assert not transport.calls


def test_private_details_and_personal_questions_are_never_sent():
    transport = scripted(reply('top_counties', {}))
    for text in ('counties in Texas, call me on 713-555-0142', 'email me at a.b@example.com about Ohio',
                 'ZIP near 120 Main Street in Ohio', 'Will my house lose power tonight?'):
        llm.ask(text, FACTS, config(), llm.Breaker(), transport=transport)
    assert not transport.calls
    llm.ask('largest zip codes in Harris, TX', FACTS, config(), llm.Breaker(), transport=transport)   # a ZIP-style number alone is fine
    assert len(transport.calls) == 1


def test_destination_rules_protect_the_key():
    with pytest.raises(llm.LLMError):
        llm.check_destination(config(base_url='http://api.groq.com/openai/v1'))
    with pytest.raises(llm.LLMError):
        llm.check_destination(config(base_url='https://evil.example.com/v1', key_is_typed=False))   # environment key, custom host
    llm.check_destination(config(base_url='https://evil.example.com/v1', key_is_typed=True))         # typed on purpose
    llm.check_destination(config(key_is_typed=False))                                                # environment key, preset host
    transport = scripted(reply('reliability', {}))
    result, note = llm.ask('how stable is it', FACTS, config(base_url='https://evil.example.com/v1', key_is_typed=False),
                           llm.Breaker(), transport=transport)
    assert not transport.calls and KEY not in note and KEY not in result.text


def test_http_errors_are_mapped_and_never_echo_the_key(monkeypatch):
    import io
    import urllib.error

    def boom(request, timeout=None):
        raise urllib.error.HTTPError('https://x', 429, 'Too Many', {}, io.BytesIO(f'rate limit for {KEY}'.encode()))

    class Opener:
        def open(self, request, timeout=None):
            return boom(request, timeout)
    monkeypatch.setattr(llm.urllib.request, 'build_opener', lambda *a: Opener())
    with pytest.raises(llm.LLMError) as error:
        llm.post_json('https://api.groq.com/openai/v1/chat/completions', KEY, {})
    assert 'free-tier limit' in str(error.value) and KEY not in str(error.value)


def test_tool_schemas_match_the_validator():
    by_name = {s['function']['name']: s['function']['parameters'] for s in llm.tool_schemas()}
    assert by_name['outage']['properties']['hours'] == {'type': 'integer', 'minimum': 1, 'maximum': 720}
    assert by_name['briefing']['required'] == ['state'] and by_name['top_counties']['properties']['mode']['enum'] == ['volume', 'rate']


def test_env_file_is_loaded_without_overriding_existing_variables(tmp_path, monkeypatch):
    file = tmp_path / '.env'
    file.write_text('# comment\nACCESSRESCUE_TEST_A="one"\nACCESSRESCUE_TEST_B=two\n', encoding='utf-8')
    monkeypatch.delenv('ACCESSRESCUE_TEST_A', raising=False)
    monkeypatch.setenv('ACCESSRESCUE_TEST_B', 'kept')
    llm.load_env(file)
    import os
    assert os.environ['ACCESSRESCUE_TEST_A'] == 'one' and os.environ['ACCESSRESCUE_TEST_B'] == 'kept'
    monkeypatch.delenv('ACCESSRESCUE_TEST_A')
    llm.load_env(tmp_path / 'missing.env')        # no file is fine
