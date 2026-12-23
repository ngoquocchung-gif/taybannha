#!/usr/bin/env node
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { makeI18n } from './i18n_stub.mjs';

globalThis.AppI18n = makeI18n('vi').AppI18n;
const require = createRequire(import.meta.url);
const EB = require('../src/backup_pack.js');
let passed = 0, failed = 0;
function check(ok, msg) { if (ok) passed++; else failed++; console.log((ok ? '  ✓ ' : '  ✗ ') + msg); }
const eq = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

check(EB.crc32(new TextEncoder().encode('123456789')) === 0xCBF43926, 'crc32("123456789") = CBF43926 (chuẩn ZIP)');

const big = new Uint8Array(200000); for (let i = 0; i < big.length; i++) big[i] = (i % 97) & 255;
const rnd = new Uint8Array(5000); for (let i = 0; i < rnd.length; i++) rnd[i] = (Math.random() * 256) | 0;
for (const compress of [true, false]) {
  const z = await EB.zip([{ name: 'a.txt', data: 'xin chào' }, { name: 'thư mục/ảnh.bin', data: big }, { name: 'r.bin', data: rnd }, { name: 'empty', data: new Uint8Array(0) }], { compress });
  const files = await EB.unzip(z);
  check(EB.isZip(z) && new TextDecoder().decode(files.get('a.txt')) === 'xin chào' && eq(files.get('thư mục/ảnh.bin'), big) && eq(files.get('r.bin'), rnd) && files.get('empty').length === 0,
    `ZIP ${compress ? 'nén deflate' : 'lưu nguyên'}: ghi rồi đọc lại đúng từng byte (${z.length} byte, tên UTF-8)`);
  if (compress) check(z.length < big.length / 4, `nén deflate-raw có hiệu quả (${z.length} < ${big.length / 4})`);
}

{
  const z = await EB.zip([{ name: 'manifest.json', data: '{"a":1}' }, { name: 'd/x.bin', data: big }]);
  const tmp = path.join(os.tmpdir(), 'eat_test.zip'); fs.writeFileSync(tmp, z);
  let ok = false;
  try {
    const out = execFileSync('python3', ['-I', '-c', 'import zipfile,sys; z=zipfile.ZipFile(sys.argv[1]); print(z.testzip() is None, len(z.read("d/x.bin")), z.read("manifest.json").decode())', tmp]).toString().trim();
    ok = out === 'True 200000 {"a":1}';
  } catch (e) { ok = false; }
  check(ok, 'python zipfile mở được và testzip() không lỗi (định dạng ZIP chuẩn)');
}

{
  const z = await EB.zip([{ name: 'x.bin', data: rnd }], { compress: false });
  const bad = z.slice(); bad[40] ^= 0xFF;
  let msg = ''; try { await EB.unzip(bad); } catch (e) { msg = e.message; }
  check(/CRC|hỏng/.test(msg), `byte hỏng → lỗi "${msg}"`);
  let msg2 = ''; try { await EB.unzip(new Uint8Array(100)); } catch (e) { msg2 = e.message; }
  check(/không phải ZIP|hỏng/.test(msg2), 'file không phải ZIP → báo lỗi tiếng Việt');
}

{
  const bins = [];
  const addBin = (u8) => { const p = 'blobs/t/' + bins.length + '.bin'; bins.push({ name: p, data: u8 }); return p; };
  const blob = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'audio/wav' });
  const val = { jobId: 'j1', viBlob: blob, enBlob: new Blob(['hello']), pcm: new Int16Array([1, -2, 3]), raw: new Uint8Array([9, 8]).buffer, at: new Date('2026-12-05T10:00:00Z'), nested: [{ __eat: 'giả mạo', n: 1 }], s: 'chuỗi' };
  const encd = await EB.encodeValue(val, addBin);
  const json = JSON.parse(JSON.stringify(encd));
  const map = new Map(bins.map((b) => [b.name, b.data]));
  const back = EB.decodeValue(json, (p) => map.get(p));
  const vi = new Uint8Array(await back.viBlob.arrayBuffer());
  check(back.viBlob instanceof Blob && back.viBlob.type === 'audio/wav' && eq(vi, [1, 2, 3, 4]) && (await back.enBlob.text()) === 'hello', 'Blob audio (viBlob/enBlob) giữ nguyên nội dung + kiểu MIME');
  check(back.pcm instanceof Int16Array && eq(Array.from(back.pcm), [1, -2, 3]) && back.raw instanceof ArrayBuffer && eq(Array.from(new Uint8Array(back.raw)), [9, 8]), 'TypedArray/ArrayBuffer giữ đúng kiểu và dữ liệu');
  check(back.at instanceof Date && back.at.toISOString() === '2026-12-05T10:00:00.000Z' && back.s === 'chuỗi' && back.nested[0].__eat === 'giả mạo' && back.nested[0].n === 1, 'Date, chuỗi tiếng Việt và object có sẵn khóa "__eat" khứ hồi đúng');
}

