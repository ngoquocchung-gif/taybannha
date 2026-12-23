import base64
import random
import time
import requests
from system import config, i18n
from system.ai import generate

_CF_COOLDOWN = {}
_CF_COOLDOWN_TTL = 10 * 60


def make_image_prompt(content, level='A1'):
    p = f'''Create ONE production-ready English-learning illustration prompt for FLUX.2 Klein 4B based on this lesson.
Level: {level}
Lesson: {content[:10000]}
Show a clear real-world scene that helps the learner understand the vocabulary/dialogue immediately. Modern editorial educational photography/illustration, natural lighting, friendly, realistic, strong composition, no text, no letters, no logos, no watermark, no fake statistics, no UI, no poster. Keep the scene simple enough for a learner to describe in English. Return only the image prompt in English.'''
    return generate(p, 60)


def _available_credentials():
    now = time.time()
    active = [c for c in config.CLOUDFLARE_CREDENTIALS if now - _CF_COOLDOWN.get(c[0], 0) >= _CF_COOLDOWN_TTL]
    return active or list(config.CLOUDFLARE_CREDENTIALS)


def _mark_cooldown(idx):
    _CF_COOLDOWN[idx] = time.time()


def generate_image(prompt):
    credentials = _available_credentials()
    if not credentials:
        raise RuntimeError(i18n.tr('bot.image.err.no_pair'))
    random.SystemRandom().shuffle(credentials)
    last = None

    for idx, token, account_id in credentials:
        url = f'https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/run/{config.CLOUDFLARE_IMAGE_MODEL}'
        try:
            r = requests.post(
                url,
                headers={'Authorization': f'Bearer {token}'},
                files={
                    'prompt': (None, prompt[:8000]),
                    'width': (None, '1024'),
                    'height': (None, '1024'),
                    'seed': (None, str(random.randint(0, 2147483647))),
                },
                timeout=(15, 150),
            )
            if r.status_code == 200:
                try:
                    data = r.json()
                except Exception:
                    data = {}
                image = (data.get('result') or {}).get('image')
                if isinstance(image, str) and image:
                    if image.startswith('data:image') and ',' in image:
                        image = image.split(',', 1)[1]
                    raw = base64.b64decode(image, validate=True)
                    if raw:
                        config.logger.info('[Image][Cloudflare] OK account=...%s token=...%s', account_id[-6:], token[-4:])
                        return raw
                last = RuntimeError(i18n.tr('bot.image.err.invalid'))
            else:
                detail = r.text[:500]
                last = RuntimeError(f'Cloudflare HTTP {r.status_code}: {detail}')
            config.logger.warning('[Image][Cloudflare] fail pair=%s status=%s', idx, r.status_code)
            if r.status_code in {401, 403, 429} or r.status_code >= 500:
                _mark_cooldown(idx)
        except Exception as exc:
            last = exc
            config.logger.warning('[Image][Cloudflare] exception pair=%s: %s', idx, exc)
            _mark_cooldown(idx)

    raise last or RuntimeError('Image generation failed')


def lesson_image(content, level):
    return generate_image(make_image_prompt(content, level))
