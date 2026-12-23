from __future__ import annotations

import json
import random
import time
from pathlib import Path
from typing import Any
from urllib.parse import quote

import requests

from system import config

CATALOG_VERSION = "gemini-prebuilt-2026-12"
API_URL = "https://generativelanguage.googleapis.com/v1beta/voices"
REFRESH_SECONDS = 7 * 24 * 3600
RETRY_SECONDS = 6 * 3600
PAGE_SIZE = 1000
MAX_PAGES = 10
RECENT_LIMIT = 6
GENDERS = ("male", "female")
MULTI_SPEAKER_VOICES = {
    "female": ("Achernar", "Aoede", "Autonoe", "Callirrhoe", "Despina", "Erinome", "Gacrux", "Kore", "Laomedeia", "Leda",
               "Pulcherrima", "Sulafat", "Vindemiatrix", "Zephyr"),
    "male": ("Achird", "Algenib", "Algieba", "Alnilam", "Charon", "Enceladus", "Fenrir", "Iapetus", "Orus", "Puck",
             "Rasalgethi", "Sadachbia", "Sadaltager", "Schedar", "Umbriel", "Zubenelgenubi"),
}
_STATE: dict[str, Any] = {"catalog": None, "checked_at": 0.0}
_RECENT: list[tuple[str, str]] = []


class VoiceCatalogError(RuntimeError):
    pass


def registry_catalog() -> dict[str, Any]:
    voices = [{"id": v, "display_name": v, "gender": g, "type": "prebuilt"} for g in GENDERS for v in MULTI_SPEAKER_VOICES[g]]
    return {"version": CATALOG_VERSION, "source": "registry", "fetched_at": 0, "voices": voices}


def _cache_path() -> Path:
    return Path(config.DATA_DIR) / "voice_catalog.json"


def _text(value: Any) -> str:
    return str(value).strip() if isinstance(value, (str, int, float)) and not isinstance(value, bool) else ""


def _norm_voice(v: Any) -> dict[str, str] | None:
    if not isinstance(v, dict):
        return None
    vid = _text(v.get("id")) or _text(v.get("display_name")) or _text(v.get("displayName"))
    if not vid:
        return None
    out = {"id": vid, "display_name": _text(v.get("display_name")) or _text(v.get("displayName")) or vid,
           "gender": _text(v.get("gender")).lower(), "type": _text(v.get("type")).lower()}
    for k in ("language_code", "accent", "pitch", "persona", "description"):
        out[k] = _text(v.get(k)) or _text(v.get("".join(p.capitalize() if i else p for i, p in enumerate(k.split("_")))))
    return out


def eligible(catalog: dict[str, Any] | None) -> dict[str, list[str]]:
    known = {v.lower(): (g, v) for g in GENDERS for v in MULTI_SPEAKER_VOICES[g]}
    pools: dict[str, list[str]] = {g: [] for g in GENDERS}
    for v in (catalog or {}).get("voices") or []:
        if not isinstance(v, dict):
            continue
        hit = known.get(_text(v.get("id")).lower())
        if not hit:
            continue
        gender, canonical = hit
        if _text(v.get("type")).lower() not in ("", "prebuilt"):
            continue
        if _text(v.get("gender")).lower() != gender:
            continue
        if canonical not in pools[gender]:
            pools[gender].append(canonical)
    return pools


def usable(catalog: dict[str, Any] | None) -> bool:
    pools = eligible(catalog)
    return bool(pools["male"]) and bool(pools["female"])


def _load_cache() -> dict[str, Any] | None:
    try:
        data = json.loads(_cache_path().read_text(encoding="utf-8"))
    except Exception:
        return None
    return data if isinstance(data, dict) and data.get("version") == CATALOG_VERSION and usable(data) else None


def _save_cache(catalog: dict[str, Any]) -> None:
    try:
        _cache_path().write_text(json.dumps(catalog, ensure_ascii=False), encoding="utf-8")
    except Exception as e:
        config.logger.warning("[VoiceCatalog] cache write failed: %s", str(e)[:160])


