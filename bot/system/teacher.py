from __future__ import annotations

from typing import Any

from system import i18n, language, learner, teacher_memory as tm

PHASES = (
    ('foundation', '🌱 Nền tảng từ số 0', 'A1', 0, 35),
    ('survival', '🗣️ Giao tiếp căn bản', 'A1', 25, 50),
    ('everyday', '🏠 Giao tiếp đời sống', 'A2', 40, 60),
    ('independent', '💬 Giao tiếp độc lập', 'B1', 55, 72),
    ('fluent', '🚀 Nói trôi chảy', 'B2', 68, 82),
    ('advanced', '🎓 Nói tự nhiên nâng cao', 'C1', 78, 100),
)

SKILLS = ('vocabulary', 'grammar', 'listening', 'speaking', 'writing')

PHASE_GUIDANCE_EN = {
    'foundation': 'Beginner: short explanations in {S}; teach sounds, words and very basic sentence patterns, one pattern at a time; '
                  'listen - imitate - say it yourself. Practice is always in simple English.',
    'survival': 'Essential everyday phrases: greetings, introductions, numbers, time, needs, short questions and answers. {S} helps '
                'with explanations when needed; English stays short, natural and easy to imitate.',
    'everyday': 'Everyday conversations by situation: connect vocabulary with sentences and grammar with dialogue, then let the '
                'learner speak. English first; {S} only to clarify difficult points.',
    'independent': 'Quick responses, storytelling, questions and answers, paraphrasing and building new sentences. English is the '
                   'main language of the lesson; {S} only when it speeds up understanding.',
    'fluent': 'Longer, faster conversations, collocations, paraphrase, nuance and quick responses. Almost entirely in English; '
              '{S} only when the learner is really stuck.',
    'advanced': 'Naturalness, register, nuance, idioms, discourse and argument in natural English; explain nuance when needed.',
}

DIFFICULTY_ADVICE = {
    'increase': 'succeeds independently -> raise difficulty one small step (longer answers, less support, new contexts)',
    'hold': 'one independent success -> confirm once more in a new context before raising difficulty',
    'guided': 'succeeds only with hints -> keep guided practice at this level',
    'simplify': 'struggled -> make the step smaller, model it first, then let them try',
    'change_method': 'failed repeatedly -> change the explanation method (contrast, personal examples, explicit rule)',
    'assess': 'no evidence yet -> estimate it through natural conversation',
}
SKILL_LABEL_KEYS = {
    'listening': 'bot.learning_hub.learning_hub.nghe_hieu', 'speaking_fluency': 'bot.learning_hub.learning_hub.noi_luu_loat',
    'grammar_accuracy': 'bot.learning_hub.learning_hub.ngu_phap_chinh_xac', 'vocabulary_knowledge': 'bot.learning_hub.learning_hub.von_tu',
    'active_vocabulary': 'bot.learning_hub.learning_hub.dung_tu_chu_dong', 'pronunciation': 'bot.speaking.speaking.phat_am',
    'reading': 'bot.learning_hub.learning_hub.doc_hieu', 'writing': 'bot.learning_hub.learning_hub.viet',
    'naturalness': 'bot.learning_hub.learning_hub.dien_dat_tu_nhien', 'conversational_confidence': 'bot.learning_hub.learning_hub.tu_tin_giao_tiep',
}
_OUTCOME_RANK = {'independent': 2, 'with_hint': 1, 'struggled': 0}
_LIKELY_CAUSE = {
    'vietnamese_interference': 'interference', 'tense': 'tense', 'article': 'article', 'word_stress': 'word_stress',
    'sentence_stress': 'sentence_stress', 'pronunciation': 'pronunciation', 'preposition': 'preposition',
}


def _avg(masteries: dict[str, Any]) -> float:
    vals = [float((masteries.get(k) or {}).get('mastery') or 0) for k in SKILLS]
    return sum(vals) / len(vals) if vals else 0.0


