#!/usr/bin/env python3
import re
import sys
import types
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(APP / 'bot'), str(APP / 'bot' / 'system'), str(APP / 'pyshims')]
sys.modules.setdefault('appbridge', types.ModuleType('appbridge'))

results = []


def check(ok, msg):
    results.append(bool(ok))
    print(('  ✓ ' if ok else '  ✗ ') + msg)


from system import i18n, live_teacher as lt
i18n.set_locale('vi')

print('persona()')
p = lt.persona(None)
check(p['key'] == 'lily' and p['voice'] == 'Aoede' and p['gender'] == 'female' and p['self_vi'] == 'cô', f'mặc định Cô Lily + Aoede ({p})')
p = lt.persona({'teacher': 'leo', 'voice': 'puck'})
check(p['key'] == 'leo' and p['voice'] == 'Puck' and p['name'] == 'Leo' and p['self_vi'] == 'thầy', f'Leo + Puck (không phân biệt hoa/thường) ({p})')
check(lt.persona({'teacher': 'leo', 'voice': 'Aoede'})['voice'] == 'Charon', 'Leo + giọng nữ → giọng nam mặc định Charon')
check(lt.persona({'teacher': 'lily', 'voice': 'Fenrir'})['voice'] == 'Aoede', 'Lily + giọng nam → Aoede')
check(lt.persona({'teacher': 'lily', 'voice': 'x"; DROP'})['voice'] == 'Aoede', 'giọng lạ → giọng mặc định (không ghép chuỗi lạ vào setup)')
check(lt.persona({'teacher': 'bob'})['key'] == 'lily', 'giáo viên lạ → Cô Lily')
check(len(lt.FEMALE_VOICES) == 14 and len(lt.MALE_VOICES) == 16 and not set(lt.FEMALE_VOICES) & set(lt.MALE_VOICES),
      f'{len(lt.FEMALE_VOICES)} giọng nữ + {len(lt.MALE_VOICES)} giọng nam, không trùng')

js = (APP / 'src' / 'inpage.js').read_text(encoding='utf-8')
blk = js[js.index('const TEACHER_VOICES'):js.index('function teacherState')]
lily_js = re.findall(r"\['([A-Za-z]+)'", blk[:blk.index('leo:')])
leo_js = re.findall(r"\['([A-Za-z]+)'", blk[blk.index('leo:'):])
check(sorted(lily_js) == sorted(lt.FEMALE_VOICES) and sorted(leo_js) == sorted(lt.MALE_VOICES), 'giọng trong src/inpage.js khớp live_teacher.py')
check(lily_js[0] == 'Aoede' and leo_js[0] == 'Charon', 'giọng mặc định đứng đầu danh sách (Aoede / Charon)')

print('build_live_setup() + build_system_instruction() (CSDL giả)')
lt.discover_live_models = lambda keys, extra_candidates=None: ['gemini-test-live']
lt.tm.start_session = lambda *a, **k: 7
SNAP = {'first_name': 'Chung', 'profile': {'level': 'A1'}, 'skills': {}, 'due_counts': {}}
lt.tm.learner_snapshot = lambda *a, **k: dict(SNAP)
lt.teacher.learning_priorities = lambda *a, **k: []
lt.teacher.evaluate = lambda *a, **k: {}
for fn in ('_render_memory', '_render_last_session'):
    setattr(lt, fn, lambda snap, lines: None)
try:
    s_leo = lt.build_live_setup(1, 'teacher_live', client_context={'teacher': 'leo', 'voice': 'Puck'})
    v = s_leo['setup']['generationConfig'].get('speechConfig', {}).get('voiceConfig', {}).get('prebuiltVoiceConfig', {}).get('voiceName')
    check(v == 'Puck' and s_leo.get('teacher') == 'leo' and s_leo.get('voice') == 'Puck', f'Leo + Puck → speechConfig voiceName={v}')
    si = s_leo['setup']['systemInstruction']['parts'][0]['text']
    check('appear as Leo, a friendly male Spanish teacher' in si and '"thầy"' in si, 'lời dặn AI: Leo, giáo viên nam, tự xưng "thầy"')
    s_lily = lt.build_live_setup(1, 'voice_live', client_context={})
    v2 = s_lily['setup']['generationConfig']['speechConfig']['voiceConfig']['prebuiltVoiceConfig']['voiceName']
    si2 = s_lily['setup']['systemInstruction']['parts'][0]['text']
    check(v2 == 'Aoede' and 'appear as Lily, a friendly female Spanish teacher' in si2 and '"cô"' in si2, f'không chọn → Cô Lily, Aoede ({v2})')
