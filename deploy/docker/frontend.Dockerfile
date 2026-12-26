# VR-RIS PACS - ris-frontend (React 19 + Vite 7 + Tailwind 4). Xem doc/14-devops-trien-khai.md mục 3.
#
# BUILD CONTEXT PHẢI LÀ GỐC REPO (ví dụ gốc repo đang nằm trong một thư mục trên máy cùng tên
# "Frontend" - xem README.md mục "Cấu trúc repo" - nên đường dẫn bên dưới là "Frontend/..." TÍNH TỪ
# GỐC REPO, không phải từ thư mục này):
#
#   docker build -f deploy/docker/frontend.Dockerfile -t vrris/ris-frontend:dev .

# ---------- Stage 1: build (Node + Vite) ----------
# node:22-alpine - Node 22 là một nhánh LTS tại thời điểm viết (2026-11), và là phiên bản LTS
# THẤP NHẤT thỏa điều kiện engine của Vite 7.1 (^20.19.0 || >=22.12.0 - Node 20 không đủ vì cần
# đúng bản vá 20.19 rất mới, còn 22 thì mọi LTS nào cũng >=22.12). Không dùng Node 24 dù máy dev
# đang cài bản đó (node -v = v24.16.0): 24 LTS hay không tại thời điểm build ảnh hưởng khả năng tải
# về lâu dài của image, 22 là lựa chọn an toàn hơn cho một đồ án. Đổi lại nếu nhóm xác nhận khác ❓.
FROM node:22-alpine AS build
WORKDIR /build

COPY Frontend/package.json Frontend/package-lock.json ./
# npm ci (không npm install): dùng đúng bản trong package-lock.json, không tự nâng version - quan
# trọng cho build lặp lại được giữa máy dev và CI/image.
RUN npm ci

COPY Frontend/ ./
ENV VITE_API_MODE=live
ENV VITE_PERSIST_SESSION=true
# "npm run build" = "tsc -b && vite build" (Frontend/package.json) -> xuất ra ./dist/.
RUN npm run build

# ---------- Stage 2: runtime (nginx phục vụ file tĩnh) ----------
# nginx 1.30 (nhánh stable): 1.27-alpine đã hết hỗ trợ và còn 3 CVE CRITICAL theo Trivy (2026-12-25).
FROM nginx:1.30-alpine
COPY --from=build /build/dist /usr/share/nginx/html
# Dùng cơ chế "template" có sẵn của image nginx chính thức (từ bản 1.19): mọi file *.template trong
# /etc/nginx/templates/ được entrypoint gốc chạy envsubst rồi ghi ra /etc/nginx/conf.d/ trước khi
# nginx khởi động - không cần viết entrypoint riêng. Nhờ vậy MỘT ảnh dùng được cho k8s (hostname
# Service "ris-backend"), docker-compose.full.yml ("gateway:80") và docker-compose.live.yml ("backend:8080"),
# chỉ cần đổi biến môi trường BACKEND_UPSTREAM, không phải build lại ảnh.
COPY deploy/docker/frontend.nginx.conf.template /etc/nginx/templates/default.conf.template
# Header bảo mật (CSP, HSTS...) - include trong từng location, xem chú thích đầu file.
COPY deploy/docker/frontend.security-headers.inc.template /etc/nginx/templates/frontend.security-headers.inc.template
ENV BACKEND_UPSTREAM=ris-backend:8080
# Origin thêm cho CSP connect-src. Mặc định cho phép NeuroView desktop cục bộ (neuroviewApi.ts) để cụm
# demo giữ nguyên tính năng; production ghi đè bằng chuỗi rỗng qua ConfigMap frontend-config.
# PHẢI có giá trị mặc định: envsubst của image nginx bỏ qua biến chưa đặt, để lại nguyên "${...}" trong header.
ENV CSP_CONNECT_EXTRA="http://127.0.0.1:8899 http://localhost:8899"

ARG VCS_REF=unknown
ARG VERSION=dev
LABEL org.opencontainers.image.title="ris-frontend" \
      org.opencontainers.image.description="VR-RIS PACS - RIS frontend (React + nginx)" \
      org.opencontainers.image.revision="${VCS_REF}" \
      org.opencontainers.image.version="${VERSION}"

EXPOSE 80

# Không đặt HEALTHCHECK ở đây - k8s readiness/liveness probe là httpGet vào chính pod này
# ("/" ở deploy/k8s/30-frontend.yaml, "/healthz" ở deploy/overlays/hardened).
