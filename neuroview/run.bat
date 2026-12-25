@echo off
chcp 65001 >nul
setlocal EnableExtensions
title NeuroView 108 - Web AI Nội bộ

set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"

pushd "%ROOT%" >nul 2>&1
if errorlevel 1 (
    echo [LỖI] Không thể chuyển vào thư mục dự án: "%ROOT%"
    pause
    exit /b 1
)

set "ARG1=%~1"
if /I "%ARG1%"=="/?" goto :show_help
if /I "%ARG1%"=="-h" goto :show_help
if /I "%ARG1%"=="--help" goto :show_help
if /I "%ARG1%"=="help" goto :show_help

set "WEB_PORT=8899"
if not "%ARG1%"=="" set "WEB_PORT=%ARG1%"

set "VENV_DIR=%LOCALAPPDATA%\NeuroView\venv_ai"
set "VENV_PY=%VENV_DIR%\Scripts\python.exe"
set "SERVER_PY=%ROOT%\desktop\chay_thu_web.py"
set "TARGET_URL=http://127.0.0.1:%WEB_PORT%"

echo ============================================================
echo   NeuroView 108 - Web chức năng AI nội bộ
echo   Dự án  : %ROOT%
echo   Venv AI: %VENV_DIR%
echo ============================================================
echo.

rem Bản giao diện dựng từ mã nguồn OHIF ở C:\ohif_build được chay_thu_web.py tự nhận.
set "CO_GIAO_DIEN="
if exist "C:\ohif_build\OHIF_Viewers\platform\app\dist\index.html" set "CO_GIAO_DIEN=1"
if defined NEUROVIEW_GIAO_DIEN if exist "%NEUROVIEW_GIAO_DIEN%\index.html" set "CO_GIAO_DIEN=1"
if not defined CO_GIAO_DIEN if not exist "%ROOT%\desktop\giao_dien\index.html" (
    if not exist "%ROOT%\..\..\..\AI\desktop\giao_dien\index.html" (
        echo [LỖI] Không tìm thấy "desktop\giao_dien\index.html".
        echo       Hãy kiểm tra lại thư mục desktop\giao_dien\ hoặc đặt biến NEUROVIEW_GIAO_DIEN.
        goto :exit_fail
    )
)

if not exist "%SERVER_PY%" (
    echo [LỖI] Không tìm thấy "%SERVER_PY%".
    goto :exit_fail
)

call :detect_local_ai_python
if defined VENV_PY goto :venv_ready

set "VENV_PY=%VENV_DIR%\Scripts\python.exe"
if exist "%VENV_PY%" goto :venv_ready

echo [CÀI ĐẶT] Chưa có môi trường AI tại "%VENV_DIR%".
echo           Đang tạo venv cục bộ trên ổ NTFS và cài đặt thư viện AI...
echo.
call :find_python
if errorlevel 1 goto :exit_fail

for %%P in ("%VENV_DIR%\..") do if not exist "%%~fP" mkdir "%%~fP"
%PYTHON_CMD% -m venv "%VENV_DIR%"
if errorlevel 1 (
    echo [LỖI] Không thể tạo môi trường ảo Python tại "%VENV_DIR%".
    goto :exit_fail
)

nvidia-smi >nul 2>&1
if not errorlevel 1 (
    echo [PHẦN CỨNG] Phát hiện GPU NVIDIA — đang cài đặt PyTorch CUDA...
    "%VENV_PY%" -m pip install torch torchvision --index-url https://download.pytorch.org/whl/cu128
    "%VENV_PY%" -m pip install numpy scipy tifffile scikit-image pyjpegls monai nibabel pydicom highdicom SimpleITK dcm2niix einops pillow uvicorn starlette
) else (
    echo [PHẦN CỨNG] Không thấy GPU NVIDIA — đang cài đặt PyTorch CPU...
    "%VENV_PY%" -m pip install torch==2.6.0+cpu torchvision==0.21.0 numpy==1.26.4 scipy==1.17.1 tifffile==2026.3.3 scikit-image==0.26.0 pyjpegls==1.4.0 monai==1.4.0 nibabel==5.4.2 pydicom==3.0.2 highdicom==0.29.1 SimpleITK==2.5.8 dcm2niix==1.0.20261029 einops==0.8.2 pillow==13.0.0 uvicorn starlette --extra-index-url https://download.pytorch.org/whl/cpu
)
if errorlevel 1 (
    echo [LỖI] Cài đặt thư viện AI thất bại.
    goto :exit_fail
)
echo.
echo [HOÀN TẤT] Đã cài đặt xong môi trường AI.
echo.

:venv_ready
if not exist "%ROOT%\desktop\du_lieu\BraTS-GLI-01748-000.json" (
    set "TARGET_URL=http://127.0.0.1:%WEB_PORT%/local"
)

echo [ĐỊA CHỈ] %TARGET_URL%
echo.

call :check_port %WEB_PORT%
if "%PORT_BUSY%"=="1" (
    echo [THÔNG BÁO] Cổng %WEB_PORT% đang hoạt động sẵn. Đang mở trình duyệt...
    start "" "%TARGET_URL%"
    goto :exit_pause_ok
)