def current() -> dict[str, Any]:
    cur = _STATE["catalog"]
    if not (isinstance(cur, dict) and usable(cur)):
        cur = _load_cache()
    if cur:
        _STATE["catalog"] = cur
        return cur
    return registry_catalog()


def fetch_catalog(key: str, get=None) -> dict[str, Any]:
    get = get or requests.get
    url = f"{API_URL}?type=prebuilt&page_size={PAGE_SIZE}"
    voices: list[dict[str, str]] = []
    pages = 0
    for _ in range(MAX_PAGES):
        r = get(url, headers={"x-goog-api-key": key}, timeout=20)
        pages += 1
        if r.status_code >= 400:
            raise RuntimeError(f"ListVoices HTTP {r.status_code}")
        data = r.json() or {}
        voices.extend(n for n in (_norm_voice(v) for v in data.get("voices") or []) if n)
        token = _text(data.get("next_page_token")) or _text(data.get("nextPageToken"))
        if not token:
            break
        url = f"{API_URL}?type=prebuilt&page_size={PAGE_SIZE}&page_token={quote(token)}"
    return {"version": CATALOG_VERSION, "source": "network", "fetched_at": time.time(), "pages": pages, "voices": voices}


def refresh(keys=None, force: bool = False, get=None) -> dict[str, Any]:
    cur = current()
    now = time.time()
    if not force and cur.get("source") == "network" and now - float(cur.get("fetched_at") or 0) < REFRESH_SECONDS:
        return cur
    if not force and now - float(_STATE["checked_at"] or 0) < RETRY_SECONDS:
        return cur
    _STATE["checked_at"] = now
    for key in list(dict.fromkeys(keys if keys is not None else config.GEMINI_KEYS))[:3]:
        try:
            got = fetch_catalog(key, get)
        except Exception as e:
            config.logger.warning("[VoiceCatalog] ListVoices failed key=...%s: %s", str(key)[-4:], str(e)[:200])
            continue
        if usable(got):
            _STATE["catalog"] = got
            _save_cache(got)
            pools = eligible(got)
            config.logger.info("[VoiceCatalog] %d voices listed, multi-speaker pools male=%d female=%d", len(got["voices"]), len(pools["male"]), len(pools["female"]))
            return got
        config.logger.warning("[VoiceCatalog] ListVoices returned no usable male/female prebuilt pool; keeping %s catalogue", cur.get("source"))
        break
    return cur


def public_catalog(catalog: dict[str, Any] | None = None) -> dict[str, Any]:
    cat = catalog or current()
    pools = eligible(cat)
    return {"version": cat.get("version") or CATALOG_VERSION, "source": cat.get("source") or "registry",
            "fetched_at": cat.get("fetched_at") or 0, "male": pools["male"], "female": pools["female"]}


def validate_profile(profile: Any, catalog: dict[str, Any] | None = None) -> bool:
    if not isinstance(profile, dict):
        return False
    pools = eligible(catalog or current())
    return (profile.get("male_voice_id") in pools["male"] and profile.get("female_voice_id") in pools["female"]
            and profile.get("male_voice_gender") == "male" and profile.get("female_voice_gender") == "female")


def select_pair(catalog: dict[str, Any] | None = None, rng=None) -> dict[str, Any]:
    cat = catalog or current()
    pools = eligible(cat)
    if not pools["male"] or not pools["female"]:
        raise VoiceCatalogError("no eligible male/female multi-speaker voice in the catalogue")
    rng = rng or random.SystemRandom()
    pairs = [(m, f) for m in pools["male"] for f in pools["female"]]
    fresh = [p for p in pairs if p not in _RECENT] or pairs
    male, female = rng.choice(fresh)
    _RECENT.append((male, female))
    del _RECENT[:-RECENT_LIMIT]
    return {"male_voice_id": male, "female_voice_id": female, "male_voice_gender": "male", "female_voice_gender": "female",
            "catalog_version": cat.get("version") or CATALOG_VERSION, "catalog_source": cat.get("source") or "registry",
            "selected_at": int(time.time() * 1000)}
