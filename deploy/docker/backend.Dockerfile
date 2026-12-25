# VR-RIS PACS - ris-backend (Spring Boot). Xem doc/14-devops-trien-khai.md muc 3.
#
# BUILD CONTEXT PHAI LA GOC REPO (khong phai Backend/), vi stage build can COPY ca Backend/ va
# database/migrations/ (maven-resources-plugin trong Backend/pom.xml tham chieu ../database/migrations
# tu basedir Backend/ - xem doc/14-devops-trien-khai.md muc 5 va Backend/pom.xml):
#
#   docker build -f deploy/docker/backend.Dockerfile -t vrris/ris-backend:dev .
#
# (chay tu goc repo, cung cap "." la context - KHONG chay "docker build ." trong Backend/)

# ---------- Stage 1: build (Maven + JDK 21) ----------
# maven:3.9.9-eclipse-temurin-21 - ban chinh thuc cua Maven kem san JDK 21 (khop java.version=21 o
# Backend/pom.xml). Da pull va xac nhan ton tai tren Docker Hub trong phien lam viec nay.
FROM maven:3.10.2-eclipse-temurin-27 AS build
WORKDIR /build

# database/migrations truoc khi copy Backend/ de tang cache: migration doi it hon pom.xml/src.
COPY database/migrations ./database/migrations

# pom.xml truoc src/ de tang layer cache dependency (chi tai lai khi pom.xml doi).
COPY Backend/pom.xml ./Backend/pom.xml
RUN mvn -f Backend/pom.xml -B -q dependency:go-offline || true

COPY Backend/config ./Backend/config
COPY Backend/src ./Backend/src

# -DskipTests: test can MySQL thuc qua Testcontainers (R-05 quyet dinh 4, doc/15-kien-truc-backend.md
# muc 1) - khong chay duoc trong lop build cua image (khong co Docker-trong-Docker o day). Test da
# chay o CI (.github/workflows/backend-ci.yml) va "mvn verify" tren may dev truoc khi build image -
# xem quy trinh trien khai o doc/14-devops-trien-khai.md muc 8.
# -Dspotless.check.skip / -Dcheckstyle.skip: checkout Windows (autocrlf) co file .java CRLF, Spotless trong
# container doi LF -> bao hang tram vi pham gia. Day la lint, CI Linux (mvn verify) van chay ca hai.
RUN mvn -f Backend/pom.xml -B -q -DskipTests -Dspotless.check.skip=true -Dcheckstyle.skip=true clean package

# ---------- Stage 2: runtime (JRE, khong Maven/JDK) ----------
# eclipse-temurin:21-jre-alpine - chi co JRE (khong co compiler/Maven) -> image nho hon nhieu so
# voi dung lai image build. Alpine (musl) thay vi Debian slim: nho hon, du cho mot jar Spring Boot
# thuan (khong dung thu vien native can glibc). Da pull va xac nhan ton tai tren Docker Hub.
FROM eclipse-temurin:21-jre-alpine
WORKDIR /app

# ttf-dejavu: font Unicode de dung PDF phieu ket qua co dau tieng Viet (Task 5). Font dung san
# trong PDF (Helvetica...) dung bang ma WinAnsi, khong co dau tieng Viet - thieu font thi
# service/impl/PdfPrintRenderer tra 503 chu khong am tham xuat phieu mat dau.
RUN apk add --no-cache ttf-dejavu

# Chay bang user thuong, khong phai root (khong co ly do can root: chi chay 1 jar, khong bind port <1024).
# UID/GID CO DINH dang so (10001): k8s "runAsNonRoot: true" (deploy/overlays/hardened) chi kiem duoc
# khi USER la so - voi ten "app" kubelet tu choi tao container ("image has non-numeric user").
RUN addgroup -S -g 10001 app && adduser -S -u 10001 -G app app
COPY --from=build /build/Backend/target/ris-backend-*.jar /app/app.jar
# /app/logs: logback-spring.xml ghi logs/client-errors.* theo duong dan tuong doi (WORKDIR /app, goc
# root) - thieu thu muc nay thi user "app" khong tao duoc va backend crash luc khoi dong. O profile
# "prod" log chi ra stdout, thu muc nay khong dung toi (va la emptyDir vi root filesystem chi doc).
RUN mkdir -p /app/logs && chown 10001:10001 /app/app.jar /app/logs
USER 10001:10001

# JVM theo gioi han bo nho cua container (cgroup) thay vi RAM cua ca node:
#   MaxRAMPercentage=75  -> heap toi da 75% memory limit, chua phan con lai cho metaspace/thread/NIO.
#   ExitOnOutOfMemoryError -> het heap thi thoat han de kubelet khoi dong lai pod, khong treo nua song.
# Ghi de duoc qua bien moi truong JAVA_TOOL_OPTIONS trong manifest neu can.
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError -Djava.io.tmpdir=/tmp"

# Nhan OCI: truy nguoc image dang chay ve dung commit (CI truyen --build-arg, xem build-images.yml).
ARG VCS_REF=unknown
ARG VERSION=dev
LABEL org.opencontainers.image.title="ris-backend" \
      org.opencontainers.image.description="VR-RIS PACS - RIS backend (Spring Boot)" \
      org.opencontainers.image.revision="${VCS_REF}" \
      org.opencontainers.image.version="${VERSION}"

# 8080: API (qua nginx/Ingress). 9091: cong quan tri actuator (probe + Prometheus) - CHI profile "prod"
# mo cong nay (application-prod.yml), khong bao gio dua ra ngoai cum.
EXPOSE 8080 9091

# Khong dat HEALTHCHECK o day: k8s dung readiness/liveness probe rieng vao
# /api/v1/actuator/health/{readiness,liveness} (deploy/k8s/22-backend.yaml) - dat ca hai
# noi se trung lap va de lech nhau khi doi mot ben. Chi dung cho "docker run" don le (deploy/compose/).
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
