import re
import sqlite3, json, threading, time, shutil, hashlib
from pathlib import Path
from system import config
DB_PATH=config.DATA_DIR/'vozneli.db'
LOCK=threading.RLock()

def db():
    c=sqlite3.connect(DB_PATH, check_same_thread=False, timeout=30); c.row_factory=sqlite3.Row; c.execute('PRAGMA busy_timeout=30000'); c.execute('PRAGMA journal_mode=WAL'); c.execute('PRAGMA synchronous=NORMAL'); c.execute('PRAGMA foreign_keys=ON'); return c

_DB_INITIALIZED = False



def _migrate_user_platform(c):
    c.executescript("""
    CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at REAL NOT NULL);
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT, telegram_id INTEGER NOT NULL UNIQUE, username TEXT, display_name TEXT,
        status TEXT NOT NULL DEFAULT 'active', created_at REAL NOT NULL, updated_at REAL NOT NULL, last_seen_at REAL, deleted_at REAL
    );
    CREATE INDEX IF NOT EXISTS idx_users_status ON users(status);
    CREATE INDEX IF NOT EXISTS idx_users_last_seen ON users(last_seen_at);
    CREATE TABLE IF NOT EXISTS user_profiles (
        user_id INTEGER PRIMARY KEY, full_name TEXT, country TEXT, timezone TEXT DEFAULT 'Asia/Ho_Chi_Minh', native_language TEXT DEFAULT 'vi',
        learning_goal TEXT, target_level TEXT, birth_year INTEGER, occupation TEXT, metadata_json TEXT DEFAULT '{}', created_at REAL NOT NULL, updated_at REAL NOT NULL,
        FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS user_settings (
        user_id INTEGER PRIMARY KEY, language TEXT DEFAULT 'vi', current_level TEXT, voice TEXT, voice_speed REAL DEFAULT 1.0, daily_goal INTEGER DEFAULT 1,
        notifications_enabled INTEGER NOT NULL DEFAULT 1, auto_play_audio INTEGER NOT NULL DEFAULT 1, show_translation INTEGER NOT NULL DEFAULT 1,
        metadata_json TEXT DEFAULT '{}', created_at REAL NOT NULL, updated_at REAL NOT NULL, FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS plans (
        id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, description TEXT, price_minor INTEGER NOT NULL DEFAULT 0,
        currency TEXT NOT NULL DEFAULT 'VND', duration_days INTEGER, status TEXT NOT NULL DEFAULT 'active', metadata_json TEXT DEFAULT '{}', created_at REAL NOT NULL, updated_at REAL NOT NULL
    );
    CREATE TABLE IF NOT EXISTS entitlements (
        id INTEGER PRIMARY KEY AUTOINCREMENT, plan_id INTEGER NOT NULL, feature_code TEXT NOT NULL, value_json TEXT NOT NULL DEFAULT 'true',
        created_at REAL NOT NULL, updated_at REAL NOT NULL, UNIQUE(plan_id, feature_code), FOREIGN KEY(plan_id) REFERENCES plans(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS subscriptions (
        id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, plan_id INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
        started_at REAL, expires_at REAL, auto_renew INTEGER NOT NULL DEFAULT 0, source TEXT, external_reference TEXT, metadata_json TEXT DEFAULT '{}',
        created_at REAL NOT NULL, updated_at REAL NOT NULL, FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE, FOREIGN KEY(plan_id) REFERENCES plans(id)
    );
    CREATE INDEX IF NOT EXISTS idx_subscriptions_user_status ON subscriptions(user_id, status);
    CREATE INDEX IF NOT EXISTS idx_subscriptions_expiry ON subscriptions(expires_at);
    CREATE TABLE IF NOT EXISTS payments (
        id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, subscription_id INTEGER, plan_id INTEGER, order_id TEXT NOT NULL UNIQUE,
        provider TEXT NOT NULL, provider_transaction_id TEXT, amount_minor INTEGER NOT NULL, currency TEXT NOT NULL DEFAULT 'VND', status TEXT NOT NULL DEFAULT 'pending',
        payment_method TEXT, paid_at REAL, refunded_at REAL, metadata_json TEXT DEFAULT '{}', created_at REAL NOT NULL, updated_at REAL NOT NULL,
        FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE, FOREIGN KEY(subscription_id) REFERENCES subscriptions(id), FOREIGN KEY(plan_id) REFERENCES plans(id)
    );
    CREATE INDEX IF NOT EXISTS idx_payments_user_created ON payments(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_payments_provider_tx ON payments(provider, provider_transaction_id);
    CREATE TABLE IF NOT EXISTS payment_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT, payment_id INTEGER NOT NULL, event_type TEXT NOT NULL, provider_event_id TEXT UNIQUE,
        payload_json TEXT NOT NULL DEFAULT '{}', created_at REAL NOT NULL, FOREIGN KEY(payment_id) REFERENCES payments(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS user_activity (
        id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, activity_type TEXT NOT NULL, reference_type TEXT, reference_id TEXT,
        metadata_json TEXT DEFAULT '{}', created_at REAL NOT NULL, FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_user_activity_user_time ON user_activity(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_user_activity_type_time ON user_activity(activity_type, created_at DESC);
    CREATE TABLE IF NOT EXISTS user_entitlements (
        id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, feature_code TEXT NOT NULL, value_json TEXT NOT NULL DEFAULT 'true',
        source_type TEXT NOT NULL DEFAULT 'manual', source_id INTEGER, starts_at REAL, expires_at REAL, status TEXT NOT NULL DEFAULT 'active',
        created_at REAL NOT NULL, updated_at REAL NOT NULL, FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_user_entitlements_lookup ON user_entitlements(user_id, feature_code, status, expires_at);
    CREATE TABLE IF NOT EXISTS referral_codes (
        id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, code TEXT NOT NULL UNIQUE, status TEXT NOT NULL DEFAULT 'active', created_at REAL NOT NULL,
        FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS referrals (
        id INTEGER PRIMARY KEY AUTOINCREMENT, referrer_user_id INTEGER NOT NULL, referred_user_id INTEGER NOT NULL UNIQUE, referral_code_id INTEGER,
        status TEXT NOT NULL DEFAULT 'registered', rewarded_at REAL, created_at REAL NOT NULL, FOREIGN KEY(referrer_user_id) REFERENCES users(id),
        FOREIGN KEY(referred_user_id) REFERENCES users(id), FOREIGN KEY(referral_code_id) REFERENCES referral_codes(id)
    );
    """)
    now=time.time()
    legacy=c.execute('SELECT chat_id,level,target_level,goal,explanation_language,created_at,updated_at FROM students').fetchall()
    for row in legacy:
        tid=int(row['chat_id']); created=float(row['created_at'] or now); updated=float(row['updated_at'] or created)
        c.execute("INSERT INTO users(telegram_id,status,created_at,updated_at,last_seen_at) VALUES(?,?,?,?,?) ON CONFLICT(telegram_id) DO UPDATE SET updated_at=excluded.updated_at", (tid,'active',created,updated,updated))
        uid=c.execute('SELECT id FROM users WHERE telegram_id=?',(tid,)).fetchone()['id']
        c.execute("INSERT INTO user_profiles(user_id,learning_goal,target_level,native_language,created_at,updated_at) VALUES(?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET learning_goal=COALESCE(user_profiles.learning_goal,excluded.learning_goal),target_level=COALESCE(user_profiles.target_level,excluded.target_level),native_language=COALESCE(user_profiles.native_language,excluded.native_language),updated_at=excluded.updated_at", (uid,row['goal'],row['target_level'],row['explanation_language'] or 'vi',created,updated))
        c.execute("INSERT INTO user_settings(user_id,language,current_level,created_at,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET current_level=COALESCE(user_settings.current_level,excluded.current_level),updated_at=excluded.updated_at", (uid,row['explanation_language'] or 'vi',row['level'],created,updated))
    for code,name,days in [('FREE','Free',None),('VIP_MONTHLY','VIP tháng',30),('VIP_YEARLY','VIP năm',365)]:
        c.execute("INSERT INTO plans(code,name,duration_days,created_at,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(code) DO NOTHING",(code,name,days,now,now))
    for v,n in {1:'core_users_and_profiles',2:'plans_subscriptions_payments',3:'entitlements_activity_referrals'}.items():
        c.execute('INSERT OR IGNORE INTO schema_migrations(version,name,applied_at) VALUES(?,?,?)',(v,n,now))
    c.execute('PRAGMA user_version=3')

def _ensure_user(c, chat_id, username=None, display_name=None, touch=True):
    now=time.time(); row=c.execute('SELECT id FROM users WHERE telegram_id=?',(int(chat_id),)).fetchone()
    if not row:
        c.execute('INSERT INTO users(telegram_id,username,display_name,status,created_at,updated_at,last_seen_at) VALUES(?,?,?,?,?,?,?)',(int(chat_id),username,display_name,'active',now,now,now))
        uid=c.execute('SELECT id FROM users WHERE telegram_id=?',(int(chat_id),)).fetchone()['id']
        c.execute('INSERT INTO user_profiles(user_id,created_at,updated_at) VALUES(?,?,?)',(uid,now,now))
        c.execute('INSERT INTO user_settings(user_id,current_level,created_at,updated_at) VALUES(?,?,?,?)',(uid,config.DEFAULT_LEVEL,now,now))
        return int(uid)
    if touch:
        c.execute('UPDATE users SET username=COALESCE(?,username),display_name=COALESCE(?,display_name),updated_at=?,last_seen_at=? WHERE id=?',(username,display_name,now,now,int(row['id'])))
    return int(row['id'])

def _migrate_shared_lessons(c):
    definitions = {
        'category': 'TEXT', 'theme': 'TEXT', 'title': "TEXT DEFAULT ''",
        'content_json': "TEXT DEFAULT '{}'", 'content_hash': 'TEXT',
        'quality_score': 'REAL DEFAULT 0', 'status': "TEXT DEFAULT 'published'",
        'created_at': 'REAL DEFAULT 0', 'published_at': 'REAL',
        'usage_count': 'INTEGER DEFAULT 0', 'last_used_at': 'REAL',
        'audio_en_path': 'TEXT', 'audio_vi_path': 'TEXT',
        'audio_voice': 'TEXT', 'image_path': 'TEXT',
        'place_id': 'TEXT', 'place': 'TEXT', 'place_category': 'TEXT',
        'situation_id': 'TEXT', 'situation': 'TEXT',
        'audio_main_path': 'TEXT', 'audio_timeline_json': 'TEXT', 'audio_format': 'TEXT',
        'cloud_master_id': 'TEXT', 'cloud_sync_status': 'TEXT', 'content_version': 'INTEGER DEFAULT 1',
        'library_locale': 'TEXT', 'asset_manifest_version': 'INTEGER DEFAULT 0',
    }
    cols = {row['name'] for row in c.execute('PRAGMA table_info(shared_lessons)').fetchall()}
    for col, definition in definitions.items():
        if col not in cols:
            c.execute(f'ALTER TABLE shared_lessons ADD COLUMN {col} {definition}')
    c.execute("UPDATE shared_lessons SET status='published' WHERE status IS NULL OR TRIM(status)=''")
    c.execute("UPDATE shared_lessons SET quality_score=0 WHERE quality_score IS NULL")
    c.execute("UPDATE shared_lessons SET usage_count=0 WHERE usage_count IS NULL")
    c.execute("UPDATE shared_lessons SET created_at=? WHERE created_at IS NULL OR created_at=0", (time.time(),))
    c.execute("UPDATE shared_lessons SET published_at=created_at WHERE status='published' AND published_at IS NULL")
    rows = c.execute('SELECT id,content_json,content_hash FROM shared_lessons').fetchall()
    import hashlib
    for row in rows:
        if not row['content_hash']:
            digest = hashlib.sha256((row['content_json'] or '{}').encode('utf-8')).hexdigest()
            c.execute('UPDATE shared_lessons SET content_hash=? WHERE id=?', (digest, int(row['id'])))

def _migrate_legacy_lesson_history(c):
    rows = c.execute("""
        SELECT h.id, h.lesson_key
        FROM lesson_history h
        WHERE h.shared_lesson_id IS NULL
          AND h.lesson_key LIKE 'shared:%'
    """).fetchall()
    for row in rows:
        key = str(row['lesson_key'] or '')
        try:
            lesson_id = int(key.split(':', 1)[1])
        except (ValueError, IndexError):
            continue
        exists = c.execute('SELECT 1 FROM shared_lessons WHERE id=? LIMIT 1', (lesson_id,)).fetchone()
        if exists:
            c.execute('UPDATE lesson_history SET shared_lesson_id=? WHERE id=?', (lesson_id, int(row['id'])))

def _migrate_generation_registry(c):
    cols = {row["name"] for row in c.execute("PRAGMA table_info(lesson_generation_registry)").fetchall()}
    if not cols:
        return
    if "content_json" not in cols:
        c.execute("ALTER TABLE lesson_generation_registry ADD COLUMN content_json TEXT")
    if "semantic_hash" not in cols:
        c.execute("ALTER TABLE lesson_generation_registry ADD COLUMN semantic_hash TEXT")
    if "similarity_max" not in cols:
        c.execute("ALTER TABLE lesson_generation_registry ADD COLUMN similarity_max REAL DEFAULT 0")
    c.execute("CREATE INDEX IF NOT EXISTS idx_lgr_hash ON lesson_generation_registry(content_hash)")
    c.execute("CREATE INDEX IF NOT EXISTS idx_lgr_semantic ON lesson_generation_registry(semantic_hash)")

