from __future__ import annotations

import math
import re
from typing import Any

from system import i18n

AUDIO_SCRIPT_VERSION = 3
LEGACY_AUDIO_SCRIPT_VERSION = 2
AUDIO_TIMELINE_VERSION = 2
SINGLE_TTS_MAX_CHARS = 9000
TTS_INPUT_TOKEN_LIMIT = 8192
CHARS_PER_SECOND = 14


def _text(value: Any) -> str:
    if value is None:
        return ""
    return str(value).strip()


def build_audio_script(data: dict[str, Any]) -> list[dict[str, str]]:
    source = data.get("audio_script")
    if isinstance(source, list):
        lines = []
        for item in source:
            if not isinstance(item, dict):
                continue
            text = _text(item.get("text"))
            if not text:
                continue
            lines.append({
                "speaker": _text(item.get("speaker")) or "Speaker",
                "text": text,
            })
        if lines:
            return lines

    source = data.get("dialogue")
    lines = []
    if isinstance(source, list):
        for item in source:
            if not isinstance(item, dict):
                continue
            text = _text(item.get("text"))
            if not text:
                continue
            lines.append({
                "speaker": _text(item.get("speaker")) or "Speaker",
                "text": text,
            })
    if lines:
        return lines

    for situation in data.get("situations") or []:
        if not isinstance(situation, dict):
            continue
        for item in situation.get("dialogue") or []:
            if not isinstance(item, dict):
                continue
            text = _text(item.get("text"))
            if text:
                lines.append({
                    "speaker": _text(item.get("speaker")) or "Speaker",
                    "text": text,
                })
    return lines


def attach_audio_script(data: dict[str, Any]) -> list[dict[str, str]]:
    lines = build_audio_script({"dialogue": data.get("dialogue")})
    data["audio_script"] = lines
    data["audio_script_version"] = LEGACY_AUDIO_SCRIPT_VERSION
    return lines


def audio_text(data: dict[str, Any]) -> str:
    return "\n\n".join(line["text"] for line in build_audio_script(data))


def is_synchronized(data: dict[str, Any]) -> bool:
    return (
        data.get("audio_script_version") == LEGACY_AUDIO_SCRIPT_VERSION
        and bool(build_audio_script(data))
    )


def _gs(value: Any) -> str:
    if value is None:
        return ""
    return " ".join(str(value).split())


_DOT_END = re.compile(r'[.!?…:。！？：।؟]["”\')」』]?$')


def _gdot(value: Any) -> str:
    t = _gs(value)
    return t + "." if t and not _DOT_END.search(t) else t


def narration(data: dict[str, Any]) -> dict[str, str]:
    code = _gs(data.get("support_lang")) or "vi"
    info = i18n.info(code) or {}
    spoken = info.get("spoken") or i18n.info("en")["spoken"]
    return {"code": code, "voice": info.get("voice") or code, "step": spoken["step"], "challenge": spoken["challenge"]}


