# VR-RIS PACS - ris-backend (Spring Boot). Xem doc/14-devops-trien-khai.md mục 3.
#
# BUILD CONTEXT PHẢI LÀ GỐC REPO (không phải Backend/), vì stage build cần COPY cả Backend/ và
# database/migrations/ (maven-resources-plugin trong Backend/pom.xml tham chiếu ../database/migrations
# từ basedir Backend/ - xem doc/14-devops-trien-khai.md mục 5 và Backend/pom.xml):
#
#   docker build -f deploy/docker/backend.Dockerfile -t vrris/ris-backend:dev .
#
# (chạy từ gốc repo, cung cấp "." là context - KHÔNG chạy "docker build ." trong Backend/)

# ---------- Stage 1: build (Maven + JDK 21) ----------
# maven:3.9.9-eclipse-temurin-21 - bản chính thức của Maven kèm sẵn JDK 21 (khớp java.version=21 ở
# Backend/pom.xml). Đã pull và xác nhận tồn tại trên Docker Hub trong phiên làm việc này.
FROM maven:3.9.9-eclipse-temurin-21 AS build
WORKDIR /build

# database/migrations trước khi copy Backend/ để tăng cache: migration đổi ít hơn pom.xml/src.
COPY database/migrations ./database/migrations

# pom.xml trước src/ để tăng layer cache dependency (chỉ tải lại khi pom.xml đổi).
COPY Backend/pom.xml ./Backend/pom.xml
RUN mvn -f Backend/pom.xml -B -q dependency:go-offline || true

COPY Backend/config ./Backend/config
COPY Backend/src ./Backend/src

# -DskipTests: test cần MySQL thực qua Testcontainers (R-05 quyết định 4, doc/15-kien-truc-backend.md
# mục 1) - không chạy được trong lớp build của image (không có Docker-trong-Docker ở đây). Test đã
# chạy ở CI (.github/workflows/backend-ci.yml) và "mvn verify" trên máy dev trước khi build image -
# xem quy trình triển khai ở doc/14-devops-trien-khai.md mục 8.
# -Dspotless.check.skip / -Dcheckstyle.skip: checkout Windows (autocrlf) có file .java CRLF, Spotless trong
# container đòi LF -> báo hàng trăm vi phạm giả. Đây là lint, CI Linux (mvn verify) vẫn chạy cả hai.
RUN mvn -f Backend/pom.xml -B -q -DskipTests -Dspotless.check.skip=true -Dcheckstyle.skip=true clean package

# ---------- Stage 2: runtime (JRE, không Maven/JDK) ----------
# eclipse-temurin:21-jre-alpine - chỉ có JRE (không có compiler/Maven) -> image nhỏ hơn nhiều so
# với dùng lại image build. Alpine (musl) thay vì Debian slim: nhỏ hơn, đủ cho một jar Spring Boot
# thuần (không dùng thư viện native cần glibc). Đã pull và xác nhận tồn tại trên Docker Hub.
FROM eclipse-temurin:21-jre-alpine
WORKDIR /app

# ttf-dejavu: font Unicode để dựng PDF phiếu kết quả có dấu tiếng Việt (Task 5). Font dựng sẵn
# trong PDF (Helvetica...) dùng bảng mã WinAnsi, không có dấu tiếng Việt - thiếu font thì
# service/impl/PdfPrintRenderer trả 503 chứ không âm thầm xuất phiếu mất dấu.
RUN apk add --no-cache ttf-dejavu

# Chạy bằng user thường, không phải root (không có lý do cần root: chỉ chạy 1 jar, không bind port <1024).
# UID/GID CỐ ĐỊNH dạng số (10001): k8s "runAsNonRoot: true" (deploy/overlays/hardened) chỉ kiểm được
# khi USER là số - với tên "app" kubelet từ chối tạo container ("image has non-numeric user").
RUN addgroup -S -g 10001 app && adduser -S -u 10001 -G app app
COPY --from=build /build/Backend/target/ris-backend-*.jar /app/app.jar
# /app/logs: logback-spring.xml ghi logs/client-errors.* theo đường dẫn tương đối (WORKDIR /app, gốc
# root) - thiếu thư mục này thì user "app" không tạo được và backend crash lúc khởi động. Ở profile
# "prod" log chỉ ra stdout, thư mục này không dùng tới (và là emptyDir vì root filesystem chỉ đọc).
RUN mkdir -p /app/logs && chown 10001:10001 /app/app.jar /app/logs
USER 10001:10001

# JVM theo giới hạn bộ nhớ của container (cgroup) thay vì RAM của cả node:
#   MaxRAMPercentage=75  -> heap tối đa 75% memory limit, chừa phần còn lại cho metaspace/thread/NIO.
#   ExitOnOutOfMemoryError -> hết heap thì thoát hẳn để kubelet khởi động lại pod, không treo nửa sống.
# Ghi đè được qua biến môi trường JAVA_TOOL_OPTIONS trong manifest nếu cần.
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError -Djava.io.tmpdir=/tmp"

# Nhãn OCI: truy ngược image đang chạy về đúng commit (CI truyền --build-arg, xem build-images.yml).
ARG VCS_REF=unknown
ARG VERSION=dev
LABEL org.opencontainers.image.title="ris-backend" \
      org.opencontainers.image.description="VR-RIS PACS - RIS backend (Spring Boot)" \
      org.opencontainers.image.revision="${VCS_REF}" \
      org.opencontainers.image.version="${VERSION}"

# 8080: API (qua nginx/Ingress). 9091: cổng quản trị actuator (probe + Prometheus) - CHỈ profile "prod"
# mở cổng này (application-prod.yml), không bao giờ đưa ra ngoài cụm.
EXPOSE 8080 9091

# Không đặt HEALTHCHECK ở đây: k8s dùng readiness/liveness probe riêng vào
# /api/v1/actuator/health/{readiness,liveness} (deploy/k8s/22-backend.yaml) - đặt cả hai
# nơi sẽ trùng lặp và dễ lệch nhau khi đổi một bên. Chỉ dùng cho "docker run" đơn lẻ (deploy/compose/).
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