def init_db():
    global _DB_INITIALIZED
    with LOCK:
        if _DB_INITIALIZED:
            return
        c=db(); c.executescript('''
        CREATE TABLE IF NOT EXISTS students(chat_id INTEGER PRIMARY KEY, level TEXT, target_level TEXT, goal TEXT, correction_mode TEXT DEFAULT 'Nhẹ nhàng', explanation_language TEXT DEFAULT 'vi', teacher_style TEXT DEFAULT 'Friendly Teacher', language_support TEXT DEFAULT 'support', streak INTEGER DEFAULT 0, sessions INTEGER DEFAULT 0, speaking REAL DEFAULT 0, grammar REAL DEFAULT 0, vocabulary REAL DEFAULT 0, listening REAL DEFAULT 0, writing REAL DEFAULT 0, created_at REAL, updated_at REAL);
        CREATE TABLE IF NOT EXISTS vocab(chat_id INTEGER, word TEXT, meaning TEXT, status TEXT DEFAULT 'learning', correct INTEGER DEFAULT 0, wrong INTEGER DEFAULT 0, next_review REAL, pronunciation TEXT DEFAULT '', example TEXT DEFAULT '', quiz TEXT DEFAULT '', topic TEXT DEFAULT 'everyday English', audio_token TEXT DEFAULT '', created_at REAL, updated_at REAL, PRIMARY KEY(chat_id,word));
        CREATE TABLE IF NOT EXISTS vocab_events(id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL, word TEXT NOT NULL, result TEXT NOT NULL, created_at REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS grammar_topics(chat_id INTEGER NOT NULL, topic_key TEXT NOT NULL, title TEXT NOT NULL, category TEXT DEFAULT 'basic', explanation TEXT DEFAULT '', structure TEXT DEFAULT '', examples TEXT DEFAULT '', common_mistake TEXT DEFAULT '', quiz TEXT DEFAULT '', correct INTEGER DEFAULT 0, wrong INTEGER DEFAULT 0, status TEXT DEFAULT 'learning', next_review REAL, audio_token TEXT DEFAULT '', created_at REAL, updated_at REAL, PRIMARY KEY(chat_id, topic_key));
        CREATE TABLE IF NOT EXISTS grammar_events(id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL, topic_key TEXT NOT NULL, result TEXT NOT NULL, created_at REAL NOT NULL);
        CREATE INDEX IF NOT EXISTS idx_grammar_review ON grammar_topics(chat_id,next_review,status);
        CREATE INDEX IF NOT EXISTS idx_grammar_status ON grammar_topics(chat_id,status);
        CREATE INDEX IF NOT EXISTS idx_vocab_review ON vocab(chat_id,next_review,status);
        CREATE INDEX IF NOT EXISTS idx_vocab_status ON vocab(chat_id,status);
        CREATE TABLE IF NOT EXISTS mistakes(id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER, category TEXT, wrong TEXT, correct TEXT, explanation TEXT, created_at REAL);
        CREATE TABLE IF NOT EXISTS sessions(id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER, mode TEXT, score REAL, summary TEXT, created_at REAL);
        CREATE TABLE IF NOT EXISTS lesson_history(id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER, lesson_date TEXT, lesson_key TEXT, category TEXT, title TEXT, theme TEXT, level TEXT, goal TEXT, status TEXT DEFAULT 'started', score REAL, created_at REAL, completed_at REAL, shared_lesson_id INTEGER);
        CREATE INDEX IF NOT EXISTS idx_lesson_history_chat_date ON lesson_history(chat_id, lesson_date);
        CREATE INDEX IF NOT EXISTS idx_lesson_history_chat_key ON lesson_history(chat_id, lesson_key);
        CREATE INDEX IF NOT EXISTS idx_lesson_history_chat_shared ON lesson_history(chat_id, shared_lesson_id);
        CREATE TABLE IF NOT EXISTS lesson_progress(
            id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL, lesson_id INTEGER NOT NULL,
            status TEXT DEFAULT 'started', exposure_count INTEGER DEFAULT 1, score REAL,
            vocabulary_score REAL, grammar_score REAL, listening_score REAL, speaking_score REAL, writing_score REAL,
            started_at REAL NOT NULL, last_seen_at REAL NOT NULL, completed_at REAL, UNIQUE(chat_id, lesson_id)
        );
        CREATE INDEX IF NOT EXISTS idx_lesson_progress_chat ON lesson_progress(chat_id,last_seen_at DESC);
        CREATE TABLE IF NOT EXISTS lesson_skill_mastery(
            chat_id INTEGER NOT NULL, skill TEXT NOT NULL, mastery REAL DEFAULT 0, attempts INTEGER DEFAULT 0,
            correct INTEGER DEFAULT 0, wrong INTEGER DEFAULT 0, last_lesson_id INTEGER, next_review REAL, updated_at REAL NOT NULL,
            PRIMARY KEY(chat_id, skill)
        );
        CREATE TABLE IF NOT EXISTS lesson_review_queue(
            id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL, lesson_id INTEGER, skill TEXT NOT NULL,
            topic TEXT DEFAULT '', reason TEXT DEFAULT '', priority REAL DEFAULT 0, due_at REAL NOT NULL, status TEXT DEFAULT 'due', created_at REAL NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_lesson_review_due ON lesson_review_queue(chat_id,status,due_at,priority);
        CREATE TABLE IF NOT EXISTS shared_lessons(id INTEGER PRIMARY KEY AUTOINCREMENT, level TEXT NOT NULL, category TEXT, theme TEXT, title TEXT NOT NULL, content_json TEXT NOT NULL, content_hash TEXT UNIQUE NOT NULL, quality_score REAL DEFAULT 0, status TEXT DEFAULT 'published', created_at REAL NOT NULL, published_at REAL, usage_count INTEGER DEFAULT 0, last_used_at REAL, audio_en_path TEXT, audio_vi_path TEXT, audio_voice TEXT, image_path TEXT, place_id TEXT, place TEXT, place_category TEXT, situation_id TEXT, situation TEXT);
        CREATE INDEX IF NOT EXISTS idx_shared_lessons_level_status_hash ON shared_lessons(level, status, content_hash);
        CREATE TABLE IF NOT EXISTS lesson_generation_registry(
            id INTEGER PRIMARY KEY AUTOINCREMENT, cycle_id TEXT, level TEXT NOT NULL, place_id TEXT, situation_id TEXT, scenario_key TEXT,
            attempt INTEGER NOT NULL DEFAULT 1, status TEXT NOT NULL, content_hash TEXT, semantic_hash TEXT, content_json TEXT,
            similarity_max REAL DEFAULT 0, lesson_id INTEGER, rejection_reason TEXT, metadata_json TEXT DEFAULT '{}', created_at REAL NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_lgr_context ON lesson_generation_registry(level, place_id, situation_id, created_at);
        CREATE INDEX IF NOT EXISTS idx_lgr_hash ON lesson_generation_registry(content_hash);
        CREATE INDEX IF NOT EXISTS idx_lgr_semantic ON lesson_generation_registry(semantic_hash);
        CREATE INDEX IF NOT EXISTS idx_lgr_cycle ON lesson_generation_registry(cycle_id, level);
        CREATE TABLE IF NOT EXISTS quiz_question_bank(
            id INTEGER PRIMARY KEY AUTOINCREMENT, level TEXT NOT NULL, topic_key TEXT NOT NULL, question TEXT NOT NULL,
            options_json TEXT NOT NULL, answer INTEGER NOT NULL, explanation TEXT DEFAULT '', content_hash TEXT UNIQUE NOT NULL,
            status TEXT DEFAULT 'published', created_at REAL NOT NULL, usage_count INTEGER DEFAULT 0, last_used_at REAL
        );
        CREATE INDEX IF NOT EXISTS idx_quiz_bank_lookup ON quiz_question_bank(level,topic_key,status,usage_count,id);
        CREATE INDEX IF NOT EXISTS idx_quiz_bank_hash ON quiz_question_bank(content_hash);
        CREATE TABLE IF NOT EXISTS bot_settings(key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS chat_sessions(id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL, mode TEXT DEFAULT 'free', topic TEXT DEFAULT '', started_at REAL NOT NULL, last_message_at REAL, active INTEGER DEFAULT 1);
        CREATE TABLE IF NOT EXISTS chat_messages(id INTEGER PRIMARY KEY AUTOINCREMENT, session_id INTEGER NOT NULL, chat_id INTEGER NOT NULL, role TEXT NOT NULL, content TEXT NOT NULL, created_at REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS listening_lessons(
            id INTEGER PRIMARY KEY AUTOINCREMENT, level TEXT NOT NULL, title TEXT NOT NULL, topic TEXT DEFAULT '', situation TEXT DEFAULT '',
            transcript TEXT NOT NULL, questions_json TEXT NOT NULL, vocabulary_json TEXT DEFAULT '[]', content_hash TEXT UNIQUE NOT NULL,
            semantic_hash TEXT DEFAULT '', audio_path TEXT DEFAULT '', audio_voice TEXT DEFAULT '', audio_duration REAL, status TEXT DEFAULT 'published',
            created_at REAL NOT NULL, usage_count INTEGER DEFAULT 0, last_used_at REAL
        );
        CREATE INDEX IF NOT EXISTS idx_listening_lessons_level_status ON listening_lessons(level,status,created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_listening_lessons_hash ON listening_lessons(content_hash);
        CREATE INDEX IF NOT EXISTS idx_listening_lessons_semantic ON listening_lessons(level,semantic_hash);
        CREATE TABLE IF NOT EXISTS listening_attempts(
            id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL, lesson_id INTEGER, level TEXT NOT NULL, title TEXT NOT NULL, topic TEXT DEFAULT '', situation TEXT DEFAULT '',
            transcript TEXT NOT NULL, questions_json TEXT NOT NULL, vocabulary_json TEXT DEFAULT '[]', voice TEXT DEFAULT '', current_index INTEGER DEFAULT 0,
            answers_json TEXT DEFAULT '[]', correct_count INTEGER DEFAULT 0, status TEXT DEFAULT 'ready', score REAL, created_at REAL NOT NULL, started_at REAL, completed_at REAL
        );
        CREATE TABLE IF NOT EXISTS speaking_challenges(
            id INTEGER PRIMARY KEY AUTOINCREMENT, level TEXT NOT NULL, mode TEXT NOT NULL, title TEXT NOT NULL, prompt_en TEXT NOT NULL,
            prompt_vi TEXT DEFAULT '', followups_json TEXT DEFAULT '[]', vocabulary_json TEXT DEFAULT '[]', grammar_focus TEXT DEFAULT '',
            content_hash TEXT UNIQUE NOT NULL, semantic_hash TEXT DEFAULT '', status TEXT DEFAULT 'published', created_at REAL NOT NULL, usage_count INTEGER DEFAULT 0, last_used_at REAL
        );
        CREATE INDEX IF NOT EXISTS idx_speaking_challenges_level_mode ON speaking_challenges(level,mode,status,created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_speaking_challenges_hash ON speaking_challenges(content_hash);
        CREATE TABLE IF NOT EXISTS speaking_sessions(
            id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL, challenge_id INTEGER, mode TEXT NOT NULL, title TEXT DEFAULT '',
            status TEXT DEFAULT 'active', started_at REAL NOT NULL, last_turn_at REAL, completed_at REAL, turn_count INTEGER DEFAULT 0, average_score REAL
        );
        CREATE INDEX IF NOT EXISTS idx_speaking_sessions_chat ON speaking_sessions(chat_id,started_at DESC);
        CREATE INDEX IF NOT EXISTS idx_speaking_sessions_active ON speaking_sessions(chat_id,status,last_turn_at DESC);
        CREATE TABLE IF NOT EXISTS speaking_turns(
            id INTEGER PRIMARY KEY AUTOINCREMENT, session_id INTEGER NOT NULL, chat_id INTEGER NOT NULL, challenge_id INTEGER, mode TEXT NOT NULL,
            transcript TEXT DEFAULT '', corrected TEXT DEFAULT '', natural_version TEXT DEFAULT '', grammar_feedback TEXT DEFAULT '', vocabulary_feedback TEXT DEFAULT '',
            pronunciation_feedback TEXT DEFAULT '', fluency_feedback TEXT DEFAULT '', encouragement TEXT DEFAULT '', retry_sentence TEXT DEFAULT '', score REAL, created_at REAL NOT NULL,
            FOREIGN KEY(session_id) REFERENCES speaking_sessions(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_speaking_turns_session ON speaking_turns(session_id,id);
        CREATE INDEX IF NOT EXISTS idx_speaking_turns_chat ON speaking_turns(chat_id,created_at DESC);
        CREATE TABLE IF NOT EXISTS writing_challenges(
            id INTEGER PRIMARY KEY AUTOINCREMENT, level TEXT NOT NULL, mode TEXT NOT NULL, title TEXT NOT NULL, prompt_en TEXT NOT NULL,
            prompt_vi TEXT DEFAULT '', requirements_json TEXT DEFAULT '[]', vocabulary_json TEXT DEFAULT '[]', grammar_focus TEXT DEFAULT '',
            content_hash TEXT UNIQUE NOT NULL, semantic_hash TEXT DEFAULT '', status TEXT DEFAULT 'published', created_at REAL NOT NULL, usage_count INTEGER DEFAULT 0, last_used_at REAL
        );
        CREATE INDEX IF NOT EXISTS idx_writing_challenges_level_mode ON writing_challenges(level,mode,status,created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_writing_challenges_hash ON writing_challenges(content_hash);
        CREATE INDEX IF NOT EXISTS idx_writing_challenges_semantic ON writing_challenges(level,semantic_hash);
        CREATE TABLE IF NOT EXISTS writing_attempts(
            id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL, challenge_id INTEGER, level TEXT NOT NULL, mode TEXT NOT NULL, title TEXT NOT NULL,
            prompt_en TEXT NOT NULL, submission TEXT DEFAULT '', corrected TEXT DEFAULT '', natural_version TEXT DEFAULT '',
            grammar_feedback TEXT DEFAULT '', vocabulary_feedback TEXT DEFAULT '', structure_feedback TEXT DEFAULT '',
            style_feedback TEXT DEFAULT '', spelling_feedback TEXT DEFAULT '', strengths TEXT DEFAULT '',
            improvements TEXT DEFAULT '', model_answer TEXT DEFAULT '', next_task TEXT DEFAULT '', score REAL,
            status TEXT DEFAULT 'started', created_at REAL NOT NULL, submitted_at REAL,
            FOREIGN KEY(challenge_id) REFERENCES writing_challenges(id) ON DELETE SET NULL
        );
        CREATE INDEX IF NOT EXISTS idx_writing_attempts_chat ON writing_attempts(chat_id,created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_writing_attempts_challenge ON writing_attempts(chat_id,challenge_id);
        CREATE INDEX IF NOT EXISTS idx_writing_attempts_status ON writing_attempts(chat_id,status,created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_listening_attempts_chat ON listening_attempts(chat_id, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_listening_attempts_status ON listening_attempts(chat_id,status,created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_chat_sessions_active ON chat_sessions(chat_id,active,last_message_at);
        CREATE INDEX IF NOT EXISTS idx_chat_messages_session ON chat_messages(session_id,id);
        ''')
        existing = {row['name'] for row in c.execute('PRAGMA table_info(students)').fetchall()}
        lesson_cols = {row['name'] for row in c.execute('PRAGMA table_info(lesson_history)').fetchall()}
        if 'shared_lesson_id' not in lesson_cols:
            c.execute('ALTER TABLE lesson_history ADD COLUMN shared_lesson_id INTEGER')

        for col, definition in [('correction_mode', "TEXT DEFAULT 'Nhẹ nhàng'"), ('explanation_language', "TEXT DEFAULT 'vi'"), ('teacher_style', "TEXT DEFAULT 'Friendly Teacher'"), ('language_support', "TEXT DEFAULT 'support'"), ('teacher_phase', "TEXT DEFAULT 'foundation'"), ('daily_minutes', "INTEGER DEFAULT 20")]:
            if col not in existing:
                c.execute(f'ALTER TABLE students ADD COLUMN {col} {definition}')
        listening_attempt_cols = {row['name'] for row in c.execute('PRAGMA table_info(listening_attempts)').fetchall()}
        if 'lesson_id' not in listening_attempt_cols:
            c.execute('ALTER TABLE listening_attempts ADD COLUMN lesson_id INTEGER')
        c.execute('CREATE INDEX IF NOT EXISTS idx_listening_attempts_lesson ON listening_attempts(chat_id,lesson_id)')
        _migrate_listening_library(c)
        listening_lesson_cols = {row['name'] for row in c.execute('PRAGMA table_info(listening_lessons)').fetchall()}
        if 'support_lang' not in listening_lesson_cols:
            c.execute("ALTER TABLE listening_lessons ADD COLUMN support_lang TEXT DEFAULT ''")
        if 'cloud_master_id' not in listening_lesson_cols:
            c.execute('ALTER TABLE listening_lessons ADD COLUMN cloud_master_id TEXT')
        c.execute('CREATE INDEX IF NOT EXISTS idx_listening_lessons_support ON listening_lessons(support_lang,level,status)')
        c.execute('CREATE INDEX IF NOT EXISTS idx_listening_lessons_cloud ON listening_lessons(cloud_master_id)')

        vocab_cols = {row['name'] for row in c.execute('PRAGMA table_info(vocab)').fetchall()}
        for col, definition in [('pronunciation', "TEXT DEFAULT ''"), ('example', "TEXT DEFAULT ''"), ('quiz', "TEXT DEFAULT ''"), ('topic', "TEXT DEFAULT 'everyday English'"), ('audio_token', "TEXT DEFAULT ''"), ('created_at', 'REAL'), ('updated_at', 'REAL')]:
            if col not in vocab_cols:
                c.execute(f'ALTER TABLE vocab ADD COLUMN {col} {definition}')
        c.execute('CREATE INDEX IF NOT EXISTS idx_vocab_review ON vocab(chat_id,next_review,status)')
        c.execute('CREATE INDEX IF NOT EXISTS idx_vocab_status ON vocab(chat_id,status)')
        c.execute('CREATE TABLE IF NOT EXISTS vocab_events(id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL, word TEXT NOT NULL, result TEXT NOT NULL, created_at REAL NOT NULL)')
        c.execute('CREATE INDEX IF NOT EXISTS idx_vocab_events_chat ON vocab_events(chat_id,created_at DESC)')
        for row in c.execute("SELECT chat_id,word FROM vocab WHERE COALESCE(audio_token,'')=''").fetchall():
            c.execute('UPDATE vocab SET audio_token=?, created_at=COALESCE(created_at,?), updated_at=COALESCE(updated_at,?) WHERE chat_id=? AND word=?', (_vocab_token(row['word']), time.time(), time.time(), row['chat_id'], row['word']))
        _migrate_user_platform(c)
        _migrate_shared_lessons(c)
        _migrate_generation_registry(c)
        _migrate_legacy_lesson_history(c)
        from system import teacher_memory
        teacher_memory.ensure_schema(c)
        from system import learning_hub
        learning_hub.ensure_schema(c)
        from system import community_library
        community_library.ensure_schema(c)
        c.commit(); c.close()

    cleanup_shared_lesson_integrity()
    _DB_INITIALIZED = True

