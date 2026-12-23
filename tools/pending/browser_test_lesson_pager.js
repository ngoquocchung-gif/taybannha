#!/usr/bin/env node
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
let playwright;
try { playwright = require('playwright'); } catch (e) { try { playwright = require(path.join(require('child_process').execSync('npm root -g').toString().trim(), 'playwright')); } catch (x) { console.log('SKIP: chưa cài playwright'); process.exit(0); } }
const WEB = path.join(__dirname, '..', 'bot', 'webapp');
const MAP = { '/webapp/hoc-homnay': 'hoc_homnay.html', '/webapp/vip-lesson-core.js': 'vip_lesson_core.js', '/webapp/lesson-view.js': 'lesson_view.js', '/webapp/lesson-view.css': 'lesson_view.css', '/webapp/community_lib.js': 'community_lib.js' };
const srv = http.createServer((req, res) => {
  const u = req.url.split('?')[0], f = MAP[u];
  if (u === '/blank') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('<!doctype html><title>b</title>'); }
  if (!f) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': f.endsWith('.css') ? 'text/css' : f.endsWith('.js') ? 'application/javascript' : 'text/html; charset=utf-8' });
  fs.createReadStream(path.join(WEB, f)).pipe(res);
});
const sit = (i) => ({ title: 'Scene ' + i, context_vi: 'Tình huống ' + i, dialogue: [{ speaker: 'Barista', text: 'Hi, what can I get you?' }, { speaker: 'You', text: 'A small latte, please.' }, { speaker: 'Barista', text: 'For here or to go?' }, { speaker: 'You', text: 'To go, thanks.' }] });
const LESSON = {
  title: 'Ordering coffee politely at a busy cafe', level: 'A2', estimated_time: 20, introduction_vi: 'Hôm nay bạn học gọi cà phê lịch sự.',
  learning_objectives: ['Order a drink', 'Ask for the bill', 'Say for here or to go'],
  situations: [sit(1), sit(2), sit(3), sit(4)],
  vocabulary: ['latte', 'takeaway', 'cup', 'menu', 'bill', 'sugar', 'milk', 'straw', 'receipt', 'counter', 'queue', 'tip'].map((w) => ({ word: w, meaning_vi: 'nghĩa ' + w, example: 'I would like a ' + w + '.' })),
  grammar_point: { title: 'Polite requests', explanation_vi: 'Dùng would like + please', examples: ['I would like a tea.', 'Could I have the bill?'] },
  pronunciation: { target: 'latte', drill_sentences: ['A latte, please.'] },
  practice: [{ question: 'Order a tea.', answer: 'A tea, please.' }, { question: 'Ask for the bill.', answer: 'Could I have the bill, please?' }],
  speaking: { prompts: ['Order a latte.', 'Ask for the bill.'] },
  writing: { prompt: 'Write 4 sentences about your favourite cafe.', requirements: ['Use 3 new words', 'Use would like'] },
  quiz: { questions: [0, 1, 2, 3].map((i) => ({ question: 'Q' + i + '?', options: ['a', 'b', 'c'], answer: 'a' })) },
  review: { quick_review: ['latte', 'cup'], next_review_focus: ['would like'] },
};
const IMG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAGCAIAAABxZ0isAAAAFklEQVR4XmMM6DnBgA0wYRVlYKCLBAD2cgGw2iojrgAAAABJRU5ErkJggg==';
let ok = 0, bad = 0;
const check = (cond, msg, extra) => { if (cond) { ok++; console.log('  ✓ ' + msg); } else { bad++; console.log('  ✗ ' + msg + (extra !== undefined ? '  → ' + JSON.stringify(extra).slice(0, 300) : '')); } };

