# -*- mode: python ; coding: utf-8 -*-
#
# Dong bang chay_ai.py thanh mot chuong trinh chay duoc, khong can cai Python.
#
# Ba thu bat buoc phai nhet tay vao, PyInstaller khong tu tim ra:
#   1. Trong so cua HD-BET  — mac dinh no tim o ~/hd-bet_params va TU TAI VE neu
#      thieu. May benh vien khong co mang.
#   2. dcm2niix.exe         — la tep chay, khong phai module Python.
#   3. Cac lop mang cua nnU-Net — nnU-Net tim lop theo TEN luc chay, nen tinh
#      theo ma nguon thi khong thay module nao ca.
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

# --- Phan tien xu ly anh tho ---
for goi in ('nnunetv2', 'dynamic_network_architectures', 'batchgenerators',
            'acvl_utils', 'HD_BET'):
    hiddenimports += collect_submodules(goi)
    datas += collect_data_files(goi)

# SimpleITK di kem thu vien dong cua rieng no.
datas += collect_data_files('SimpleITK')
hiddenimports += ['SimpleITK', 'sitkUtilities']

# dcm2niix: chep ca thu muc, vi dcm2niix.exe con can may tep .dll di kem.
import dcm2niix                                                  # noqa: E402
_thu_muc_dcm2niix = Path(dcm2niix.__file__).parent
for f in _thu_muc_dcm2niix.iterdir():
    if f.suffix.lower() in ('.exe', '.dll'):
        binaries.append((str(f), 'dcm2niix'))

# Trong so HD-BET (~120 MB). `tien_xu_ly._thu_muc_trong_so()` tro vao day.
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
