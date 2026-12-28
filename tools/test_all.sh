#!/usr/bin/env bash
set -u
cd "$(dirname "$0")/.."
FAIL=0
step() { echo; echo "=== $1"; }
run() { if "$@"; then echo "--- OK: $*"; else echo "--- LỖI: $*"; FAIL=1; fi; }

step "py_compile bot/**/*.py + pyshims/**/*.py + tools/*.py"
PYFILES=$(find bot pyshims tools -name '*.py' -not -path '*/__pycache__/*' | sort)
if python3 - $PYFILES <<'EOF'
import py_compile, sys, os, tempfile
bad = 0
tmp = tempfile.mkdtemp()
for i, f in enumerate(sys.argv[1:]):
    try:
        py_compile.compile(f, cfile=os.path.join(tmp, f'{i}.pyc'), doraise=True)
    except py_compile.PyCompileError as e:
        bad += 1
        print(e.msg)
print(f'{len(sys.argv) - 1} file Python, {bad} lỗi cú pháp')
sys.exit(1 if bad else 0)
EOF
then echo "--- OK: py_compile"; else echo "--- LỖI: py_compile"; FAIL=1; fi

step "node --check src/*.js + bot/webapp/**/*.js + tools/*.js"
JSBAD=0; JSN=0
while IFS= read -r f; do
  JSN=$((JSN + 1))
  if ! node --check "$f" 2>/tmp/eat_nodecheck.txt; then echo "Lỗi cú pháp: $f"; cat /tmp/eat_nodecheck.txt; JSBAD=1; fi
done < <(find src bot/webapp tools -name '*.js' -not -path '*/node_modules/*' | sort)
echo "$JSN file JS"
if [ "$JSBAD" = 0 ]; then echo "--- OK: node --check"; else echo "--- LỖI: node --check"; FAIL=1; fi

step "Bản dựng"
STRICT_PATCHES=1 run python3 tools/build.py bot

PY_TESTS="identity packaging commercial_config i18n l10n language_context es_content es_grader lesson_contract error_taxonomy error_review learning_hub
  runtime_py models model_registry quota user_text rtl lesson_audio practice_web teacher_persona live_teacher interpreter_history community_library words career check_apk release"
for t in $PY_TESTS; do step "$t"; run python3 "tools/test_$t.py"; done
for t in tools/test_*.mjs tools/test_*.js; do
  case "$t" in *test_pyodide.mjs) continue;; esac
  step "$t"; run node --no-warnings "$t"
done
if [ "${RUN_PYODIDE_TESTS:-1}" != "0" ]; then step "test_pyodide (môi trường Python thật)"; run node tools/test_pyodide.mjs; fi
if [ "${RUN_E2E:-0}" = "1" ]; then step "e2e_vozneli (trọn buổi học ngoại tuyến trên Chromium)"; run python3 tools/e2e_vozneli.py; fi
if [ "${RUN_E2E:-0}" = "1" ]; then step "e2e_ai_lesson (tạo bài bằng AI, Gemini giả lập)"; run python3 tools/e2e_ai_lesson.py; fi
if [ "${RUN_E2E:-0}" = "1" ]; then for t in skills live words community pro language course audit device key; do step "e2e_$t"; run python3 "tools/e2e_$t.py"; done; fi

echo
if [ "$FAIL" = 0 ]; then echo "✅ test_all: tất cả đều đạt"; else echo "❌ test_all: có bước lỗi"; fi
exit $FAIL
