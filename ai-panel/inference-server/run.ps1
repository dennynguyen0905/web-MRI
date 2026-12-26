# Bật dịch vụ suy luận AI cục bộ (GPU). Chạy từ bất kỳ đâu:  ai-panel\inference-server\run.ps1
# Cấu hình bằng biến môi trường (xem app/config.py): ORTHANC_URL, AI_MODEL_PATH, AI_DEVICE, AI_PORT ...
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$py = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
if (-not (Test-Path $py)) {
    Write-Error "Chua co .venv. Xem README.md muc 'Cai dat' (python -m venv .venv ...)."
}
$env:PYTHONWARNINGS = 'ignore'        # cảnh báo deprecation pynvml của torch, vô hại
& $py -m app
