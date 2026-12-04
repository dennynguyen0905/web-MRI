# Bat dich vu suy luan AI cuc bo (GPU). Chay tu bat ky dau:  ai-panel\inference-server\run.ps1
# Cau hinh bang bien moi truong (xem app/config.py): ORTHANC_URL, AI_MODEL_PATH, AI_DEVICE, AI_PORT ...
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$py = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
if (-not (Test-Path $py)) {
    Write-Error "Chua co .venv. Xem README.md muc 'Cai dat' (python -m venv .venv ...)."
}
$env:PYTHONWARNINGS = 'ignore'        # pynvml deprecation cua torch, vo hai
& $py -m app