except Exception as exc:
    check(False, f'build_live_setup lỗi: {exc!r}')

print('live_webapp._with_teacher()')
try:
    from system import live_webapp as lw

    class Req:
        def __init__(self, h): self.headers = h
    cc = lw._with_teacher(Req({'x-app-teacher': 'leo:Fenrir'}), {'live_level': 'A2'})
    check(cc == {'live_level': 'A2', 'teacher': 'leo', 'voice': 'Fenrir'}, f'header chữ thường → thêm teacher/voice ({cc})')
    cc = lw._with_teacher(Req({'X-App-Teacher': 'leo:Fenrir'}), {'teacher': 'lily', 'voice': 'Kore'})
    check(cc == {'teacher': 'lily', 'voice': 'Kore'}, 'client_context có sẵn teacher/voice → giữ nguyên (live_teacher.js gửi trực tiếp)')
    check(lw._with_teacher(Req({}), None) is None, 'không header, không context → None như cũ')
except Exception as exc:
    check(False, f'live_webapp không nạp được: {exc!r}')

print('giao diện chọn giáo viên (đợt 19) – kiểm tĩnh nguồn; hành vi thật do tools/e2e_teacher_voice.py kiểm trên trình duyệt')
vip = (APP / 'bot' / 'webapp' / 'vip.html').read_text(encoding='utf-8')
tr = (APP / 'bot' / 'webapp' / 'teacher_room.js').read_text(encoding='utf-8')
m1 = re.search(r'id="trOpenTopics">.*?<b>(.*?)</b>', vip)
m2 = re.search(r'id="trOpenGrammar">.*?<b>(.*?)</b>', vip)
check(m1 and m1.group(1) == 'Trò chuyện với cô Lily theo chủ đề', f'vip.html: nút chủ đề = "{m1 and m1.group(1)}"')
check(m2 and m2.group(1) == 'Học ngữ pháp với cô Lily', f'vip.html: nút ngữ pháp = "{m2 and m2.group(1)}"')
check("Lx('rm.topics_btn', { t: TEACHER_LOWER })" in tr and "Lx('rm.grammar_btn', { t: TEACHER_LOWER })" in tr and 'renderTeacherLabels();' in tr,
      'teacher_room.js: tên hai nút lấy từ giáo viên đang chọn (cô Lily / thầy Leo), gọi mỗi lần vẽ trang chính')
live = (APP / 'bot' / 'webapp' / 'live_teacher.js').read_text(encoding='utf-8')
check(all(('function %s(' % f) in tr for f in ('ensureVoiceSheet', 'renderVoiceSheet', 'openVoiceSheet', 'closeVoiceSheet')), 'teacher_room.js: đủ các hàm của bảng giáo viên & giọng đọc (không bị cắt mất khi sửa)')
css_all = (APP / 'bot' / 'webapp' / 'teacher_room.css').read_text(encoding='utf-8')
check(not re.search(r'data-play|tr-v-play|previewVoice|liveGreeting|greetParts|LEARNER_GREET|previewAudio', tr) and not re.search(r'tr-v-play', css_all),
      'teacher_room.js/.css: không còn nút ▶ nghe thử (data-play, tr-v-play, previewVoice, lời chào 2 thứ tiếng… đã xóa)')
check(not re.search(r'speakPreview|PREVIEW_SYSTEM|previewSpokeText|pcm16ToWavBlob|previewOnce', live),
      'live_teacher.js: đã xóa speakPreview và toàn bộ phần nghe thử giọng bằng Gemini Live')