def _phase_from(level: str, avg: float, vocab_count: int, mistakes: int) -> dict[str, Any]:
    level = str(level or 'A1').upper()
    if level == 'A1' and avg < 15 and vocab_count < 30:
        return dict(zip(('code', 'title', 'level', 'minimum', 'maximum'), PHASES[0]))
    candidates = [p for p in PHASES if p[2] <= level]
    phase = candidates[-1] if candidates else PHASES[0]
    if avg > 0:
        for item in reversed(PHASES):
            if item[2] <= level and avg >= item[3]:
                phase = item
                break
    out = dict(zip(('code', 'title', 'level', 'minimum', 'maximum'), phase))
    out['avg_mastery'] = round(avg, 1)
    out['mistakes'] = int(mistakes)
    return out


def teaching_language(student: dict[str, Any]) -> tuple[str, str]:
    mode = language.mode(student or {})
    return language.MODES[mode]['description'], language.mode_line(student or {})


def phase_guidance(code: str) -> str:
    sup = i18n.support()
    return i18n.tr(f'bot.teacher.guide_{code}', support_lang='tiếng Việt' if sup == 'vi' else i18n.name_of(sup, 'native'))


def phase_guidance_en(code: str) -> str:
    text = PHASE_GUIDANCE_EN.get(code, '')
    ctx = language.language_context()
    return text.replace('{S}', 'simple Spanish' if language.support_is_target(ctx) else ctx['support_name_en'])


def skill_decision(outcomes: list) -> str:
    o = [x for x in (outcomes or []) if x in _OUTCOME_RANK][:4]
    if not o:
        return 'assess'
    if o[0] == 'independent':
        return 'increase' if len(o) >= 2 and o[1] == 'independent' else 'hold'
    if o[0] == 'with_hint':
        return 'guided'
    return 'change_method' if len(o) >= 2 and o[1] == 'struggled' else 'simplify'


def difficulty(chat_id: int, outcomes: dict | None = None) -> dict:
    outcomes = tm.recent_skill_outcomes(chat_id) if outcomes is None else outcomes
    return {skill: {'decision': skill_decision(outcomes.get(skill)), 'advice': DIFFICULTY_ADVICE[skill_decision(outcomes.get(skill))]}
            for skill in tm.SKILLS if outcomes.get(skill)}


def _score(skills: dict, key: str):
    s = skills.get(key) or {}
    return float(s['score']) if int(s.get('scored') or 0) >= 2 else None


def _pattern_weight(p: dict) -> float:
    return (int(p.get('occurrences') or 0) * 2 + tm.IMPACT_RANK.get(p.get('impact') or 'noticeable', 1) * 3
            + (2 if p.get('due') else 0) - int(p.get('self_corrections') or 0) * 0.5)


