// Vẽ mask AI lên ảnh đang xem trong OHIF.
//
// Image ohif/viewer:v4.12.51 là dòng OHIF 2.x: cornerstone + cornerstone-tools 4.x (đã xác nhận trên viewer
// thật: window.cornerstoneTools.BrushTool, getModule('segmentation')). Mask vẽ dưới dạng labelmap 3D của
// cornerstone-tools — cùng cơ chế như khi bác sĩ tự tô màu bằng Brush, không dùng API nội bộ của OHIF.
//
// Mask đến từ dịch vụ AI (aiApi.fetchMask), đã nằm trên lưới chuỗi T1c gốc trong PACS. 4 chuỗi của ca
// dùng cho model cùng một lưới nên overlay khớp cả T1/T2/FLAIR: khớp THEO VỊ TRÍ LÁT (ImagePositionPatient),
// không theo SOPInstanceUID. Chuỗi khác lưới (vd. MRA) không đủ lát khớp -> không vẽ, báo cho bác sĩ.

const LUT_INDEX = 77;            // bảng màu riêng, không dùng chung với bảng mặc định của OHIF
const MIN_MATCH_RATIO = 0.5;     // ít nhất nửa số lát của chuỗi đang xem phải khớp vị trí với mask

/**
 * Bảng màu của cornerstone-tools 4.x: đoạn số i dùng LUT[i-1] (đã đo trên viewer thật — chèn thêm một mục
 * trong suốt ở đầu thì mọi màu lệch một bậc). Đoạn 1 xanh dương (hoại tử), 2 xanh lá (phù), 3 đỏ (bắt thuốc).
 */
export function buildColorLut() {
  return [[60, 130, 255, 255], [60, 200, 90, 255], [255, 70, 60, 255]];
}

const toXyz = (p) => (Array.isArray(p) ? p : [p.x, p.y, p.z]);

/**
 * Với mỗi ảnh trong chuỗi đang xem, tìm lát của mask có vị trí gần nhất (mm). Trả mảng chỉ số lát, -1 = không khớp.
 * Dung sai = nửa khoảng cách lát (tối thiểu 0,5 mm) để chuỗi lệch nửa lát không bị gán nhầm sang lát kề bên.
 */
export function matchSlices(maskPositions, imagePositions) {
  const sp = maskPositions.length > 1 ? Math.hypot(...maskPositions[1].map((v, i) => v - maskPositions[0][i])) : 1;
  const tol = Math.max(0.5, sp * 0.5);
  return imagePositions.map((p) => {
    const q = toXyz(p);
    let best = -1, bd = Infinity;
    maskPositions.forEach((m, k) => {
      const d = Math.hypot(m[0] - q[0], m[1] - q[1], m[2] - q[2]);
      if (d < bd) { bd = d; best = k; }
    });
    return bd <= tol ? best : -1;
  });
}

/** Xếp mask thành bộ đệm labelmap theo THỨ TỰ CHUỖI đang xem (ảnh i <-> offset i*rows*cols). */
export function buildLabelmap(mask, map) {
  const { rows, cols } = mask.meta;
  const rc = rows * cols;
  const buffer = new Uint16Array(rc * map.length);
  const perFrame = [];
  map.forEach((k, i) => {
    const seen = new Set();
    if (k >= 0) {
      const off = k * rc;
      for (let j = 0; j < rc; j++) {
        const v = mask.data[off + j];
        if (v) { buffer[i * rc + j] = v; seen.add(v); }
      }
    }
    perFrame.push([...seen]);
  });
  return { buffer, perFrame, matched: map.filter((k) => k >= 0).length };
}

/** Lát có nhiều voxel mask nhất (để nhảy tới đó khi bật overlay). */
export function bestSlice(mask) {
  const rc = mask.meta.rows * mask.meta.cols;
  let best = 0, bc = -1;
  for (let k = 0; k < mask.meta.frames; k++) {
    let c = 0;
    const off = k * rc;
    for (let j = 0; j < rc; j++) if (mask.data[off + j]) c++;
    if (c > bc) { bc = c; best = k; }
  }
  return best;
}

/**
 * Bộ điều khiển overlay dùng chung (singleton): giữ trạng thái bật/tắt + độ trong suốt giữa các lần mở/đóng
 * panel, vì labelmap vẫn đang vẽ trên ảnh khi component panel bị hủy.
 */
