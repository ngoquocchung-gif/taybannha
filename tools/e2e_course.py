#!/usr/bin/env python3
import json
import sys
import tempfile

from playwright.sync_api import sync_playwright

from e2e_vozneli import APP, OVERFLOW, RAW, Run, serve

LEVELS = json.loads((APP / 'bot/content/es/course.json').read_text(encoding='utf-8'))['levels']


def type_in(f, text):
    f.locator('#slot .vz-input').fill(text)
    f.locator('#slot [data-a=check]').click()
    f.wait_for_timeout(280)
    return f.locator('#slot .vz-fb').inner_text()


def goal(run, f, level, i, slip=False):
    g = level['goals'][i]
    f.click(f'[data-goal="{i}"]')
    f.click(f"#slot .vz-opt[data-i=\"{g['pick']['correct']}\"]")
    f.click('#slot [data-a=next]')
    if slip:
        said = type_in(f, 'Yo quiero una café, por favor')
        run.check('Sai giống: hiểu ý, chỉ đúng một lỗi để sửa', 'un café' in said, said)
    type_in(f, g['tasks'][0]['model'])
    f.click('#slot [data-a=next]')
    type_in(f, g['tasks'][1]['alt'])
    f.click('#slot [data-a=next]')
    return f.inner_text('#view')


def main():
    srv = serve()
    with sync_playwright() as pw, tempfile.TemporaryDirectory() as tmp:
        ctx = pw.chromium.launch_persistent_context(tmp, viewport={'width': 360, 'height': 780}, locale='vi-VN', service_workers='block')
        run = Run(ctx)
        run.open()
        run.ready()
        run.page.click('#oSkip')
        run.page.wait_for_timeout(1000)
        f = run.go('/webapp/camino', 'camino.html')
        run.shot('course-1-home')
        rows = f.evaluate("new Set([...document.querySelectorAll('[data-level]')].map((b) => b.offsetTop)).size")
        run.check('Sáu nút trình độ nằm một hàng; có lời báo chưa duyệt; mục chưa học không gắn nhãn', rows == 1 and 'chưa có giáo viên duyệt' in f.inner_text('#view') and 'Chưa học' not in f.inner_text('#view'), rows)
        run.check('Có sáu trình độ, sáu mục tiêu, nói rõ không phải chứng chỉ', f.locator('[data-level]').count() == 6 and f.locator('[data-goal]').count() == 6 and 'không phải chứng chỉ' in f.inner_text('#view'))
        for level in LEVELS:
            f.click(f"[data-level={level['level']}]")
            text = goal(run, f, level, 1 if level['level'] == 'A1' else 0, slip=level['level'] == 'A1')
            ok = 'Tự làm được' in text
            run.shot('course-2-' + level['level'])
            f.click('[data-a=home]')
            f.click('[data-a=read]')
            f.click('[data-a=play]')
            f.wait_for_timeout(300)
            heard = f.evaluate('window.__spoken.at(-1)')
            f.click(f"#slot .vz-opt[data-i=\"{level['question']['correct']}\"]")
            f.click('#slot [data-a=next]')
            f.click('[data-a=final]')
            short = type_in(f, level['final']['fail'])
            type_in(f, level['final']['model'])
            run.shot('course-3-' + level['level'])
            f.click('#slot [data-a=next]')
            home = f.inner_text('#view')
            run.check(f"{level['level']}: mục tiêu, bài nghe đọc và nhiệm vụ mới đều chạy hết", ok and heard and heard[0] in level['text'] and f"1/6 mục tiêu của {level['level']}" in home and home.count('✓') >= 3, home[:300])
            run.check(f"{level['level']}: câu trả lời chưa đạt được chỉ chỗ thiếu", 'Thử dùng' in short or 'ít nhất' in short, short)
        run.check('Câu từng sai chờ ôn', f.locator('[data-a=review]').count() == 1)
        f.click('[data-a=review]')
        type_in(f, LEVELS[0]['goals'][1]['tasks'][0]['model'])
        f.click('#slot [data-a=next]')
        run.check('Ôn đúng thì hết câu chờ', f.locator('[data-a=review]').count() == 0)
        f.click('[data-a=place]')
        for level in LEVELS[:2]:
            for item in (*(level['goals'][k]['pick'] for k in (0, 3, 4)), level['question']):
                f.click(f"[data-pick=\"{item['correct']}\"]")
        for _ in range(4):
            f.click('[data-pick="-1"]')
        text = f.inner_text('#view')
        run.shot('course-4-placed')
        run.check('Bài xếp trình độ: đúng tới A2 thì gợi ý B1, tách phần dùng câu và đọc', 'bắt đầu từ B1' in text and text.count('A2') == 2, text)
        f.click('[data-a=home]')
        f.click('[data-level=C1]')
        run.close_app()
        f = run.go('/webapp/camino', 'camino.html')
        run.check('Tự đổi trình độ được, mở lại vẫn nhớ', f.locator('[data-level=C1][aria-pressed=true]').count() == 1 and '1/6' in f.inner_text('#view'))
        saved = run.api('GET', '/api/learning/overview')
        run.check('Tiến độ chung có ghi nhận', saved.get('ok') is not False, str(saved)[:200])
        run.check('360 px không tràn ngang, không lộ khóa dịch', not f.evaluate(OVERFLOW) and not f.evaluate(RAW))
        run.check('Không có lỗi JavaScript', not run.errors, run.errors[:4])
        run.check('Không gọi mạng ngoài', not run.external, run.external[:3])
        ctx.close()
    srv.shutdown()
    print(f'E2E lộ trình: {sum(run.results)}/{len(run.results)} đạt')
    sys.exit(0 if all(run.results) else 1)


if __name__ == '__main__':
    main()