def evaluate(chat_id: int, snap: dict | None = None) -> dict:
    snap = snap if snap is not None else tm.learner_snapshot(chat_id)
    skills = snap.get('skills') or {}
    outcomes = tm.recent_skill_outcomes(chat_id)
    decisions = {k: skill_decision(outcomes.get(k)) for k in tm.SKILLS if outcomes.get(k)}
    patterns = [p for p in (snap.get('recurring_mistakes') or []) if p.get('status') != 'mastered']
    concepts = snap.get('concepts_in_progress') or []

    main = None
    if patterns:
        p = max(patterns, key=_pattern_weight)
        main = {'type': 'mistake', 'label': p['label'], 'error_type': p['type'], 'wrong': p['wrong'], 'correct': p['correct'],
                'occurrences': p['occurrences'], 'self_corrections': p['self_corrections'], 'impact': p.get('impact'),
                'review_action': p['review_action'], 'next_approach': p.get('next_approach'),
                'likely_cause': _pattern_cause(chat_id, p)}
    rated = {k: v['score'] for k, v in skills.items() if int(v.get('scored') or 0) >= 2}
    weakest = min(rated, key=rated.get) if len(rated) >= 2 else None
    if main is None and weakest:
        main = {'type': 'skill', 'label': tm.SKILL_LABELS[weakest], 'skill': weakest, 'score': rated[weakest],
                'likely_cause': None, 'review_action': DIFFICULTY_ADVICE[decisions.get(weakest, 'assess')]}

    signals = []
    g, sp = _score(skills, 'grammar_accuracy'), _score(skills, 'speaking_fluency')
    if (g is not None and sp is not None and g - sp >= 15) or any(c['knowledge'] and c['performance'] == 0 and c['help_needed'] for c in concepts):
        signals.append('knows_rules_but_cannot_speak')
    rd, ls = _score(skills, 'reading'), _score(skills, 'listening')
    if rd is not None and ls is not None and rd - ls >= 15:
        signals.append('reads_but_struggles_listening')
    interference = [p for p in patterns if p['type'] == 'vietnamese_interference']
    if len(interference) >= 2 or sum(p['occurrences'] for p in interference) >= 3:
        signals.append('literal_translation_from_vietnamese')

    if main and main['type'] == 'mistake' and main['occurrences'] >= 3 and not main['self_corrections']:
        need = 'new_explanation_method'
    elif main and main['type'] == 'mistake' and main['self_corrections']:
        need = 'independent_use_in_new_context'
    elif any(not c['knowledge'] for c in concepts):
        need = 'explanation'
    elif 'knows_rules_but_cannot_speak' in signals:
        need = 'speaking_practice'
    elif main:
        need = 'guided_practice'
    else:
        need = 'assessment' if not skills else 'practice'

    reviews_due = {k: v for k, v in (snap.get('due_counts') or {}).items() if v}
    if not snap.get('skills') and not snap.get('sessions_completed') and not patterns:
        best = 'natural conversation that gradually reveals the learner\'s level and needs (no formal test)'
    elif need == 'new_explanation_method':
        best = f'teach "{main["label"]}" with a different method ({main.get("next_approach") or "contrasting examples"}), then guided practice'
    elif reviews_due and (reviews_due.get('mistakes') or reviews_due.get('concepts')):
        best = 'retrieval practice of due items woven into conversation (learner produces first, then feedback)'
    elif 'literal_translation_from_vietnamese' in signals:
        best = f'contrastive examples: {language.l1_style()} vs the natural English sentence, then original sentences'
    elif 'knows_rules_but_cannot_speak' in signals:
        best = 'practical speaking: short real situations where the known structures must be used'
    elif 'reads_but_struggles_listening' in signals:
        best = 'listening practice: short natural audio-style turns, check understanding, then respond'
    elif need == 'independent_use_in_new_context':
        best = f'spontaneous-use test of "{main["label"]}" in a new situation without hints'
    elif main:
        best = f'guided practice on "{main["label"]}" inside natural conversation'
    else:
        best = 'conversation on a topic the learner likes, with one small new chunk'

    return {
        'understands': (snap.get('recently_mastered') or [])[:5] + [c['label'] for c in concepts if c['knowledge']][:5],
        'not_yet_understood': [c['label'] for c in concepts if not c['knowledge'] or c['state'] == 'forgotten'][:5],
        'main_weakness': main,
        'need': need,
        'signals': signals,
        'ready_for_harder': [k for k, d in decisions.items() if d == 'increase'],
        'needs_easier': [k for k, d in decisions.items() if d in ('simplify', 'change_method')],
        'difficulty': {k: d for k, d in decisions.items()},
        'reviews_due': reviews_due,
        'best_activity': best,
    }


def _pattern_cause(chat_id: int, p: dict) -> str | None:
    cause = ''
    try:
        with learner.LOCK:
            c = learner.db()
            try:
                row = c.execute('SELECT cause FROM mistake_patterns WHERE chat_id=? AND pattern_key=?', (int(chat_id), p['pattern_key'])).fetchone()
            finally:
                c.close()
        cause = (row['cause'] if row else '') or ''
    except Exception:
        cause = ''
    if cause:
        return cause
    key = _LIKELY_CAUSE.get(p.get('type') or '')
    guess = language.cause(key) if key else ''
    return f'{guess} (heuristic)' if guess else None


