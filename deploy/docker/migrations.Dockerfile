# VR-RIS PACS - ris-migrations: Flyway + toan bo database/migrations, chay nhu initContainer "db-migrate"
# cua ris-backend o moi truong staging/production (deploy/overlays/hardened). Xem doc/19 muc 5.
#
# Vi sao tach anh rieng thay vi de backend tu chay Flyway (nhu profile k8s cua cum demo):
#   - Backend production chay bang user MySQL chi co quyen DML (ris_app); quyen DDL chi nam o buoc nay.
#   - Migration loi thi pod dung ngay o initContainer, container backend ban moi khong bao gio len,
#     rolling update dung lai va ban cu tiep tuc phuc vu (maxUnavailable: 0).
#
# BUILD CONTEXT LA GOC REPO, giong hai Dockerfile kia:
#   docker build -f deploy/docker/migrations.Dockerfile -t vrris/ris-migrations:dev .
#
# Cung tag "flyway/flyway:11" voi database/docker-compose.yml - mot phien ban Flyway cho moi moi truong.
# [LUU Y] Anh nay noi jdbc:mysql bang driver MariaDB (xem chu thich trong database/docker-compose.yml):
# URL phai dung useSsl=true&trustServerCertificate=true, KHONG dung sslMode=... (bi bo qua -> khong TLS).
FROM flyway/flyway:11

# Chi giu driver MariaDB (cai duy nhat anh nay dung de noi MySQL, xem tren). Bo driver/thu vien cua cac CSDL
# khac (Couchbase, Cassandra, Mongo, Snowflake, Oracle, ...) va Netty di kem: khong dung toi, nhung mang
# lo hong CRITICAL (Trivy 2026-12-25: CVE-2026-75595 trong netty-handler) va lam anh nang them hang tram MB.
# Script /flyway/flyway nap classpath theo wildcard nen thu muc rong/khong ton tai khong gay loi.
RUN cd /flyway/drivers \
 && find . -mindepth 1 -maxdepth 1 ! -name 'mariadb-java-client-*.jar' -exec rm -rf {} + \
 && rm -rf /flyway/lib/netty

COPY database/migrations /flyway/sql

ENV FLYWAY_LOCATIONS=filesystem:/flyway/sql \
    FLYWAY_CLEAN_DISABLED=true \
    FLYWAY_CONNECT_RETRIES=30 \
    FLYWAY_VALIDATE_MIGRATION_NAMING=true

ARG VCS_REF=unknown
ARG VERSION=dev
LABEL org.opencontainers.image.title="ris-migrations" \
      org.opencontainers.image.description="VR-RIS PACS - Flyway migrations (database/migrations)" \
      org.opencontainers.image.revision="${VCS_REF}" \
      org.opencontainers.image.version="${VERSION}"

# ENTRYPOINT cua anh goc la "flyway"; mac dinh chay migrate.
CMD ["migrate"]
