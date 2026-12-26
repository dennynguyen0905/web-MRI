import { cache } from '@cornerstonejs/core';
import * as cornerstoneTools from '@cornerstonejs/tools';

/**
 * Tính hộp bao (bounding box) thật sự của từng khối u.
 *
 * **Vì sao phải tự tính.** `getStatistics` của Cornerstone trả về `minLPS` và
 * `maxLPS`, nhưng hai mục đó là tọa độ của điểm ảnh **tối nhất** và **sáng nhất**
 * trong khối — không phải biên của khối. Lấy hiệu hai số đó ra một vector vô
 * nghĩa, không dùng làm kích thước được.
 *
 * Hàm này duyệt thẳng khối nhãn một lượt, lấy biên theo chỉ số voxel, rồi đổi ra
 * mm. Chỉ đổi 8 đỉnh của hộp sang hệ bệnh nhân chứ không đổi từng điểm ảnh — ánh
 * xạ index -> world là affine nên hộp bao của 8 đỉnh chính là hộp bao cần tìm.
 */

export interface HopBaoKhoiU {
  /** Kích thước theo ba trục của ảnh, đơn vị mm. */
  kichThuoc: [number, number, number];
  /** Góc nhỏ nhất của hộp bao, hệ bệnh nhân LPS, đơn vị mm. */
  gocMin: [number, number, number];
  /** Góc lớn nhất của hộp bao, hệ bệnh nhân LPS, đơn vị mm. */
  gocMax: [number, number, number];
  /** Đường chéo hộp bao, mm — số lớn nhất có thể đo được trên khối. */
  duongCheo: number;
  /** Số điểm ảnh thuộc nhãn này. */
  soDiemAnh: number;
}

function _layKhoiNhan(segmentationId: string) {
  const cs = cornerstoneTools.segmentation.state.getSegmentation(segmentationId);
  const nhan = cs?.representationData?.Labelmap as { volumeId?: string };
  if (!nhan?.volumeId) {
    // Segmentation đang ở dạng stack (từng ảnh rời) chứ không phải khối 3D.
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

  // Một lần duyệt cho tất cả các nhãn: so sánh số nguyên, không đổi tọa độ.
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
        // k chạy tăng dần nên lo[2] luôn là lần gặp đầu tiên, không cần so sánh.
      }
    }
  }

  const ra: Record<number, HopBaoKhoiU> = {};
  for (const [khoa, o] of Object.entries(bien)) {
    // Hộp bao tính theo **tâm** điểm ảnh, nên cộng thêm một bước để phủ hết ô
    // ngoài cùng cả hai đầu.
    const kichThuoc = [0, 1, 2].map(
      t => (o.hi[t] - o.lo[t] + 1) * Math.abs(buoc[t])
    ) as [number, number, number];

    // Đổi 8 đỉnh sang hệ bệnh nhân rồi lấy biên — đúng cả khi khối chụp chéo.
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