def learning_priorities(chat_id: int, snap: dict | None = None, limit: int = 5) -> list:
    snap = snap if snap is not None else tm.learner_snapshot(chat_id)
    ev = evaluate(chat_id, snap)
    out: list = []

    def add(kind, label, reason, action, label_vi):
        if label and not any(x['label'] == label for x in out):
            out.append({'kind': kind, 'label': tm._clip(label, 120), 'reason': tm._clip(reason, 200),
                        'action': tm._clip(action, 220), 'label_vi': tm._clip(label_vi, 160)})

    new_learner = not snap.get('skills') and not snap.get('sessions_completed') and not snap.get('recurring_mistakes')
    if new_learner:
        gaps = snap.get('gaps') or []
        add('assessment', 'get to know the learner', 'no evidence yet - the app level is not an assessment',
            'estimate each skill separately through natural conversation (no formal test, no announcement) and find out the '
            '"not known yet" items gradually' if gaps else 'estimate each skill separately through natural conversation',
            i18n.tr('bot.teacher.pri_assess'))
    patterns = sorted([p for p in (snap.get('recurring_mistakes') or []) if p.get('status') != 'mastered'], key=_pattern_weight, reverse=True)
    for p in patterns[:2]:
        if p['occurrences'] >= 2 or p.get('due') or p.get('impact') == 'blocks_meaning':
            add('mistake', p['label'], f"{p['occurrences']}x, impact {p.get('impact')}" + (', due for review' if p.get('due') else ''),
                p['review_action'], i18n.tr('bot.teacher.pri_mistake', label=p['label'], n=p['occurrences']))
    for c in [c for c in (snap.get('concepts_in_progress') or []) if c.get('due') or c['state'] == 'forgotten'][:2]:
        add('review', c['label'], f"{c['state']}, due for review", 'active recall: make the learner produce it before helping',
            i18n.tr('bot.teacher.pri_review', label=c['label']))
    words = [v['word'] for v in (snap.get('vocab_review') or [])][:4]
    if words:
        add('vocabulary', 'vocabulary due: ' + ', '.join(words), 'spaced review is due',
            'ask for the word through a situation or definition (no meaning shown), then use it in a sentence',
            i18n.tr('bot.teacher.pri_vocab', words=', '.join(words)))
    last = snap.get('last_session') or {}
    nxt = ((last.get('summary') or {}).get('recommended_next_objective') or (last.get('summary') or {}).get('next_objective') or '')
    if nxt:
        add('continue', nxt, 'recommended at the end of the last session', 'continue from it unless the learner wants something else',
            i18n.tr('bot.teacher.pri_continue', next=nxt))
    sig = ev['signals']
    if 'literal_translation_from_vietnamese' in sig:
        l1 = language.l1_name()
        add('contrast', f'literal translations from {l1}' if l1 else 'literal translations', 'several interference mistakes',
            f'contrast {language.l1_style()} with the natural English one; ask for original sentences', i18n.tr('bot.teacher.pri_contrast'))
    if 'knows_rules_but_cannot_speak' in sig:
        add('speaking', 'use known structures in real speaking', 'knows the rules better than they can use them when speaking',
            'short realistic speaking situations; reduce explanations', i18n.tr('bot.teacher.pri_speaking'))
    if 'reads_but_struggles_listening' in sig:
        add('listening', 'listening comprehension', 'understands written English better than audio',
            'short natural spoken turns; check understanding, then respond', i18n.tr('bot.teacher.pri_listening'))
    for c in [c for c in (snap.get('concepts_in_progress') or []) if c['knowledge'] and c['state'] in ('understood', 'practicing')][:1]:
        add('performance', c['label'], 'understood but not yet used independently',
            'guided practice -> independent use in a new context', i18n.tr('bot.teacher.pri_performance', label=c['label']))
    main = ev.get('main_weakness') or {}
    if main.get('type') == 'skill':
        add('skill', main['label'], f"weakest skill ({main.get('score')}/100)", main.get('review_action') or '',
            i18n.tr('bot.teacher.pri_skill', label=main['label']))
    if not out:
        add('conversation', 'natural conversation', 'no urgent weakness recorded',
            'talk about their interests; introduce one useful chunk; note new evidence', i18n.tr('bot.teacher.pri_conversation'))
    return out[:max(1, int(limit))]