def _speaking_norm(value):
    return ' '.join(str(value or '').strip().lower().split())


def _speaking_hash(level, mode, title, prompt_en):
    raw = '\n'.join([_speaking_norm(level), _speaking_norm(mode), _speaking_norm(title), _speaking_norm(prompt_en)])
    return hashlib.sha256(raw.encode('utf-8')).hexdigest()


def _speaking_tokens(value):
    return {x for x in re.findall(r"[a-z0-9']+", _speaking_norm(value)) if len(x) > 2}


def _speaking_similarity(a, b):
    aa, bb = _speaking_tokens(a), _speaking_tokens(b)
    if not aa or not bb:
        return 0.0
    return len(aa & bb) / max(1, len(aa | bb))


def recent_speaking_challenges(chat_id, level, mode='', limit=12):
    with LOCK:
        c=db()
        if mode:
            rows=c.execute("""SELECT c.title,c.prompt_en FROM speaking_challenges c
                JOIN speaking_sessions s ON s.challenge_id=c.id
                WHERE s.chat_id=? AND c.level=? AND c.mode=? ORDER BY s.id DESC LIMIT ?""", (chat_id,level,mode,int(limit))).fetchall()
        else:
            rows=c.execute("""SELECT c.title,c.prompt_en FROM speaking_challenges c
                JOIN speaking_sessions s ON s.challenge_id=c.id
                WHERE s.chat_id=? AND c.level=? ORDER BY s.id DESC LIMIT ?""", (chat_id,level,int(limit))).fetchall()
        c.close()
    return [dict(r) for r in rows]


def claim_speaking_challenge(chat_id, level, mode):
    with LOCK:
        c=db()
        row=c.execute("""SELECT c.* FROM speaking_challenges c
            WHERE c.level=? AND c.mode=? AND c.status='published'
              AND NOT EXISTS (SELECT 1 FROM speaking_sessions s WHERE s.chat_id=? AND s.challenge_id=c.id)
            ORDER BY RANDOM() LIMIT 1""",(level,mode,chat_id)).fetchone()
        c.close()
    return dict(row) if row else None


def create_speaking_challenge(level, mode, title, prompt_en, prompt_vi='', followups=None, vocabulary=None, grammar_focus=''):
    level=str(level or '').strip() or 'A1'
    mode=str(mode or 'free').strip() or 'free'
    title=str(title or '').strip()
    prompt_en=str(prompt_en or '').strip()
    prompt_vi=str(prompt_vi or '').strip()
    grammar_focus=str(grammar_focus or '').strip()
    followups=followups if isinstance(followups,list) else []
    vocabulary=vocabulary if isinstance(vocabulary,list) else []
    if not title or not prompt_en:
        raise ValueError('Invalid speaking challenge')
    content_hash=_speaking_hash(level,mode,title,prompt_en)
    semantic_hash=hashlib.sha1(_speaking_norm(prompt_en).encode('utf-8')).hexdigest()[:20]
    with LOCK:
        c=db()
        if c.execute('SELECT id FROM speaking_challenges WHERE content_hash=?',(content_hash,)).fetchone():
            c.close(); return None
        rows=c.execute('SELECT title,prompt_en FROM speaking_challenges WHERE level=? AND mode=? ORDER BY id DESC LIMIT 80',(level,mode)).fetchall()
        if any(_speaking_similarity(prompt_en, r['prompt_en']) >= 0.82 for r in rows):
            c.close(); return None
        now=time.time()
        cur=c.execute("""INSERT INTO speaking_challenges(level,mode,title,prompt_en,prompt_vi,followups_json,vocabulary_json,grammar_focus,content_hash,semantic_hash,status,created_at)
            VALUES(?,?,?,?,?,?,?,?,?,?,?,?)""",(level,mode,title,prompt_en,prompt_vi,json.dumps(followups,ensure_ascii=False),json.dumps(vocabulary,ensure_ascii=False),grammar_focus,content_hash,semantic_hash,'published',now))
        cid=cur.lastrowid
        c.commit(); c.close()
    return get_speaking_challenge(cid)


def get_speaking_challenge(challenge_id):
    with LOCK:
        c=db(); r=c.execute('SELECT * FROM speaking_challenges WHERE id=?',(int(challenge_id),)).fetchone(); c.close()
    return dict(r) if r else None


def get_speaking_challenge_by_hash(content_hash):
    with LOCK:
        c=db(); r=c.execute('SELECT * FROM speaking_challenges WHERE content_hash=?',(str(content_hash),)).fetchone(); c.close()
    return dict(r) if r else None


def start_speaking_session(chat_id, challenge=None, mode='free', title=''):
    now=time.time()
    with LOCK:
        c=db()
        c.execute("UPDATE speaking_sessions SET status='completed',completed_at=? WHERE chat_id=? AND status='active'",(now,chat_id))
        challenge_id=challenge.get('id') if challenge else None
        mode=str(challenge.get('mode') if challenge else mode or 'free')
        title=str(challenge.get('title') if challenge else title or '')
        cur=c.execute('INSERT INTO speaking_sessions(chat_id,challenge_id,mode,title,status,started_at,last_turn_at,turn_count) VALUES(?,?,?,?,?,?,?,0)',(chat_id,challenge_id,mode,title,'active',now,now))
        sid=cur.lastrowid
        if challenge_id:
            c.execute('UPDATE speaking_challenges SET usage_count=usage_count+1,last_used_at=? WHERE id=?',(now,int(challenge_id)))
        c.commit(); c.close()
    return int(sid)


def get_active_speaking_session(chat_id):
    with LOCK:
        c=db(); r=c.execute("""SELECT s.*,c.level,c.prompt_en,c.prompt_vi,c.followups_json,c.vocabulary_json,c.grammar_focus
            FROM speaking_sessions s LEFT JOIN speaking_challenges c ON c.id=s.challenge_id
            WHERE s.chat_id=? AND s.status='active' ORDER BY s.id DESC LIMIT 1""",(chat_id,)).fetchone(); c.close()
    return dict(r) if r else None


