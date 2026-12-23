from __future__ import annotations

import os

DAY = 86400.0
HOUR = 3600.0


def _ladder() -> tuple:
    raw = os.getenv('SRS_INTERVALS_DAYS', '').strip()
    if raw:
        try:
            vals = tuple(float(x) for x in raw.replace(';', ',').split(',') if x.strip())
            if vals and all(v > 0 for v in vals):
                return vals
        except ValueError:
            pass
    return (1.0, 3.0, 7.0, 14.0, 30.0)


LADDER_DAYS = _ladder()
MAX_STAGE = len(LADDER_DAYS) - 1
RECOGNITION_CAP = 2
FAIL_RETRY_SECONDS = float(os.getenv('SRS_FAIL_RETRY_HOURS', '1') or 1) * HOUR
OUTCOMES = ('independent', 'recognized', 'with_hint', 'failed')


def interval_seconds(stage: int) -> float:
    stage = max(0, min(int(stage or 0), MAX_STAGE))
    return LADDER_DAYS[stage] * DAY


def next_review(stage, outcome: str, now: float) -> tuple[int, float]:
    try:
        stage = max(0, min(int(stage or 0), MAX_STAGE))
    except (TypeError, ValueError):
        stage = 0
    outcome = outcome if outcome in OUTCOMES else 'with_hint'
    if outcome == 'independent':
        new = min(stage + 1, MAX_STAGE)
        return new, now + interval_seconds(new)
    if outcome == 'recognized':
        new = min(stage + 1, max(stage, RECOGNITION_CAP))
        return new, now + interval_seconds(new)
    if outcome == 'failed':
        return 0, now + FAIL_RETRY_SECONDS
    return stage, now + interval_seconds(0)


def describe(stage) -> str:
    try:
        return f'{LADDER_DAYS[max(0, min(int(stage or 0), MAX_STAGE))]:g}d'
    except (TypeError, ValueError):
        return f'{LADDER_DAYS[0]:g}d'