def priorities_text(priorities: list, decisions: dict | None = None) -> list:
    lines = [f"  {i}. [{p['kind']}] {p['label']} - {p['reason']} -> {p['action']}" for i, p in enumerate(priorities, 1)]
    if decisions:
        bits = [f"{tm.SKILL_LABELS.get(k, k)}: {DIFFICULTY_ADVICE[d].split(' -> ')[1]}" for k, d in decisions.items() if d != 'assess']
        if bits:
            lines.append('  Difficulty by skill: ' + '; '.join(bits) + '.')
    return lines


_APP_FOCUS = {'listening': 'listening', 'speaking_fluency': 'speaking', 'grammar_accuracy': 'grammar', 'vocabulary_knowledge': 'vocabulary',
              'active_vocabulary': 'vocabulary', 'pronunciation': 'speaking', 'reading': 'reading', 'writing': 'writing',
              'naturalness': 'speaking', 'conversational_confidence': 'speaking'}


def _recent_lesson_titles(chat_id: int, limit: int = 8) -> list:
    try:
        with learner.LOCK:
            c = learner.db()
            try:
                rows = c.execute("SELECT title FROM lesson_history WHERE chat_id=? AND COALESCE(title,'')<>'' ORDER BY id DESC LIMIT ?",
                                 (int(chat_id), int(limit))).fetchall()
            finally:
                c.close()
        return [tm._clip(r['title'], 80) for r in rows]
    except Exception:
        return []


