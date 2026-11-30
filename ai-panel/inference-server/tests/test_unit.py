"""Test khong can GPU/PACS: chon chuoi, chi so the tich, noi dung nhap, API (service gia)."""
from __future__ import annotations

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.findings import MIN_REGION_ML, build_findings, region_stats
from app.main import create_app
from app.orthanc import is_valid_uid
from app.series_select import SeriesInfo, select_four
from app.service import Busy, NotEligible


def S(desc, n=100, thick=1.0, ce=False, i="a"):
    return SeriesInfo(orthanc_id=i, series_uid=i, desc=desc, n=n, thick=thick, contrast_tag=ce)


# ---- chon chuoi -----------------------------------------------------------------------------
def test_chon_du_bon_chuoi_ke_ca_mo_ta_tieng_viet_co_dau():
    # Mo ta kieu ca da xu ly cua NeuroView: "tiêm" co dau — luat goc tim "tiem".
    chon, thieu = select_four([S("T1", i="1"), S("T1 sau tiêm thuốc", i="2"), S("T2", i="3"), S("T2 FLAIR", i="4")])
    assert thieu == []
    assert {m: s.orthanc_id for m, s in chon.items()} == {"t1n": "1", "t1c": "2", "t2w": "3", "t2f": "4"}


def test_bo_chuoi_dinh_vi_va_chuoi_it_lat():
    chon, thieu = select_four([S("T1", n=3), S("localizer"), S("DWI"), S("T2 FLAIR")])
    assert set(thieu) == {"t1n", "t1c", "t2w"} and set(chon) == {"t2f"}


def test_thieu_flair_thi_bao_thieu():
    _, thieu = select_four([S("T1"), S("T1 +C", i="2"), S("T2", i="3")])
    assert thieu == ["t2f"]


def test_uu_tien_chuoi_nhieu_lat_hon_khi_trung_loai():
    chon, _ = select_four([S("T2", n=30, i="few"), S("T2", n=160, i="many")])
    assert chon["t2w"].orthanc_id == "many"


# ---- UID (di vao ten tep!) -----------------------------------------------------------------
@pytest.mark.parametrize("uid,ok", [("1.2.826.0.1.3680043.8.498.1", True), ("", False), ("../../etc", False),
                                    ("1.2.3 ", False), ("1." + "2" * 70, False), ("a.b", False)])
def test_uid(uid, ok):
    assert is_valid_uid(uid) is ok


# ---- the tich / nhap -----------------------------------------------------------------------
def _seg():
    seg = np.zeros((20, 20, 20), np.uint8)
    seg[2:12, 2:12, 2:12] = 2          # phu: 1000 voxel
    seg[4:8, 4:8, 4:8] = 1             # hoai tu: 64
    seg[8:10, 8:10, 8:10] = 3          # bat thuoc: 8
    probs = np.full((3, 20, 20, 20), 0.9, np.float32)
    return seg, probs


def test_the_tich_theo_quy_uoc_brats():
    seg, probs = _seg()
    st = region_stats(seg, probs, (1.0, 1.0, 1.0))          # 1 mm^3 = 0,001 mL
    n_wt = int(np.isin(seg, (1, 2, 3)).sum())
    assert st["wt_ml"] == pytest.approx(n_wt / 1000, abs=0.01)
    assert st["tc_ml"] == pytest.approx((64 + 8) / 1000, abs=0.01)    # TC = NCR + ET
    assert st["et_ml"] == pytest.approx(8 / 1000, abs=0.01)
    assert st["wt_prob"] == pytest.approx(0.9)


def test_chi_vung_du_lon_thanh_finding_va_chung_mot_bo_nhap():
    st = {"wt_ml": 10.0, "tc_ml": 4.0, "et_ml": MIN_REGION_ML / 2, "ncr_ml": 1.0, "ed_ml": 6.0,
          "wt_prob": 0.9, "tc_prob": 0.8, "et_prob": 0.7}
    f = build_findings(st, "1.2.3")
    assert [x["label"].split(",")[0] for x in f] == ["Toàn bộ vùng nghi u + phù (WT)", "Lõi u (TC)"]   # ET < nguong
    assert all(x["seg_sop_instance_uid"] == "1.2.3" for x in f)
    assert len({x["draft_findings"] for x in f}) == 1
    assert "10,0 mL" in f[0]["draft_conclusion"]                                  # dau phay kieu Viet Nam


def test_khong_co_vung_nao_thi_khong_co_finding():
    z = {k: 0.0 for k in ("wt_ml", "tc_ml", "et_ml", "ncr_ml", "ed_ml", "wt_prob", "tc_prob", "et_prob")}
    assert build_findings(z, None) == []


# ---- API (service gia) ----------------------------------------------------------------------
class FakeSvc:
    def __init__(self):
        self.rec = {"study_instance_uid": "1.2.3", "status": "READY", "findings": []}
        self.models = type("M", (), {"loaded": lambda s: False})()
        self.orthanc = type("O", (), {"ping": lambda s: True, "list_studies": lambda s: []})()
        self.raise_on_trigger: Exception | None = None

    def get_public(self, uid): return self.rec if uid == "1.2.3" else None
    def get_mask(self, uid): return {"frames": 1, "rows": 1, "cols": 1, "data_gzip_b64": "H4s="} if uid == "1.2.3" else None
    def eligibility(self, uid): return {"eligible": True, "reason": None}

    def trigger(self, uid, force=False):
        if self.raise_on_trigger:
            raise self.raise_on_trigger
        return {**self.rec, "status": "PENDING"}


@pytest.fixture()
def client():
    svc = FakeSvc()
    with TestClient(create_app(Settings(), service=svc)) as c:
        c.svc = svc
        yield c


def test_api_404_la_not_triggered(client):
    assert client.get("/api/ai/studies/9.9/analysis").status_code == 404
    assert client.get("/api/ai/studies/1.2.3/analysis").json()["status"] == "READY"


def test_api_uid_xau_bi_chan(client):
    assert client.get("/api/ai/studies/abc/analysis").status_code == 422
    assert client.post("/api/ai/studies/abc/analysis").status_code == 422


def test_api_trigger_202_409_422(client):
    r = client.post("/api/ai/studies/1.2.3/analysis")
    assert r.status_code == 202 and r.json()["status"] == "PENDING"
    client.svc.raise_on_trigger = Busy()
    assert client.post("/api/ai/studies/1.2.3/analysis").status_code == 409
    client.svc.raise_on_trigger = NotEligible("Ca này thiếu chuỗi T2.")
    r = client.post("/api/ai/studies/1.2.3/analysis")
    assert r.status_code == 422 and r.json()["detail"] == "Ca này thiếu chuỗi T2."


def test_api_khong_lo_openapi_va_cors_chi_cho_origin_cho_phep(client):
    assert client.get("/openapi.json").status_code == 404
    ok = client.get("/health", headers={"Origin": "http://localhost:5174"})
    bad = client.get("/health", headers={"Origin": "http://evil.example"})
    assert ok.headers.get("access-control-allow-origin") == "http://localhost:5174"
    assert "access-control-allow-origin" not in bad.headers


def test_api_mask_404_khi_chua_co_va_200_khi_co(client):
    assert client.get("/api/ai/studies/9.9/mask").status_code == 404
    assert client.get("/api/ai/studies/abc/mask").status_code == 422
    assert client.get("/api/ai/studies/1.2.3/mask").json()["frames"] == 1
