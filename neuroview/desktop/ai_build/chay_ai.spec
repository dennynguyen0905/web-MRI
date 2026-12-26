# -*- mode: python ; coding: utf-8 -*-
#
# Đóng băng chay_ai.py thành một chương trình chạy được, không cần cài Python.
#
# Ba thứ bắt buộc phải nhét tay vào, PyInstaller không tự tìm ra:
#   1. Trọng số của HD-BET  — mặc định nó tìm ở ~/hd-bet_params và TỰ TẢI VỀ nếu
#      thiếu. Máy bệnh viện không có mạng.
#   2. dcm2niix.exe         — là tệp chạy, không phải module Python.
#   3. Các lớp mạng của nnU-Net — nnU-Net tìm lớp theo TÊN lúc chạy, nên tĩnh
#      theo mã nguồn thì không thấy module nào cả.
import os
from pathlib import Path

from PyInstaller.utils.hooks import collect_data_files, collect_submodules

GOC = Path(os.getcwd()).resolve()

datas = []
binaries = []
hiddenimports = [
    'infer_brats', 'nifti_to_seg', 'nifti_to_dicom', 'make_dicomjson',
    'tien_xu_ly', 'preprocess_dicom',
]

datas += collect_data_files('monai')
datas += collect_data_files('highdicom')
datas += collect_data_files('pydicom')
hiddenimports += collect_submodules('monai')

# --- Phần tiền xử lý ảnh thô ---
for goi in ('nnunetv2', 'dynamic_network_architectures', 'batchgenerators',
            'acvl_utils', 'HD_BET'):
    hiddenimports += collect_submodules(goi)
    datas += collect_data_files(goi)

# SimpleITK đi kèm thư viện động của riêng nó.
datas += collect_data_files('SimpleITK')
hiddenimports += ['SimpleITK', 'sitkUtilities']

# dcm2niix: chép cả thư mục, vì dcm2niix.exe còn cần mấy tệp .dll đi kèm.
import dcm2niix                                                  # noqa: E402
_thu_muc_dcm2niix = Path(dcm2niix.__file__).parent
for f in _thu_muc_dcm2niix.iterdir():
    if f.suffix.lower() in ('.exe', '.dll'):
        binaries.append((str(f), 'dcm2niix'))

# Trọng số HD-BET (~120 MB). `tien_xu_ly._thu_muc_trong_so()` trỏ vào đây.
_trong_so = Path(os.path.expanduser('~')) / 'hd-bet_params' / 'release_2.0.0'
if _trong_so.is_dir():
    for f in _trong_so.rglob('*'):
        if f.is_file():
            datas.append((str(f), str(Path('hd_bet_params') / 'release_2.0.0'
                                      / f.parent.relative_to(_trong_so))))
else:
    raise SystemExit(f'Khong thay trong so HD-BET o {_trong_so}')


a = Analysis(
    ['chay_ai.py'],
    pathex=['E:/MRI_Project/inference', 'E:/MRI_Project/ohif'],
    binaries=binaries,
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=['tkinter'],
    noarchive=False,
    optimize=0,
)
pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name='chay_ai',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    console=True,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
)
coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=True,
    upx_exclude=[],
    name='chay_ai',
)