def lesson_brief(chat_id: int, snap: dict | None = None) -> dict:
    snap = snap if snap is not None else tm.learner_snapshot(chat_id)
    ev = evaluate(chat_id, snap)
    prof = snap.get('profile') or {}
    notes = snap.get('notes') or {}
    main = ev.get('main_weakness') or {}
    last = (snap.get('last_session') or {}).get('summary') or {}
    concepts = [c for c in (snap.get('concepts_in_progress') or []) if c['state'] != 'mastered']
    target, objective, why, why_vi, focus_skill = None, '', '', '', None
    strong_mistake = main.get('type') == 'mistake' and (int(main.get('occurrences') or 0) >= 2 or main.get('impact') == 'blocks_meaning')
    last_objective = last.get('recommended_next_objective') or last.get('next_objective')
    if main.get('type') == 'mistake' and (strong_mistake or not last_objective):
        n = int(main.get('occurrences') or 0)
        target = {k: main.get(k) for k in ('label', 'error_type', 'wrong', 'correct', 'occurrences')}
        objective = f"use \"{main['label']}\" correctly in real sentences"
        if n >= 2:
            why = f"this mistake has appeared {n} times (e.g. \"{main['wrong']}\" -> \"{main['correct']}\")"
            why_vi = i18n.tr('bot.teacher.why_repeat', n=n, wrong=main['wrong'], correct=main['correct'])
        else:
            why = f"a recent mistake (\"{main['wrong']}\" -> \"{main['correct']}\") - fix it before it becomes a habit"
            why_vi = i18n.tr('bot.teacher.why_recent', wrong=main['wrong'], correct=main['correct'])
        focus_skill = _APP_FOCUS.get(tm.ERROR_SKILL.get(main.get('error_type') or '', 'grammar_accuracy'))
    elif last_objective:
        objective = last_objective
        why, why_vi = 'recommended at the end of the last session', i18n.tr('bot.teacher.why_last')
    elif concepts:
        c = concepts[0]
        objective = f"use \"{c['label']}\" independently"
        why = f"understood but not yet used without help ({c['state']})"
        why_vi = i18n.tr('bot.teacher.why_concept', label=c['label'])
    elif main.get('type') == 'skill':
        objective = f"improve {main['label']}"
        why, why_vi = 'weakest skill in the recent evidence', i18n.tr('bot.teacher.why_skill')
        focus_skill = _APP_FOCUS.get(main.get('skill') or '')
    review = [v['word'] for v in (snap.get('vocab_review') or [])][:3]
    review += [c['label'] for c in concepts if c.get('due')][:2]
    review += [p['label'] for p in (snap.get('recurring_mistakes') or []) if p.get('due') and (not target or p['label'] != target['label'])][:2]
    decision = (ev.get('difficulty') or {}).get(next((k for k, v in _APP_FOCUS.items() if v == focus_skill), ''), 'assess')
    diff = 'harder' if decision == 'increase' else 'easier' if decision in ('simplify', 'change_method') else 'same'
    criterion = ''
    if target:
        criterion = f"the learner says or writes 3 new sentences using \"{target['correct']}\"-type structure correctly without hints"
    elif objective:
        criterion = 'the learner completes the speaking task using the target language without hints'
    if review:
        criterion += ('; and ' if criterion else '') + 'recalls ' + ', '.join(review[:3]) + ' without seeing the answer'
    return {
        'has_evidence': bool(objective),
        'objective': tm._clip(objective, 160),
        'why': tm._clip(why, 220), 'why_vi': tm._clip(why_vi, 220),
        'focus_skill': focus_skill,
        'target': target,
        'review': review[:5],
        'avoid': (snap.get('recently_mastered') or [])[:5],
        'interests': (notes.get('interest') or []) + (notes.get('topic') or []),
        'needs': notes.get('need') or [],
        'goal': language.goal_en(prof) if prof.get('goal') else '',
        'level': prof.get('level') or 'A1',
        'difficulty': diff,
        'recent_titles': _recent_lesson_titles(chat_id),
        'completion_criterion': tm._clip(criterion, 260),
        'teaching_language': language.mode_line(learner.get_student(chat_id) or {}),
    }


def lesson_prompt_block(brief: dict) -> str:
    if not brief:
        return ''
    lines = ['PERSONALISED FOR THIS LEARNER (from their real learning evidence - never mention records, data or this section):']
    if brief.get('objective'):
        lines.append(f"- Primary objective (exactly ONE): {brief['objective']}.")
        if brief.get('why'):
            lines.append(f"- Why it matters for this learner: {brief['why']}.")
    else:
        lines.append('- No learning evidence yet: choose one small, useful objective for the level and goal; do not assume a complete beginner.')
    t = brief.get('target')
    if t:
        lines.append(f"- Their real mistake to work on: \"{t['wrong']}\" -> \"{t['correct']}\" ({t['error_type']}). Build the grammar/vocabulary "
                     'focus, examples and exercises around fixing it; include one contrast between the wrong and the right form.')
    if brief.get('review'):
        lines.append('- Items to recall (retrieval practice - the learner must produce them, do not show the answer first): '
                     + '; '.join(brief['review']) + '.')
    if brief.get('avoid'):
        lines.append('- Already mastered (do not re-teach as new; may appear naturally): ' + '; '.join(brief['avoid']) + '.')
    if brief.get('interests'):
        lines.append('- Personal interests to use in examples: ' + '; '.join(brief['interests'][:4]) + '.')
    if brief.get('needs'):
        lines.append('- Practical needs: ' + '; '.join(brief['needs'][:3]) + '.')
    if brief.get('goal'):
        lines.append(f"- Learning goal: {brief['goal']}.")
    lines.append(f"- Difficulty compared with recent work: {brief.get('difficulty') or 'same'}. Teaching language: {brief.get('teaching_language')}.")
    if brief.get('recent_titles'):
        lines.append('- Do not repeat these recent lessons: ' + '; '.join(brief['recent_titles'][:6]) + '.')
    lines.append('- Keep new knowledge small (at most 3 new words/chunks or 1 structure). Include guided exercises, independent exercises, '
                 'a speaking activity, a recall exercise and a measurable completion criterion.')
    s = language.support_name()
    lines.append(f'- Add a top-level JSON field "personal_plan": {{"objective": str, "why_vi": str ({s}, one sentence), '
                 '"new_knowledge": [max 3 str], "recall_items": [str], "speaking_task": str, "recall_exercise": str, '
                 f'"completion_criterion_vi": str ({s})}}.')
    return '\n'.join(lines)


