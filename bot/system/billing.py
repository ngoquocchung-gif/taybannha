import json
import time
import uuid
from datetime import datetime, timezone
from system import config, learner
from system.i18n import tr

PLANS = {
    '1m': {'name':'VIP 1 tháng','days':30,'price_env':'VIP_PRICE_1M','quota_env':'VIP_QUOTA_1M'},
    '3m': {'name':'VIP 3 tháng','days':90,'price_env':'VIP_PRICE_3M','quota_env':'VIP_QUOTA_3M'},
    '6m': {'name':'VIP 6 tháng','days':180,'price_env':'VIP_PRICE_6M','quota_env':'VIP_QUOTA_6M'},
    '1y': {'name':'VIP 1 năm','days':365,'price_env':'VIP_PRICE_1Y','quota_env':'VIP_QUOTA_1Y'},
}
DEFAULT_PRICES={'VIP_PRICE_1M':99000,'VIP_PRICE_3M':249000,'VIP_PRICE_6M':399000,'VIP_PRICE_1Y':699000}
DEFAULT_QUOTAS={'VIP_QUOTA_1M':500,'VIP_QUOTA_3M':700,'VIP_QUOTA_6M':1000,'VIP_QUOTA_1Y':1500}

def _env_int(name, default):
    try:return max(0,int(getattr(config.os,'getenv')(name,str(default))))
    except Exception:return default

def plan_info(code):
    p=PLANS[code]
    return {**p,'price':_env_int(p['price_env'],DEFAULT_PRICES[p['price_env']]),'quota':_env_int(p['quota_env'],DEFAULT_QUOTAS[p['quota_env']])}

FREE_FEATURES = {
    'lesson', 'vocab', 'grammar', 'quiz', 'listening', 'writing', 'speaking_basic',
}
VIP_FEATURES = {
    'chat', 'roleplay', 'speaking_advanced', 'pronunciation', 'ai_tutor', 'personalized',
}

def is_vip(chat_id):
    s=get_subscription(chat_id)
    return bool(s and s.get('status') == 'active' and float(s.get('expires_at') or 0) > _now())

def feature_allowed(chat_id, feature):
    if feature in FREE_FEATURES:
        return True
    if feature in VIP_FEATURES:
        return is_vip(chat_id)
    return True

def feature_label(feature):
    return {
        'chat':tr('bot.billing.feature_label.hoi_thoai_ai_tu_do'),
        'roleplay':tr('bot.menu.chat_menu.hoi_thoai_tinh_huong'),
        'speaking_advanced':tr('bot.billing.feature_label.speaking_coach_nang_cao'),
        'pronunciation':tr('bot.billing.feature_label.phan_tich_phat_am'),
        'ai_tutor':'🤖 AI Tutor',
        'personalized':tr('bot.billing.feature_label.hoc_ca_nhan_hoa'),
    }.get(feature, tr('bot.billing.feature_label.tinh_nang_nay'))

def _now(): return time.time()

def _month_key(ts=None):
    return datetime.fromtimestamp(ts or _now(), timezone.utc).strftime('%Y-%m')


_BILLING_DB_READY = False