call :open_browser_when_ready %WEB_PORT% "%TARGET_URL%" 30
echo Đang khởi động máy chủ Web AI nội bộ... ^(Bấm Ctrl+C để dừng^)
echo.

set "PYTHONIOENCODING=utf-8"
"%VENV_PY%" "%SERVER_PY%" --cong %WEB_PORT%
set "WEB_ERR=%errorlevel%"
if not "%WEB_ERR%"=="0" (
    echo.
    echo [LỖI] Máy chủ web dừng với mã lỗi %WEB_ERR%.
    goto :exit_fail
)
goto :exit_ok

:show_help
echo Cách dùng: run.bat [cổng]
echo.
echo   ^(không tham số^)  Khởi động web AI nội bộ trên cổng mặc định 8899
echo   ^<cổng^>           Khởi động web AI nội bộ trên cổng tùy chọn ^(ví dụ: run.bat 8900^)
echo   --help, /?       Hiển thị hướng dẫn này
echo.
echo Môi trường Python AI được đặt cục bộ tại:
echo   %LOCALAPPDATA%\NeuroView\venv_ai
echo.
goto :exit_ok

:detect_local_ai_python
set "VENV_PY="
set "CPU_FALLBACK_PY="
rem Môi trường và model của ai-panel\inference-server trong cùng repo: dùng lại, khỏi tải vài GB thư viện.
set "REPO_AI=%ROOT%\..\ai-panel\inference-server"
if not defined NEUROVIEW_MODEL if not exist "%ROOT%\model_brats_gli_dice0.9017.pt" if exist "%REPO_AI%\models\model_brats_gli_dice0.9017.pt" set "NEUROVIEW_MODEL=%REPO_AI%\models\model_brats_gli_dice0.9017.pt"
if exist "%REPO_AI%\.venv\Scripts\python.exe" (
    set "VENV_PY=%REPO_AI%\.venv\Scripts\python.exe"
    echo [MÔI TRƯỜNG] Dùng lại môi trường AI của ai-panel\inference-server
    exit /b 0
)
for %%P in (
    "%LOCALAPPDATA%\Programs\Python\Python313\python.exe"
    "%LOCALAPPDATA%\Programs\Python\Python312\python.exe"
    "%LOCALAPPDATA%\Programs\Python\Python311\python.exe"
) do (
    if exist %%P (
        %%P -c "import torch, monai, nibabel, pydicom, highdicom, SimpleITK, einops; assert torch.cuda.is_available()" >nul 2>&1
        if not errorlevel 1 (
            set "VENV_PY=%%~P"
            echo [PHẦN CỨNG] Đã kích hoạt GPU CUDA cục bộ với %%~P
            exit /b 0
        )
        if not defined CPU_FALLBACK_PY (
            %%P -c "import torch, monai, nibabel, pydicom, highdicom, SimpleITK, einops" >nul 2>&1
            if not errorlevel 1 set "CPU_FALLBACK_PY=%%~P"
        )
    )
)
if defined CPU_FALLBACK_PY (
    set "VENV_PY=%CPU_FALLBACK_PY%"
    echo [PHẦN CỨNG] Dùng môi trường Python cục bộ ^(CPU^) với %VENV_PY%
)
exit /b 0

:find_python
set "PYTHON_CMD="
python --version >nul 2>&1
if not errorlevel 1 (
    set "PYTHON_CMD=python"
    exit /b 0
)
py -3 --version >nul 2>&1
if not errorlevel 1 (
    set "PYTHON_CMD=py -3"
    exit /b 0
)
echo [LỖI] Không tìm thấy Python 3 trong PATH.
echo       Hãy cài Python 3.12 ^(https://www.python.org/downloads/^) và bật "Add Python to PATH".
exit /b 1

:check_port
set "PORT_BUSY=0"
set "NV_CHECK_PORT=%~1"
powershell -NoProfile -Command "$p=[int]$env:NV_CHECK_PORT; if([Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners() | Where-Object { $_.Port -eq $p }){ exit 0 } else { exit 1 }" >nul 2>&1
if not errorlevel 1 set "PORT_BUSY=1"
exit /b 0

:open_browser_when_ready
set "NV_WAIT_PORT=%~1"
set "NV_WAIT_URL=%~2"
set "NV_WAIT_MAX=%~3"
start "" /min powershell -NoProfile -WindowStyle Hidden -Command "$p=[int]$env:NV_WAIT_PORT; $u=$env:NV_WAIT_URL; $m=[int]$env:NV_WAIT_MAX; for($i=0;$i -lt $m;$i++){ if([Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners() | Where-Object { $_.Port -eq $p }){ Start-Sleep -Milliseconds 500; Start-Process $u; break }; Start-Sleep -Seconds 1 }"
exit /b 0

:exit_pause_ok
echo.
pause
:exit_ok
popd >nul 2>&1
endlocal
exit /b 0

:exit_fail
echo.
pause
popd >nul 2>&1
endlocal
exit /b 1