(async () => {
  await new Promise((r) => srv.listen(0, r));
  const base = 'http://127.0.0.1:' + srv.address().port;
  const exe = process.argv[2] || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => fs.existsSync(p));
  const browser = await playwright.chromium.launch({ executablePath: exe, args: ['--mute-audio'] });
  const cat = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'bot', 'i18n', 'vi', 'app.json'), 'utf8'));
  async function open(viewport, dir) {
    const ctx = await browser.newContext({ viewport, hasTouch: true });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.addInitScript((c) => { window.AppI18n = { t: (k, v) => String(c[k] || k).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)), apply() {}, fmt: { date: (d) => String(d) } }; }, cat);
    if (dir) await page.addInitScript((d) => { document.addEventListener('DOMContentLoaded', () => { document.documentElement.dir = d; }); }, dir);
    await page.route('**/api/**', (route) => route.fulfill({ status: 403, json: { ok: false } }));
    await page.goto(base + '/blank');
    await page.evaluate(async (L) => {
      await new Promise((res, rej) => { const r = indexedDB.open('vozneli_lessons', 3); r.onupgradeneeded = () => { r.result.createObjectStore('audio', { keyPath: 'jobId' }); r.result.createObjectStore('lessons', { keyPath: 'jobId' }); };
        r.onsuccess = () => { const db = r.result, tx = db.transaction(['lessons'], 'readwrite'); tx.objectStore('lessons').put({ jobId: 'pg1', lesson: L, imageBlob: null, createdAt: 1, title: L.title, level: 'A2' }); tx.oncomplete = () => { db.close(); res(); }; tx.onerror = () => rej(tx.error); }; r.onerror = () => rej(r.error); });
      localStorage.setItem('vz_gemini_keys', '[]');
    }, LESSON);
    await page.goto(base + '/webapp/hoc-homnay?tab=mine');
    await page.waitForTimeout(300);
    await page.evaluate(() => openMine('pg1'));
    await page.waitForSelector('#lvPager');
    await page.waitForTimeout(400);
    return { ctx, page, errors };
  }
  const state = (page) => page.evaluate(() => {
    const p = document.getElementById('lvPager'), on = document.querySelectorAll('.lv-slide.on');
    return { pos: document.getElementById('lvPos').textContent, on: on.length, id: on[0] && on[0].id, chip: (document.querySelector('.lv-nav button.on') || {}).dataset?.go,
      left: p.scrollLeft, w: p.clientWidth, prev: document.getElementById('lvPrev').disabled, next: document.getElementById('lvNext').textContent };
  });

  console.log('Điện thoại 390×844');
  let { ctx, page, errors } = await open({ width: 390, height: 844 });
  const shape = await page.evaluate(() => {
    const p = document.getElementById('lvPager'), s = [...p.querySelectorAll(':scope > .lv-slide')], chips = document.querySelectorAll('.lv-nav [data-go]');
    const cs = getComputedStyle(p);
    return { n: s.length, chips: chips.length, sameRow: s.every((x) => x.offsetTop === s[0].offsetTop), widths: s.every((x) => Math.abs(x.getBoundingClientRect().width - p.clientWidth) < 2),
      snap: cs.scrollSnapType, ox: cs.overflowX, align: getComputedStyle(s[0]).scrollSnapAlign, inner: s.every((x) => getComputedStyle(x.querySelector('.lv-slide-in')).overflowY === 'auto') };
  });
  check(shape.n >= 8 && shape.n === shape.chips, 'Mỗi mục học là một trang riêng, số trang = số mục trên thanh điều hướng', shape);
  const ui = await page.evaluate(() => {
    const pg = document.querySelector('.lv-pg'), m = document.getElementById('lvMedia'), back = document.getElementById('lvBack');
    return { first: pg.firstElementChild === m, mediaTop: Math.round(m.getBoundingClientRect().top), pgTop: Math.round(pg.getBoundingClientRect().top),
      guide: !!document.getElementById('lv-s-guide') || !!document.querySelector('[data-go="guide"]'), progress: !!document.querySelector('.lv-progress, #lvPct, .lv-track'),
      backOnImg: !!back && m.contains(back), readerBar: getComputedStyle(document.querySelector('.reader-bar')).display, firstChip: document.querySelector('.lv-nav [data-go]').dataset.go };
  });
  check(ui.first && ui.mediaTop === ui.pgTop && ui.mediaTop <= 1, 'Ảnh nằm trên cùng của màn hình bài học (không có thanh nào phía trên)', ui);
  check(!ui.guide && ui.firstChip === 'dialogue', 'Không còn phần Lộ trình: bài học bắt đầu ngay ở phần Hội thoại', ui);
  check(!ui.progress, 'Đã bỏ khối Tiến độ bài học để dành chỗ cho ảnh', ui);
  check(ui.backOnImg && ui.readerBar === 'none', 'Nút quay lại danh sách nằm gọn trên ảnh, thanh cũ phía trên được ẩn', ui);
  check(shape.sameRow && shape.widths, 'Các trang nằm trên một hàng ngang, mỗi trang rộng bằng vùng nội dung (không còn danh sách dọc)', shape);
  check(/x\s+mandatory/.test(shape.snap) && shape.ox === 'auto' && shape.align === 'start', 'Dùng CSS Scroll Snap ngang (x mandatory, snap-align start)', shape);
  check(shape.inner, 'Nội dung dài chỉ cuộn dọc bên trong từng trang', shape);
  let st = await state(page);
  check(st.pos === '1/' + shape.n && st.on === 1 && st.chip === 'dialogue' && st.prev === true, 'Mở bài: trang 1 là Hội thoại, chỉ báo 1/N, nút Trước bị khóa', st);

  const pagerPt = await page.evaluate(() => { const r = document.getElementById('lvPager').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await page.mouse.move(pagerPt.x, pagerPt.y);
  await page.mouse.wheel(500, 0);
  await page.waitForTimeout(900);
  st = await state(page);
  check(st.pos === '2/' + shape.n && st.chip === 'vocab' && Math.abs(st.left - st.w) < 3 && st.prev === false, 'Vuốt/cuộn ngang sang trái → sang đúng mục tiếp theo, đồng bộ số thứ tự, thanh mục và nút Trước', st);
  await page.mouse.wheel(-500, 0);
  await page.waitForTimeout(900);
  st = await state(page);
  check(st.pos === '1/' + shape.n && st.chip === 'dialogue', 'Vuốt sang phải → quay lại mục trước', st);

  await page.evaluate((u) => LessonView.setImage(u), IMG);
  const where = await page.evaluate(() => ({ n: document.querySelectorAll('#lvMedia').length, inSlide: !!document.querySelector('.lv-slide #lvMedia'), img: !document.getElementById('lvHeroImg').hidden }));
  check(where.n === 1 && !where.inSlide && where.img, 'Ảnh minh họa nằm ngoài các trang (một khung chung cho cả bài)', where);
  const tops = [];
  for (let i = 0; i < shape.n; i++) {
    await page.click('.lv-nav [data-go] >> nth=' + i); await page.waitForTimeout(700);
    tops.push(await page.evaluate(() => { const m = document.getElementById('lvMedia').getBoundingClientRect(), im = document.getElementById('lvHeroImg'), p = document.getElementById('lvPager').getBoundingClientRect(); return { top: Math.round(m.top), h: Math.round(m.height), w: Math.round(m.width), vis: !im.hidden && im.getBoundingClientRect().width > 50 && m.bottom <= innerHeight && m.top >= 0, pt: Math.round(p.top), ph: Math.round(p.height) }; }));
  }
  check(tops.every((x) => x.vis && x.h >= 150 && x.top === tops[0].top && x.h === tops[0].h && x.w === tops[0].w), 'Ảnh hiển thị ở cả ' + shape.n + ' phần, cùng vị trí và cùng kích thước', tops);
  check(tops.every((x) => x.pt === tops[0].pt && x.ph === tops[0].ph), 'Khung bài học giữ nguyên vị trí và kích thước khi chuyển phần', tops);
  await page.click('.lv-nav [data-go="dialogue"]'); await page.waitForTimeout(700);
  const mb = await page.evaluate(() => { const r = document.getElementById('lvMedia').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await page.mouse.move(mb.x, mb.y); await page.mouse.down(); await page.mouse.move(mb.x - 140, mb.y + 4, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(800);
  st = await state(page);
  const zoomAfterSwipe = await page.evaluate(() => !!document.querySelector('.lv-zoom'));
  check(st.pos === '2/' + shape.n && !zoomAfterSwipe, 'Vuốt ngang trên ảnh → sang phần tiếp theo (không mở nhầm ảnh phóng to)', [st, zoomAfterSwipe]);
  await page.click('#lvZoom'); await page.waitForTimeout(200);
  const zOpen = await page.evaluate(() => { const z = document.querySelector('.lv-zoom img'); return !!z && z.getAttribute('src') === document.getElementById('lvHeroImg').getAttribute('src'); });
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  const zClosed = await page.evaluate(() => !document.querySelector('.lv-zoom'));
  check(zOpen && zClosed, 'Bấm ⤢ mở ảnh toàn màn hình, Esc/bấm ra ngoài để đóng', [zOpen, zClosed]);
  await page.click('#lvHeroImg'); await page.waitForTimeout(200);
  check(await page.evaluate(() => !document.querySelector('.lv-zoom')), 'Chạm vào ảnh không tự phóng to');
  await page.evaluate(() => readerStatus('⏳ Bước 7/9: Tạo audio'));
  const stOv = await page.evaluate(() => { const el = document.getElementById('lvStatus'), m = document.getElementById('lvMedia'), p = document.getElementById('lvPager').getBoundingClientRect(); return { shown: !el.hidden && /7\/9/.test(el.textContent), inImg: m.contains(el), pt: Math.round(p.top), ph: Math.round(p.height) }; });
  await page.evaluate(() => readerStatus(''));
  const stOff = await page.evaluate(() => ({ hidden: document.getElementById('lvStatus').hidden, pt: Math.round(document.getElementById('lvPager').getBoundingClientRect().top) }));
  check(stOv.shown && stOv.inImg && stOff.hidden && stOv.pt === tops[0].pt && stOv.ph === tops[0].ph && stOff.pt === tops[0].pt, 'Thông báo đang tạo bài hiện nổi trên ảnh, không đẩy khung bài học', [stOv, stOff]);
  await page.click('.lv-nav [data-go="dialogue"]'); await page.waitForTimeout(700);

  await page.click('.lv-nav [data-go="quiz"]');
  await page.waitForTimeout(900);
  st = await state(page);
  const chipVis = await page.evaluate(() => { const c = document.querySelector('.lv-nav button.on'), n = c.parentElement.getBoundingClientRect(), r = c.getBoundingClientRect(); return r.left >= n.left - 1 && r.right <= n.right + 1; });
  check(st.id === 'lv-s-quiz' && st.chip === 'quiz', 'Bấm tên mục trên thanh điều hướng → mở đúng trang', st);
  check(chipVis, 'Thanh điều hướng tự cuộn để mục đang chọn luôn nằm trong vùng nhìn thấy');
  await page.click('#lvNext'); await page.waitForTimeout(800);
  const afterNext = await state(page);
  await page.click('#lvPrev'); await page.waitForTimeout(800);
  st = await state(page);
  check(afterNext.id === 'lv-s-review' && st.id === 'lv-s-quiz', 'Nút Tiếp theo / Trước chuyển đúng một trang', [afterNext.id, st.id]);

  await page.click('#lv-s-quiz .lv-q .lv-opt >> nth=0');
  const quiz = await page.evaluate(() => ({ answered: document.querySelectorAll('#lv-s-quiz .lv-q.answered').length, score: document.getElementById('lvScore').textContent }));
  check(quiz.answered === 1 && /1\/4/.test(quiz.score), 'Bài kiểm tra trong trang vẫn chấm điểm và giải thích', quiz);

  await page.click('.lv-nav [data-go="vocab"]'); await page.waitForTimeout(800);
  const vs = await page.evaluate(async () => {
    const inner = document.querySelector('#lv-s-vocab .lv-slide-in'), p = document.getElementById('lvPager'), before = p.scrollLeft;
    inner.scrollTop = 0; await new Promise((r) => setTimeout(r, 50));
    return { tall: inner.scrollHeight > inner.clientHeight + 50, before };
  });
  const vp = await page.evaluate(() => { const r = document.querySelector('#lv-s-vocab .lv-slide-in').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + Math.min(60, r.height / 2) }; });
  await page.mouse.move(vp.x, vp.y);
  await page.mouse.wheel(0, 900);
  await page.waitForTimeout(700);
  const vs2 = await page.evaluate(() => ({ top: document.querySelector('#lv-s-vocab .lv-slide-in').scrollTop, left: document.getElementById('lvPager').scrollLeft, pos: document.getElementById('lvPos').textContent, docY: window.scrollY }));
  check(vs.tall && vs2.top > 100 && Math.abs(vs2.left - vs.before) < 2, 'Cuộn dọc trong trang dài chỉ cuộn nội dung, không chuyển sang mục khác', [vs, vs2]);
  const keep = await page.evaluate(() => { const m = document.getElementById('lvMedia').getBoundingClientRect(), p = document.getElementById('lvPager').getBoundingClientRect(); return { h: Math.round(m.height), top: Math.round(m.top), pt: Math.round(p.top), ph: Math.round(p.height), vis: !document.getElementById('lvHeroImg').hidden }; });
  check(keep.vis && keep.top === tops[0].top && keep.h === tops[0].h && keep.pt === tops[0].pt && keep.ph === tops[0].ph && vs2.docY === 0, 'Cuộn nội dung dài: ảnh và khung bài học đứng yên, không phóng to/thu nhỏ', [keep, vs2.docY]);

  await page.click('.lv-nav [data-go="write"]'); await page.waitForTimeout(800);
  await page.fill('#lvWrite', 'I like the cafe near my house because the coffee is good.');
  await page.click('#lv-s-write .lv-done'); await page.waitForTimeout(900);
  st = await state(page);
  const saved = await page.evaluate(() => { const k = Object.keys(localStorage); return { write: k.some((x) => x.startsWith('vz_lv_write_') && localStorage.getItem(x).includes('cafe')), done: k.filter((x) => x.startsWith('vz_lv_done_')).map((x) => Object.keys(JSON.parse(localStorage.getItem(x)))), pct: document.querySelector('.lv-pg').dataset.progress, chipDone: document.querySelector('.lv-nav [data-go="write"]').classList.contains('done') }; });
  check(saved.write, 'Nhập bài viết trong trang: nội dung được lưu', saved);
  check(st.id === 'lv-s-quiz' && saved.done.flat().includes('write') && saved.pct.startsWith('1/') && saved.chipDone, '“Xong phần này” đánh dấu hoàn thành, cập nhật tiến độ và tự sang trang tiếp theo', [st, saved]);

  const lay = await page.evaluate(() => {
    const f = document.querySelector('.lv-foot').getBoundingClientRect(), d = document.documentElement;
    const btn = [...document.querySelectorAll('.lv-foot .lv-btn')].map((b) => b.getBoundingClientRect().height);
    return { footVisible: f.bottom <= innerHeight + 1 && f.top > 0, overflowX: d.scrollWidth - d.clientWidth, btn };
  });
  check(lay.footVisible && lay.overflowX <= 0 && lay.btn.every((h) => h >= 44), 'Nút Trước/Tiếp theo luôn nằm trong màn hình, dễ chạm (≥ 44 px), không tràn ngang', lay);
  await page.reload(); await page.waitForTimeout(300);
  await page.evaluate(() => openMine('pg1')); await page.waitForSelector('#lvPager'); await page.waitForTimeout(500);
  st = await state(page);
  const restored = await page.evaluate(() => ({ pct: document.querySelector('.lv-pg').dataset.progress, write: document.getElementById('lvWrite').value }));
  check(st.id === 'lv-s-quiz' && restored.pct.startsWith('1/') && /cafe/.test(restored.write), 'Đóng rồi mở lại bài: khôi phục đúng trang đang học, tiến độ và bài viết', [st, restored]);
  await page.click('.lv-nav [data-go="review"]'); await page.waitForTimeout(800);
  st = await state(page);
  check(/Hoàn thành/.test(st.next), 'Trang cuối: nút Tiếp theo đổi thành Hoàn thành', st);
  check(!errors.length, 'Không có lỗi JS (điện thoại)', errors);
  await ctx.close();

  console.log('Gõ bài viết khi bàn phím mở');
  ({ ctx, page, errors } = await open({ width: 390, height: 844 }));
  await page.click('.lv-nav [data-go="write"]'); await page.waitForTimeout(700);
  await page.focus('#lvWrite'); await page.setViewportSize({ width: 390, height: 500 }); await page.waitForTimeout(700);
  const ty = await page.evaluate(() => { const w = document.getElementById('lvWrite').getBoundingClientRect(); return { hidden: getComputedStyle(document.getElementById('lvMedia')).display === 'none', box: w.top >= 0 && w.top < innerHeight - 60 }; });
  await page.evaluate(() => document.activeElement.blur()); await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(700);
  const ty2 = await page.evaluate(() => getComputedStyle(document.getElementById('lvMedia')).display !== 'none');
  check(ty.hidden && ty.box && ty2, 'Bàn phím mở khi viết: ảnh tạm nhường chỗ để thấy ô nhập, đóng bàn phím ảnh trở lại', [ty, ty2]);
  await ctx.close();

  console.log('Vị trí đã lưu từ phiên bản cũ (có Lộ trình)');
  ({ ctx, page, errors } = await open({ width: 390, height: 844 }));
  await page.click('.lv-nav [data-go="vocab"]'); await page.waitForTimeout(700);
  const posKey = await page.evaluate(() => Object.keys(localStorage).find((x) => x.startsWith('vz_lv_pos_')));
  await page.evaluate((k) => localStorage.setItem(k, '3'), posKey);
  await page.reload(); await page.waitForTimeout(300); await page.evaluate(() => openMine('pg1')); await page.waitForSelector('#lvPager'); await page.waitForTimeout(500);
  st = await state(page);
  check(st.id === 'lv-s-grammar', 'Bài đang học dở ở bản cũ mở lại đúng phần (trừ trang Lộ trình đã bỏ)', st);
  await ctx.close();

  for (const [name, vp] of [['Điện thoại nhỏ 320×568', { width: 320, height: 568 }], ['Tablet 820×1180', { width: 820, height: 1180 }], ['Desktop 1280×800', { width: 1280, height: 800 }]]) {
    ({ ctx, page, errors } = await open(vp));
    const r = await page.evaluate(() => {
      const p = document.getElementById('lvPager'), s = document.querySelector('.lv-slide.on'), f = document.querySelector('.lv-foot').getBoundingClientRect(), d = document.documentElement;
      const m = document.getElementById('lvMedia').getBoundingClientRect(), pr = p.getBoundingClientRect();
      return { fit: Math.abs(s.getBoundingClientRect().width - p.clientWidth) < 2, foot: f.bottom <= innerHeight + 1, overflowX: d.scrollWidth - d.clientWidth, h: p.clientHeight,
        media: m.height >= 140 && m.top >= 0 && m.top <= 1 && m.bottom <= innerHeight, side: m.bottom <= pr.top };
    });
    await page.click('#lvNext'); await page.waitForTimeout(800);
    const st2 = await state(page);
    check(r.fit && r.foot && r.overflowX <= 0 && r.h > 150 && st2.pos.startsWith('2/'), name + ': một trang vừa khung, nút điều hướng trong màn hình, không tràn ngang', [r, st2.pos]);
    check(r.media && r.side, name + ': ảnh nằm trên cùng, không đè lên nội dung bài', r);
    check(!errors.length, name + ': không có lỗi JS', errors);
    await ctx.close();
  }

  console.log('Tiếng Ả Rập (RTL)');
  ({ ctx, page, errors } = await open({ width: 390, height: 844 }, 'rtl'));
  await page.click('#lvNext'); await page.waitForTimeout(900);
  await page.click('#lvNext'); await page.waitForTimeout(900);
  st = await state(page);
  check(st.pos.startsWith('3/') && st.id === 'lv-s-grammar' && st.left < 0, 'RTL: chuyển trang đúng chiều, chỉ báo vị trí đồng bộ', st);
  check(!errors.length, 'RTL: không có lỗi JS', errors);
  await ctx.close();

  console.log('Điện thoại xoay ngang 844×390');
  ({ ctx, page, errors } = await open({ width: 844, height: 390 }));
  const land = await page.evaluate(() => { const m = document.getElementById('lvMedia').getBoundingClientRect(), p = document.getElementById('lvPager').getBoundingClientRect(), f = document.querySelector('.lv-foot').getBoundingClientRect(), d = document.documentElement; return { side: m.right <= p.left, mTop: Math.round(m.top), foot: f.bottom <= innerHeight + 1 && f.right <= innerWidth + 1, overflowX: d.scrollWidth - d.clientWidth, ph: Math.round(p.height) }; });
  check(land.side && land.mTop <= 1 && land.foot && land.overflowX <= 0 && land.ph > 120, 'Màn hình ngang: ảnh cột trái, nội dung bên phải vừa khung, nút điều hướng trong màn hình', land);
  check(!errors.length, 'Màn hình ngang: không có lỗi JS', errors);
  await ctx.close();

  console.log('Đổi ngôn ngữ giao diện (tiếng Pháp)');
  const I18N = path.join(__dirname, '..', 'bot', 'i18n');
  const frApp = JSON.parse(fs.readFileSync(path.join(I18N, 'fr', 'app.json'), 'utf8')), frBot = JSON.parse(fs.readFileSync(path.join(I18N, 'fr', 'bot.json'), 'utf8'));
  Object.keys(frBot).forEach((k) => { if (k.startsWith('bot.situations.')) frApp[k] = frBot[k]; });
  ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); page = await ctx.newPage(); errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript((c) => { window.AppI18n = { t: (k, v) => String(c[k] || k).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)), has: (k) => Object.prototype.hasOwnProperty.call(c, k), ui: () => 'fr', apply() {}, fmt: { date: (d) => String(d) } }; }, frApp);
  await page.route('**/api/**', (route) => route.fulfill({ status: 403, json: { ok: false } }));
  await page.goto(base + '/webapp/hoc-homnay?tab=mine'); await page.waitForTimeout(300);
  const sit = await page.evaluate(() => {
    const box = document.createElement('div'); document.body.appendChild(box);
    const L = { title: 'Finding the right desk', level: 'A2', situations: [{ title: 'S1', dialogue: [{ speaker: 'Clerk', text: 'Hello, can I help you?' }, { speaker: 'You', text: 'Yes, where is the library?' }] }], vocabulary: [{ word: 'desk', meaning_vi: 'bureau' }] };
    const cap = (extra, key) => { LessonView.render(box, Object.assign({}, L, extra), { key }); return box.querySelector('.lv-sit').textContent; };
    return {
      cat: cap({ situation: 'Hỏi thông tin và tìm đúng khu vực', situation_id: 'edu_01_school_s01', place_category: 'education', support_lang: 'vi' }, 'sit1'),
      open: cap({ situation: 'Asking which desk handles new students', situation_label: 'Trouver le bon guichet', support_lang: 'fr', situation_id: 'open_ab12_school_cd34_asking' }, 'sit2'),
      openOther: cap({ situation: 'Asking which desk handles new students', situation_label: 'Tìm đúng quầy', support_lang: 'vi', situation_id: 'open_ab12_school_cd34_asking' }, 'sit3'),
    };
  });
  check(/Se renseigner et s'orienter/.test(sit.cat) && !/Hỏi thông tin/.test(sit.cat), 'Tình huống có sẵn trong danh mục: chú thích ảnh hiện theo ngôn ngữ giao diện hiện tại (tiếng Pháp), kể cả bài cũ lưu chữ tiếng Việt', sit.cat);
  check(/Trouver le bon guichet/.test(sit.open), 'Tình huống AI tự chọn: hiện nhãn viết bằng ngôn ngữ của người học khi trùng ngôn ngữ giao diện', sit.open);
  check(/Asking which desk/.test(sit.openOther) && !/Tìm đúng quầy/.test(sit.openOther), 'Tình huống AI tự chọn, giao diện đã đổi sang ngôn ngữ khác: hiện bản tiếng Anh, không hiện tiếng Việt', sit.openOther);
  check(!errors.length, 'Tiếng Pháp: không có lỗi JS', errors);
  await ctx.close();

  await browser.close(); srv.close();
  console.log(`\n${ok} passed, ${bad} failed`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