GENDERS = ("male", "female")
CHANNEL_OF = {"male": "S1", "female": "S2"}
TEACHERS = {"lily": "female", "leo": "male"}
NARRATOR_SPEAKERS = ("teacher", "narrator")
CONTEXT_STYLE = "calm, clear storytelling"
DEFAULT_LINE_STYLE = "natural, conversational"
STYLE_MAX = 90
CONDENSE_ORDER = ("dialogue_context",)
FEMALE_NAME_WORDS = "mrs|ms|miss|madam|ma'am|lady|woman|girl|mother|mom|mum|wife|sister|daughter|aunt|grandma|grandmother|queen|princess|waitress|actress|hostess|stewardess|businesswoman|saleswoman|policewoman|anna|emma|lisa|sarah|mary|linda|lucy|kate|katie|amy|sophie|sophia|sofia|olivia|emily|jessica|jennifer|laura|julia|julie|nina|mia|lily|rose|grace|chloe|hannah|alice|helen|maria|anne|jane|susan|rachel|rebecca|claire|ella|zoe|eva|sara|nancy|karen|amanda|megan|natalie|victoria|isabella|charlotte|amelia|ava|abigail|elizabeth|jenny|tina|diana|fiona|lucia|elena|anya|olga|fatima|aisha|priya|ananya|yuki|sakura|aiko|hana|mei|lan|mai|hoa|hương|huong|thảo|thao|ngọc|ngoc|trang|thu|thúy|thuy|phương|phuong|vy|nhung|hằng|quỳnh|quynh|uyên|uyen|yến|hạnh|hanh|nga|loan|trinh|nhi|tuyết|tuyet|ánh|oanh"
MALE_NAME_WORDS = "mr|sir|man|boy|father|dad|husband|brother|son|uncle|grandpa|grandfather|king|prince|waiter|steward|businessman|salesman|policeman|john|tom|david|james|michael|peter|paul|mark|mike|ben|jack|daniel|robert|william|richard|kevin|brian|jason|ryan|eric|adam|leo|max|harry|oliver|noah|liam|lucas|ethan|henry|george|nick|steve|tony|frank|luke|matthew|andrew|joseph|thomas|charles|edward|jake|joe|bob|bill|dan|ian|owen|kyle|carlos|juan|pedro|luis|diego|marco|paolo|hans|ivan|sergei|omar|ali|ahmed|raj|arjun|rahul|ken|kenji|hiro|takeshi|nam|hùng|hung|tuấn|tuan|dũng|quang|huy|khoa|hoàng|hoang|phong|thắng|thang|đức|duc|việt|viet|trung|tùng|tung|sơn|cường|cuong|hiếu|hieu|đạt|dat|kiên|kien|toàn|toan|vinh|lâm|lam"
_FEMALE_HINT = re.compile(r"\b(" + FEMALE_NAME_WORDS + r")\b", re.I)
_MALE_HINT = re.compile(r"\b(" + MALE_NAME_WORDS + r")\b", re.I)


_CUE_JUNK = re.compile(r"[^\w\s,'-]|_|\d")


def _clip(t: str, limit: int) -> str:
    return t[:limit].rsplit(" ", 1)[0].rstrip(" ,") if len(t) > limit else t


def style_text(value: Any, limit: int = STYLE_MAX) -> str:
    return _clip(" ".join(_CUE_JUNK.sub(" ", _gs(value)).split()).strip(" ,-'").lower(), limit)


def cue_text(value: Any) -> str:
    return style_text(value, 48)


def line_cue(turn: Any) -> str:
    if not isinstance(turn, dict):
        return ""
    e, d = cue_text(turn.get("emotion")), cue_text(turn.get("delivery"))
    if not e or e in d:
        return d
    if not d or d in e:
        return e
    return f"{e}, {d}"


def norm_gender(value: Any) -> str:
    v = _gs(value).lower()
    if v[:1] in ("f", "w") or v in ("nữ", "nu", "girl"):
        return "female"
    if v[:1] == "m" or v in ("nam", "boy"):
        return "male"
    return ""


def guess_gender(name: Any) -> str:
    n = _gs(name)
    if not n:
        return ""
    f = _FEMALE_HINT.search(n)
    m = _MALE_HINT.search(n)
    if f and not m:
        return "female"
    if m and not f:
        return "male"
    if f and m:
        return "female" if f.start() < m.start() else "male"
    return ""


_STAGE = re.compile(r"\[[^\]]{0,60}\]")


def clean_line(value: Any) -> str:
    return _gs(_STAGE.sub(" ", _gs(value)))


def _is_narrator(name: Any) -> bool:
    return _gs(name).lower() in NARRATOR_SPEAKERS


def _slug(name: str) -> str:
    return re.sub(r"[^\w]+", "-", name.lower()).strip("-")[:40] or "x"