code_only = re.sub(r'/\*.*?\*/', '', tr, flags=re.S)
code_only = re.sub(r'(^|[^:])//[^\n]*', r'\1', code_only)
check(not re.search(r'window\.tts\b|\btts\s*\(|mergeAudioBlobs|generateContent|ttsGreeting|speechConfig\s*:|languageCode', code_only),
      'chọn giáo viên/giọng KHÔNG gọi TTS (không có tts()/mergeAudioBlobs/generateContent trong teacher_room.js)')
check('syncWakeLock' in live and "wakeLock.request('screen')" in live.replace("nav.wakeLock.request('screen')", "wakeLock.request('screen')"),
      'buổi Live đang chạy giữ màn hình sáng (Screen Wake Lock) – cần cho buổi PRO không giới hạn thời gian')
prem = (APP / 'src' / 'premium.js').read_text(encoding='utf-8')
check('freeTeacherMin: 4' in prem and 'freeSessionMin: 4' in prem and 'freeInterpMin: 4' in prem and "feature === 'teacher' ? CFG.freeTeacherMin : feature === 'interp' ? CFG.freeInterpMin : CFG.freeSessionMin" in prem and 'if (!mins || isPro()) return;' in prem,
      'premium.js: buổi miễn phí với giáo viên, Hội thoại Live và Phiên dịch Live đều mặc định 4 phút; PRO không hẹn giờ')
check('freeInterp: 0' in prem and 'freeLimit: 0' in prem and 'lockExam: true' in prem and "const unlimited = (feature) => limitOf(feature) === 0;" in prem,
      'premium.js: giáo viên, Hội thoại Live và Phiên dịch Live không giới hạn số buổi (0 = không giới hạn), Luyện thi khóa cho PRO')
build = (APP / 'tools' / 'build.py').read_text(encoding='utf-8')
check("'freeSessionMin': _int('PRO_FREE_SESSION_MIN', 4)" in build and "'cycleDays': _int('PRO_CYCLE_DAYS', 30) or 30" in build and "'freeInterp': _int('PRO_FREE_INTERP', 0)" in build and "'freeTeacherMin': _int('PRO_FREE_TEACHER_MIN', 4)" in build,
      'build.py: mặc định 4 phút/cuộc gọi miễn phí, không giới hạn số cuộc gọi')
css = (APP / 'bot' / 'webapp' / 'teacher_room.css').read_text(encoding='utf-8')
check(re.search(r'\[data-ava\]\{[^}]*overflow:hidden[^}]*border-radius:50%', css) and re.search(r'\[data-ava\] img\{[^}]*width:100%[^}]*height:100%[^}]*object-fit:cover', css),
      'teacher_room.css: luật chung [data-ava] (cắt tròn) + [data-ava] img (100 %, cover) – ảnh không bao giờ giãn theo cỡ gốc')
vip_html = (APP / 'bot' / 'webapp' / 'vip.html').read_text(encoding='utf-8')
bad = [m for m in re.findall(r'<span class="([^"]*)" data-ava>', tr + vip_html) if 'tr-ava' not in m]
check(not bad, 'mọi <span … data-ava> trong teacher_room.js/vip.html đều là .tr-ava (có kích thước CSS rõ ràng): ' + str(bad))
check(all(x in css for x in ('.tr-say .tr-say-ava{flex:none;width:40px;height:40px', '.tr-typing .tr-mini-ava{flex:none;width:40px;height:40px', '.tr-intro-ava{flex:none;width:56px;height:56px')),
      'teacher_room.css: bong bóng lời giáo viên 40 px, hàng "đang soạn" 40 px, màn giới thiệu 56 px')
try:
    from PIL import Image
    av = Image.open(APP / 'bot' / 'webapp' / 'leo_avatar.webp')
    check(av.size == (440, 440), f'leo_avatar.webp {av.size}')
except ImportError:
    check(True, '(bỏ qua kiểm ảnh: chưa cài Pillow)')

print(f'\n{sum(results)}/{len(results)} kiểm tra đạt')
sys.exit(0 if all(results) else 1)
