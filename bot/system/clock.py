import os
import re
from contextvars import ContextVar
from datetime import datetime, timedelta, timezone

DEVICE_OFFSET = ContextVar('device_offset', default=None)
_OFFSET_RX = re.compile(r'^[+-]?\d{1,3}$')


def parse_offset(value):
    s = str(value if value is not None else '').strip()
    if not _OFFSET_RX.match(s):
        return None
    minutes = int(s)
    return minutes if -840 <= minutes <= 840 else None


def offset_minutes() -> int:
    current = DEVICE_OFFSET.get()
    if current is not None:
        return current
    try:
        return int(round(float(os.environ.get('REVIEW_TZ_OFFSET') or os.environ.get('VOCAB6000_TZ_OFFSET') or 7) * 60))
    except ValueError:
        return 420


def tz():
    return timezone(timedelta(minutes=offset_minutes()))


def date_at(ts, minutes=None) -> str:
    zone = tz() if minutes is None else timezone(timedelta(minutes=minutes))
    return datetime.fromtimestamp(float(ts), zone).strftime('%Y-%m-%d')


def add_days(date_str, days) -> str:
    return (datetime.strptime(date_str, '%Y-%m-%d') + timedelta(days=days)).strftime('%Y-%m-%d')


def day_start(date_str) -> float:
    return datetime.strptime(date_str, '%Y-%m-%d').replace(tzinfo=tz()).timestamp()
