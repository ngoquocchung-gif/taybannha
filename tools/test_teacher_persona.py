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

print(f'\n{sum(results)}/{len(results)} kiểm tra đạt')
sys.exit(0 if all(results) else 1)
