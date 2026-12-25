#!/usr/bin/env bash
# Smoke test sau deploy - kiem tra he thong THUC SU phuc vu duoc, khong chi "pod Running".
# Khong can tai khoan: dang nhap SAI phai ra 401 la du chung minh frontend -> backend -> MySQL thong.
#
#   deploy/scripts/smoke-test.sh https://ris.benhvien.local
#   deploy/scripts/smoke-test.sh http://127.0.0.1:18080        # qua kubectl port-forward
#
# Bien moi truong:
#   EXPECT_PROD=1   (mac dinh) kiem them cac diem chi dung o profile prod: Swagger tat.
#   STRICT_DEMO=1   coi viec tai khoan demo (admin/123456, seed V7/V8) con dang nhap duoc la LOI thay vi
#                   canh bao. Bat sau khi nhom da xu ly tai khoan demo (doc/19 muc 3.3).
# Thoat ma 0 khi moi kiem tra bat buoc dat, 1 neu co loi.
set -uo pipefail

BASE="${1:?Cach dung: smoke-test.sh <base-url>}"
BASE="${BASE%/}"
EXPECT_PROD="${EXPECT_PROD:-1}"
STRICT_DEMO="${STRICT_DEMO:-0}"
# --retry chi lap lai loi tam thoi (mat ket noi, 408/429/5xx). KHONG dung --retry-all-errors: no coi
# 401/404 la loi, lap lai vo ich va lam curl thoat ma khac 0 du da nhan duoc ma HTTP mong doi.
CURL=(curl -sS --max-time 20 --retry 3 --retry-delay 2 --retry-connrefused)

fail=0
pass() { printf '  [OK]   %s\n' "$1"; }
bad()  { printf '  [LOI]  %s\n' "$1"; fail=1; }
warn() { printf '  [CANH BAO] %s\n' "$1"; }

# In dung 3 chu so ma HTTP; "000" neu khong ket noi duoc. Khong noi "|| echo" sau lenh curl: curl co the
# da in ma HTTP roi moi thoat ma khac 0, khi do se ra chuoi ghep nhu "404000".
code() {
  local c
  c="$("${CURL[@]}" -o /dev/null -w '%{http_code}' "$@" 2>/dev/null)" || true
  echo "${c:-000}"
}

echo "Smoke test: $BASE"

# 1. Trang chu tra SPA.
body="$("${CURL[@]}" "$BASE/" 2>/dev/null || true)"
if grep -q '<div id="root">' <<<"$body"; then pass "GET / tra trang SPA"; else bad "GET / khong tra trang SPA"; fi

# 2. Header bao mat cua nginx frontend.
headers="$("${CURL[@]}" -I "$BASE/" 2>/dev/null || true)"
for h in "content-security-policy" "x-content-type-options" "referrer-policy"; do
  if grep -qi "^$h:" <<<"$headers"; then pass "header $h"; else bad "thieu header $h"; fi
done
if [[ "$BASE" == https://* ]]; then
  if grep -qi "^strict-transport-security:" <<<"$headers"; then pass "header HSTS (HTTPS)"; else bad "thieu HSTS tren HTTPS"; fi
fi

# 3. Frontend song.
if [[ "$(code "$BASE/healthz")" == 200 ]]; then pass "GET /healthz = 200"; else bad "GET /healthz khac 200"; fi

# 4. Actuator KHONG lo ra ngoai.
c="$(code "$BASE/api/v1/actuator/health")"
if [[ "$c" == 404 ]]; then pass "actuator khong lo ra ngoai (404)"; else bad "GET /api/v1/actuator/health = $c (phai 404)"; fi

# 5. Backend + MySQL thong: dang nhap sai -> 401 (khong phai 502/503/500).
rand="smoke-$(date +%s)-$RANDOM"
c="$(code -X POST -H 'Content-Type: application/json' \
      -d "{\"username\":\"$rand\",\"password\":\"$rand\"}" "$BASE/api/v1/auth/login")"
if [[ "$c" == 401 ]]; then pass "POST /auth/login sai mat khau = 401 (backend + DB thong)"
else bad "POST /auth/login sai mat khau = $c (mong doi 401)"; fi

# 6. Chi o production.
if [[ "$EXPECT_PROD" == 1 ]]; then
  c="$(code "$BASE/api/v1/v3/api-docs")"
  if [[ "$c" == 401 || "$c" == 404 ]]; then pass "Swagger/OpenAPI tat ($c)"
  else bad "GET /api/v1/v3/api-docs = $c (production phai tat)"; fi

  # Tai khoan demo cong khai trong repo (doc/12: mat khau 123456).
  c="$(code -X POST -H 'Content-Type: application/json' \
        -d '{"username":"admin","password":"123456"}' "$BASE/api/v1/auth/login")"
  case "$c" in
    200)
      if [[ "$STRICT_DEMO" == 1 ]]; then bad "tai khoan demo admin/123456 VAN dang nhap duoc"
      else warn "tai khoan demo admin/123456 VAN dang nhap duoc - xu ly theo doc/19 muc 3.3"; fi ;;
    401|403) pass "tai khoan demo admin/123456 khong dang nhap duoc ($c)" ;;
    # 429 (gioi han tan suat/khoa tam), 5xx, 000: chua biet tai khoan con dung duoc hay khong - khong duoc bao dat.
    *)
      if [[ "$STRICT_DEMO" == 1 ]]; then bad "khong kiem duoc tai khoan demo (ma $c)"
      else warn "khong kiem duoc tai khoan demo (ma $c)"; fi ;;
  esac
fi

if [[ "$fail" == 0 ]]; then echo "KET QUA: DAT"; else echo "KET QUA: KHONG DAT"; fi
exit "$fail"
