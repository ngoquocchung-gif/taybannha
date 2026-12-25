import importlib.util
import json
import os
import re
import sys
import tempfile
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
passed = failed = 0

FREE = {'freeLimit': 0, 'freeInterp': 0, 'freeTeacherMin': 4, 'freeSessionMin': 4, 'freeInterpMin': 4}
ADS = {'ADS_INTERSTITIAL_GAP_SEC': '480', 'ADS_INTERSTITIAL_FIRST_SEC': '300', 'ADS_MAX_PER_DAY': '10', 'ADS_APP_OPEN_AWAY_SEC': '600',
       'ADS_APP_OPEN_MAX_PER_DAY': '1', 'ADS_APP_OPEN_GAP_SEC': '600', 'ADS_BANNER_DELAY_SEC': '20'}
ADS_JSON = {'interstitialMinGapSec': 480, 'firstInterstitialAfterSec': 300, 'maxInterstitialsPerDay': 10, 'appOpenAwaySec': 600,
            'appOpenMaxPerDay': 1, 'appOpenMinGapSec': 600, 'bannerDelaySec': 20}


def check(ok, msg, extra=''):
    global passed, failed
    passed += bool(ok)
    failed += not ok
    print(('  ✓ ' if ok else '  ✗ ') + msg + (f'  → {extra}' if not ok and extra != '' else ''))


wf = (APP / '.github/workflows/android.yml').read_text(encoding='utf-8')
print('Bản nội bộ: không có dịch vụ bán hàng')
check(not re.search(r'ADMOB|REVENUECAT|PRO_QUOTA|KEYSTORE|secrets\.', wf), 'workflow không dùng khóa quảng cáo, thanh toán, ký ứng dụng hay secrets')
check(re.findall(r'COMMUNITY_LIBRARY\w*:\s*(\S+)', wf) == ['https://vozneli-community-library-dev.kythuatso1.workers.dev'], 'workflow chỉ nối với máy chủ thư viện riêng của Vozneli')
product = json.loads((APP / 'bot/product.json').read_text(encoding='utf-8'))
check(product['stage'] == 'internal' and product['free'] == FREE, 'Free: không giới hạn số cuộc gọi, tối đa 4 phút mỗi cuộc, một nguồn cấu hình', product.get('free'))

spec = importlib.util.spec_from_file_location('build', APP / 'tools/build.py')
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)
print('tools/build.py → www/app.config.json + www/ads.config.json')
with tempfile.TemporaryDirectory() as tmp:
    build.WWW = Path(tmp)
    build.render_privacy = lambda *a, **k: ''
    saved = dict(os.environ)
    real = {k: f'ca-app-pub-1/{i}' for i, k in enumerate(build.AD_UNITS.values())}
    for stage, extra in (('internal', {**ADS, **real, 'REVENUECAT_ANDROID_KEY': 'goog_x'}), ('public', {**real, 'REVENUECAT_ANDROID_KEY': 'goog_x'}), ('public', {})):
        os.environ.clear(); os.environ.update({k: v for k, v in saved.items() if not k.startswith(('PRO_', 'ADS_', 'ADMOB_', 'REVENUECAT'))}); os.environ.update(extra)
        build.PRODUCT = {**product, 'stage': stage}
        build.write_app_config('t')
        build.write_ads_config()
        build.write_product()
        pro = json.loads((Path(tmp) / 'app.config.json').read_text())['pro']
        ads = json.loads((Path(tmp) / 'ads.config.json').read_text())
        sold = stage == 'public' and bool(extra)
        check(json.loads((Path(tmp) / 'product.js').read_text().split('=', 1)[1].rstrip(';\n'))['free'] == FREE, f'{stage}: app nhận đúng cấu hình Free')
        check(all(ads.get(k) == v for k, v in ADS_JSON.items()), f'{stage}: tần suất quảng cáo đã chốt', {k: ads.get(k) for k in ADS_JSON})
        check(ads['enabled'] is sold and bool(ads['rewarded']) is sold and ads['simulateReward'] is (stage == 'internal'), f'{stage}: ' + ('quảng cáo thật' if sold else 'không có mã quảng cáo thật'), ads)
        check(bool(pro['rcKey']) is sold and set(pro) == {'rcKey', 'entitlement'}, f'{stage}: khóa thanh toán chỉ có ở bản bán', pro)
        try:
            build.check_live_gate()
            gate = True
        except SystemExit:
            gate = False
        check(gate is (stage == 'internal' or sold), f'{stage}: ' + ('được đóng gói' if gate else 'không đóng gói khi thiếu video thưởng'))
    os.environ.clear(); os.environ.update(saved)
print('Mặc định trong mã nguồn')
prem = (APP / 'src/premium.js').read_text(encoding='utf-8')
adsjs = (APP / 'src/ads.js').read_text(encoding='utf-8')
d = adsjs[adsjs.index('const DEFAULTS'):adsjs.index('const LS')]
check(all(re.search(rf'\b{k}: {v}\b', d) for k, v in ADS_JSON.items()), 'ads.js DEFAULTS khớp cấu hình đã chốt', d[:300])

print('Gói bán & entitlement')
plans = re.search(r'const PLANS = Lx\.map\(\[(.*?)\]\);', prem, re.S).group(1)
ids = re.findall(r"id: '(\w+)'", plans)
check(ids == ['m12', 'm3'], 'Paywall: m12 → m3', ids)
check('$rc_monthly' not in plans and '$rc_six_month' not in plans, 'Không bán 1 tháng / 6 tháng cho khách mới')
check(all(k in prem for k in ("monthly: '@@premium.product_names.1_thang'", "six_month: '@@premium.product_names.6_thang'")), 'Vẫn nhận diện tên gói cũ 1 tháng / 6 tháng của khách đã mua')

print('Trình độ A1–C2 mở cho bản miễn phí')
lvl_files = ['bot/webapp/live_teacher.js', 'bot/webapp/live_call.js', 'bot/webapp/profesor.js']
lt = (APP / 'bot/webapp/live_teacher.js').read_text(encoding='utf-8')
check(re.search(r"\['A1', \d+\], \['A2', \d+\], \['B1', \d+\], \['B2', \d+\], \['C1', \d+\], \['C2', \d+\]", lt), 'live_teacher.js có đủ 6 trình độ A1–C2')
lock = [f'{f}:{m}' for f in lvl_files + ['src/app.js', 'src/premium.js', 'src/inpage.js'] for m in re.findall(r"(?:isLocked|requirePro)\(\s*'(\w+)'", (APP / f).read_text(encoding='utf-8')) if m != 'career']
check(not lock, 'chỉ khóa phần tiếng Tây Ban Nha cho công việc', lock)
java = (APP / 'android/app/src/main/java/vn/vozneli/spanish/AdsSwitchPlugin.java').read_text(encoding='utf-8')
check('R.bool.ads_enabled' in java and '>false<' in (APP / 'android/app/src/main/res/values/ads.xml').read_text(encoding='utf-8'), 'công tắc quảng cáo đọc cấu hình riêng của app, đang tắt')

print(f'\n{passed} passed, {failed} failed')
sys.exit(1 if failed else 0)
