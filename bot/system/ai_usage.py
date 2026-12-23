import time
from datetime import datetime

_SCHEMA_READY = False
KEEP_DAYS = 60


def _day(ts=None):
    return datetime.fromtimestamp(ts or time.time()).strftime('%Y-%m-%d')


def _ensure(c):
    global _SCHEMA_READY
    if _SCHEMA_READY:
        return
    c.execute('''CREATE TABLE IF NOT EXISTS app_ai_usage(day TEXT NOT NULL, feature TEXT NOT NULL, model TEXT NOT NULL,
                 ok INTEGER NOT NULL DEFAULT 0, fail INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(day, feature, model))''')
    c.execute('DELETE FROM app_ai_usage WHERE day < ?', (_day(time.time() - KEEP_DAYS * 86400),))
    _SCHEMA_READY = True


def record(feature, model, ok, ts=None):
    try:
        from pathlib import Path
        from system import learner
        if not Path(learner.DB_PATH).is_file():
            return
        c = learner.db()
        try:
            _ensure(c)
            col = 'ok' if ok else 'fail'
            c.execute(f'''INSERT INTO app_ai_usage(day, feature, model, {col}) VALUES(?,?,?,1)
                          ON CONFLICT(day, feature, model) DO UPDATE SET {col} = {col} + 1''',
                      (_day(ts), str(feature or 'other')[:40], str(model or '-')[:80]))
            c.commit()
        finally:
            c.close()
    except Exception:
        pass


def summary(days=7, now=None):
    from system import learner
    since = _day((now or time.time()) - (max(1, int(days)) - 1) * 86400)
    c = learner.db()
    try:
        _ensure(c)
        rows = [dict(day=r[0], feature=r[1], model=r[2], ok=r[3], fail=r[4]) for r in c.execute(
            'SELECT day, feature, model, ok, fail FROM app_ai_usage WHERE day >= ? ORDER BY day DESC, feature, model', (since,))]
    finally:
        c.close()
    return {'since': since, 'rows': rows, 'ok': sum(r['ok'] for r in rows), 'fail': sum(r['fail'] for r in rows)}
