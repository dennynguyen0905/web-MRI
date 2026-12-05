# Dung du lieu demo AI cho 2 ca MRI so nao cua RIS (BN2608650, BN2608680) tren Orthanc cua MAY NAY.
# Can: Orthanc dang chay (docker compose ... up -d), .venv cua inference-server da cai (xem README.md).
# Chay tu bat ky dau:  ai-panel\inference-server\tools\setup_demo.ps1
# Ca da gan roi thi bo qua (chay lai khong nhan doi). Gan lai: import_msd_brats.py --remove-from-study <uid>.
param(
    [string]$Orthanc = 'http://localhost:8042',
    [string]$DataDir = (Join-Path $env:USERPROFILE 'vr-ris-data\msd')   # NGOAI repo (AGENTS.md muc 3)
)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$py = Join-Path $root '.venv\Scripts\python.exe'
if (-not (Test-Path $py)) { Write-Error "Chua co .venv - xem ai-panel\inference-server\README.md muc 'Cai dat'." }
$env:PYTHONIOENCODING = 'utf-8'

try { Invoke-RestMethod "$Orthanc/system" | Out-Null }
catch { Write-Error "Khong noi duoc Orthanc o $Orthanc. Da chay 'docker compose -f deploy/compose/docker-compose.full.yml up -d' chua?" }

Write-Host "== 1/2 Tai 2 ca u nao cong khai (MSD, ~22 MB) ve $DataDir"
& $py -I (Join-Path $PSScriptRoot 'fetch_msd_brats.py') --out $DataDir --cases BRATS_001 BRATS_002
if ($LASTEXITCODE) { exit $LASTEXITCODE }

# UID + ma/ten BN GIA khop seed cua RIS (Frontend/src/shared/api/mock/seed.ts)
$cases = @(
    @{ Uid = '1.2.826.0.1.3680043.8.498.10000007'; Case = 'BRATS_001'; Pid = 'BN2608650'; Name = 'Nguyen^Thi Ngoc Anh' },
    @{ Uid = '1.2.826.0.1.3680043.8.498.10000008'; Case = 'BRATS_002'; Pid = 'BN2608680'; Name = 'Tran^Minh Khang' }
)
Write-Host "== 2/2 Day vao Orthanc"
foreach ($c in $cases) {
    Write-Host "-- $($c.Pid) <- $($c.Case)"
    & $py (Join-Path $PSScriptRoot 'import_msd_brats.py') --images (Join-Path $DataDir 'imagesTr') --case $c.Case `
        --orthanc $Orthanc --into-study $c.Uid --patient-id $c.Pid --patient-name $c.Name --study-date 20261108
    # exit 1 tu "da gan roi" la binh thuong khi chay lai
}
Write-Host "Xong. Bat dich vu AI (run.ps1) roi mo http://localhost:8090 -> ca BN2608650 / BN2608680 -> Xem anh."
