"""Gop ket qua cua nhieu model tu cac file eval_*.csv -> bang so sanh cho bao cao.

    python report_compare.py --csv "Model cu (30 ep):eval_cu.csv" \
                             --csv "Model moi GLI (79 ep):eval_moi_gli.csv" \
                             --csv "Model GLI+MEN (89 ep):eval_gli_men.csv" \
                             --md ../report/ket_qua/ket_qua_theo_kich_thuoc.md

Hai cach chia nhom, vi hai cach tra loi hai cau hoi khac nhau:
  - theo WT (toan bo khoi u)  -> "u to hay u nho" theo nghia kich thuoc ton thuong
  - theo ET (vung bat thuoc)  -> "khoi u be" theo nghia lam sang; day moi la cho model yeu
"""
from __future__ import annotations

import argparse
import csv
from pathlib import Path

import numpy as np

WT_BINS = [(0, 5, "< 5 ml"), (5, 20, "5 – 20 ml"), (20, 50, "20 – 50 ml"), (50, 1e9, "> 50 ml")]
ET_BINS = [(0, 1, "< 1 ml"), (1, 5, "1 – 5 ml"), (5, 20, "5 – 20 ml"), (20, 1e9, "> 20 ml")]


def load(path: Path) -> list[dict]:
    with open(path, encoding="utf-8-sig") as fh:
        return [{k: (v if k in ("case", "nhom") else float(v)) for k, v in r.items()}
                for r in csv.DictReader(fh)]


def table(models: list[tuple[str, list[dict]]], bins, key: str, metric: str) -> list[list[str]]:
    """Mot bang: hang = nhom kich thuoc, cot = tung model."""
    head = ["Nhóm", "Số ca"] + [n for n, _ in models]
    out = [head]
    ref = models[0][1]
    for lo, hi, name in bins:
        n = sum(1 for x in ref if lo <= x[key] < hi)
        if not n:
            continue
        row = [name, str(n)]
        for _, rows in models:
            sel = [x[metric] for x in rows if lo <= x[key] < hi]
            row.append(f"{np.mean(sel):.4f}" if sel else "—")
        out.append(row)
    row = ["**Tất cả**", str(len(ref))]
    for _, rows in models:
        row.append(f"**{np.mean([x[metric] for x in rows]):.4f}**")
    out.append(row)
    return out


def as_md(rows: list[list[str]]) -> str:
    w = [max(len(r[i]) for r in rows) for i in range(len(rows[0]))]
    line = lambda r: "| " + " | ".join(c.ljust(w[i]) for i, c in enumerate(r)) + " |"
    sep = "|" + "|".join("-" * (x + 2) for x in w) + "|"
    return "\n".join([line(rows[0]), sep] + [line(r) for r in rows[1:]])


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--csv", action="append", required=True,
                    help='dang "Ten hien thi:duong_dan.csv", lap lai duoc nhieu lan')
    ap.add_argument("--md", type=Path, help="ghi ket qua ra file markdown")
    args = ap.parse_args()

    models = []
    for spec in args.csv:
        name, _, path = spec.rpartition(":")
        rows = load(Path(path))
        models.append((name or Path(path).stem, rows))
        print(f"{name}: {len(rows)} ca")

    n = {len(r) for _, r in models}
    if len(n) > 1:
        print(f"CANH BAO: so ca khong bang nhau {n} — so sanh se lech")

    blocks = []
    blocks.append(("Dice trung bình 3 vùng, chia theo thể tích **toàn bộ khối u (WT)**",
                   table(models, WT_BINS, "wt_ml", "dice_avg")))
    blocks.append(("Dice vùng **bắt thuốc (ET)**, chia theo thể tích vùng bắt thuốc",
                   table(models, ET_BINS, "et_ml", "dice_ET")))
    blocks.append(("Dice **toàn khối u (WT)**, chia theo thể tích WT",
                   table(models, WT_BINS, "wt_ml", "dice_WT")))

    text = []
    for title, rows in blocks:
        print(f"\n{title}")
        for r in rows:
            print("  " + "  ".join(c.ljust(14) for c in r))
        text.append(f"### {title}\n\n{as_md(rows)}\n")

    # Cac ca kem nhat cua model cuoi cung (thuong la model moi nhat)
    name, rows = models[-1]
    worst = sorted(rows, key=lambda x: x["dice_ET"])[:8]
    w = [["Ca", "ET thật (ml)", "WT thật (ml)", "Dice ET", "Dice TB"]]
    for x in worst:
        w.append([x["case"], f"{x['et_ml']:.2f}", f"{x['wt_ml']:.1f}",
                  f"{x['dice_ET']:.4f}", f"{x['dice_avg']:.4f}"])
    text.append(f"### 8 ca {name} làm kém nhất ở vùng bắt thuốc\n\n{as_md(w)}\n")
    print(f"\n8 ca {name} kem nhat (theo Dice ET):")
    for r in w[1:]:
        print("  " + "  ".join(str(c).ljust(22) for c in r))

    if args.md:
        args.md.parent.mkdir(parents=True, exist_ok=True)
        args.md.write_text(
            "# Kết quả theo kích thước khối u — BraTS 2023 GLI, fold 0\n\n"
            f"Chấm trên **{len(models[0][1])} ca** của tập validation fold 0. "
            "Quy ước BraTS: cả dự đoán và nhãn cùng rỗng tính Dice = 1.\n\n"
            + "\n".join(text), encoding="utf-8")
        print(f"\nDa ghi: {args.md}")


if __name__ == "__main__":
    main()