def resolve_teacher(value: Any = None) -> dict[str, str]:
    tid = _gs(value.get("id") or value.get("teacher")) if isinstance(value, dict) else _gs(value)
    tid = tid.lower() if tid.lower() in TEACHERS else "lily"
    return {"id": tid, "gender": TEACHERS[tid]}


def declared_characters(data: dict[str, Any]) -> list[dict[str, str]]:
    out = []
    for c in data.get("characters") if isinstance(data.get("characters"), list) else []:
        if not isinstance(c, dict):
            continue
        name = _gs(c.get("name") or c.get("speaker"))
        cid = _gs(c.get("character_id") or c.get("id"))
        if not (name or cid):
            continue
        out.append({"character_id": cid, "name": name, "gender": norm_gender(c.get("gender")),
                    "personality": _gs(c.get("personality"))[:160], "speaking_style": style_text(c.get("speaking_style") or c.get("style"), 60)})
    return out


def lesson_dialogue_scenes(data: dict[str, Any]) -> list[dict[str, Any]]:
    data = data if isinstance(data, dict) else {}
    sits = data.get("situations") if isinstance(data.get("situations"), list) else []
    scenes: list[dict[str, Any]] = []
    total = 0
    for i, st in enumerate(sits):
        if not isinstance(st, dict):
            continue
        turns = []
        for j, t in enumerate(st.get("dialogue") if isinstance(st.get("dialogue"), list) else []):
            if isinstance(t, dict) and _gs(t.get("text")):
                turns.append({"speaker": _gs(t.get("speaker")), "text": _gs(t.get("text")), "cue": line_cue(t), "line_index": j, "raw": t})
        total += len(turns)
        scenes.append({"situation_index": i, "context_vi": _gs(st.get("context_vi")), "context_en": _gs(st.get("context_en")),
                       "turns": turns, "source": "situations"})
    if not total and isinstance(data.get("dialogue"), list):
        turns = []
        for j, t in enumerate(data["dialogue"]):
            if isinstance(t, dict) and _gs(t.get("text")):
                turns.append({"speaker": _gs(t.get("speaker")), "text": _gs(t.get("text")), "cue": line_cue(t), "line_index": j, "raw": t})
        scenes = [{"situation_index": 0, "context_vi": "", "context_en": "", "turns": turns, "source": "dialogue"}] if turns else []
    return scenes


def _turn_key(scene: dict[str, Any], turn: dict[str, Any]) -> str:
    return f"{scene['source'][0]}{scene['situation_index']}:{turn['line_index']}"


