from __future__ import annotations

import asyncio
import os
import sqlite3
import threading
import time
from datetime import datetime
from pathlib import Path

from system import config

PREFIX = 'vozneli-'
ENABLED = os.getenv('DB_BACKUP', 'on').strip().lower() not in {'0', 'off', 'false', 'no'}
BACKUP_DIR = Path(os.getenv('DB_BACKUP_DIR', '').strip() or (config.DATA_DIR / 'backups'))


def _int_env(name: str, default: float, minimum: float) -> float:
    try:
        return max(minimum, float(os.getenv(name, str(default)) or default))
    except ValueError:
        return default


KEEP = int(_int_env('DB_BACKUP_KEEP', 14, 1))
INTERVAL_HOURS = _int_env('DB_BACKUP_INTERVAL_HOURS', 24, 1)
LOOP_SECONDS = 1800
_lock = threading.Lock()


def _db_path() -> Path:
    from system import learner
    return Path(learner.DB_PATH)


def list_backups() -> list:
    if not BACKUP_DIR.is_dir():
        return []
    files = [p for p in BACKUP_DIR.glob(PREFIX + '*.db') if p.is_file()]
    return sorted(files, key=lambda p: p.stat().st_mtime, reverse=True)


def _newest_age_hours() -> float | None:
    files = list_backups()
    if not files:
        return None
    return (time.time() - files[0].stat().st_mtime) / 3600.0


def prune(keep: int | None = None) -> int:
    keep = KEEP if keep is None else max(1, int(keep))
    removed = 0
    for old in list_backups()[keep:]:
        try:
            old.unlink()
            removed += 1
        except OSError as exc:
            config.logger.warning('[Backup] could not remove %s: %s', old.name, exc)
    return removed


def backup_now(reason: str = 'manual') -> dict:
    src_path = _db_path()
    if not src_path.is_file():
        return {'ok': False, 'error': 'no_database'}
    reason = ''.join(ch for ch in str(reason or 'manual') if ch.isalnum())[:12] or 'manual'
    with _lock:
        BACKUP_DIR.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now().strftime('%Y%m%d-%H%M%S')
        dest = BACKUP_DIR / f'{PREFIX}{stamp}-{reason}.db'
        tmp = dest.with_suffix('.tmp')
        src = dst = None
        try:
            src = sqlite3.connect(str(src_path), timeout=30)
            dst = sqlite3.connect(str(tmp))
            src.backup(dst)
            check = dst.execute('PRAGMA quick_check').fetchone()[0]
            dst.close()
            dst = None
            if str(check).lower() != 'ok':
                tmp.unlink(missing_ok=True)
                config.logger.error('[Backup] integrity check failed on the copy: %s', check)
                return {'ok': False, 'error': f'integrity_check: {check}'}
            os.replace(tmp, dest)
            removed = prune()
            size = dest.stat().st_size
            config.logger.info('[Backup] %s (%.1f MB) reason=%s removed_old=%d', dest.name, size / 1e6, reason, removed)
            return {'ok': True, 'path': str(dest), 'name': dest.name, 'size': size, 'kept': len(list_backups())}
        except Exception as exc:
            config.logger.exception('[Backup] failed: %s', exc)
            try:
                tmp.unlink(missing_ok=True)
            except OSError:
                pass
            return {'ok': False, 'error': str(exc)[:200]}
        finally:
            for conn in (dst, src):
                try:
                    if conn is not None:
                        conn.close()
                except Exception:
                    pass


def maybe_backup() -> dict | None:
    if not ENABLED:
        return None
    age = _newest_age_hours()
    if age is not None and age < INTERVAL_HOURS:
        return None
    return backup_now('daily')




async def run_loop() -> None:
    if not ENABLED:
        config.logger.info('[Backup] automatic backups are off (DB_BACKUP=off)')
        return
    while True:
        try:
            await asyncio.to_thread(maybe_backup)
        except Exception as exc:
            config.logger.warning('[Backup] loop error: %s', exc)
        await asyncio.sleep(LOOP_SECONDS)
