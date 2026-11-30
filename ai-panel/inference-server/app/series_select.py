"""Chon 4 chuoi T1 / T1c / T2 / FLAIR trong mot study tren PACS.

Luat phan loai CHEP TU NeuroView (`neuroview/preprocess_dicom.classify/score`), khong viet lai —
chi them buoc bo dau tieng Viet: ca da xu ly co mo ta "T1 sau tiêm thuốc" ma luat goc tim "tiem".
"""
from __future__ import annotations

import unicodedata
from dataclasses import dataclass

from neuroview.preprocess_dicom import AXIAL_HINT, classify, normalize, score

CHUOI = ["t2f", "t1n", "t1c", "t2w"]                      # thu tu kenh luc train
TEN_VIET = {"t1n": "T1", "t1c": "T1 sau tiêm thuốc", "t2w": "T2", "t2f": "T2 FLAIR"}
MIN_INSTANCES = 5                                          # nhu `survey` goc: it hon thi bo


def strip_accents(text: str) -> str:
    text = text.replace("đ", "d").replace("Đ", "D")
    return "".join(c for c in unicodedata.normalize("NFKD", text) if not unicodedata.combining(c))


@dataclass
class SeriesInfo:
    orthanc_id: str
    series_uid: str
    desc: str
    n: int
    thick: float
    contrast_tag: bool

    @property
    def modality(self) -> str | None:
        return classify(strip_accents(self.desc), self.contrast_tag)

    def as_score_dict(self) -> dict:
        return {"n": self.n, "axial": bool(AXIAL_HINT.search(normalize(strip_accents(self.desc)))),
                "thick": self.thick}


def select_four(series: list[SeriesInfo]) -> tuple[dict[str, SeriesInfo], list[str]]:
    """Tra ve (chon duoc, thieu). `thieu` la danh sach ma chuoi ('t1c'...) khong tim thay."""
    found: dict[str, list[SeriesInfo]] = {}
    for s in series:
        if s.n < MIN_INSTANCES:
            continue
        mod = s.modality
        if mod:
            found.setdefault(mod, []).append(s)
    chon = {m: max(v, key=lambda s: score(s.as_score_dict())) for m, v in found.items() if m in CHUOI}
    thieu = [m for m in CHUOI if m not in chon]
    return chon, thieu


def thieu_thong_bao(thieu: list[str]) -> str:
    return "Ca này thiếu chuỗi " + ", ".join(TEN_VIET[m] for m in thieu) + \
           ". Model cần đủ bốn chuỗi T1, T1 sau tiêm thuốc, T2 và T2 FLAIR."