def character_registry(data: dict[str, Any]) -> dict[str, Any]:
    data = data if isinstance(data, dict) else {}
    declared = declared_characters(data)
    by_id = {c["character_id"]: c for c in declared if c["character_id"]}
    chars: dict[str, dict[str, str]] = {}
    order: list[str] = []
    errors: list[str] = []
    warnings: list[str] = []
    turns: dict[str, str] = {}
    stated: dict[str, str] = {}

    def err(code: str) -> None:
        if code not in errors:
            errors.append(code)

    def resolve(t: dict[str, Any], where: str) -> str:
        name, cid, g = _gs(t.get("speaker")), _gs(t.get("character_id")), norm_gender(t.get("gender"))
        decl = by_id.get(cid) if cid else None
        if not decl and name:
            same = [c for c in declared if c["name"].lower() == name.lower()]
            if len(same) > 1 and not cid:
                err(f"ambiguous_name:{name}")
                return ""
            decl = same[0] if same else None
        if declared and not decl:
            err(f"undeclared_speaker:{name or cid or where}")
            return ""
        if decl:
            cid = cid or decl["character_id"] or "c-" + _slug(decl["name"])
            if name and decl["name"] and name.lower() != decl["name"].lower():
                err(f"id_name_conflict:{cid}")
                return ""
            name = name or decl["name"]
            if g and decl["gender"] and g != decl["gender"]:
                err(f"gender_conflict:{cid}")
                return ""
            g = g or decl["gender"]
        if not name:
            err(f"missing_speaker:{where}")
            return ""
        if _is_narrator(name):
            err(f"narrator_in_dialogue:{where}")
            return ""
        cid = cid or "c-" + _slug(name)
        if not g:
            err(f"missing_gender:{name}")
            return ""
        cur = chars.get(cid)
        if cur:
            if stated[cid] != g:
                err(f"gender_conflict:{cid}")
                return ""
            if cur["name"].lower() != name.lower():
                err(f"id_name_conflict:{cid}")
                return ""
            return cid
        stated[cid] = g
        hint = guess_gender(name)
        if hint and hint != g:
            warnings.append(f"name_gender_mismatch:{name}")
            g = hint
        chars[cid] = {"character_id": cid, "name": name, "gender": g,
                      "personality": decl["personality"] if decl else "", "speaking_style": decl["speaking_style"] if decl else "",
                      "voice_channel": CHANNEL_OF[g]}
        order.append(cid)
        return cid

    for sc in lesson_dialogue_scenes(data):
        seen: list[str] = []
        for t in sc["turns"]:
            cid = resolve(t["raw"], f"{sc['source']}[{sc['situation_index']}].{t['line_index']}")
            if cid:
                turns[_turn_key(sc, t)] = cid
                if cid not in seen:
                    seen.append(cid)
        if sc["source"] == "situations" and len(seen) != 2:
            err(f"participants:{sc['situation_index'] + 1}:{len(seen)}")
    return {"characters": [chars[c] for c in order], "errors": errors, "warnings": warnings, "turns": turns}


def apply_character_registry(data: dict[str, Any], reg: dict[str, Any] | None = None) -> dict[str, Any]:
    reg = reg or character_registry(data)
    chars = {c["character_id"]: c for c in reg["characters"]}
    for sc in lesson_dialogue_scenes(data):
        for t in sc["turns"]:
            c = chars.get(reg["turns"].get(_turn_key(sc, t), ""))
            if c:
                t["raw"]["character_id"] = c["character_id"]
                t["raw"]["speaker"] = _gs(t["raw"].get("speaker")) or c["name"]
                t["raw"]["gender"] = c["gender"]
    sits = data.get("situations") if isinstance(data.get("situations"), list) else []
    if any(isinstance(s, dict) and isinstance(s.get("dialogue"), list) and s["dialogue"] for s in sits):
        data["dialogue"] = [dict(t) for s in sits if isinstance(s, dict) for t in (s.get("dialogue") or []) if isinstance(t, dict)]
    data["characters"] = [dict(c) for c in reg["characters"]]
    return reg


def turn_style(cue: Any, character: dict[str, Any] | None) -> str:
    parts: list[str] = []
    for p in (_gs(cue), _gs((character or {}).get("speaking_style"))):
        if p and not any(p.lower() in x.lower() for x in parts):
            parts.append(p)
    return _clip(", ".join(parts), STYLE_MAX) or DEFAULT_LINE_STYLE


def study_guide(data: dict[str, Any]) -> dict[str, Any] | None:
    ai = data.get("study_guide_vi") if isinstance(data, dict) else None
    if not isinstance(ai, dict):
        return None
    steps = []
    for x in ai.get("steps") if isinstance(ai.get("steps"), list) else []:
        st = {"title": _gs(x.get("title")), "action": _gs(x.get("action"))} if isinstance(x, dict) else {"title": "", "action": _gs(x)}
        if st["title"] or st["action"]:
            steps.append(st)
    if not (_gs(ai.get("hook")) or _gs(ai.get("speaking_coach")) or steps):
        return None
    return {"hook": _gs(ai.get("hook")), "steps": steps, "coach": _gs(ai.get("speaking_coach")), "challenge": _gs(ai.get("challenge"))}


