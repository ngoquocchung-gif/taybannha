#!/usr/bin/env python3
import importlib.util
import io
import os
import struct
import sys
import types
import wave
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(APP / 'bot'), str(APP / 'pyshims')]
sys.modules.setdefault('appbridge', types.ModuleType('appbridge'))
import app_runtime as rt

spec = importlib.util.spec_from_file_location('app_build_tool', APP / 'tools' / 'build.py')
build = importlib.util.module_from_spec(spec)
_argv = sys.argv[:]
sys.argv = [str(APP / 'tools' / 'build.py')]
spec.loader.exec_module(build)
sys.argv = _argv

results = []


def check(ok, msg):
    results.append(bool(ok))
    print(('  ✓ ' if ok else '  ✗ ') + msg)


L = ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts', 'gemini-3.1-flash-tts-preview', 'gemini-2.5-flash-preview-tts']
before = rt.tune_tts_models(L, today='2026-12-17')
after = rt.tune_tts_models(L, today='2026-12-18')
check(before[:2] == L[:2] and set(before[2:]) == set(L[2:]), f'TTS trước 18/12/2026: 3.8 trước, model cũ dự phòng → {before}')
check(after == L[:2], f'TTS từ 18/12/2026: không còn model cũ → {after}')
check(rt.tune_tts_models([], today='2026-12-01') == [], 'TTS danh sách rỗng → rỗng')

env_text = 'GEMINI_KEY=AIzaSECRET\nCLOUDFLARE_API_TOKEN="abc"\nFOO_PASSWORD=x\nLOG_LEVEL=INFO\nGEMINI_TEXT_MODELS=a,b\nEMPTY_TOKEN=\n'
out, gone = build.scrub_env(env_text)
check('AIzaSECRET' not in out and '"abc"' not in out and 'FOO_PASSWORD=\n' in out, 'scrub_env xóa giá trị bí mật')
check('LOG_LEVEL=INFO' in out and 'GEMINI_TEXT_MODELS=a,b' in out, 'scrub_env giữ cấu hình thường')
check(sorted(gone) == ['CLOUDFLARE_API_TOKEN', 'FOO_PASSWORD', 'GEMINI_KEY'], f'scrub_env báo đúng biến đã xóa → {gone}')

check(rt._sniff_audio_mime(b'RIFF\x00\x00\x00\x00WAVEfmt ', 'x') == 'audio/wav', 'sniff WAV')
check(rt._sniff_audio_mime(b'OggS\x00\x02' + b'\x00' * 6, 'x') == 'audio/ogg', 'sniff OGG')
check(rt._sniff_audio_mime(b'\x1aE\xdf\xa3' + b'\x00' * 8, 'x') == 'audio/webm', 'sniff WebM')
check(rt._sniff_audio_mime(b'ID3\x04' + b'\x00' * 8, 'x') == 'audio/mpeg', 'sniff MP3 (ID3)')
check(rt._sniff_audio_mime(b'\x00\x00\x00\x18ftypM4A ', 'x') == 'audio/mp4', 'sniff MP4')
check(rt._sniff_audio_mime(b'garbage-bytes', 'audio/ogg') == 'audio/ogg', 'sniff không rõ → mặc định')
check(rt._sniff_audio_mime(b'', 'd') == 'd', 'sniff rỗng → mặc định')

pcm = b''.join(struct.pack('<h', (i * 37) % 30000 - 15000) for i in range(16000))
wav = rt.pcm16_to_wav(pcm, 16000)
check(wav[:4] == b'RIFF' and rt._sniff_audio_mime(wav, '') == 'audio/wav', 'pcm16_to_wav tạo WAV hợp lệ')
check(rt.wav_to_pcm16k(wav) == pcm, 'WAV 16 kHz mono → PCM giữ nguyên từng mẫu')
wav24 = rt.pcm16_to_wav(b''.join(struct.pack('<h', 1000) for _ in range(24000)), 24000)
out16 = rt.wav_to_pcm16k(wav24)
check(len(out16) == 16000 * 2, f'WAV 24 kHz 1 s → 16000 mẫu ({len(out16) // 2})')
bio = io.BytesIO()
with wave.open(bio, 'wb') as wf:
    wf.setnchannels(2); wf.setsampwidth(2); wf.setframerate(16000)
    wf.writeframes(b''.join(struct.pack('<hh', 100, 300) for _ in range(100)))
st = rt.wav_to_pcm16k(bio.getvalue())
check(len(st) == 200 and struct.unpack('<h', st[:2])[0] == 200, 'WAV stereo → mono trung bình kênh')

check(rt._app_version('') == rt.APP_VERSION_FALLBACK or (APP / 'pyshims' / 'app_build.json').exists(), 'APP_VERSION: thiếu thông tin build → chuỗi cũ')
check('20261205.1200-abc' in rt._app_version('20261205.1200-abc'), 'APP_VERSION: có mã build')
check(rt._app_version('__BUILD__') == rt.APP_VERSION_FALLBACK or (APP / 'pyshims' / 'app_build.json').exists(), 'APP_VERSION: placeholder __BUILD__ không bị coi là mã build')

saved = {k: os.environ.pop(k, None) for k in ('STRICT_PATCHES', 'CI')}
try:
    check(build.apply_patches('abc', [('zzz', 'y')], 'x.js') == 'abc', 'Vá sai, chạy tay → chỉ WARN, giữ nguyên nội dung')
    check(build.apply_patches('abc', [('b', 'B')], 'x.js') == 'aBc', 'Vá đúng → áp được')
    for k, v in (('STRICT_PATCHES', '1'), ('CI', 'true')):
        os.environ[k] = v
        try:
            build.apply_patches('abc', [('zzz', 'y')], 'x.js')
            check(False, f'{k}={v}: vá sai phải lỗi')
        except build.PatchError:
            check(True, f'{k}={v}: vá sai → PatchError (build dừng)')
        os.environ.pop(k)
finally:
    for k, v in saved.items():
        if v is not None:
            os.environ[k] = v

print(f'\n{sum(results)}/{len(results)} kiểm tra đạt')
sys.exit(0 if all(results) else 1)
