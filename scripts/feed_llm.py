"""
Shared Claude helper for the OIS News and OIS Research feeds.

Sends numbered items in batches and gets one structured record back per item.
A batch that errors returns None rather than raising, so callers can leave
those items unlabeled and retry them on the next run.
"""

import json
import os

# Cheap, classification-grade model. (The dog tracker still pins 4.5; its
# prompts were tuned against that model.)
MODEL = 'claude-haiku-5-5'
MAX_TOKENS = 16000  # leaves room for the model's thinking plus the JSON


def get_client():
    """Anthropic client, or None when no key/package is available."""
    if not os.environ.get('ANTHROPIC_API_KEY'):
        print('WARNING: ANTHROPIC_API_KEY is not set')
        return None
    try:
        import anthropic
    except ImportError:
        print("WARNING: the 'anthropic' package is not installed")
        return None
    return anthropic.Anthropic(max_retries=4)


def label_batch(client, system, lines, properties, effort='medium'):
    """
    Label `lines` (list of strings). `properties` is the JSON-schema property
    map for one record; an integer `n` (the item number) is added here.
    Returns {index: record}, or None if the call failed. An index the model
    skipped is simply absent.
    """
    props = {'n': {'type': 'integer'}, **properties}
    schema = {
        'type': 'object',
        'additionalProperties': False,
        'required': ['items'],
        'properties': {'items': {'type': 'array', 'items': {
            'type': 'object',
            'additionalProperties': False,
            'required': list(props),
            'properties': props,
        }}},
    }
    user = 'Return exactly one record per numbered item.\n\n' + '\n'.join(
        f'[{i}] {line}' for i, line in enumerate(lines))
    try:
        resp = client.messages.create(
            model=MODEL,
            max_tokens=MAX_TOKENS,
            system=system,
            output_config={'effort': effort,
                           'format': {'type': 'json_schema', 'schema': schema}},
            messages=[{'role': 'user', 'content': user}],
        )
        if resp.stop_reason != 'end_turn':
            print(f'  ! labeling stopped early: {resp.stop_reason}')
            return None
        text = ''.join(b.text for b in resp.content if b.type == 'text')
        records = json.loads(text)['items']
    except Exception as e:  # noqa: BLE001 -- any failure means "retry next run"
        print(f'  ! labeling error: {type(e).__name__}: {e}')
        return None
    return {r['n']: r for r in records if 0 <= r['n'] < len(lines)}