def ensure_study_guide(data: dict[str, Any], student: dict[str, Any] | None = None) -> dict[str, Any]:
    guide = study_guide(data)
    if guide:
        return guide
    from system import voice_coach
    parts = voice_coach.lesson_guide_parts(data, student or {})
    data["study_guide_vi"] = {
        "approach": "Hướng dẫn của gia sư" if narration(data)["code"] == "vi" else "",
        "hook": _gs(parts.get("hook")),
        "steps": [],
        "speaking_coach": _gs(parts.get("coach")),
        "challenge": _gs(parts.get("challenge")),
    }
    return study_guide(data) or {"hook": "", "steps": [], "coach": "", "challenge": ""}


def _finish(segs: list[dict[str, Any]], base: dict[str, Any]) -> dict[str, Any]:
    for i, s in enumerate(segs):
        s["sequence"] = i + 1
    tts_text = "\n\n".join(x["text"] for x in segs)
    out = dict(base)
    out.update({"version": AUDIO_SCRIPT_VERSION, "audio_script_version": AUDIO_SCRIPT_VERSION, "segments": segs,
                "ttsText": tts_text, "charCount": len(tts_text), "expectedDurationHint": round(len(tts_text) / CHARS_PER_SECOND * 1000)})
    return out


def build_main_script(data: dict[str, Any], teacher: Any = None) -> dict[str, Any]:
    data = data if isinstance(data, dict) else {}
    segs: list[dict[str, Any]] = []
    nar = narration(data)
    tch = resolve_teacher(teacher if teacher is not None else data.get("narrator"))
    reg = character_registry(data)
    chars = {c["character_id"]: c for c in reg["characters"]}
    voice = {"character_id": "teacher-" + tch["id"], "gender": tch["gender"], "channel": CHANNEL_OF[tch["gender"]]}

    def add(seg: dict[str, Any]) -> None:
        seg["text"] = _gdot(seg["text"])
        if not _gs(seg["text"]):
            return
        segs.append(seg)

    for sc in lesson_dialogue_scenes(data):
        si = sc["situation_index"]
        section = "dialogue" if sc["source"] == "dialogue" else f"situation-{si + 1}"
        if sc["source"] == "situations" and (sc["context_vi"] or sc["context_en"]):
            key = "context_vi" if sc["context_vi"] else "context_en"
            add({"id": f"ctx-s{si + 1}", "type": "dialogue_context", "language": nar["voice"] if sc["context_vi"] else "en-US",
                 "section_id": section, "speaker": "Narrator", **voice, "style": CONTEXT_STYLE, "situation_index": si,
                 "text": sc[key], "source_path": f"situations[{si}].{key}"})
        for t in sc["turns"]:
            li = t["line_index"]
            c = chars.get(reg["turns"].get(_turn_key(sc, t), ""))
            add({"id": f"dlg-root-l{li + 1}" if sc["source"] == "dialogue" else f"dlg-s{si + 1}-l{li + 1}",
                 "type": "dialogue_line", "language": "en-US", "section_id": section, "speaker": t["speaker"] or (c or {}).get("name", ""),
                 "character_id": c["character_id"] if c else "", "gender": c["gender"] if c else "", "channel": c["voice_channel"] if c else "",
                 "cue": t["cue"], "style": turn_style(t["cue"], c),
                 "situation_index": si, "line_index": li, "text": t["text"],
                 "source_path": f"dialogue[{li}]" if sc["source"] == "dialogue" else f"situations[{si}].dialogue[{li}]"})
    return _finish(segs, {"teacher": tch, "characters": reg["characters"], "character_errors": reg["errors"],
                          "character_warnings": reg["warnings"], "condensed": []})


def prepare_main_script(data: dict[str, Any], student: dict[str, Any] | None = None, teacher: Any = None) -> dict[str, Any]:
    ensure_study_guide(data, student)
    return build_main_script(data, teacher)


