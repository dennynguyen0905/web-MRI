#!/usr/bin/env bash
# Deploy VR-RIS PACS lên staging/prod: render overlay với image theo tag -> kiểm -> apply -> chờ rollout
# -> smoke test -> tự rollback Deployment nếu hỏng. Dùng chung cho người và cho CI (.github/workflows/deploy.yml).
# Quy trình đầy đủ: doc/19-van-hanh-production.md mục 8.
#
#   IMAGE_REGISTRY=ghcr.io/<owner> deploy/scripts/deploy.sh staging <tag>
#   IMAGE_REGISTRY=ghcr.io/<owner> deploy/scripts/deploy.sh prod    <tag> --yes
#
# <tag> phải là tag BẤT BIẾN: SHA commit (sha-abc1234) hoặc version (v1.2.0) - "latest"/"main" bị từ chối.
#
# Biến môi trường:
#   IMAGE_REGISTRY  (bắt buộc) nơi chứa 3 image ris-backend, ris-frontend, ris-migrations.
#   SMOKE_URL       URL công khai để smoke test thêm qua Ingress (vd https://ris.benhvien.local).
#   ROLLOUT_TIMEOUT mặc định 10m.
#   DRY_RUN=1       chỉ render + kiểm (kubectl apply --dry-run=server), không đổi gì trên cụm.
#
# [LƯU Ý] Rollback chỉ lùi Deployment (code). Migration đã chạy KHÔNG được lùi - mọi migration phải tương
# thích ngược với bản code trước (expand/contract, doc/19 mục 5.3).
set -euo pipefail

ENV_NAME="${1:?Cach dung: deploy.sh <staging|prod> <image-tag> [--yes]}"
TAG="${2:?Thieu image tag}"
ASSUME_YES="${3:-}"
ROLLOUT_TIMEOUT="${ROLLOUT_TIMEOUT:-10m}"
: "${IMAGE_REGISTRY:?Dat IMAGE_REGISTRY, vd ghcr.io/<owner>}"

case "$ENV_NAME" in
  staging) NS=vr-ris-staging ;;
  prod)    NS=vr-ris ;;
  *) echo "Moi truong khong hop le: $ENV_NAME (staging|prod)" >&2; exit 2 ;;