{
  const data = { vz_gemini_keys: '["AQ.x"]', vz_gemini_key: 'AIza', vz_groq_keys: '["g"]', vz_cloudflare: '{"token":"t"}', some_token: 'x', mySecret: 'x', vz_name: 'Chung', vz_onboarded: 'true', vz_models_snapshot: '{}' };
  const ls = { get length() { return Object.keys(data).length; }, key: (i) => Object.keys(data)[i], getItem: (k) => data[k] };
  const out = EB.filterLocalStorage(ls);
  check(Object.keys(out).sort().join(',') === 'vz_models_snapshot,vz_name,vz_onboarded', `localStorage xuất ra không có key/token (${Object.keys(out).join(', ')})`);
  check(['vz_cl_install_v1', 'vz_cl_consent_v1', 'vz_cl_counted_v1'].every((k) => EB.isSecretKey(k)) && !EB.isSecretKey('app_cl'), 'mã cài đặt / đồng ý thư viện cộng đồng không vào bản sao lưu');
}

{
  const db = new Uint8Array(4096); db.set(new TextEncoder().encode('SQLite format 3\0'));
  const dump = { json: { name: 'vozneli_lesson_files', version: 1, stores: { kv: { keyPath: null, autoIncrement: false, indexes: [], records: [{ k: 'state', v: { a: 1 } }] } } }, bins: [], count: 1 };
  const out = await EB.pack({ db, idb: [dump], localStorage: { vz_name: 'A', vz_gemini_keys: 'lọt vào' }, build: 'b1', includeAudio: false });
  const pkg = await EB.unpack(out);
  check(pkg.manifest.format === 'vozbackup' && pkg.manifest.productId === 'vozneli' && pkg.manifest.target === 'es' && pkg.manifest.format_version === 1 && pkg.manifest.build === 'b1' && pkg.manifest.counts['idb/vozneli_lesson_files'] === 1, 'manifest.json có định dạng, phiên bản, build, số bản ghi từng phần');
  check(EB.isSqlite(pkg.db) && pkg.idb.length === 1 && pkg.idb[0].stores.kv.records[0].k === 'state', 'vozneli.db và dump IndexedDB đọc lại đúng');
  check(pkg.localStorage && pkg.localStorage.vz_name === 'A' && !('vz_gemini_keys' in pkg.localStorage), 'khi nhập cũng loại key bí mật nếu file bị sửa tay');
  const fake = await EB.zip([{ name: 'manifest.json', data: '{"format":"khác"}' }]);
  let m1 = ''; try { await EB.unpack(fake); } catch (e) { m1 = e.message; }
  check(/Không phải bản sao lưu/.test(m1), 'ZIP lạ (format khác) bị từ chối');
  const newer = await EB.zip([{ name: 'manifest.json', data: '{"format":"vozbackup","productId":"vozneli","target":"es","schemaVersion":1,"format_version":99}' }]);
  let m2 = ''; try { await EB.unpack(newer); } catch (e) { m2 = e.message; }
  check(/mới hơn/.test(m2), 'bản sao lưu từ định dạng mới hơn → yêu cầu cập nhật app');
}

{
  const rec = { jobId: 'j1', audioBlob: new Blob([new Uint8Array(50000)]), pcm: new Uint8Array(1000), meta: { n: 1 } };
  const n = EB.valueBytes(rec);
  check(n >= 51000 && n < 51200, `valueBytes: Blob + Uint8Array tính đúng kích thước (${n} B)`);
  check(EB.valueBytes(null) === 0 && EB.valueBytes('ab') === 4, 'valueBytes: null = 0, chuỗi = 2 byte/ký tự');
  check(['idbUsage', 'previewPruneAudio', 'pruneAudio'].every((f) => typeof EB[f] === 'function'), 'xuất idbUsage/previewPruneAudio/pruneAudio (test trên trình duyệt: tools/e2e_ux.py)');
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