export function createOverlay({ cornerstone, cornerstoneTools, loadMask }) {
  const seg = () => cornerstoneTools.getModule('segmentation');
  const st = { visible: false, opacity: 65, uid: null, mask: null, applied: new Map(), attached: new WeakSet() };

  function stackOf(el) {
    try {
      const s = cornerstoneTools.getToolState(el, 'stack');
      return s && s.data && s.data[0] ? s.data[0] : null;
    } catch (e) { return null; }
  }

  // Cấu hình cornerstone-tools là TOÀN CỤC (ảnh hưởng cả nét tô tay của bác sĩ) nên KHÔNG tắt renderFill/
  // renderOutline để ẩn overlay: tắt = xóa labelmap của mình (clearAll) và trả lại độ trong suốt ban đầu.
  const KEYS = ['fillAlpha', 'fillAlphaInactive', 'outlineAlpha', 'outlineAlphaInactive'];
  let orig = null;
  function configure() {
    const c = seg().configuration;
    if (!orig) { orig = {}; KEYS.forEach((k) => { orig[k] = c[k]; }); }
    if (st.visible) {
      const a = st.opacity / 100;
      c.fillAlpha = a;
      c.fillAlphaInactive = a;
      c.outlineAlpha = Math.min(1, a + 0.25);
      c.outlineAlphaInactive = c.outlineAlpha;
    } else {
      KEYS.forEach((k) => { c[k] = orig[k]; });
    }
  }

  /** Xóa mask khỏi các ô đã vẽ (ghi đè bằng labelmap rỗng cùng kích thước). */
  function clearAll() {
    st.applied.forEach((info) => {
      seg().setters.labelmap3DByFirstImageId(info.first, new Uint16Array(info.len).buffer, 0, [], info.n,
        Array.from({ length: info.n }, () => []), LUT_INDEX);
    });
    st.applied.clear();
  }

  function redrawAll() {
    cornerstone.getEnabledElements().forEach((e) => { try { cornerstone.updateImage(e.element); } catch (err) { /* element đang hủy */ } });
  }

  function ensureBrush(el) {
    // Brush được OHIF thêm sẵn; labelmap chỉ hiện khi tool này không ở chế độ disabled.
    const tool = cornerstoneTools.getToolForElement && cornerstoneTools.getToolForElement(el, 'Brush');
    if (!tool) {
      cornerstoneTools.addToolForElement(el, cornerstoneTools.BrushTool);
      cornerstoneTools.setToolPassiveForElement(el, 'Brush');
    } else if (tool.mode === 'disabled') {
      cornerstoneTools.setToolPassiveForElement(el, 'Brush');
    }
  }

  /** Gắn mask vào một element nếu chuỗi đang xem khớp lưới. Trả số lát khớp (0 = không vẽ). */
  function applyTo(el) {
    if (!st.mask) return 0;
    const stack = stackOf(el);
    if (!stack || !stack.imageIds.length) return 0;
    const positions = stack.imageIds.map((id) => {
      const plane = cornerstone.metaData.get('imagePlaneModule', id);
      return plane && plane.imagePositionPatient ? plane.imagePositionPatient : [NaN, NaN, NaN];
    });
    const map = matchSlices(st.mask.meta.positions, positions);
    const { buffer, perFrame, matched } = buildLabelmap(st.mask, map);
    if (matched / stack.imageIds.length < MIN_MATCH_RATIO) return 0;
    const first = stack.imageIds[0];
    const done = st.applied.get(el);
    if (done && done.first === first) return matched; // đã vẽ cho chuỗi này
    ensureBrush(el);
    seg().setters.colorLUT(LUT_INDEX, buildColorLut());
    seg().setters.labelmap3DByFirstImageId(first, buffer.buffer, 0, [], stack.imageIds.length, perFrame, LUT_INDEX);
    st.applied.set(el, { first, n: stack.imageIds.length, len: buffer.length });
    return matched;
  }

  function attach(el) {
    if (st.attached.has(el)) return;
    st.attached.add(el);
    // Đổi chuỗi trong cùng ô xem (bác sĩ bấm chuỗi khác) -> vẽ lại nếu đang bật.
    el.addEventListener('cornerstonenewimage', () => {
      if (!st.visible) return;
      const before = st.applied.get(el);
      const stack = stackOf(el);
      if (stack && (!before || stack.imageIds[0] !== before.first) && applyTo(el)) redrawAll();
    });
  }

  function applyAll() {
    let n = 0;
    cornerstone.getEnabledElements().forEach((e) => {
      attach(e.element);
      if (applyTo(e.element)) n++;
    });
    return n;
  }

  function scrollToTumor() {
    const k = bestSlice(st.mask);
    for (const e of cornerstone.getEnabledElements()) {
      const stack = stackOf(e.element);
      if (!stack) continue;
      const positions = stack.imageIds.map((id) => {
        const p = cornerstone.metaData.get('imagePlaneModule', id);
        return p && p.imagePositionPatient ? p.imagePositionPatient : [NaN, NaN, NaN];
      });
      const idx = matchSlices(st.mask.meta.positions, positions).indexOf(k);
      if (idx >= 0) {
        cornerstoneTools.import('util/scrollToIndex')(e.element, idx);
        return;
      }
    }
  }

  // Element mới được bật (đổi layout) -> gắn listener để theo dõi đổi chuỗi.
  if (cornerstone.events && cornerstone.events.addEventListener) {
    cornerstone.events.addEventListener('cornerstoneelementenabled', (ev) => {
      if (ev.detail && ev.detail.element) attach(ev.detail.element);
    });
  }

  return {
    get visible() { return st.visible; },
    get opacity() { return st.opacity; },
    /** Bật/tắt. Trả { drawn: số ô xem đã vẽ }. Throw nếu không tải được mask. */
    async setVisible(on, uid) {
      if (on && (!st.mask || st.uid !== uid)) {
        clearAll();
        st.mask = await loadMask(uid);
        st.uid = uid;
      }
      st.visible = on;
      configure();
      let drawn = 0;
      if (on) {
        drawn = applyAll();
        if (drawn) scrollToTumor();
      } else {
        clearAll();
      }
      redrawAll();
      return { drawn };
    },
    setOpacity(v) {
      st.opacity = v;
      configure();
      redrawAll();
    },
    /** Ca mới -> bỏ mask cũ. */
    forget() {
      st.visible = false;
      try { clearAll(); configure(); redrawAll(); } catch (e) { /* chưa có viewer */ }
      st.mask = null; st.uid = null; st.applied.clear();
    },
  };
}