def init_db():
    global _BILLING_DB_READY
    if _BILLING_DB_READY:
        return
    learner.init_db()
    c=learner.db()
    c.executescript('''
    CREATE TABLE IF NOT EXISTS vip_plans(id TEXT PRIMARY KEY,name TEXT NOT NULL,days INTEGER NOT NULL,price INTEGER NOT NULL,monthly_quota INTEGER NOT NULL,enabled INTEGER DEFAULT 1,updated_at REAL NOT NULL);
    CREATE TABLE IF NOT EXISTS vip_orders(id INTEGER PRIMARY KEY AUTOINCREMENT,order_code TEXT UNIQUE NOT NULL,chat_id INTEGER NOT NULL,bot_id INTEGER DEFAULT 0,plan_id TEXT NOT NULL,amount INTEGER NOT NULL,status TEXT DEFAULT 'pending',created_at REAL NOT NULL,paid_at REAL,expires_at REAL,metadata_json TEXT DEFAULT '{}');
    CREATE INDEX IF NOT EXISTS idx_vip_orders_chat ON vip_orders(chat_id,created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_vip_orders_status ON vip_orders(status,created_at);
    CREATE TABLE IF NOT EXISTS vip_subscriptions(chat_id INTEGER PRIMARY KEY,plan_id TEXT NOT NULL,status TEXT DEFAULT 'active',started_at REAL NOT NULL,expires_at REAL NOT NULL,updated_at REAL NOT NULL,source_order_id INTEGER,FOREIGN KEY(source_order_id) REFERENCES vip_orders(id));
    CREATE TABLE IF NOT EXISTS payment_transactions(id INTEGER PRIMARY KEY AUTOINCREMENT,provider TEXT NOT NULL,provider_transaction_id TEXT NOT NULL,order_code TEXT,chat_id INTEGER,amount INTEGER,description TEXT,bank_code TEXT,transaction_time TEXT,raw_payload TEXT NOT NULL,created_at REAL NOT NULL,UNIQUE(provider,provider_transaction_id));
    CREATE INDEX IF NOT EXISTS idx_payment_order ON payment_transactions(order_code);
    CREATE TABLE IF NOT EXISTS ai_usage(chat_id INTEGER NOT NULL,period TEXT NOT NULL,used INTEGER DEFAULT 0,updated_at REAL NOT NULL,PRIMARY KEY(chat_id,period));
    ''')
    order_columns={r['name'] for r in c.execute('PRAGMA table_info(vip_orders)').fetchall()}
    if 'notification_attempt_at' not in order_columns:
        c.execute('ALTER TABLE vip_orders ADD COLUMN notification_attempt_at REAL')
    if 'notification_sent_at' not in order_columns:
        c.execute('ALTER TABLE vip_orders ADD COLUMN notification_sent_at REAL')
    if 'notification_attempts' not in order_columns:
        c.execute('ALTER TABLE vip_orders ADD COLUMN notification_attempts INTEGER DEFAULT 0')
    now=_now()
    c.execute("UPDATE vip_orders SET notification_sent_at=paid_at WHERE status='paid' AND paid_at IS NOT NULL AND paid_at<? AND notification_sent_at IS NULL",(now-86400,))
    for code in PLANS:
        p=plan_info(code)
        c.execute('INSERT OR REPLACE INTO vip_plans(id,name,days,price,monthly_quota,enabled,updated_at) VALUES(?,?,?,?,?,1,?)',(code,p['name'],p['days'],p['price'],p['quota'],now))
    c.commit(); c.close()
    _BILLING_DB_READY = True

def get_subscription(chat_id):
    init_db(); c=learner.db(); row=c.execute('SELECT s.*,p.name,p.monthly_quota,p.price FROM vip_subscriptions s JOIN vip_plans p ON p.id=s.plan_id WHERE s.chat_id=?',(chat_id,)).fetchone(); c.close()
    if not row:return None
    d=dict(row)
    if d['expires_at']<=_now() and d['status']=='active':
        c=learner.db(); c.execute("UPDATE vip_subscriptions SET status='expired',updated_at=? WHERE chat_id=?",(_now(),chat_id)); c.commit(); c.close(); d['status']='expired'
    return d

def quota_status(chat_id):
    sub=get_subscription(chat_id); period=_month_key(); c=learner.db(); row=c.execute('SELECT used FROM ai_usage WHERE chat_id=? AND period=?',(chat_id,period)).fetchone(); c.close(); used=int(row['used']) if row else 0
    if sub and sub['status']=='active' and sub['expires_at']>_now(): limit=int(sub['monthly_quota'])
    else: limit=_env_int('FREE_AI_QUOTA',20)
    return {'used':used,'limit':limit,'remaining':max(0,limit-used),'period':period,'vip':bool(sub and sub['status']=='active' and sub['expires_at']>_now()),'subscription':sub}

