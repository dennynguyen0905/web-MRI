# VR-RIS PACS - ris-migrations: Flyway + toàn bộ database/migrations, chạy như initContainer "db-migrate"
# của ris-backend ở môi trường staging/production (deploy/overlays/hardened). Xem doc/19 mục 5.
#
# Vì sao tách ảnh riêng thay vì để backend tự chạy Flyway (như profile k8s của cụm demo):
#   - Backend production chạy bằng user MySQL chỉ có quyền DML (ris_app); quyền DDL chỉ nằm ở bước này.
#   - Migration lỗi thì pod dừng ngay ở initContainer, container backend bản mới không bao giờ lên,
#     rolling update dừng lại và bản cũ tiếp tục phục vụ (maxUnavailable: 0).
#
# BUILD CONTEXT LÀ GỐC REPO, giống hai Dockerfile kia:
#   docker build -f deploy/docker/migrations.Dockerfile -t vrris/ris-migrations:dev .
#
# Cùng tag "flyway/flyway:11" với database/docker-compose.yml - một phiên bản Flyway cho mọi môi trường.
# [LƯU Ý] Ảnh này nối jdbc:mysql bằng driver MariaDB (xem chú thích trong database/docker-compose.yml):
# URL phải dùng useSsl=true&trustServerCertificate=true, KHÔNG dùng sslMode=... (bị bỏ qua -> không TLS).
FROM flyway/flyway:11

# Chỉ giữ driver MariaDB (cái duy nhất ảnh này dùng để nối MySQL, xem trên). Bỏ driver/thư viện của các CSDL
# khác (Couchbase, Cassandra, Mongo, Snowflake, Oracle, ...) và Netty đi kèm: không dùng tới, nhưng mang
# lỗ hổng CRITICAL (Trivy 2026-12-25: CVE-2026-75595 trong netty-handler) và làm ảnh nặng thêm hàng trăm MB.
# Script /flyway/flyway nạp classpath theo wildcard nên thư mục rỗng/không tồn tại không gây lỗi.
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

# ENTRYPOINT của ảnh gốc là "flyway"; mặc định chạy migrate.
CMD ["migrate"]
