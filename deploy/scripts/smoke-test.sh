#!/usr/bin/env bash
# Smoke test sau deploy - kiểm tra hệ thống THỰC SỰ phục vụ được, không chỉ "pod Running".
# Không cần tài khoản: đăng nhập SAI phải ra 401 là đủ chứng minh frontend -> backend -> MySQL thông.
#
#   deploy/scripts/smoke-test.sh https://ris.benhvien.local
#   deploy/scripts/smoke-test.sh http://127.0.0.1:18080        # qua kubectl port-forward
#
# Biến môi trường:
#   EXPECT_PROD=1   (mặc định) kiểm thêm các điểm chỉ đúng ở profile prod: Swagger tắt.
#   STRICT_DEMO=1   coi việc tài khoản demo (admin/123456, seed V7/V8) còn đăng nhập được là LỖI thay vì
#                   cảnh báo. Bật sau khi nhóm đã xử lý tài khoản demo (doc/19 mục 3.3).
# Thoát mã 0 khi mọi kiểm tra bắt buộc đạt, 1 nếu có lỗi.
set -uo pipefail

BASE="${1:?Cach dung: smoke-test.sh <base-url>}"
BASE="${BASE%/}"
EXPECT_PROD="${EXPECT_PROD:-1}"
STRICT_DEMO="${STRICT_DEMO:-0}"
# --retry chỉ lặp lại lỗi tạm thời (mất kết nối, 408/429/5xx). KHÔNG dùng --retry-all-errors: nó coi
# 401/404 là lỗi, lặp lại vô ích và làm curl thoát mã khác 0 dù đã nhận được mã HTTP mong đợi.
CURL=(curl -sS --max-time 20 --retry 3 --retry-delay 2 --retry-connrefused)

fail=0
pass() { printf '  [OK]   %s\n' "$1"; }
bad()  { printf '  [LOI]  %s\n' "$1"; fail=1; }
warn() { printf '  [CANH BAO] %s\n' "$1"; }

# In đúng 3 chữ số mã HTTP; "000" nếu không kết nối được. Không nối "|| echo" sau lệnh curl: curl có thể
# đã in mã HTTP rồi mới thoát mã khác 0, khi đó sẽ ra chuỗi ghép như "404000".
code() {
  local c
  c="$("${CURL[@]}" -o /dev/null -w '%{http_code}' "$@" 2>/dev/null)" || true
  echo "${c:-000}"
}

echo "Smoke test: $BASE"

# 1. Trang chủ trả SPA.
body="$("${CURL[@]}" "$BASE/" 2>/dev/null || true)"
if grep -q '<div id="root">' <<<"$body"; then pass "GET / tra trang SPA"; else bad "GET / khong tra trang SPA"; fi

# 2. Header bảo mật của nginx frontend.
headers="$("${CURL[@]}" -I "$BASE/" 2>/dev/null || true)"
for h in "content-security-policy" "x-content-type-options" "referrer-policy"; do
  if grep -qi "^$h:" <<<"$headers"; then pass "header $h"; else bad "thieu header $h"; fi
done
if [[ "$BASE" == https://* ]]; then
  if grep -qi "^strict-transport-security:" <<<"$headers"; then pass "header HSTS (HTTPS)"; else bad "thieu HSTS tren HTTPS"; fi
fi

# 3. Frontend sống.
if [[ "$(code "$BASE/healthz")" == 200 ]]; then pass "GET /healthz = 200"; else bad "GET /healthz khac 200"; fi

# 4. Actuator KHÔNG lộ ra ngoài.
c="$(code "$BASE/api/v1/actuator/health")"
if [[ "$c" == 404 ]]; then pass "actuator khong lo ra ngoai (404)"; else bad "GET /api/v1/actuator/health = $c (phai 404)"; fi

# 5. Backend + MySQL thông: đăng nhập sai -> 401 (không phải 502/503/500).
rand="smoke-$(date +%s)-$RANDOM"
c="$(code -X POST -H 'Content-Type: application/json' \
      -d "{\"username\":\"$rand\",\"password\":\"$rand\"}" "$BASE/api/v1/auth/login")"
if [[ "$c" == 401 ]]; then pass "POST /auth/login sai mat khau = 401 (backend + DB thong)"
else bad "POST /auth/login sai mat khau = $c (mong doi 401)"; fi

# 6. Chỉ ở production.
if [[ "$EXPECT_PROD" == 1 ]]; then
  c="$(code "$BASE/api/v1/v3/api-docs")"
  if [[ "$c" == 401 || "$c" == 404 ]]; then pass "Swagger/OpenAPI tat ($c)"
  else bad "GET /api/v1/v3/api-docs = $c (production phai tat)"; fi

  # Tài khoản demo công khai trong repo (doc/12: mật khẩu 123456).
  c="$(code -X POST -H 'Content-Type: application/json' \
        -d '{"username":"admin","password":"123456"}' "$BASE/api/v1/auth/login")"
  case "$c" in
    200)
      if [[ "$STRICT_DEMO" == 1 ]]; then bad "tai khoan demo admin/123456 VAN dang nhap duoc"
      else warn "tai khoan demo admin/123456 VAN dang nhap duoc - xu ly theo doc/19 muc 3.3"; fi ;;
    401|403) pass "tai khoan demo admin/123456 khong dang nhap duoc ($c)" ;;
    # 429 (giới hạn tần suất/khóa tạm), 5xx, 000: chưa biết tài khoản còn dùng được hay không - không được báo đạt.
    *)
      if [[ "$STRICT_DEMO" == 1 ]]; then bad "khong kiem duoc tai khoan demo (ma $c)"
      else warn "khong kiem duoc tai khoan demo (ma $c)"; fi ;;
  esac
fi

if [[ "$fail" == 0 ]]; then echo "KET QUA: DAT"; else echo "KET QUA: KHONG DAT"; fi
exit "$fail"