def estimate_tokens(script: dict[str, Any]) -> int:
    return sum(math.ceil(len(_gs(s.get("text")).encode("utf-8")) / 3) + math.ceil(len(_gs(s.get("style"))) / 4) + 6
               for s in (script or {}).get("segments") or [])


def fit_script(script: dict[str, Any], max_chars: int = SINGLE_TTS_MAX_CHARS, max_tokens: int = TTS_INPUT_TOKEN_LIMIT) -> dict[str, Any]:
    segs = [dict(s) for s in (script or {}).get("segments") or []]
    dropped: list[str] = []
    out = _finish(segs, {k: v for k, v in (script or {}).items() if k not in ("segments",)})
    for kind in CONDENSE_ORDER:
        while out["charCount"] > max_chars or estimate_tokens(out) > max_tokens:
            idx = [i for i, s in enumerate(segs) if s.get("type") == kind]
            if not idx:
                break
            dropped.append(segs.pop(idx[-1])["id"])
            out = _finish(segs, {k: v for k, v in out.items() if k != "segments"})
    out["condensed"] = list((script or {}).get("condensed") or []) + dropped
    return out


def preflight_main_script(script: dict[str, Any], max_chars: int = SINGLE_TTS_MAX_CHARS, max_tokens: int = TTS_INPUT_TOKEN_LIMIT) -> str:
    if not script or not script.get("segments") or not _gs(script.get("ttsText")):
        return i18n.tr("bot.audio.no_script")
    errs = list(script.get("character_errors") or [])
    if not errs and any(s.get("channel") not in ("S1", "S2") for s in script["segments"]):
        errs = ["unmapped_segment"]
    if errs:
        return i18n.tr("bot.audio.bad_characters", e=", ".join(errs[:4]))
    if int(script.get("charCount") or 0) > max_chars:
        return i18n.tr("bot.audio.too_long", chars=script.get("charCount"), max=max_chars)
    tokens = estimate_tokens(script)
    if tokens > max_tokens:
        return i18n.tr("bot.audio.too_many_tokens", n=tokens, max=max_tokens)
    return ""


def voice_plan(script: dict[str, Any], profile: dict[str, Any]) -> dict[str, Any]:
    segs = [s for s in (script or {}).get("segments") or [] if isinstance(s, dict)]
    genders = [g for g in GENDERS if any(s.get("gender") == g for s in segs)]
    voice_of = {"male": profile["male_voice_id"], "female": profile["female_voice_id"]}
    turns = [{"text": s["text"], "speaker": s["channel"], "style": _gs(s.get("style"))} for s in segs]
    speakers = [{"speaker": CHANNEL_OF[g], "voice": voice_of[g], "gender": g} for g in genders]
    return {"mode": "multi" if len(speakers) == 2 else "single", "speakers": speakers,
            "voice": speakers[0]["voice"] if len(speakers) == 1 else "", "turns": turns, "voice_identities": len(speakers),
            "channel_map": {c["character_id"]: c["voice_channel"] for c in (script or {}).get("characters") or []},
            "voice_profile": dict(profile)}


def voice_label(plan: dict[str, Any]) -> str:
    return "+".join(f"{s['speaker']}={s['voice']}" for s in plan["speakers"]) if plan["mode"] == "multi" else plan["voice"]


def pending_timeline(script: dict[str, Any], duration_ms: int = 0, extra: dict[str, Any] | None = None) -> dict[str, Any]:
    out = {"audio_timeline_version": AUDIO_TIMELINE_VERSION, "audio_script_version": AUDIO_SCRIPT_VERSION,
           "transcribe_status": "pending", "alignment_status": "pending", "audio_duration_ms": int(duration_ms or 0),
           "segments": [], "summary": None,
           "script_segments": [{k: v for k, v in seg.items()} for seg in (script or {}).get("segments") or []]}
    out.update(extra or {})
    return out