def consume_ai(chat_id, units=1):
    if not chat_id:return True
    init_db(); st=quota_status(chat_id)
    if st['remaining']<units: raise RuntimeError('AI_QUOTA_EXCEEDED')
    c=learner.db(); now=_now(); c.execute('INSERT INTO ai_usage(chat_id,period,used,updated_at) VALUES(?,?,?,?) ON CONFLICT(chat_id,period) DO UPDATE SET used=used+excluded.used,updated_at=excluded.updated_at',(chat_id,st['period'],units,now)); c.commit(); c.close(); return True























def grant_vip(chat_id, plan_id='1m', days=None, granted_by=None, bot_id=0):
    init_db()
    chat_id=int(chat_id)
    plan_id=str(plan_id or '1m').lower().strip()
    if plan_id not in PLANS:
        raise ValueError('INVALID_VIP_PLAN')
    p=plan_info(plan_id)
    grant_days=int(days if days is not None else p['days'])
    if grant_days <= 0:
        raise ValueError('INVALID_VIP_DAYS')
    now=_now()
    c=learner.db()
    try:
        c.execute('BEGIN IMMEDIATE')
        old=c.execute('SELECT * FROM vip_subscriptions WHERE chat_id=?',(chat_id,)).fetchone()
        renewed=bool(old and old['status']=='active' and float(old['expires_at'])>now)
        base=max(now,float(old['expires_at'])) if renewed else now
        expires=base + grant_days*86400
        code='MANUAL'+str(int(now*1000))[-10:]+str(uuid.uuid4().int % 1000).zfill(3)
        metadata={'source':'manual_admin','granted_by':int(granted_by) if granted_by is not None else None,'days':grant_days,
                  'renewed':renewed,'previous_expires_at':float(old['expires_at']) if renewed else None}
        cur=c.execute('INSERT INTO vip_orders(order_code,chat_id,bot_id,plan_id,amount,status,created_at,paid_at,expires_at,metadata_json) VALUES(?,?,?,?,?,?,?,?,?,?)',(code,chat_id,int(bot_id or 0),plan_id,0,'paid',now,now,expires,json.dumps(metadata,ensure_ascii=False,separators=(',',':'))))
        order_id=cur.lastrowid
        c.execute("INSERT INTO vip_subscriptions(chat_id,plan_id,status,started_at,expires_at,updated_at,source_order_id) VALUES(?,?,?,?,?,?,?) ON CONFLICT(chat_id) DO UPDATE SET plan_id=excluded.plan_id,status='active',expires_at=excluded.expires_at,updated_at=excluded.updated_at,source_order_id=excluded.source_order_id",(chat_id,plan_id,'active',base,expires,now,order_id))
        c.commit()
        return {'chat_id':chat_id,'plan_id':plan_id,'plan_name':p['name'],'days':grant_days,'expires_at':expires,'order_code':code,'quota':p['quota'],'extended_from':base,
                'renewed':renewed,'previous_expires_at':float(old['expires_at']) if renewed else None}
    except Exception:
        c.rollback()
        raise
    finally:
        c.close()




def reserve_ai(chat_id, units=1):
    if not chat_id:return None
    init_db(); period=_month_key(); c=learner.db(); now=_now();
    sub=get_subscription(chat_id)
    limit=int(sub['monthly_quota']) if sub and sub['status']=='active' and sub['expires_at']>now else _env_int('FREE_AI_QUOTA',20)
    c.execute('INSERT INTO ai_usage(chat_id,period,used,updated_at) VALUES(?,?,0,?) ON CONFLICT(chat_id,period) DO NOTHING',(chat_id,period,now))
    cur=c.execute('UPDATE ai_usage SET used=used+?,updated_at=? WHERE chat_id=? AND period=? AND used+?<=?',(units,now,chat_id,period,units,limit))
    ok=cur.rowcount==1; c.commit(); c.close()
    if not ok: raise RuntimeError('AI_QUOTA_EXCEEDED')
    return (chat_id,period,units)

def refund_ai(reservation):
    if not reservation:return
    chat_id,period,units=reservation; init_db(); c=learner.db(); c.execute('UPDATE ai_usage SET used=MAX(0,used-?),updated_at=? WHERE chat_id=? AND period=?',(units,_now(),chat_id,period)); c.commit(); c.close()