def create_speaking_turn(session_id, chat_id, result, mode='free', challenge_id=None):
    result=result if isinstance(result,dict) else {}
    def _txt(key): return str(result.get(key,'') or '').strip()
    try: score=float(result.get('score_10')) if result.get('score_10') not in (None,'') else None
    except Exception: score=None
    now=time.time()
    with LOCK:
        c=db()
        cur=c.execute("""INSERT INTO speaking_turns(session_id,chat_id,challenge_id,mode,transcript,corrected,natural_version,grammar_feedback,vocabulary_feedback,pronunciation_feedback,fluency_feedback,encouragement,retry_sentence,score,created_at)
            VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",(session_id,chat_id,challenge_id,mode,_txt('transcript'),_txt('corrected'),_txt('natural_version'),_txt('grammar_feedback'),_txt('vocabulary_feedback'),_txt('pronunciation_feedback'),_txt('fluency_feedback'),_txt('encouragement'),_txt('retry_sentence') or _txt('natural_version') or _txt('corrected'),score,now))
        turn_id=cur.lastrowid
        c.execute("""UPDATE speaking_sessions SET last_turn_at=?,turn_count=turn_count+1,
            average_score=(SELECT AVG(score) FROM speaking_turns WHERE session_id=? AND score IS NOT NULL) WHERE id=?""",(now,session_id,session_id))
        c.commit(); c.close()
    return int(turn_id)


def last_speaking_turn(chat_id):
    with LOCK:
        c=db(); r=c.execute('SELECT * FROM speaking_turns WHERE chat_id=? ORDER BY id DESC LIMIT 1',(chat_id,)).fetchone(); c.close()
    return dict(r) if r else None


def speaking_stats(chat_id):
    with LOCK:
        c=db()
        turns=c.execute('SELECT COUNT(*) turns,AVG(score) avg_score,MAX(score) best_score FROM speaking_turns WHERE chat_id=? AND score IS NOT NULL',(chat_id,)).fetchone()
        sessions=c.execute('SELECT COUNT(*) sessions FROM speaking_sessions WHERE chat_id=?',(chat_id,)).fetchone()
        recent=c.execute('SELECT t.score,t.transcript,s.mode,s.title,t.created_at FROM speaking_turns t JOIN speaking_sessions s ON s.id=t.session_id WHERE t.chat_id=? ORDER BY t.id DESC LIMIT 5',(chat_id,)).fetchall()
        c.close()
    return {'turns':int(turns['turns'] or 0),'avg_score':float(turns['avg_score'] or 0),'best_score':float(turns['best_score'] or 0),'sessions':int(sessions['sessions'] or 0),'recent':[dict(r) for r in recent]}


def _writing_norm(value):
    return ' '.join(str(value or '').strip().lower().split())


def _writing_hash(level, mode, title, prompt_en):
    raw='\n'.join([_writing_norm(level),_writing_norm(mode),_writing_norm(title),_writing_norm(prompt_en)])
    return hashlib.sha256(raw.encode('utf-8')).hexdigest()


def _writing_tokens(value):
    return {x for x in re.findall(r"[a-z0-9']+", _writing_norm(value)) if len(x)>2}


def _writing_similarity(a,b):
    aa,bb=_writing_tokens(a),_writing_tokens(b)
    if not aa or not bb:return 0.0
    return len(aa&bb)/max(1,len(aa|bb))


def recent_writing_challenges(chat_id, level, mode='', limit=15):
    with LOCK:
        c=db()
        if mode:
            rows=c.execute('''SELECT c.title,c.prompt_en FROM writing_challenges c JOIN writing_attempts a ON a.challenge_id=c.id
                WHERE a.chat_id=? AND c.level=? AND c.mode=? ORDER BY a.id DESC LIMIT ?''',(chat_id,level,mode,int(limit))).fetchall()
        else:
            rows=c.execute('''SELECT c.title,c.prompt_en FROM writing_challenges c JOIN writing_attempts a ON a.challenge_id=c.id
                WHERE a.chat_id=? AND c.level=? ORDER BY a.id DESC LIMIT ?''',(chat_id,level,int(limit))).fetchall()
        c.close()
    return [dict(r) for r in rows]


def claim_writing_challenge(chat_id, level, mode):
    with LOCK:
        c=db()
        row=c.execute('''SELECT c.* FROM writing_challenges c
            WHERE c.level=? AND c.mode=? AND c.status='published'
              AND NOT EXISTS (SELECT 1 FROM writing_attempts a WHERE a.chat_id=? AND a.challenge_id=c.id)
            ORDER BY RANDOM() LIMIT 1''',(level,mode,chat_id)).fetchone()
        c.close()
    return dict(row) if row else None


def create_writing_challenge(level, mode, title, prompt_en, prompt_vi='', requirements=None, vocabulary=None, grammar_focus=''):
    level=str(level or '').strip() or 'A1'; mode=str(mode or 'paragraph').strip() or 'paragraph'
    title=str(title or '').strip(); prompt_en=str(prompt_en or '').strip(); prompt_vi=str(prompt_vi or '').strip(); grammar_focus=str(grammar_focus or '').strip()
    requirements=requirements if isinstance(requirements,list) else []; vocabulary=vocabulary if isinstance(vocabulary,list) else []
    if not title or not prompt_en: raise ValueError('Invalid writing challenge')
    content_hash=_writing_hash(level,mode,title,prompt_en); semantic_hash=hashlib.sha1(_writing_norm(prompt_en).encode('utf-8')).hexdigest()[:20]
    with LOCK:
        c=db()
        if c.execute('SELECT id FROM writing_challenges WHERE content_hash=?',(content_hash,)).fetchone(): c.close(); return None
        rows=c.execute('SELECT title,prompt_en FROM writing_challenges WHERE level=? AND mode=? ORDER BY id DESC LIMIT 100',(level,mode)).fetchall()
        if any(_writing_similarity(prompt_en,r['prompt_en'])>=0.82 for r in rows): c.close(); return None
        now=time.time()
        cur=c.execute('''INSERT INTO writing_challenges(level,mode,title,prompt_en,prompt_vi,requirements_json,vocabulary_json,grammar_focus,content_hash,semantic_hash,status,created_at)
            VALUES(?,?,?,?,?,?,?,?,?,?,?,?)''',(level,mode,title,prompt_en,prompt_vi,json.dumps(requirements,ensure_ascii=False),json.dumps(vocabulary,ensure_ascii=False),grammar_focus,content_hash,semantic_hash,'published',now))
        cid=cur.lastrowid; c.commit(); c.close()
    return get_writing_challenge(cid)


def get_writing_challenge(challenge_id):
    with LOCK:
        c=db(); r=c.execute('SELECT * FROM writing_challenges WHERE id=?',(int(challenge_id),)).fetchone(); c.close()
    if not r:return None
    d=dict(r)
    for target,source in [('requirements','requirements_json'),('vocabulary','vocabulary_json')]:
        try:d[target]=json.loads(d.get(source) or '[]')
        except Exception:d[target]=[]
    return d


def start_writing_attempt(chat_id, challenge):
    now=time.time()
    with LOCK:
        c=db(); c.execute("UPDATE writing_attempts SET status='abandoned' WHERE chat_id=? AND status='started'",(chat_id,))
        cur=c.execute('''INSERT INTO writing_attempts(chat_id,challenge_id,level,mode,title,prompt_en,status,created_at)
            VALUES(?,?,?,?,?,?,?,?)''',(chat_id,challenge.get('id'),challenge.get('level','A1'),challenge.get('mode','paragraph'),challenge.get('title',''),challenge.get('prompt_en',''),'started',now))
        aid=cur.lastrowid
        if challenge.get('id'): c.execute('UPDATE writing_challenges SET usage_count=usage_count+1,last_used_at=? WHERE id=?',(now,int(challenge['id'])))
        c.commit(); c.close()
    return int(aid)


def get_active_writing_attempt(chat_id):
    with LOCK:
        c=db(); r=c.execute("SELECT * FROM writing_attempts WHERE chat_id=? AND status='started' ORDER BY id DESC LIMIT 1",(chat_id,)).fetchone(); c.close()
    return dict(r) if r else None


def get_writing_attempt(attempt_id):
    with LOCK:
        c=db(); r=c.execute('SELECT * FROM writing_attempts WHERE id=?',(int(attempt_id),)).fetchone(); c.close()
    return dict(r) if r else None


def save_writing_feedback(attempt_id, submission, result):
    result=result if isinstance(result,dict) else {}
    def txt(k): return str(result.get(k,'') or '').strip()
    try: score=float(result.get('score_10')) if result.get('score_10') not in (None,'') else None
    except Exception: score=None
    with LOCK:
        c=db(); row=c.execute('SELECT chat_id FROM writing_attempts WHERE id=?',(int(attempt_id),)).fetchone()
        if not row: c.close(); raise ValueError('Writing attempt not found')
        now=time.time()
        c.execute('''UPDATE writing_attempts SET submission=?,corrected=?,natural_version=?,grammar_feedback=?,vocabulary_feedback=?,structure_feedback=?,style_feedback=?,spelling_feedback=?,strengths=?,improvements=?,model_answer=?,next_task=?,score=?,status='completed',submitted_at=? WHERE id=?''',
            (str(submission or '').strip(),txt('corrected'),txt('natural_version'),txt('grammar_feedback'),txt('vocabulary_feedback'),txt('structure_feedback'),txt('style_feedback'),txt('spelling_feedback'),txt('strengths'),txt('improvements'),txt('model_answer'),txt('next_task'),score,now,int(attempt_id)))
        c.commit(); c.close()
    return get_writing_attempt(attempt_id)


def writing_stats(chat_id):
    with LOCK:
        c=db(); row=c.execute("SELECT COUNT(*) attempts,SUM(CASE WHEN status='completed' THEN 1 ELSE 0 END) completed,AVG(CASE WHEN status='completed' THEN score END) avg,MAX(CASE WHEN status='completed' THEN score END) best FROM writing_attempts WHERE chat_id=?",(chat_id,)).fetchone(); recent=c.execute('SELECT title,mode,score,created_at FROM writing_attempts WHERE chat_id=? AND status=\'completed\' ORDER BY id DESC LIMIT 5',(chat_id,)).fetchall(); c.close()
    return {'attempts':int(row['attempts'] or 0),'completed':int(row['completed'] or 0),'avg':float(row['avg'] or 0),'best':float(row['best'] or 0),'recent':[dict(r) for r in recent]}




def update_writing_score(chat_id, score_10):
    value=max(0.0,min(10.0,float(score_10)))
    with LOCK:
        c=db(); row=c.execute('SELECT writing FROM students WHERE chat_id=?',(chat_id,)).fetchone(); old=float(row['writing'] or 0) if row else 0.0
        new=round(value if old<=0 else old*0.7+value*0.3,2)
        c.execute('UPDATE students SET writing=?,updated_at=? WHERE chat_id=?',(new,time.time(),chat_id)); c.commit(); c.close()

def quiz_bank_count(level, topic_key):
    with LOCK:
        c=db(); row=c.execute("SELECT COUNT(*) AS n FROM quiz_question_bank WHERE level=? AND topic_key=? AND status='published'", (str(level).upper(), str(topic_key))).fetchone(); c.close()
    return int(row['n'] or 0)

def save_quiz_batch(level, topic_key, questions):
    level=str(level or 'A2').upper().strip(); topic_key=str(topic_key or 'mixed').strip()
    inserted=0; now=time.time()
    with LOCK:
        c=db()
        for q in questions:
            try:
                digest=hashlib.sha256((level+'\n'+topic_key+'\n'+str(q['question']).strip()+'\n'+'\n'.join(str(x).strip() for x in q['options'])).encode('utf-8')).hexdigest()
                before=c.total_changes
                c.execute("INSERT OR IGNORE INTO quiz_question_bank(level,topic_key,question,options_json,answer,explanation,content_hash,status,created_at,usage_count) VALUES(?,?,?,?,?,?,?,?,?,0)", (level,topic_key,str(q['question']).strip(),json.dumps(q['options'],ensure_ascii=False),int(q['answer']),str(q.get('explanation') or '').strip(),digest,'published',now))
                inserted += int(c.total_changes > before)
            except Exception:
                continue
        c.commit(); c.close()
    return inserted

def get_quiz_question(level, topic_key, exclude_ids=None):
    level=str(level or 'A2').upper().strip(); topic_key=str(topic_key or 'mixed').strip(); excluded={int(x) for x in (exclude_ids or [])}
    with LOCK:
        c=db()
        sql="SELECT * FROM quiz_question_bank WHERE level=? AND topic_key=? AND status='published'"
        args=[level,topic_key]
        if excluded:
            marks=','.join('?' for _ in excluded); sql+=f' AND id NOT IN ({marks})'; args.extend(excluded)
        sql+=' ORDER BY usage_count ASC, RANDOM() LIMIT 1'
        row=c.execute(sql,args).fetchone()
        if row:
            now=time.time(); c.execute('UPDATE quiz_question_bank SET usage_count=usage_count+1,last_used_at=? WHERE id=?',(now,int(row['id']))); c.commit()
        c.close()
    if not row:
        return None
    item=dict(row); item['options']=json.loads(item.pop('options_json') or '[]'); item['answer']=int(item['answer']); item['key']=f"quiz:{item['id']}"
    return item

def quiz_bank_stats(level, topic_key):
    level=str(level or 'A2').upper().strip(); topic_key=str(topic_key or 'mixed').strip()
    with LOCK:
        c=db(); row=c.execute("SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN usage_count=0 THEN 1 ELSE 0 END),0) AS fresh FROM quiz_question_bank WHERE level=? AND topic_key=? AND status='published'",(level,topic_key)).fetchone(); c.close()
    return {'total':int(row['total'] or 0),'fresh':int(row['fresh'] or 0)}

def get_student(chat_id):
    with LOCK:
        c=db(); r=c.execute('SELECT * FROM students WHERE chat_id=?',(chat_id,)).fetchone()
        if not r:
            now=time.time(); c.execute('INSERT INTO students(chat_id,level,target_level,goal,created_at,updated_at) VALUES(?,?,?,?,?,?)',(chat_id,config.DEFAULT_LEVEL,'B1','Giao tiếp tiếng Anh',now,now)); c.commit(); r=c.execute('SELECT * FROM students WHERE chat_id=?',(chat_id,)).fetchone()
        _ensure_user(c,chat_id,touch=True); c.commit(); c.close(); return dict(r)

def update_student(chat_id, **fields):
    allowed={'level','target_level','goal','correction_mode','explanation_language','teacher_style','language_support','teacher_phase','daily_minutes','streak','sessions','speaking','grammar','vocabulary','listening','writing'}; fields={k:v for k,v in fields.items() if k in allowed}
    if not fields:return
    fields['updated_at']=time.time()
    with LOCK:
        c=db(); c.execute('UPDATE students SET '+','.join(f'{k}=?' for k in fields)+' WHERE chat_id=?',(*fields.values(),chat_id)); c.commit(); c.close()

def _vocab_norm(word):
    return ' '.join(str(word or '').strip().lower().split())

def vocab_words(chat_id, limit=500):
    with LOCK:
        c=db(); rows=c.execute('SELECT word FROM vocab WHERE chat_id=? ORDER BY created_at ASC, word ASC LIMIT ?', (chat_id, int(limit))).fetchall(); c.close()
    return [str(r['word']) for r in rows]

def vocab_count(chat_id):
    with LOCK:
        c=db(); n=c.execute('SELECT COUNT(*) n FROM vocab WHERE chat_id=?',(chat_id,)).fetchone()['n']; c.close(); return int(n)

def _vocab_token(word):
    return hashlib.sha1(_vocab_norm(word).encode('utf-8')).hexdigest()[:12]

def _clean_vocab_text(value):
    if value is None:
        return ''
    if isinstance(value, (list, tuple, set)):
        return '\n'.join(str(x).strip() for x in value if str(x).strip())
    if isinstance(value, dict):
        return json.dumps(value, ensure_ascii=False)
    return str(value).strip()

def add_vocab(chat_id, word, meaning, correct=None, pronunciation='', example='', quiz='', topic='everyday English'):
    word=_vocab_norm(word)
    if not word:
        return False
    meaning=_clean_vocab_text(meaning)
    pronunciation=_clean_vocab_text(pronunciation)
    example=_clean_vocab_text(example)
    quiz=_clean_vocab_text(quiz)
    topic=_clean_vocab_text(topic) or 'everyday English'
    now=time.time()
    status='learning' if correct is None else ('familiar' if correct else 'weak')
    with LOCK:
        c=db()
        existing=c.execute('SELECT correct,wrong FROM vocab WHERE chat_id=? AND word=?',(chat_id,word)).fetchone()
        if existing:
            good=int(existing['correct'])+(1 if correct else 0)
            bad=int(existing['wrong'])+(0 if correct else 1)
            updates=[]
            params=[]
            for column, value in (('meaning', meaning), ('pronunciation', pronunciation), ('example', example), ('quiz', quiz), ('topic', topic)):
                if value:
                    updates.append(f'{column}=?')
                    params.append(value)
            if correct is not None:
                updates.extend(['status=?','correct=?','wrong=?','next_review=?'])
                params.extend([status,good,bad,now+(86400 if correct else 3600)])
            updates.append('updated_at=?')
            params.extend([now,chat_id,word])
            c.execute(f"UPDATE vocab SET {', '.join(updates)} WHERE chat_id=? AND word=?", params)
        else:
            c.execute('INSERT INTO vocab(chat_id,word,meaning,status,correct,wrong,next_review,pronunciation,example,quiz,topic,audio_token,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)', (chat_id,word,meaning,status,1 if correct else 0,1 if correct is False else 0,now+(86400 if correct else 3600),pronunciation,example,quiz,topic,_vocab_token(word),now,now))
        c.commit()
        c.close()
    return True

def get_vocab(chat_id, word):
    with LOCK:
        c=db(); r=c.execute('SELECT * FROM vocab WHERE chat_id=? AND word=?',(chat_id,_vocab_norm(word))).fetchone(); c.close()
    return dict(r) if r else None

def get_vocab_by_token(chat_id, token):
    with LOCK:
        c=db(); r=c.execute('SELECT * FROM vocab WHERE chat_id=? AND audio_token=?',(chat_id,token)).fetchone(); c.close()
    return dict(r) if r else None

def vocab_due(chat_id, limit=1):
    with LOCK:
        c=db(); rows=c.execute("SELECT * FROM vocab WHERE chat_id=? AND next_review IS NOT NULL AND next_review<=? ORDER BY CASE WHEN status='weak' THEN 0 ELSE 1 END, next_review ASC LIMIT ?", (chat_id,time.time(),int(limit))).fetchall(); c.close()
    return [dict(r) for r in rows]

def vocab_weak(chat_id, limit=10):
    with LOCK:
        c=db(); rows=c.execute("SELECT * FROM vocab WHERE chat_id=? AND (status='weak' OR wrong>correct) ORDER BY wrong DESC, next_review ASC LIMIT ?", (chat_id,int(limit))).fetchall(); c.close()
    return [dict(r) for r in rows]

def vocab_stats(chat_id):
    with LOCK:
        c=db(); total=c.execute('SELECT COUNT(*) n FROM vocab WHERE chat_id=?',(chat_id,)).fetchone()['n']; learning=c.execute("SELECT COUNT(*) n FROM vocab WHERE chat_id=? AND status='learning'",(chat_id,)).fetchone()['n']; familiar=c.execute("SELECT COUNT(*) n FROM vocab WHERE chat_id=? AND status='familiar'",(chat_id,)).fetchone()['n']; weak=c.execute("SELECT COUNT(*) n FROM vocab WHERE chat_id=? AND status='weak'",(chat_id,)).fetchone()['n']; due=c.execute('SELECT COUNT(*) n FROM vocab WHERE chat_id=? AND next_review<=?',(chat_id,time.time())).fetchone()['n']; c.close()
    return {'total':int(total),'learning':int(learning),'familiar':int(familiar),'weak':int(weak),'due':int(due)}

def record_vocab_result(chat_id, word, correct, mode='recognition'):
    from system import srs, teacher_memory
    teacher_memory.ensure_schema()
    word=_vocab_norm(word); now=time.time()
    with LOCK:
        c=db(); r=c.execute('SELECT * FROM vocab WHERE chat_id=? AND word=?',(chat_id,word)).fetchone()
        if not r: c.close(); return None
        r=dict(r)
        ok=bool(correct); good=int(r.get('correct') or 0)+(1 if ok else 0); bad=int(r.get('wrong') or 0)+(0 if ok else 1)
        recall = mode == 'recall'
        stage, due = srs.next_review(r.get('srs_stage') or 0, ('independent' if recall else 'recognized') if ok else 'failed', now)
        knowledge = r.get('knowledge') or 'new'
        if ok and knowledge == 'new':
            knowledge = 'recall' if recall else 'passive'
        elif ok and recall and knowledge == 'passive':
            knowledge = 'recall'
        if not ok:
            status = 'weak'
        else:
            status = 'familiar' if (stage >= 2 and good >= 3 and good >= bad*2) else 'learning'
        last = ('recalled' if recall else 'recognized') if ok else 'forgot'
        c.execute('UPDATE vocab SET correct=?,wrong=?,status=?,next_review=?,updated_at=?,srs_stage=?,knowledge=?,last_result=?,'
                  'passive_hits=COALESCE(passive_hits,0)+?,recall_fails=COALESCE(recall_fails,0)+? WHERE chat_id=? AND word=?',
                  (good,bad,status,due,now,stage,knowledge,last,1 if (ok and not recall) else 0,0 if ok else 1,chat_id,word))
        c.execute('INSERT INTO vocab_events(chat_id,word,result,created_at) VALUES(?,?,?,?)',(chat_id,word,'correct' if ok else 'wrong',now)); c.commit(); c.close()
    return get_vocab(chat_id,word)

def _grammar_norm(value):
    return ' '.join(str(value or '').strip().lower().split())

def _grammar_token(topic_key):
    return hashlib.sha1(_grammar_norm(topic_key).encode('utf-8')).hexdigest()[:12]

def grammar_topics(chat_id, limit=500):
    with LOCK:
        c=db(); rows=c.execute('SELECT * FROM grammar_topics WHERE chat_id=? ORDER BY created_at ASC, title ASC LIMIT ?', (chat_id,int(limit))).fetchall(); c.close()
    return [dict(r) for r in rows]

def grammar_keys(chat_id, limit=500):
    return [str(r['topic_key']) for r in grammar_topics(chat_id,limit)]

def get_grammar(chat_id, topic_key):
    with LOCK:
        c=db(); r=c.execute('SELECT * FROM grammar_topics WHERE chat_id=? AND topic_key=?',(chat_id,_grammar_norm(topic_key))).fetchone(); c.close()
    return dict(r) if r else None

def get_grammar_by_token(chat_id, token):
    with LOCK:
        c=db(); r=c.execute('SELECT * FROM grammar_topics WHERE chat_id=? AND audio_token=?',(chat_id,token)).fetchone(); c.close()
    return dict(r) if r else None

def _grammar_text(value):
    if value is None:
        return ''
    if isinstance(value, str):
        return value.strip()
    if isinstance(value, (list, tuple)):
        parts=[]
        for item in value:
            if isinstance(item, dict):
                parts.append(json.dumps(item, ensure_ascii=False, separators=(',', ': ')))
            else:
                text=str(item).strip()
                if text:
                    parts.append(text)
        return '\n'.join(parts).strip()
    if isinstance(value, dict):
        return json.dumps(value, ensure_ascii=False, indent=2)
    return str(value).strip()

def add_grammar(chat_id, topic_key, title, category='basic', explanation='', structure='', examples='', common_mistake='', quiz=''):
    topic_key=_grammar_norm(topic_key); title=_grammar_text(title); category=_grammar_text(category) or 'basic'
    explanation=_grammar_text(explanation); structure=_grammar_text(structure); examples=_grammar_text(examples)
    common_mistake=_grammar_text(common_mistake); quiz=_grammar_text(quiz)
    if not topic_key or not title: return False
    now=time.time()
    with LOCK:
        c=db(); existing=c.execute('SELECT 1 FROM grammar_topics WHERE chat_id=? AND topic_key=?',(chat_id,topic_key)).fetchone()
        if existing:
            c.execute('UPDATE grammar_topics SET title=?,category=?,explanation=?,structure=?,examples=?,common_mistake=?,quiz=?,updated_at=? WHERE chat_id=? AND topic_key=?',(title,category,explanation,structure,examples,common_mistake,quiz,now,chat_id,topic_key))
        else:
            c.execute('INSERT INTO grammar_topics(chat_id,topic_key,title,category,explanation,structure,examples,common_mistake,quiz,correct,wrong,status,next_review,audio_token,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',(chat_id,topic_key,title,category,explanation,structure,examples,common_mistake,quiz,0,0,'learning',now,_grammar_token(topic_key),now,now))
        c.commit(); c.close()
    return True

def grammar_due(chat_id, limit=1):
    with LOCK:
        c=db(); rows=c.execute("SELECT * FROM grammar_topics WHERE chat_id=? AND next_review IS NOT NULL AND next_review<=? ORDER BY CASE WHEN status='weak' THEN 0 ELSE 1 END,next_review ASC LIMIT ?",(chat_id,time.time(),int(limit))).fetchall(); c.close()
    return [dict(r) for r in rows]

def grammar_weak(chat_id, limit=10):
    with LOCK:
        c=db(); rows=c.execute("SELECT * FROM grammar_topics WHERE chat_id=? AND (status='weak' OR wrong>correct) ORDER BY wrong DESC,next_review ASC LIMIT ?",(chat_id,int(limit))).fetchall(); c.close()
    return [dict(r) for r in rows]

def grammar_stats(chat_id):
    with LOCK:
        c=db(); total=c.execute('SELECT COUNT(*) n FROM grammar_topics WHERE chat_id=?',(chat_id,)).fetchone()['n']; learning=c.execute("SELECT COUNT(*) n FROM grammar_topics WHERE chat_id=? AND status='learning'",(chat_id,)).fetchone()['n']; familiar=c.execute("SELECT COUNT(*) n FROM grammar_topics WHERE chat_id=? AND status='familiar'",(chat_id,)).fetchone()['n']; weak=c.execute("SELECT COUNT(*) n FROM grammar_topics WHERE chat_id=? AND status='weak'",(chat_id,)).fetchone()['n']; due=c.execute('SELECT COUNT(*) n FROM grammar_topics WHERE chat_id=? AND next_review<=?',(chat_id,time.time())).fetchone()['n']; c.close()
    return {'total':int(total),'learning':int(learning),'familiar':int(familiar),'weak':int(weak),'due':int(due)}

def record_grammar_result(chat_id, topic_key, correct, mode='recognition'):
    from system import srs, teacher_memory
    teacher_memory.ensure_schema()
    topic_key=_grammar_norm(topic_key); now=time.time()
    with LOCK:
        c=db(); r=c.execute('SELECT * FROM grammar_topics WHERE chat_id=? AND topic_key=?',(chat_id,topic_key)).fetchone()
        if not r: c.close(); return None
        r=dict(r)
        ok=bool(correct); good=int(r.get('correct') or 0)+(1 if ok else 0); bad=int(r.get('wrong') or 0)+(0 if ok else 1)
        stage, due = srs.next_review(r.get('srs_stage') or 0, ('independent' if mode == 'recall' else 'recognized') if ok else 'failed', now)
        status = 'weak' if not ok else ('familiar' if (stage >= 2 and good >= 3 and good >= bad*2) else 'learning')
        c.execute('UPDATE grammar_topics SET correct=?,wrong=?,status=?,next_review=?,updated_at=?,srs_stage=? WHERE chat_id=? AND topic_key=?',(good,bad,status,due,now,stage,chat_id,topic_key))
        c.execute('INSERT INTO grammar_events(chat_id,topic_key,result,created_at) VALUES(?,?,?,?)',(chat_id,topic_key,'correct' if ok else 'wrong',now)); c.commit(); c.close()
    return get_grammar(chat_id,topic_key)

def add_mistake(chat_id,category,wrong,correct,explanation):
    with LOCK:
        c=db(); c.execute('INSERT INTO mistakes(chat_id,category,wrong,correct,explanation,created_at) VALUES(?,?,?,?,?,?)',(chat_id,category,wrong,correct,explanation,time.time())); c.commit(); c.close()

def add_session(chat_id,mode,score,summary):
    with LOCK:
        c=db(); c.execute('INSERT INTO sessions(chat_id,mode,score,summary,created_at) VALUES(?,?,?,?,?)',(chat_id,mode,score,summary,time.time())); c.commit(); c.close()


def start_chat_session(chat_id, mode='free', topic=''):
    now=time.time()
    c=db()
    c.execute('UPDATE chat_sessions SET active=0 WHERE chat_id=? AND active=1',(int(chat_id),))
    cur=c.execute('INSERT INTO chat_sessions(chat_id,mode,topic,started_at,last_message_at,active) VALUES(?,?,?,?,?,1)',(int(chat_id),str(mode or 'free'),str(topic or ''),now,now))
    sid=cur.lastrowid
    c.commit(); c.close()
    return int(sid)

def get_active_chat_session(chat_id):
    c=db(); r=c.execute('SELECT * FROM chat_sessions WHERE chat_id=? AND active=1 ORDER BY id DESC LIMIT 1',(int(chat_id),)).fetchone(); c.close()
    return dict(r) if r else None

def ensure_chat_session(chat_id, mode='free'):
    row=get_active_chat_session(chat_id)
    return int(row['id']) if row else start_chat_session(chat_id,mode)

def add_chat_message(chat_id, role, content, session_id=None):
    content=str(content or '').strip()
    if not content: return None
    sid=int(session_id or ensure_chat_session(chat_id))
    now=time.time(); c=db()
    c.execute('INSERT INTO chat_messages(session_id,chat_id,role,content,created_at) VALUES(?,?,?,?,?)',(sid,int(chat_id),str(role),content,now))
    c.execute('UPDATE chat_sessions SET last_message_at=? WHERE id=?',(now,sid))
    c.commit(); c.close()
    return sid

def get_chat_messages(chat_id, limit=12, session_id=None):
    sid=int(session_id or (get_active_chat_session(chat_id) or {}).get('id') or 0)
    if not sid: return []
    c=db(); rows=c.execute('SELECT role,content,created_at FROM chat_messages WHERE session_id=? ORDER BY id DESC LIMIT ?',(sid,int(limit))).fetchall(); c.close()
    return [dict(r) for r in reversed(rows)]

def get_last_chat_reply(chat_id, session_id=None):
    sid=int(session_id or (get_active_chat_session(chat_id) or {}).get('id') or 0)
    if not sid: return ''
    c=db(); r=c.execute("SELECT content FROM chat_messages WHERE session_id=? AND role='assistant' ORDER BY id DESC LIMIT 1",(sid,)).fetchone(); c.close()
    return str(r['content']) if r else ''

def clear_chat_session(chat_id):
    c=db(); c.execute('UPDATE chat_sessions SET active=0 WHERE chat_id=? AND active=1',(int(chat_id),)); c.commit(); c.close()

def recent_mistakes(chat_id, limit=8):
    limit=max(1,min(50,int(limit or 8)))
    with LOCK:
        c=db(); rows=c.execute("SELECT category,wrong,correct,explanation,created_at FROM mistakes WHERE chat_id=? ORDER BY id DESC LIMIT ?",(int(chat_id),limit)).fetchall(); c.close()
    return [dict(r) for r in reversed(rows)]


def mistake_count(chat_id):
    with LOCK:
        c=db(); row=c.execute('SELECT COUNT(*) n FROM mistakes WHERE chat_id=?',(int(chat_id),)).fetchone(); c.close()
    return int(row['n'] or 0)


def progress(chat_id):
    with LOCK:
        c=db(); s=dict(c.execute('SELECT * FROM students WHERE chat_id=?',(chat_id,)).fetchone()); v=c.execute('SELECT COUNT(*) n FROM vocab WHERE chat_id=?',(chat_id,)).fetchone()['n']; m=c.execute('SELECT COUNT(*) n FROM mistakes WHERE chat_id=?',(chat_id,)).fetchone()['n']; c.close(); s.update(vocab_count=v,mistakes=m); return s





def record_lesson_exposure(chat_id, lesson_id, level=None):
    now=time.time()
    skills=("vocabulary","grammar","listening","speaking","writing")
    with LOCK:
        c=db()
        row=c.execute("SELECT id,exposure_count FROM lesson_progress WHERE chat_id=? AND lesson_id=?",(int(chat_id),int(lesson_id))).fetchone()
        if row:
            c.execute("UPDATE lesson_progress SET exposure_count=?,last_seen_at=? WHERE id=?",(int(row['exposure_count'])+1,now,int(row['id'])))
        else:
            c.execute("INSERT INTO lesson_progress(chat_id,lesson_id,status,exposure_count,started_at,last_seen_at) VALUES(?,?,?,?,?,?)",(int(chat_id),int(lesson_id),'started',1,now,now))
        for skill in skills:
            c.execute("INSERT OR IGNORE INTO lesson_skill_mastery(chat_id,skill,mastery,attempts,correct,wrong,last_lesson_id,next_review,updated_at) VALUES(?,?,?,?,?,?,?,?,?)",(int(chat_id),skill,0,0,0,0,int(lesson_id),now,now))
        c.commit(); c.close()

def record_lesson_skill_result(chat_id, lesson_id, skill, correct, score=None, topic=''):
    skill=str(skill or '').strip().lower()
    if skill not in {'vocabulary','grammar','listening','speaking','writing'}: return None
    now=time.time(); ok=bool(correct)
    with LOCK:
        c=db(); r=c.execute("SELECT mastery,attempts,correct,wrong FROM lesson_skill_mastery WHERE chat_id=? AND skill=?",(int(chat_id),skill)).fetchone()
        mastery=float(r['mastery'] or 0) if r else 50.0
        attempts=int(r['attempts'] or 0) if r else 0
        good=int(r['correct'] or 0) if r else 0
        bad=int(r['wrong'] or 0) if r else 0
        attempts+=1; good+=1 if ok else 0; bad+=0 if ok else 1
        mastery=max(0.0,min(100.0,mastery + (8.0 if ok else -10.0)))
        due=now + (86400 if mastery>=70 else 3600)
        c.execute("""INSERT INTO lesson_skill_mastery(chat_id,skill,mastery,attempts,correct,wrong,last_lesson_id,next_review,updated_at) VALUES(?,?,?,?,?,?,?,?,?)
            ON CONFLICT(chat_id,skill) DO UPDATE SET mastery=excluded.mastery,attempts=excluded.attempts,correct=excluded.correct,wrong=excluded.wrong,last_lesson_id=excluded.last_lesson_id,next_review=excluded.next_review,updated_at=excluded.updated_at""",(int(chat_id),skill,mastery,attempts,good,bad,int(lesson_id),due,now))
        if not ok:
            c.execute("INSERT INTO lesson_review_queue(chat_id,lesson_id,skill,topic,reason,priority,due_at,status,created_at) VALUES(?,?,?,?,?,?,?,?,?)",(int(chat_id),int(lesson_id),skill,str(topic or ''),'wrong_answer',max(1.0,100.0-mastery),due,'due',now))
        c.commit(); c.close()
    return get_lesson_mastery(chat_id)

def get_lesson_mastery(chat_id):
    with LOCK:
        c=db(); rows=c.execute("SELECT skill,mastery,attempts,correct,wrong,next_review FROM lesson_skill_mastery WHERE chat_id=? ORDER BY skill",(int(chat_id),)).fetchall(); c.close()
    return {str(r['skill']):dict(r) for r in rows}

def get_due_lesson_reviews(chat_id, limit=10):
    with LOCK:
        c=db(); rows=c.execute("SELECT * FROM lesson_review_queue WHERE chat_id=? AND status='due' AND due_at<=? ORDER BY priority DESC,due_at ASC LIMIT ?",(int(chat_id),time.time(),int(limit))).fetchall(); c.close()
    return [dict(r) for r in rows]

def get_lesson_learning_context(chat_id, limit=8):
    mastery=get_lesson_mastery(chat_id)
    reviews=get_due_lesson_reviews(chat_id,limit)
    weak=sorted(((k,v) for k,v in mastery.items()),key=lambda x:float(x[1].get('mastery') or 0))
    return {'mastery':mastery,'weak_skills':[k for k,v in weak[:3]],'due_reviews':reviews}




def record_generation_attempt(*, cycle_id, level, descriptor, attempt, status,
                              content_hash=None, semantic_hash=None,
                              similarity_max=0.0, lesson_id=None,
                              rejection_reason=None, metadata=None, content=None):
    with LOCK:
        c = db()
        c.execute("""INSERT INTO lesson_generation_registry(
            cycle_id,level,place_id,situation_id,scenario_key,attempt,status,
            content_hash,semantic_hash,content_json,similarity_max,lesson_id,rejection_reason,
            metadata_json,created_at
        ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""", (
            str(cycle_id or ''), str(level or '').upper(),
            descriptor.get('place_id'), descriptor.get('situation_id'), descriptor.get('scenario_key'),
            int(attempt or 1), str(status), content_hash, semantic_hash,
            json.dumps(content or {}, ensure_ascii=False),
            float(similarity_max or 0.0), lesson_id, rejection_reason,
            json.dumps(metadata or {}, ensure_ascii=False), time.time(),
        ))
        c.commit(); c.close()


def reconcile_factory_inventory_from_filesystem():
    roots = [
        Path(config.DATA_DIR) / 'lesson_assets',
        Path(config.DATA_DIR) / 'lessons',
        Path(config.DATA_DIR) / 'shared_lessons',
    ]

    lesson_dirs = {}
    for root in roots:
        if not root.exists() or not root.is_dir():
            continue
        try:
            children = list(root.iterdir())
        except OSError as exc:
            config.logger.warning('[LessonInventory] cannot scan %s: %s', root, exc)
            continue
        for d in children:
            if not d.is_dir() or not d.name.isdigit():
                continue
            lesson_dirs.setdefault(int(d.name), d)

    def find_asset(d, names):
        for name in names:
            p = d / name
            try:
                if p.is_file() and p.stat().st_size > 1024:
                    return p
            except OSError:
                pass

        try:
            files = [x for x in d.iterdir() if x.is_file()]
        except OSError:
            return None
        for x in files:
            n = x.name.lower()
            if any(token in n for token in names) and x.stat().st_size > 1024:
                return x
        return None

    def read_manifest(d):
        candidates = ('lesson.json', 'content.json', 'metadata.json', 'lesson_data.json')
        for name in candidates:
            p = d / name
            if p.is_file():
                try:
                    obj = json.loads(p.read_text(encoding='utf-8'))
                    if isinstance(obj, dict):
                        return obj
                except Exception as exc:
                    config.logger.warning('[LessonInventory] bad manifest %s: %s', p, exc)
        return None

    complete = 0
    missing_assets = []
    db_repaired = db_imported = db_published = 0
    orphan_asset_only = []

    with LOCK:
        c = db()

        c.execute("UPDATE shared_lessons SET level=UPPER(TRIM(level)) WHERE level IS NOT NULL")
        c.execute("UPDATE shared_lessons SET status=LOWER(TRIM(status)) WHERE status IS NOT NULL")
        rows = {int(r['id']): r for r in c.execute('SELECT * FROM shared_lessons').fetchall()}

        for rid, d in sorted(lesson_dirs.items()):
            en = find_asset(d, ('lesson_en.mp3', 'audio_en.mp3', 'english.mp3', 'en.mp3'))
            vi = find_asset(d, ('guide_vi.mp3', 'audio_vi.mp3', 'vietnamese.mp3', 'vi.mp3'))
            img = find_asset(d, ('lesson.jpg', 'lesson.jpeg', 'lesson.png', 'image.jpg', 'image.png'))
            main = find_asset(d, MAIN_AUDIO_NAMES)
            ok = bool((en and vi) or main)
            if ok:
                complete += 1
            else:
                missing_assets.append({'id': rid, 'missing': [x for x, p in (('audio_en', en or main), ('audio_vi', vi or main), ('image', img)) if not p]})

            row = rows.get(rid)
            if row:
                updates = []
                params = []
                if en:
                    updates.append('audio_en_path=?'); params.append(str(en))
                if vi:
                    updates.append('audio_vi_path=?'); params.append(str(vi))
                if img:
                    updates.append('image_path=?'); params.append(str(img))
                if main and str(row['audio_main_path'] if 'audio_main_path' in row.keys() else '') != str(main):
                    updates.append('audio_main_path=?'); params.append(str(main))
                if ok and _lesson_text_complete(row):
                    if str(row['status'] or '').strip().lower() != 'published':
                        updates += ['status=?', 'published_at=?']; params += ['published', time.time()]
                        db_published += 1
                if updates:
                    params.append(rid)
                    c.execute('UPDATE shared_lessons SET ' + ','.join(updates) + ' WHERE id=?', params)
                    db_repaired += 1
                continue

            manifest = read_manifest(d)
            if not manifest:
                orphan_asset_only.append(rid)
                continue

            content = manifest.get('content') if isinstance(manifest.get('content'), dict) else manifest
            level = str(content.get('level') or manifest.get('level') or '').strip().upper()
            title = str(content.get('title') or manifest.get('title') or '').strip()
            if level not in {'A1','A2','B1','B2','C1','C2'} or not title:
                orphan_asset_only.append(rid)
                continue
            if not _lesson_text_complete({'content_json': json.dumps(content, ensure_ascii=False)}):
                orphan_asset_only.append(rid)
                continue
            digest = hashlib.sha256(json.dumps(content, ensure_ascii=False, sort_keys=True).encode('utf-8')).hexdigest()
            existing_hash = c.execute('SELECT id FROM shared_lessons WHERE content_hash=? LIMIT 1', (digest,)).fetchone()
            if existing_hash:

                orphan_asset_only.append(rid)
                continue
            now = time.time()
            try:
                c.execute("""INSERT INTO shared_lessons(
                    id,level,category,theme,title,content_json,content_hash,quality_score,status,
                    created_at,published_at,place_id,place,place_category,situation_id,situation,
                    audio_en_path,audio_vi_path,image_path,audio_main_path)
                    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""", (
                    rid, level, content.get('category'), content.get('theme'), title,
                    json.dumps(content, ensure_ascii=False), digest, float(content.get('quality_score') or 0),
                    'published' if ok else 'validating', now, now if ok else None,
                    content.get('place_id'), content.get('place'), content.get('place_category'),
                    content.get('situation_id'), content.get('situation'),
                    str(en) if en else None, str(vi) if vi else None, str(img) if img else None,
                    str(main) if main else None,
                ))
                db_imported += 1
                if ok:
                    db_published += 1
            except sqlite3.IntegrityError:

                pass

        c.commit()
        c.close()

    result = {
        'filesystem_total': len(lesson_dirs),
        'filesystem_complete': complete,
        'db_repaired': db_repaired,
        'db_imported': db_imported,
        'db_published': db_published,
        'orphan_asset_only': orphan_asset_only,
        'missing_assets': missing_assets,
    }
    config.logger.info(
        '[LessonInventory] REAL VPS scan | dirs=%d complete=%d repaired=%d imported=%d published=%d orphan=%d missing=%d | root=%s',
        len(lesson_dirs), complete, db_repaired, db_imported, db_published,
        len(orphan_asset_only), len(missing_assets), config.DATA_DIR,
    )
    return result


def get_factory_inventory(*, levels=None, catalog_keys=None):
    levels = tuple(str(x).upper() for x in (levels or ()))
    with LOCK:
        c = db()
        where = ''
        params = []
        if levels:
            marks = ','.join('?' for _ in levels)
            where = f' WHERE level IN ({marks})'
            params.extend(levels)
        totals = c.execute(f"""
            SELECT COUNT(*) AS total,
                   SUM(CASE WHEN status='published' THEN 1 ELSE 0 END) AS published
            FROM shared_lessons{where}
        """, params).fetchone()
        by_level_rows = c.execute(f"""
            SELECT level, COUNT(*) AS total,
                   SUM(CASE WHEN status='published' THEN 1 ELSE 0 END) AS published
            FROM shared_lessons{where}
            GROUP BY level ORDER BY level
        """, params).fetchall()
        latest = c.execute(f"""
            SELECT id, level, title, status, created_at
            FROM shared_lessons{where}
            ORDER BY created_at DESC, id DESC LIMIT 1
        """, params).fetchone()
        coverage_rows = c.execute(f"""
            SELECT level, place_id, situation_id,
                   SUM(CASE WHEN status='published' THEN 1 ELSE 0 END) AS published,
                   COUNT(*) AS total
            FROM shared_lessons{where}
            GROUP BY level, place_id, situation_id
        """, params).fetchall()
        attempt_where = where
        attempt_rows = c.execute(f"""
            SELECT level, place_id, situation_id, COUNT(*) AS attempts
            FROM lesson_generation_registry{attempt_where}
            GROUP BY level, place_id, situation_id
        """, params).fetchall()
        c.close()

    coverage = {}
    for r in coverage_rows:
        key = (r['level'], r['place_id'], r['situation_id'])
        coverage[key] = {'published': int(r['published'] or 0), 'total': int(r['total'] or 0), 'attempts': 0}
    for r in attempt_rows:
        key = (r['level'], r['place_id'], r['situation_id'])
        coverage.setdefault(key, {'published': 0, 'total': 0, 'attempts': 0})['attempts'] = int(r['attempts'] or 0)

    if catalog_keys is not None and levels:
        keys = tuple(catalog_keys)
        for level in levels:
            for place_id, situation_id in keys:
                coverage.setdefault((level, place_id, situation_id), {'published': 0, 'total': 0, 'attempts': 0})

    return {
        'db_path': str(DB_PATH),
        'total': int(totals['total'] or 0),
        'published': int(totals['published'] or 0),
        'by_level': {str(r['level']): {'total': int(r['total'] or 0), 'published': int(r['published'] or 0)} for r in by_level_rows},
        'latest': dict(latest) if latest else None,
        'coverage': coverage,
    }





def get_published_generation_contents(*, level, place_id, situation_id, limit=250):
    with LOCK:
        c = db()
        if place_id is None or situation_id is None:
            published = c.execute("""SELECT id,content_json,content_hash,created_at
                                   FROM shared_lessons
                                   WHERE level=? AND status='published'
                                   ORDER BY id DESC LIMIT ?""",
                                 (str(level).upper(), max(1, int(limit)))).fetchall()
            registry = c.execute("""SELECT -id AS id, content_json, content_hash, created_at
                                  FROM lesson_generation_registry
                                  WHERE level=?
                                    AND status IN ('rejected_duplicate_semantic','rejected_duplicate_exact')
                                    AND content_json IS NOT NULL AND content_json <> ''
                                  ORDER BY id DESC LIMIT ?""",
                                 (str(level).upper(), max(1, int(limit)))).fetchall()
        else:
            published = c.execute("""SELECT id,content_json,content_hash,created_at
                                   FROM shared_lessons
                                   WHERE level=? AND place_id=? AND situation_id=? AND status='published'
                                   ORDER BY id DESC LIMIT ?""",
                                 (str(level).upper(), place_id, situation_id, max(1, int(limit)))).fetchall()
            registry = c.execute("""SELECT -id AS id, content_json, content_hash, created_at
                                  FROM lesson_generation_registry
                                  WHERE level=? AND place_id=? AND situation_id=?
                                    AND status IN ('rejected_duplicate_semantic','rejected_duplicate_exact')
                                    AND content_json IS NOT NULL AND content_json <> ''
                                  ORDER BY id DESC LIMIT ?""",
                                 (str(level).upper(), place_id, situation_id, max(1, int(limit)))).fetchall()
        c.close()
    out = [dict(r) for r in published] + [dict(r) for r in registry]
    return out[:max(1, int(limit))]


def commit_shared_lesson_atomic(level, category, theme, title, content, content_hash, quality_score, staging_dir, audio_meta=None):
    staging = Path(staging_dir)
    kind = staged_asset_kind(staging)
    if not kind:
        raise RuntimeError('staging required assets are incomplete')
    audio_meta = audio_meta if isinstance(audio_meta, dict) else {}
    now = time.time()
    final_dir = None
    with LOCK:
        c = db()
        try:
            c.execute('BEGIN IMMEDIATE')
            existing_hash = c.execute('SELECT id FROM shared_lessons WHERE content_hash=? LIMIT 1', (content_hash,)).fetchone()
            if existing_hash:
                c.rollback()
                return None

            used_ids = {int(r[0]) for r in c.execute('SELECT id FROM shared_lessons ORDER BY id').fetchall()}
            asset_root = Path(config.DATA_DIR) / 'lesson_assets'
            asset_root.mkdir(parents=True, exist_ok=True)
            fs_ids = set()
            try:
                for child in asset_root.iterdir():
                    if child.is_dir() and child.name.isdigit():
                        fs_ids.add(int(child.name))
            except OSError:
                fs_ids = set()
            lesson_id = 1
            while lesson_id in used_ids or lesson_id in fs_ids:
                lesson_id += 1

            c.execute("""INSERT INTO shared_lessons(
                              id,level,category,theme,title,content_json,content_hash,quality_score,status,
                              created_at,published_at,place_id,place,place_category,situation_id,situation)
                              VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                         (lesson_id, level, category, theme, title, json.dumps(content, ensure_ascii=False), content_hash,
                          quality_score, 'validating', now, None, content.get('place_id'), content.get('place'),
                          content.get('place_category'), content.get('situation_id'), content.get('situation')))
            final_dir = asset_root / str(lesson_id)
            config.logger.info(
                '[LessonFactory] allocated reusable lesson_id=%s | db_used=%d fs_used=%d',
                lesson_id, len(used_ids), len(fs_ids),
            )
            final_dir.parent.mkdir(parents=True, exist_ok=True)
            if final_dir.exists():
                raise RuntimeError(f'lesson asset directory already exists: {final_dir}')
            shutil.move(str(staging), str(final_dir))
            if kind == 'main':
                paths = {
                    'audio_main_path': str(final_dir / MAIN_AUDIO_NAMES[0]),
                    'image_path': str(final_dir / 'lesson.jpg'),
                }
            elif kind == 'main_noimage':
                paths = {'audio_main_path': str(final_dir / MAIN_AUDIO_NAMES[0])}
            else:
                paths = {
                    'audio_en_path': str(final_dir / 'lesson_en.mp3'),
                    'audio_vi_path': str(final_dir / 'guide_vi.mp3'),
                    'image_path': str(final_dir / 'lesson.jpg'),
                }
            if not all(Path(v).exists() and Path(v).stat().st_size > 1024 for v in paths.values()):
                raise RuntimeError('final required asset verification failed during commit')
            if kind in ('main', 'main_noimage'):
                c.execute("""UPDATE shared_lessons
                             SET audio_main_path=?, audio_format=?, audio_timeline_json=?, audio_voice=?, image_path=?,
                                 status='published', published_at=?
                             WHERE id=?""",
                          (paths['audio_main_path'], str(audio_meta.get('audio_format') or 'wav'),
                           audio_meta.get('audio_timeline_json'), audio_meta.get('audio_voice'),
                           paths.get('image_path'), time.time(), lesson_id))
            else:
                c.execute("""UPDATE shared_lessons
                             SET audio_en_path=?, audio_vi_path=?, image_path=?, status='published', published_at=?
                             WHERE id=?""",
                          (paths['audio_en_path'], paths['audio_vi_path'], paths['image_path'], time.time(), lesson_id))
            c.commit()
            row = c.execute('SELECT * FROM shared_lessons WHERE id=?', (lesson_id,)).fetchone()
            return _shared_row(row)
        except sqlite3.IntegrityError:
            c.rollback()
            return None
        except Exception:
            try:
                c.rollback()
            except Exception:
                pass
            if final_dir is not None and final_dir.exists():
                shutil.rmtree(final_dir, ignore_errors=True)
            raise
        finally:
            c.close()


def _lesson_text_complete(row) -> bool:
    try:
        raw = row['content_json'] if hasattr(row, 'keys') else row.get('content_json')
        data = json.loads(raw or '{}')
    except Exception:
        return False
    if not isinstance(data, dict):
        return False
    required = (
        'title', 'place', 'place_id', 'situation', 'situation_id',
        'introduction_vi', 'introduction_en', 'vocabulary', 'situations',
        'dialogue', 'grammar_point', 'practice_question', 'speaking_prompt',
        'image_scene', 'lesson_tip',
    )
    if any(data.get(k) in (None, '', [], {}) for k in required):
        return False
    if not isinstance(data.get('vocabulary'), list) or not data['vocabulary']:
        return False
    if not isinstance(data.get('situations'), list) or not data['situations']:
        return False
    if not isinstance(data.get('dialogue'), list) or not data['dialogue']:
        return False
    return True


def _lesson_asset_paths(row):
    rid = int(row['id'])
    asset_root = Path(config.DATA_DIR) / 'lesson_assets'
    paths = set()
    for field in ('audio_en_path', 'audio_vi_path', 'image_path', 'audio_main_path'):
        raw = row[field] if field in row.keys() else None
        if raw:
            try:
                paths.add(Path(raw))
            except (TypeError, ValueError):
                pass

    paths.add(asset_root / str(rid))

    for dirname in ('lessons', 'lesson_assets', 'shared_lessons'):
        paths.add(Path(config.DATA_DIR) / dirname / str(rid))
    return paths


def _delete_lesson_files(row):
    removed = 0
    for path in _lesson_asset_paths(row):
        try:
            if path.is_dir():
                shutil.rmtree(path, ignore_errors=True)
                removed += 1
            elif path.is_file() or path.is_symlink():
                path.unlink(missing_ok=True)
                removed += 1
        except OSError as exc:
            config.logger.warning('[LessonClean] file delete failed path=%s: %s', path, exc)
    return removed


def clean_incomplete_shared_lessons():
    asset_root = Path(config.DATA_DIR) / 'lesson_assets'
    asset_root.mkdir(parents=True, exist_ok=True)
    removed_ids = []
    removed_files = 0

    with LOCK:
        c = db()
        rows = c.execute('SELECT * FROM shared_lessons ORDER BY id').fetchall()

        def _asset_ok(row, field):
            raw = row[field] if field in row.keys() else None
            if not raw:
                return False
            try:
                path = Path(str(raw))
                return path.is_file() and path.stat().st_size > 1024
            except (OSError, ValueError, TypeError):
                return False

        targets = [row for row in rows if not (
            str(row['status'] or '').lower() == 'published'
            and _lesson_text_complete(row)
            and ((_asset_ok(row, 'image_path') and all(_asset_ok(row, field) for field in ('audio_en_path', 'audio_vi_path'))) or _asset_ok(row, 'audio_main_path'))
        )]

        for row in targets:
            rid = int(row['id'])

            c.execute('DELETE FROM lesson_history WHERE shared_lesson_id=? OR lesson_key=?', (rid, f'shared:{rid}'))
            c.execute('DELETE FROM lesson_generation_registry WHERE lesson_id=?', (rid,))
            c.execute('DELETE FROM shared_lessons WHERE id=?', (rid,))
            removed_ids.append(rid)
        c.commit()
        c.close()

    for row in targets:
        removed_files += _delete_lesson_files(row)

    staging_root = Path(config.TEMP_DIR) / 'lesson_factory_staging'
    if staging_root.exists():
        shutil.rmtree(staging_root, ignore_errors=True)

    config.logger.info(
        '[LessonClean] removed incomplete lessons=%d | filesystem entries=%d | db traces=shared_lessons+lesson_history+generation_registry',
        len(removed_ids), removed_files,
    )
    return {
        'removed': len(removed_ids),
        'removed_ids': removed_ids,
        'filesystem_entries': removed_files,
    }


def cleanup_shared_lesson_integrity():
    return clean_incomplete_shared_lessons()

def insert_shared_lesson(*args, **kwargs):
    raise RuntimeError('insert_shared_lesson disabled: lessons must enter DB only through atomic factory commit')

def publish_shared_lesson(*args, **kwargs):
    raise RuntimeError('publish_shared_lesson disabled: lessons must enter DB only through atomic factory commit')



def _shared_row(row):
    if not row:
        return None
    item = dict(row)
    try:
        content = json.loads(item.pop('content_json') or '{}')
    except Exception:
        content = {}
    item['content'] = content
    item['key'] = f"shared:{item['id']}"
    return item




def get_shared_lesson(lesson_id):
    with LOCK:
        c = db(); row = c.execute('SELECT * FROM shared_lessons WHERE id=?', (lesson_id,)).fetchone(); c.close()
    return _shared_row(row)











_RELEVANCE_TOKEN = re.compile(r"[a-z][a-z']+")
_RELEVANCE_SCAN = 300


def _lesson_relevance(row, prefer):
    if not prefer:
        return 0
    try:
        content = json.loads(row['content_json'] or '{}')
    except Exception:
        content = {}
    if not isinstance(content, dict):
        content = {}
    main = ' '.join(str(x or '') for x in (row['title'], row['theme'], row['category'], row['place'], row['situation'],
                                             content.get('title'), json.dumps(content.get('grammar_point') or '', ensure_ascii=False),
                                             json.dumps(content.get('focus') or '', ensure_ascii=False)))
    extra = json.dumps(content.get('vocabulary') or '', ensure_ascii=False)[:3000]
    main_tokens = set(_RELEVANCE_TOKEN.findall(main.lower()))
    extra_tokens = set(_RELEVANCE_TOKEN.findall(extra.lower()))
    score = 0
    for token, weight in prefer.items():
        if token in main_tokens:
            score += weight
        elif token in extra_tokens:
            score += max(1, weight // 2)
    return score


def claim_random_shared_lesson(chat_id, level, prefer=None, support_lang=None):
    chat_id = int(chat_id)
    level = str(level or 'A2').upper()
    with LOCK:
        c = db()

        legacy = c.execute("""
            SELECT h.id, h.lesson_key
            FROM lesson_history h
            WHERE h.chat_id=? AND h.shared_lesson_id IS NULL
              AND h.lesson_key LIKE 'shared:%'
        """, (chat_id,)).fetchall()
        for row in legacy:
            try:
                lesson_id = int(str(row['lesson_key']).split(':', 1)[1])
            except (ValueError, IndexError, TypeError):
                continue
            if c.execute('SELECT 1 FROM shared_lessons WHERE id=? LIMIT 1', (lesson_id,)).fetchone():
                c.execute('UPDATE lesson_history SET shared_lesson_id=? WHERE id=?', (lesson_id, int(row['id'])))

        pool_rows = c.execute(
            "SELECT * FROM shared_lessons WHERE level=? AND status='published' ORDER BY id",
            (level,),
        ).fetchall()
        pool_count = len(pool_rows)

        rows = c.execute("""
            SELECT s.*
            FROM shared_lessons s
            WHERE s.level=? AND s.status='published'
              AND NOT EXISTS (
                  SELECT 1
                  FROM lesson_history h
                  LEFT JOIN shared_lessons hs ON hs.id=h.shared_lesson_id
                  WHERE h.chat_id=?
                    AND (
                        h.shared_lesson_id=s.id
                        OR h.lesson_key=('shared:' || s.id)
                        OR (hs.level=s.level AND hs.content_hash=s.content_hash)
                    )
              )
            ORDER BY RANDOM()
        """, (level, chat_id)).fetchall()

        relevance = {}
        if prefer and rows:
            sample = list(rows[:_RELEVANCE_SCAN])
            relevance = {int(r['id']): _lesson_relevance(r, prefer) for r in sample}
            ranked = sorted(sample, key=lambda r: -relevance[int(r['id'])])
            rows = ranked + list(rows[_RELEVANCE_SCAN:])

        selected = None
        other_lang = None
        for row in rows:
            item = _shared_row(row)
            if item:
                item = repair_shared_lesson_assets(item)
                if shared_lesson_assets_ready(item):
                    lang = str((item.get('content') or {}).get('support_lang') or 'vi')
                    if support_lang and lang != support_lang:
                        other_lang = other_lang or item
                        continue
                    selected = item
                    selected['_relevance'] = relevance.get(int(item['id']), 0)
                    break
        if selected is None and other_lang is not None:
            selected = other_lang
            selected['_relevance'] = relevance.get(int(other_lang['id']), 0)

        cycle_reset = False
        if selected is None:

            rows = c.execute(
                "SELECT * FROM shared_lessons WHERE level=? AND status='published' ORDER BY RANDOM()",
                (level,),
            ).fetchall()
            for row in rows:
                item = _shared_row(row)
                if item:
                    item = repair_shared_lesson_assets(item)
                    if shared_lesson_assets_ready(item):
                        selected = item
                        cycle_reset = True
                        break

        if selected is None:
            c.rollback()
            c.close()
            config.logger.warning(
                '[LessonSelector] NO ELIGIBLE LESSONS user=%s level=%s published_pool=%d',
                chat_id, level, pool_count,
            )
            return None, False

        lesson_date = time.strftime('%Y-%m-%d')
        content = selected.get('content') or {}
        now = time.time()
        c.execute(
            """INSERT INTO lesson_history(
                chat_id,lesson_date,lesson_key,category,title,theme,level,goal,
                status,score,created_at,completed_at,shared_lesson_id
            ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                chat_id, lesson_date, selected.get('key'), selected.get('category'),
                content.get('title') or selected.get('title'), selected.get('theme'),
                level, 'Học toàn diện', 'started', None, now, None, selected['id'],
            ),
        )
        c.execute(
            'UPDATE shared_lessons SET usage_count=usage_count+1,last_used_at=? WHERE id=?',
            (now, selected['id']),
        )
        c.commit()
        c.close()

    config.logger.info(
        '[LessonSelector] CLAIM user=%s level=%s selected=%s hash=%s cycle_reset=%s published_pool=%d unseen_query=%d',
        chat_id, level, selected.get('id'), selected.get('content_hash'), cycle_reset, pool_count, len(rows),
    )
    return selected, cycle_reset

def repair_shared_lesson_assets(shared):
    if not shared or not shared.get('id'):
        return shared
    rid=int(shared['id'])
    root=Path(config.DATA_DIR)/'lesson_assets'/str(rid)
    root.mkdir(parents=True,exist_ok=True)
    names={'audio_en_path':'lesson_en.mp3','audio_vi_path':'guide_vi.mp3','image_path':'lesson.jpg'}
    repaired=dict(shared)
    for field,filename in names.items():
        canonical=root/filename
        source=None
        raw=repaired.get(field)
        candidates=[]
        if raw:
            try: candidates.append(Path(raw))
            except Exception: pass
        candidates.append(canonical)
        for candidate in candidates:
            try:
                if candidate.exists() and candidate.stat().st_size>1024:
                    source=candidate; break
            except OSError: pass
        if source is None:

            try:
                for lesson_dir in Path(config.DATA_DIR).rglob(str(rid)):
                    if lesson_dir.is_dir():
                        candidate=lesson_dir/filename
                        if candidate.is_file() and candidate.stat().st_size>1024:
                            source=candidate; break
            except (OSError,RuntimeError): pass
        if source is not None:
            try:
                if source.resolve()!=canonical.resolve():
                    shutil.copy2(source,canonical)
                repaired[field]=str(canonical)
                if str(shared.get(field) or '')!=str(canonical):
                    set_shared_lesson_asset(rid,field,str(canonical))
                    config.logger.info('[LessonCache] migrated asset id=%s field=%s -> %s',rid,field,canonical)
            except (OSError,shutil.Error) as exc:
                config.logger.warning('[LessonCache] asset migration failed id=%s field=%s: %s',rid,field,exc)
    canonical=root/MAIN_AUDIO_NAMES[0]
    for candidate in ([Path(repaired['audio_main_path'])] if repaired.get('audio_main_path') else [])+[canonical]:
        try:
            if candidate.is_file() and candidate.stat().st_size>1024:
                if candidate.resolve()!=canonical.resolve():
                    shutil.copy2(candidate,canonical)
                repaired['audio_main_path']=str(canonical)
                if str(shared.get('audio_main_path') or '')!=str(canonical):
                    set_shared_lesson_asset(rid,'audio_main_path',str(canonical))
                break
        except (OSError,shutil.Error,ValueError) as exc:
            config.logger.warning('[LessonCache] main audio migration failed id=%s: %s',rid,exc)
    return repaired

def shared_lesson_assets_ready(shared):
    if not shared or str(shared.get("status") or "").lower() != "published":
        return False
    shared = repair_shared_lesson_assets(shared)
    if _asset_file_ok(shared.get("audio_main_path")):
        return True
    return _asset_file_ok(shared.get("image_path")) and _asset_file_ok(shared.get("audio_en_path")) and _asset_file_ok(shared.get("audio_vi_path"))


def _asset_file_ok(raw):
    if not raw:
        return False
    try:
        path = Path(raw)
        return path.exists() and path.stat().st_size > 1024
    except (OSError, TypeError, ValueError):
        return False


MAIN_AUDIO_NAMES = ('lesson_main.wav',)
LEGACY_ASSET_NAMES = ('lesson_en.mp3', 'guide_vi.mp3', 'lesson.jpg')
MAIN_ASSET_NAMES = MAIN_AUDIO_NAMES + ('lesson.jpg',)


def staged_asset_kind(folder):
    folder = Path(folder)
    if not folder.exists():
        return None
    ok = lambda names: all(_asset_file_ok(folder / n) for n in names)
    if ok(MAIN_ASSET_NAMES):
        return 'main'
    if ok(LEGACY_ASSET_NAMES):
        return 'legacy'
    if ok(MAIN_AUDIO_NAMES):
        return 'main_noimage'
    return None


def save_shared_lesson_timeline(lesson_id, timeline):
    if not isinstance(timeline, dict):
        raise ValueError('timeline phải là object')
    raw = json.dumps(timeline, ensure_ascii=False)
    if len(raw) > 2_000_000:
        raise ValueError('timeline quá lớn')
    with LOCK:
        c = db()
        try:
            cur = c.execute('UPDATE shared_lessons SET audio_timeline_json=? WHERE id=? AND audio_main_path IS NOT NULL', (raw, int(lesson_id)))
            c.commit()
            return cur.rowcount > 0
        finally:
            c.close()




def set_shared_lesson_asset(lesson_id, field, path, voice=None):
    allowed = {'audio_en_path', 'audio_vi_path', 'image_path', 'audio_main_path'}
    if field not in allowed:
        return
    with LOCK:
        c = db()
        if voice is not None:
            c.execute(f'UPDATE shared_lessons SET {field}=?, audio_voice=? WHERE id=?', (path, voice, lesson_id))
        else:
            c.execute(f'UPDATE shared_lessons SET {field}=? WHERE id=?', (path, lesson_id))
        c.commit(); c.close()


















def get_user_account(chat_id):
    init_db()
    with LOCK:
        c=db(); uid=_ensure_user(c,chat_id,touch=True)
        row=c.execute("SELECT u.*,p.full_name,p.country,p.timezone,p.native_language,p.learning_goal,p.target_level,p.birth_year,p.occupation,s.language,s.current_level,s.voice,s.voice_speed,s.daily_goal,s.notifications_enabled,s.auto_play_audio,s.show_translation FROM users u LEFT JOIN user_profiles p ON p.user_id=u.id LEFT JOIN user_settings s ON s.user_id=u.id WHERE u.id=?",(uid,)).fetchone(); c.commit(); c.close(); return dict(row) if row else None

def set_user_identity(chat_id,username=None,display_name=None,full_name=None):
    init_db()
    with LOCK:
        c=db(); uid=_ensure_user(c,chat_id,username,display_name,True); now=time.time()
        if full_name is not None: c.execute('UPDATE user_profiles SET full_name=?,updated_at=? WHERE user_id=?',(full_name,now,uid))
        c.commit(); c.close()

def update_user_profile(chat_id, **fields):
    init_db()
    allowed={'full_name','country','timezone','native_language','learning_goal','target_level','birth_year','occupation','metadata_json'}
    fields={k:v for k,v in fields.items() if k in allowed}
    if not fields:return
    fields['updated_at']=time.time()
    with LOCK:
        c=db(); uid=_ensure_user(c,chat_id,touch=True); c.execute('UPDATE user_profiles SET '+','.join(f'{k}=?' for k in fields)+' WHERE user_id=?',(*fields.values(),uid)); c.commit(); c.close()

def update_user_settings(chat_id, **fields):
    init_db()
    allowed={'language','current_level','voice','voice_speed','daily_goal','notifications_enabled','auto_play_audio','show_translation','metadata_json'}
    fields={k:v for k,v in fields.items() if k in allowed}
    if not fields:return
    fields['updated_at']=time.time()
    with LOCK:
        c=db(); uid=_ensure_user(c,chat_id,touch=True); c.execute('UPDATE user_settings SET '+','.join(f'{k}=?' for k in fields)+' WHERE user_id=?',(*fields.values(),uid)); c.commit(); c.close()







def _listening_norm(value):
    return ' '.join(str(value or '').strip().lower().split())


def _listening_content_hash(level, title, topic, situation, transcript, questions, vocabulary):
    payload={'level':_listening_norm(level),'title':_listening_norm(title),'topic':_listening_norm(topic),'situation':_listening_norm(situation),'transcript':_listening_norm(transcript),'questions':questions or [],'vocabulary':vocabulary or []}
    raw=json.dumps(payload,ensure_ascii=False,sort_keys=True,separators=(',',':'))
    return hashlib.sha256(raw.encode('utf-8')).hexdigest()


def _listening_semantic_hash(title, topic, situation, transcript):
    words=set(re.findall(r'[a-z0-9]+',_listening_norm(' '.join([title,topic,situation,transcript]))))
    return hashlib.sha1(' '.join(sorted(words)).encode('utf-8')).hexdigest() if words else ''


def _listening_similarity(a,b):
    def tokens(x):
        return set(re.findall(r'[a-z0-9]+',_listening_norm(x)))
    ta=tokens(' '.join([a.get('title',''),a.get('topic',''),a.get('situation',''),a.get('transcript','')]))
    tb=tokens(' '.join([b.get('title',''),b.get('topic',''),b.get('situation',''),b.get('transcript','')]))
    if not ta or not tb:return 0.0
    return len(ta & tb)/max(1,len(ta | tb))


def _migrate_listening_library(c):
    rows=c.execute('SELECT * FROM listening_attempts ORDER BY id ASC').fetchall()
    for row in rows:
        if row['lesson_id']:
            continue
        try: questions=json.loads(row['questions_json'] or '[]')
        except Exception: questions=[]
        try: vocabulary=json.loads(row['vocabulary_json'] or '[]')
        except Exception: vocabulary=[]
        content_hash=_listening_content_hash(row['level'],row['title'],row['topic'],row['situation'],row['transcript'],questions,vocabulary)
        semantic_hash=_listening_semantic_hash(row['title'],row['topic'],row['situation'],row['transcript'])
        existing=c.execute('SELECT id FROM listening_lessons WHERE content_hash=?',(content_hash,)).fetchone()
        if existing:
            lesson_id=int(existing['id'])
        else:
            cur=c.execute('INSERT INTO listening_lessons(level,title,topic,situation,transcript,questions_json,vocabulary_json,content_hash,semantic_hash,audio_path,audio_voice,status,created_at,usage_count,last_used_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',(row['level'],row['title'],row['topic'],row['situation'],row['transcript'],row['questions_json'],row['vocabulary_json'],content_hash,semantic_hash,'',row['voice'] or '','published',row['created_at'],0,None))
            lesson_id=int(cur.lastrowid)
        c.execute('UPDATE listening_attempts SET lesson_id=? WHERE id=?',(lesson_id,int(row['id'])))


def listening_content_hash(level,title,topic,situation,transcript,questions,vocabulary):
    return _listening_content_hash(level,title,topic,situation,transcript,questions,vocabulary)


def find_similar_listening_lesson(level,title,topic,situation,transcript,questions,vocabulary,threshold=0.72,support_lang=None):
    candidate={'title':title,'topic':topic,'situation':situation,'transcript':transcript}
    content_hash=_listening_content_hash(level,title,topic,situation,transcript,questions,vocabulary)
    lang_sql,lang_args=(' AND support_lang=?',(support_lang,)) if support_lang else ('',())
    with LOCK:
        c=db(); exact=c.execute("SELECT * FROM listening_lessons WHERE level=? AND content_hash=? AND status='published'"+lang_sql+" LIMIT 1",(level,content_hash,*lang_args)).fetchone()
        if exact:
            d=dict(exact); d['_similarity']=1.0; c.close(); return d
        rows=c.execute("SELECT * FROM listening_lessons WHERE level=? AND status='published'"+lang_sql+" ORDER BY id DESC LIMIT 500",(level,*lang_args)).fetchall(); c.close()
    best=None; best_score=0.0
    for row in rows:
        score=_listening_similarity(candidate,dict(row))
        if score>best_score:
            best_score=score; best=dict(row)
    if best is not None and best_score>=float(threshold):
        best['_similarity']=best_score; return best
    return None


def update_listening_lesson_audio(lesson_id,audio_path,audio_voice='',audio_duration=None):
    with LOCK:
        c=db(); c.execute('UPDATE listening_lessons SET audio_path=?,audio_voice=?,audio_duration=? WHERE id=?',(audio_path,audio_voice,audio_duration,int(lesson_id))); c.commit(); c.close()


def create_listening_lesson(level,title,topic,situation,transcript,questions,vocabulary,audio_path='',audio_voice='',audio_duration=None,support_lang='',cloud_master_id=None):
    now=time.time(); content_hash=_listening_content_hash(level,title,topic,situation,transcript,questions,vocabulary); semantic_hash=_listening_semantic_hash(title,topic,situation,transcript)
    with LOCK:
        c=db(); existing=c.execute('SELECT * FROM listening_lessons WHERE content_hash=?',(content_hash,)).fetchone()
        if existing:
            if cloud_master_id and not existing['cloud_master_id']:
                c.execute('UPDATE listening_lessons SET cloud_master_id=? WHERE id=?',(cloud_master_id,int(existing['id']))); c.commit()
                existing=c.execute('SELECT * FROM listening_lessons WHERE id=?',(int(existing['id']),)).fetchone()
            c.close(); return dict(existing),False
        cur=c.execute('INSERT INTO listening_lessons(level,title,topic,situation,transcript,questions_json,vocabulary_json,content_hash,semantic_hash,audio_path,audio_voice,audio_duration,status,created_at,usage_count,last_used_at,support_lang,cloud_master_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',(level,title,topic,situation,transcript,json.dumps(questions,ensure_ascii=False),json.dumps(vocabulary,ensure_ascii=False),content_hash,semantic_hash,audio_path,audio_voice,audio_duration,'published',now,0,None,support_lang or '',cloud_master_id))
        lesson_id=int(cur.lastrowid); row=c.execute('SELECT * FROM listening_lessons WHERE id=?',(lesson_id,)).fetchone(); c.commit(); c.close()
    return dict(row),True


def listening_lessons_for_prompt(level,limit=40):
    with LOCK:
        c=db(); rows=c.execute("SELECT title,topic,situation,transcript FROM listening_lessons WHERE level=? AND status='published' ORDER BY id DESC LIMIT ?",(level,int(limit))).fetchall(); c.close()
    return [dict(r) for r in rows]


def claim_unseen_listening_lesson(chat_id,level,support_lang=None):
    lang_sql,lang_args=(' AND l.support_lang=?',(support_lang,)) if support_lang else ('',())
    with LOCK:
        c=db(); row=c.execute("SELECT l.* FROM listening_lessons l WHERE l.level=? AND l.status='published'"+lang_sql+" AND NOT EXISTS (SELECT 1 FROM listening_attempts a WHERE a.chat_id=? AND a.lesson_id=l.id) ORDER BY RANDOM() LIMIT 1",(level,*lang_args,chat_id)).fetchone()
        if not row:
            c.close(); return None
        c.execute('UPDATE listening_lessons SET usage_count=usage_count+1,last_used_at=? WHERE id=?',(time.time(),int(row['id']))); c.commit(); c.close()
    return dict(row)




def assign_listening_support(support_lang):
    if not support_lang:
        return 0
    with LOCK:
        c=db(); n=c.execute("UPDATE listening_lessons SET support_lang=? WHERE support_lang IS NULL OR support_lang=''",(support_lang,)).rowcount; c.commit(); c.close()
    return n


def link_listening_cloud(lesson_id,cloud_master_id):
    with LOCK:
        c=db(); c.execute("UPDATE listening_lessons SET cloud_master_id=? WHERE id=? AND (cloud_master_id IS NULL OR cloud_master_id='')",(str(cloud_master_id),int(lesson_id))); c.commit(); c.close()


def listening_cloud_ids(support_lang,limit=5000):
    with LOCK:
        c=db(); rows=c.execute("SELECT cloud_master_id, MAX(id) AS mx FROM listening_lessons WHERE support_lang=? AND cloud_master_id IS NOT NULL AND cloud_master_id<>'' GROUP BY cloud_master_id ORDER BY mx DESC LIMIT ?",(support_lang,int(limit))).fetchall(); c.close()
    return [r['cloud_master_id'] for r in rows]


def listening_lessons_without_cloud(limit=200):
    with LOCK:
        c=db(); rows=c.execute("SELECT * FROM listening_lessons WHERE status='published' AND (cloud_master_id IS NULL OR cloud_master_id='') ORDER BY id DESC LIMIT ?",(int(limit),)).fetchall(); c.close()
    out=[]
    for r in rows:
        d=dict(r)
        try:
            d['questions']=json.loads(d.get('questions_json') or '[]')
        except Exception:
            d['questions']=[]
        try:
            d['vocabulary']=json.loads(d.get('vocabulary_json') or '[]')
        except Exception:
            d['vocabulary']=[]
        out.append(d)
    return out


def create_listening_attempt(chat_id,lesson_id,level,title,topic,situation,transcript,questions,vocabulary,voice=''):
    now=time.time()
    with LOCK:
        c=db(); cur=c.execute('INSERT INTO listening_attempts(chat_id,lesson_id,level,title,topic,situation,transcript,questions_json,vocabulary_json,voice,current_index,answers_json,correct_count,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',(chat_id,lesson_id,level,title,topic,situation,transcript,json.dumps(questions,ensure_ascii=False),json.dumps(vocabulary,ensure_ascii=False),voice,0,'[]',0,'ready',now)); attempt_id=cur.lastrowid; c.commit(); c.close()
    return int(attempt_id)


def get_listening_lesson(lesson_id):
    with LOCK:
        c=db(); row=c.execute('SELECT * FROM listening_lessons WHERE id=?',(int(lesson_id),)).fetchone(); c.close()
    return dict(row) if row else None


def _decode_listening(row):
    if not row:return None
    d=dict(row)
    for target,source in [('questions','questions_json'),('vocabulary','vocabulary_json'),('answers','answers_json')]:
        try:d[target]=json.loads(d.get(source) or '[]')
        except Exception:d[target]=[]
    return d


def get_listening_attempt(attempt_id):
    with LOCK:
        c=db(); row=c.execute('SELECT * FROM listening_attempts WHERE id=?',(int(attempt_id),)).fetchone(); c.close()
    return _decode_listening(row)


def start_listening_attempt(attempt_id):
    with LOCK:
        c=db(); c.execute("UPDATE listening_attempts SET status='active', started_at=COALESCE(started_at,?), current_index=0 WHERE id=? AND status IN ('ready','active')",(time.time(),int(attempt_id))); c.commit(); c.close()


def record_listening_answer(attempt_id,answer,correct):
    with LOCK:
        c=db(); row=c.execute('SELECT * FROM listening_attempts WHERE id=?',(int(attempt_id),)).fetchone()
        if not row:c.close(); raise ValueError('Listening attempt not found')
        d=_decode_listening(row); idx=int(d.get('current_index') or 0); answers=list(d.get('answers') or []); answers.append({'index':idx,'answer':str(answer).upper(),'correct':bool(correct),'created_at':time.time()}); next_index=idx+1; correct_count=int(d.get('correct_count') or 0)+(1 if correct else 0); completed=next_index>=len(d['questions']); status='completed' if completed else 'active'; score=(correct_count/len(d['questions'])*100) if d['questions'] else 0
        c.execute('UPDATE listening_attempts SET current_index=?,answers_json=?,correct_count=?,status=?,score=?,completed_at=? WHERE id=?',(next_index,json.dumps(answers,ensure_ascii=False),correct_count,status,score,time.time() if completed else None,int(attempt_id))); c.commit(); c.close()
    return {'completed':completed,'score':score,'correct_count':correct_count,'current_index':next_index}




def listening_stats(chat_id):
    with LOCK:
        c=db(); row=c.execute("SELECT COUNT(*) attempts,SUM(CASE WHEN status='completed' THEN 1 ELSE 0 END) completed,AVG(CASE WHEN status='completed' THEN score END) avg,MAX(CASE WHEN status='completed' THEN score END) best FROM listening_attempts WHERE chat_id=?",(chat_id,)).fetchone(); c.close()
    return {'attempts':int(row['attempts'] or 0),'completed':int(row['completed'] or 0),'avg':float(row['avg'] or 0),'best':float(row['best'] or 0)}


def update_listening_score(chat_id, score_percent):
    value=max(0.0,min(10.0,float(score_percent)/10.0))
    with LOCK:
        c=db(); row=c.execute('SELECT listening FROM students WHERE chat_id=?',(chat_id,)).fetchone(); old=float(row['listening'] or 0) if row else 0.0
        new=value if old<=0 else round(old*0.7+value*0.3,2)
        c.execute('UPDATE students SET listening=?, updated_at=? WHERE chat_id=?',(new,time.time(),chat_id)); c.commit(); c.close()