def personal_note_vi(brief: dict) -> str:
    if not brief or not brief.get('has_evidence'):
        return ''
    lines = [i18n.tr('bot.teacher.note_title')]
    t = brief.get('target')
    if t:
        lines.append(i18n.tr('bot.teacher.note_avoid', wrong=t['wrong'], correct=t['correct']))
    else:
        lines.append(i18n.tr('bot.teacher.note_focus', objective=brief['objective']))
    if brief.get('why_vi'):
        lines.append(f"💡 {brief['why_vi']}")
    if brief.get('review'):
        lines.append(i18n.tr('bot.teacher.note_review', items=', '.join(brief['review'][:4])))
    lines.append(i18n.tr('bot.teacher.note_done'))
    return '\n'.join(lines)


def build_context(student: dict[str, Any], learning: dict[str, Any] | None = None, vocab_count: int = 0, mistakes: int = 0,
                  chat_id: int | None = None) -> dict[str, Any]:
    learning = learning or {}
    mastery = learning.get('mastery') or {}
    phase = _phase_from(student.get('level'), _avg(mastery), vocab_count, mistakes)
    weak = list(learning.get('weak_skills') or [])[:3]
    due = list(learning.get('due_reviews') or [])[:8]
    if not weak:
        weak = sorted(SKILLS, key=lambda x: float((mastery.get(x) or {}).get('mastery') or 0))[:2]
    lang_vi, lang_en = teaching_language(student)
    out = {
        'phase': phase,
        'teaching_language': lang_vi,
        'teaching_language_en': lang_en,
        'guidance': phase_guidance(phase['code']),
        'guidance_en': phase_guidance_en(phase['code']),
        'support_lang': language.language_context(student)['support'],
        'language_block': language.prompt_block(student),
        'mastery': mastery,
        'weak_skills': weak,
        'due_reviews': due,
        'level': str(student.get('level') or 'A1').upper(),
        'target_level': str(student.get('target_level') or 'B1').upper(),
        'goal': student.get('goal') or 'Giao tiếp tiếng Anh',
        'goal_en': language.goal_en(student),
        'teacher_style': student.get('teacher_style') or 'Friendly Teacher',
        'correction_mode': student.get('correction_mode') or 'Nhẹ nhàng',
    }
    if chat_id:
        try:
            snap = tm.learner_snapshot(int(chat_id))
            pri = learning_priorities(int(chat_id), snap, limit=4)
            ev = evaluate(int(chat_id), snap)
            out['priorities'] = [{'kind': p['kind'], 'label': p['label'], 'label_vi': p['label_vi']} for p in pri]
            out['next_focus'] = pri[0]['label_vi'] if pri else ''
            out['difficulty'] = {i18n.tr(SKILL_LABEL_KEYS[k]) if k in SKILL_LABEL_KEYS else k: i18n.tr(f'bot.teacher.diff_{d}') for k, d in ev['difficulty'].items()}
            out['memory'] = {
                'recurring_mistakes': len([p for p in snap.get('recurring_mistakes') or [] if p['occurrences'] >= 2]),
                'mastered': len(snap.get('recently_mastered') or []),
                'due': sum((snap.get('due_counts') or {}).values()),
            }
        except Exception:
            pass
    return out




