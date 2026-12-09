import { cache } from '@cornerstonejs/core';
import * as cornerstoneTools from '@cornerstonejs/tools';

/**
 * Tinh hop bao (bounding box) that su cua tung khoi u.
 *
 * **Vi sao phai tu tinh.** `getStatistics` cua Cornerstone tra ve `minLPS` va
 * `maxLPS`, nhung hai muc do la toa do cua diem anh **toi nhat** va **sang nhat**
 * trong khoi — khong phai bien cua khoi. Lay hieu hai so do ra mot vector vo
 * nghia, khong dung lam kich thuoc duoc.
 *
 * Ham nay duyet thang khoi nhan mot luot, lay bien theo chi so voxel, roi doi ra
 * mm. Chi doi 8 dinh cua hop sang he benh nhan chu khong doi tung diem anh — anh
 * xa index -> world la affine nen hop bao cua 8 dinh chinh la hop bao can tim.
 */

export interface HopBaoKhoiU {
  /** Kich thuoc theo ba truc cua anh, don vi mm. */
  kichThuoc: [number, number, number];
  /** Goc nho nhat cua hop bao, he benh nhan LPS, don vi mm. */
  gocMin: [number, number, number];
  /** Goc lon nhat cua hop bao, he benh nhan LPS, don vi mm. */
  gocMax: [number, number, number];
  /** Duong cheo hop bao, mm — so lon nhat co the do duoc tren khoi. */
  duongCheo: number;
  /** So diem anh thuoc nhan nay. */
  soDiemAnh: number;
}

function _layKhoiNhan(segmentationId: string) {
  const cs = cornerstoneTools.segmentation.state.getSegmentation(segmentationId);
  const nhan = cs?.representationData?.Labelmap as { volumeId?: string };
  if (!nhan?.volumeId) {
    // Segmentation dang o dang stack (tung anh roi) chu khong phai khoi 3D.
    return null;
  }
  return cache.getVolume(nhan.volumeId) ?? null;
}

export function tinhHopBao(
  segmentationId: string,
  segmentIndices: number[]
): Record<number, HopBaoKhoiU> | null {
  const khoi = _layKhoiNhan(segmentationId);
  if (!khoi?.imageData) {
    return null;
  }

  const duLieu = khoi.voxelManager?.getCompleteScalarDataArray?.();
  if (!duLieu) {
    return null;
  }

  const anh = khoi.imageData;
  const [nx, ny, nz] = anh.getDimensions();
  const buoc = anh.getSpacing();
  const canTim = new Set(segmentIndices);

  // Mot lan duyet cho tat ca cac nhan: so sanh so nguyen, khong doi toa do.
  const bien: Record<number, { lo: number[]; hi: number[]; dem: number }> = {};
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      const dong = (k * ny + j) * nx;
      for (let i = 0; i < nx; i++) {
        const nhan = duLieu[dong + i] as number;
        if (nhan === 0 || !canTim.has(nhan)) {
          continue;
        }
        const o = bien[nhan] ?? (bien[nhan] = { lo: [i, j, k], hi: [i, j, k], dem: 0 });
        o.dem++;
        if (i < o.lo[0]) {
          o.lo[0] = i;
        } else if (i > o.hi[0]) {
          o.hi[0] = i;
        }
        if (j < o.lo[1]) {
          o.lo[1] = j;
        } else if (j > o.hi[1]) {
          o.hi[1] = j;
        }
        if (k > o.hi[2]) {
          o.hi[2] = k;
        }
        // k chay tang dan nen lo[2] luon la lan gap dau tien, khong can so sanh.
      }
    }
  }

  const ra: Record<number, HopBaoKhoiU> = {};
  for (const [khoa, o] of Object.entries(bien)) {
    // Hop bao tinh theo **tam** diem anh, nen cong them mot buoc de phu het o
    // ngoai cung ca hai dau.
    const kichThuoc = [0, 1, 2].map(
      t => (o.hi[t] - o.lo[t] + 1) * Math.abs(buoc[t])
    ) as [number, number, number];

    // Doi 8 dinh sang he benh nhan roi lay bien — dung ca khi khoi chup cheo.
    const lo: [number, number, number] = [Infinity, Infinity, Infinity];
    const hi: [number, number, number] = [-Infinity, -Infinity, -Infinity];
    for (let d = 0; d < 8; d++) {
      const dinh = [
        (d & 1 ? o.hi[0] + 0.5 : o.lo[0] - 0.5),
        (d & 2 ? o.hi[1] + 0.5 : o.lo[1] - 0.5),
        (d & 4 ? o.hi[2] + 0.5 : o.lo[2] - 0.5),
      ];
      const w = anh.indexToWorld(dinh as [number, number, number]);
      for (let t = 0; t < 3; t++) {
        if (w[t] < lo[t]) {
          lo[t] = w[t];
        }
        if (w[t] > hi[t]) {
          hi[t] = w[t];
        }
      }
    }

    ra[Number(khoa)] = {
      kichThuoc,
      gocMin: lo,
      gocMax: hi,
      duongCheo: Math.hypot(...kichThuoc),
      soDiemAnh: o.dem,
    };
  }

  return Object.keys(ra).length ? ra : null;
}
