"""Tu mask + xac suat cua model -> chi so the tich + `AiFinding` + noi dung nhap 5 truong bao cao.

Thuan Python, khong import torch/ITK — de test duoc nhanh. Ket qua map dung `ai_finding`
(doc/11 muc 3.2) va `AiFinding` trong `ai-panel/src/types/aiAnalysis.ts`.

Hai dieu can nho khi doc ket qua:
  * `confidence` o day la XAC SUAT TRUNG BINH cua model tren cac voxel no tu danh dau vung do —
    KHONG phai do tin cay chan doan da hieu chinh (doc/11 muc 1.2, 7). Panel chi hien muc Thap/TB/Cao.
  * Cac con so the tich la UOC LUONG cua model tren luoi 1 mm; ban nhap luon ghi ro de bac si kiem lai.
"""
from __future__ import annotations

import numpy as np

# Duoi nguong nay (mL) coi la nhieu, khong dua thanh "nhan AI de xuat". Van nam trong SEG.
MIN_REGION_ML = 0.1


def region_stats(seg: np.ndarray, probs: np.ndarray, zooms: tuple[float, float, float]) -> dict:
    """seg: nhan BraTS 0..3; probs: [3,...] xac suat sigmoid (WT, TC, ET); zooms: mm tren luoi suy luan."""
    voxel_ml = float(np.prod(zooms)) / 1000.0
    masks = {
        "wt": np.isin(seg, (1, 2, 3)),
        "tc": np.isin(seg, (1, 3)),
        "et": seg == 3,
    }
    out: dict = {"voxel_ml": voxel_ml}
    for idx, (key, m) in enumerate(masks.items()):
        n = int(m.sum())
        out[f"{key}_ml"] = round(n * voxel_ml, 2)
        out[f"{key}_prob"] = float(probs[idx][m].mean()) if n else 0.0
    out["ncr_ml"] = round(int((seg == 1).sum()) * voxel_ml, 2)
    out["ed_ml"] = round(int((seg == 2).sum()) * voxel_ml, 2)
    return out


def _fmt(ml: float) -> str:
    return f"{ml:.1f}".replace(".", ",")      # dau phay thap phan kieu Viet Nam


def draft_text(stats: dict) -> dict[str, str]:
    """5 truong nhap — viet trung tinh, chi neu so do AI uoc luong; bac si la nguoi ket luan."""
    wt, tc, et = stats["wt_ml"], stats["tc_ml"], stats["et_ml"]
    parts = [f"AI phân đoạn vùng bất thường nghi u, tổng thể tích khoảng {_fmt(wt)} mL (WT)"]
    if tc >= MIN_REGION_ML:
        parts.append(f"trong đó lõi u (hoại tử + bắt thuốc, TC) khoảng {_fmt(tc)} mL")
    if et >= MIN_REGION_ML:
        parts.append(f"vùng bắt thuốc (ET) khoảng {_fmt(et)} mL")
    if stats["ncr_ml"] >= MIN_REGION_ML:
        parts.append(f"vùng hoại tử/không bắt thuốc khoảng {_fmt(stats['ncr_ml'])} mL")
    if stats["ed_ml"] >= MIN_REGION_ML:
        parts.append(f"vùng phù quanh u khoảng {_fmt(stats['ed_ml'])} mL")
    return {
        "draft_technique": "MRI sọ não các chuỗi T1, T1 sau tiêm thuốc, T2, T2 FLAIR. "
                           "Phân đoạn tự động bằng model SegResNetDS (huấn luyện trên BraTS 2023).",
        "draft_findings": "; ".join(parts) + ". Các số đo do AI ước lượng, cần bác sĩ đối chiếu ranh giới trên ảnh.",
        "draft_diagnosis": "Có vùng bất thường nghi u (model huấn luyện cho u thần kinh đệm). "
                           "Cần bác sĩ CĐHA đánh giá và đối chiếu lâm sàng.",
        "draft_conclusion": f"Vùng nghi u thể tích khoảng {_fmt(wt)} mL theo phân đoạn AI (chưa được bác sĩ xác nhận).",
        "draft_recommendation": "Bác sĩ kiểm tra lại vùng AI đánh dấu trên các chuỗi xung trước khi dùng số đo.",
    }


def build_findings(stats: dict, seg_sop_instance_uid: str | None) -> list[dict]:
    """Moi vung du lon la mot `AiFinding`; ca ba dung chung mot bo nhap (xem `primaryDraftOf` ben panel)."""
    draft = draft_text(stats)
    rows = [
        ("Toàn bộ vùng nghi u + phù (WT)", "wt"),
        ("Lõi u (TC)", "tc"),
        ("Vùng bắt thuốc (ET)", "et"),
    ]
    findings = []
    for label, key in rows:
        ml = stats[f"{key}_ml"]
        if ml < MIN_REGION_ML:
            continue
        findings.append({
            "label": f"{label}, ~{_fmt(ml)} mL",
            "confidence": round(stats[f"{key}_prob"], 4),
            "seg_sop_instance_uid": seg_sop_instance_uid,
            **draft,
        })
    return findings