esac
# Danh sách CHO PHÉP (không phải danh sách cấm): tag động như latest/main/tên nhánh đều bị từ chối, và tag được
# ghi vào kustomization.yaml bên dưới nên không được chứa ký tự lạ.
if [[ ! "$TAG" =~ ^(sha-[0-9a-f]{7,40}|v[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?)$ ]]; then
  echo "Tag '$TAG' khong bat bien - dung sha-<commit> hoac vX.Y.Z" >&2; exit 2
fi

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
OVERLAY="$ROOT/deploy/overlays/$ENV_NAME"

for f in mysql backend; do
  [[ -f "$OVERLAY/secrets/$f.env" ]] || { echo "Thieu $OVERLAY/secrets/$f.env (tao tu $f.env.example)" >&2; exit 2; }
done

CTX="$(kubectl config current-context 2>/dev/null || true)"
[[ -n "$CTX" ]] || { echo "kubectl chua co context - cau hinh KUBECONFIG truoc" >&2; exit 2; }
echo "==> Moi truong: $ENV_NAME | namespace: $NS | context: $CTX | tag: $TAG"
if [[ "$ENV_NAME" == prod && "$ASSUME_YES" != "--yes" ]]; then
  read -r -p "Deploy PRODUCTION len context '$CTX'? Go 'prod' de tiep tuc: " ans
  [[ "$ans" == prod ]] || { echo "Huy."; exit 1; }
fi

# Overlay tạm là ANH EM của thư mục môi trường (deploy/overlays/.render-*): gắn image theo tag mà không
# sửa file đã commit. Không đặt bên trong thư mục môi trường - kustomize báo "cycle detected" khi gốc
# cha chứa gốc con. .gitignore bỏ qua "deploy/overlays/.render-*".
WORK="$(mktemp -d "$ROOT/deploy/overlays/.render-$ENV_NAME-XXXXXX")"
trap 'rm -rf "$WORK"' EXIT
cat > "$WORK/kustomization.yaml" <<EOF
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
resources:
  - ../$ENV_NAME
images:
  - name: vrris/ris-backend
    newName: $IMAGE_REGISTRY/ris-backend
    newTag: $TAG
  - name: vrris/ris-frontend
    newName: $IMAGE_REGISTRY/ris-frontend
    newTag: $TAG
  - name: vrris/ris-migrations
    newName: $IMAGE_REGISTRY/ris-migrations
    newTag: $TAG
EOF

RENDERED="$WORK/rendered.yaml"
kubectl kustomize "$WORK" > "$RENDERED"

# Chặn deploy khi còn giá trị mẫu: host/ClusterIssuer/CORS "change-me" trong manifest, hoặc mật khẩu mẫu
# trong secrets/*.env (Secret trong manifest đã base64 nên kiểm thẳng file nguồn).
if grep -qi "change-me" "$OVERLAY"/secrets/*.env; then
  echo "secrets/*.env con gia tri mau 'change-me':" >&2
  grep -il "change-me" "$OVERLAY"/secrets/*.env >&2
  exit 3
fi
if grep -qi "change-me" "$RENDERED"; then
  echo "Manifest con chuoi 'change-me' (host Ingress, ClusterIssuer hoac CORS):" >&2
  grep -ni "change-me" "$RENDERED" | head -20 >&2
  exit 3
fi

echo "==> Kiem tra phia server (dry-run)"
kubectl apply --dry-run=server -f "$RENDERED" >/dev/null
if [[ "${DRY_RUN:-0}" == 1 ]]; then echo "DRY_RUN=1 - dung o day."; exit 0; fi

# Revision đang chạy TRƯỚC khi apply. "rollout undo" không tham số lùi về revision liền trước, nên nếu lần này
# Deployment không đổi (deploy lại cùng tag) thì nó sẽ lùi nhầm sang bản cũ hơn bản đang chạy tốt.
revision() {
  kubectl -n "$NS" get deployment "$1" --ignore-not-found \
    -o jsonpath='{.metadata.annotations.deployment\.kubernetes\.io/revision}'
}
REV_BACKEND="$(revision ris-backend)"
REV_FRONTEND="$(revision ris-frontend)"

echo "==> Apply"
kubectl apply -f "$RENDERED"

undo() {
  local name="$1" before="$2"
  if [[ -z "$before" ]]; then
    echo "    $name: lan deploy dau tien, khong co ban truoc de lui" >&2
  elif [[ "$(revision "$name")" == "$before" ]]; then
    echo "    $name: khong doi trong lan deploy nay, giu nguyen revision $before" >&2
  else
    kubectl -n "$NS" rollout undo "deployment/$name" --to-revision="$before" || true
    kubectl -n "$NS" rollout status "deployment/$name" --timeout="$ROLLOUT_TIMEOUT" || true
  fi
}

rollback() {
  echo "!!! $1 - rollback Deployment ve revision truoc lan deploy nay" >&2
  undo ris-backend "$REV_BACKEND"
  undo ris-frontend "$REV_FRONTEND"
  echo "Xem nguyen nhan: kubectl -n $NS logs deploy/ris-backend -c db-migrate ; kubectl -n $NS logs deploy/ris-backend" >&2
  exit 1
}

echo "==> Cho rollout"
kubectl -n "$NS" rollout status statefulset/mysql --timeout="$ROLLOUT_TIMEOUT" || rollback "mysql khong Ready"
kubectl -n "$NS" rollout status statefulset/orthanc --timeout="$ROLLOUT_TIMEOUT" || rollback "orthanc khong Ready"
kubectl -n "$NS" rollout status deployment/ris-backend --timeout="$ROLLOUT_TIMEOUT" || rollback "ris-backend khong Ready"
kubectl -n "$NS" rollout status deployment/ris-frontend --timeout="$ROLLOUT_TIMEOUT" || rollback "ris-frontend khong Ready"

echo "==> Smoke test qua port-forward"
PF_PORT=18080
kubectl -n "$NS" port-forward svc/ris-frontend "$PF_PORT:8080" >/dev/null 2>&1 &
PF_PID=$!
trap 'kill $PF_PID 2>/dev/null || true; rm -rf "$WORK"' EXIT
sleep 3
"$ROOT/deploy/scripts/smoke-test.sh" "http://127.0.0.1:$PF_PORT" || rollback "smoke test that bai"

if [[ -n "${SMOKE_URL:-}" ]]; then
  echo "==> Smoke test qua Ingress: $SMOKE_URL"
  "$ROOT/deploy/scripts/smoke-test.sh" "$SMOKE_URL" || rollback "smoke test qua Ingress that bai"
fi

echo "==> XONG: $ENV_NAME @ $TAG"
