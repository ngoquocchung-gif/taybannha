from __future__ import annotations

from datetime import datetime
from typing import Any

from system import language, learner

RELEVANCE_CLAIM_MIN = 3
_GENERIC_WORDS = {'use', 'using', 'correctly', 'real', 'sentences', 'sentence', 'english', 'improve', 'independently',
                  'learner', 'other', 'and', 'the', 'with', 'not', 'for', 'more', 'about', 'verb', 'verbs', 'noun', 'nouns',
                  'word', 'words', 'form', 'forms', 'love', 'loves', 'likes', 'enjoys', 'interested', 'wants'}

LEVEL_GUIDANCE = {
    "A1": "very simple sentences, basic vocabulary, short dialogue, lots of support in the learner's explanation language",
    "A2": "simple natural conversation, common phrases, short explanations",
    "B1": "natural everyday English, moderate variety, practical explanations",
    "B2": "more nuanced expressions, longer dialogue and realistic situations",
    "C1": "natural advanced English, nuance, collocations and idiomatic usage",
    "C2": "highly natural and precise English with sophisticated nuance",
}


def _normalize_shared(shared: dict[str, Any], student: dict[str, Any]) -> dict[str, Any]:
    content = dict(shared.get("content") or {})
    content.setdefault("title", shared.get("title", "📚 English Lesson"))
    content.setdefault("category", shared.get("category", "everyday"))
    content.setdefault("place", shared.get("place", ""))
    content.setdefault("place_id", shared.get("place_id", ""))
    content.setdefault("place_category", shared.get("place_category", ""))
    content.setdefault("situation", shared.get("situation", ""))
    content.setdefault("situation_id", shared.get("situation_id", ""))
    content.setdefault("image_scene", "An English learner practicing a realistic everyday conversation")
    content["_shared_meta"] = shared
    content["_daily_meta"] = {
        "date": datetime.now().strftime("%Y-%m-%d"),
        "category": shared.get("category", "everyday"),
        "title": shared.get("title", "📚 English Lesson"),
        "theme": shared.get("theme", "practical everyday English"),
        "key": shared.get("key", f"shared:{shared['id']}"),
        "level": student.get("level", "A2"),
        "goal": student.get("goal", "Học toàn diện"),
        "_shared_meta": shared,
        "level_guidance": LEVEL_GUIDANCE.get(student.get("level", "A2"), LEVEL_GUIDANCE["A2"]),
    }
    return content


def preference_keywords(chat_id: int) -> dict[str, int]:
    try:
        from system import teacher, teacher_memory as tm
        brief = teacher.lesson_brief(int(chat_id))
    except Exception:
        return {}
    weights: dict[str, int] = {}

    def add(text, weight):
        for token in tm._tokens(text):
            if len(token) >= 3 and token not in _GENERIC_WORDS and not token.isdigit():
                weights[token] = max(weights.get(token, 0), weight)

    target = brief.get('target') or {}
    if target:
        add(target.get('label'), 3)
    elif brief.get('objective'):
        add(brief['objective'], 2)
    for item in brief.get('review') or []:
        add(item, 1)
    for item in (brief.get('interests') or [])[:4]:
        add(item, 2)
    for item in (brief.get('needs') or [])[:3]:
        add(item, 1)
    return weights


def choose_shared_lesson(chat_id: int, force_new: bool = False) -> dict[str, Any] | None:
    student = learner.get_student(chat_id)
    level = student.get("level", "A2").upper()

    prefer = preference_keywords(chat_id)
    shared, cycle_reset = learner.claim_random_shared_lesson(chat_id, level, prefer=prefer,
                                                             support_lang=language.language_context()['support'])
    if not shared:
        return None

    if config_logger := getattr(__import__("system.config", fromlist=["logger"]), "logger", None):
        config_logger.info(
            "[LessonSelector] NO-REPEAT selected id=%s level=%s user=%s cycle_reset=%s relevance=%s title=%s",
            shared.get("id"), level, chat_id, cycle_reset, shared.get("_relevance", 0), shared.get("title"),
        )

    return _normalize_shared(shared, student)




