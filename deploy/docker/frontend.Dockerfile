# VR-RIS PACS - ris-frontend (React 19 + Vite 7 + Tailwind 4). Xem doc/14-devops-trien-khai.md muc 3.
#
# BUILD CONTEXT PHAI LA GOC REPO (vi du goc repo dang nam trong mot thu muc tren may cung ten
# "Frontend" - xem README.md muc "Cau truc repo" - nen duong dan ben duoi la "Frontend/..." TINH TU
# GOC REPO, khong phai tu thu muc nay):
#
#   docker build -f deploy/docker/frontend.Dockerfile -t vrris/ris-frontend:dev .

# ---------- Stage 1: build (Node + Vite) ----------
# node:22-alpine - Node 22 la nhanh Active LTS tai thoi diem viet (2026-11), va la phien ban LTS
# THAP NHAT thoa dieu kien engine cua Vite 7.1 (^20.19.0 || >=22.12.0 - Node 20 khong du vi can
# dung ban vit 20.19 rat moi, con 22 thi moi LTS nao cung >=22.12). Khong dung Node 24 du may dev
# dang cai ban do (node -v = v24.16.0): 24 LTS hay khong tai thoi diem build anh huong kha nang tai
# ve lau dai cua image, 22 la lua chon an toan hon cho mot do an. Doi lai neu nhom xac nhan khac ❓.
FROM node:26-alpine AS build
WORKDIR /build

COPY Frontend/package.json Frontend/package-lock.json ./
# npm ci (khong npm install): dung dung ban trong package-lock.json, khong tu nang version - quan
# trong cho build lap lai duoc giua may dev va CI/image.
RUN npm ci

COPY Frontend/ ./
ENV VITE_API_MODE=live
ENV VITE_PERSIST_SESSION=true
# "npm run build" = "tsc -b && vite build" (Frontend/package.json) -> xuat ra ./dist/.
RUN npm run build

# ---------- Stage 2: runtime (nginx phuc vu file tinh) ----------
# nginx 1.30 (nhanh stable): 1.27-alpine da het ho tro va con 3 CVE CRITICAL theo Trivy (2026-12-25).
FROM nginx:1.30-alpine
COPY --from=build /build/dist /usr/share/nginx/html
# Dung co che "template" co san cua image nginx chinh thuc (tu ban 1.19): moi file *.template trong
# /etc/nginx/templates/ duoc entrypoint goc chay envsubst roi ghi ra /etc/nginx/conf.d/ truoc khi
# nginx khoi dong - khong can viet entrypoint rieng. Nho vay MOT anh dung duoc ca cho k8s (hostname
# Service "ris-backend") va cho deploy/compose/docker-compose.full.yml (hostname service "backend"),
# chi can doi bien moi truong BACKEND_UPSTREAM, khong phai build lai anh.
COPY deploy/docker/frontend.nginx.conf.template /etc/nginx/templates/default.conf.template
# Header bao mat (CSP, HSTS...) - include trong tung location, xem chu thich dau file.
COPY deploy/docker/frontend.security-headers.inc.template /etc/nginx/templates/frontend.security-headers.inc.template
ENV BACKEND_UPSTREAM=ris-backend:8080
# Origin them cho CSP connect-src. Mac dinh cho phep NeuroView desktop cuc bo (neuroviewApi.ts) de cum
# demo giu nguyen tinh nang; production ghi de bang chuoi rong qua ConfigMap frontend-config.
# PHAI co gia tri mac dinh: envsubst cua image nginx bo qua bien chua dat, de lai nguyen "${...}" trong header.
ENV CSP_CONNECT_EXTRA="http://127.0.0.1:8899 http://localhost:8899"

ARG VCS_REF=unknown
ARG VERSION=dev
LABEL org.opencontainers.image.title="ris-frontend" \
      org.opencontainers.image.description="VR-RIS PACS - RIS frontend (React + nginx)" \
      org.opencontainers.image.revision="${VCS_REF}" \
      org.opencontainers.image.version="${VERSION}"

EXPOSE 80

# Khong dat HEALTHCHECK o day - k8s readiness/liveness probe la httpGet vao chinh pod nay
# ("/" o deploy/k8s/30-frontend.yaml, "/healthz" o deploy/overlays/hardened).
