// Ve mask AI len anh dang xem trong OHIF.
//
// Image ohif/viewer:v4.12.51 la dong OHIF 2.x: cornerstone + cornerstone-tools 4.x (da xac nhan tren viewer
// that: window.cornerstoneTools.BrushTool, getModule('segmentation')). Mask ve duoi dang labelmap 3D cua
// cornerstone-tools — cung co che nhu khi bac si tu to mau bang Brush, khong dung API noi bo cua OHIF.
//
// Mask den tu dich vu AI (aiApi.fetchMask), da nam tren luoi chuoi T1c goc trong PACS. 4 chuoi cua ca
// dung cho model cung mot luoi nen overlay khop ca T1/T2/FLAIR: khop THEO VI TRI LAT (ImagePositionPatient),
// khong theo SOPInstanceUID. Chuoi khac luoi (vd. MRA) khong du lat khop -> khong ve, bao cho bac si.

const LUT_INDEX = 77;            // bang mau rieng, khong dung chung voi bang mac dinh cua OHIF
const MIN_MATCH_RATIO = 0.5;     // it nhat nua so lat cua chuoi dang xem phai khop vi tri voi mask

/**
 * Bang mau cua cornerstone-tools 4.x: doan so i dung LUT[i-1] (da do tren viewer that — chen them mot muc
 * trong suot o dau thi moi mau lech mot bac). Doan 1 xanh duong (hoai tu), 2 xanh la (phu), 3 do (bat thuoc).
 */
export function buildColorLut() {
  return [[60, 130, 255, 255], [60, 200, 90, 255], [255, 70, 60, 255]];
}

const toXyz = (p) => (Array.isArray(p) ? p : [p.x, p.y, p.z]);

/**
 * Voi moi anh trong chuoi dang xem, tim lat cua mask co vi tri gan nhat (mm). Tra mang chi so lat, -1 = khong khop.
 * Dung sai = nua khoang cach lat (toi thieu 0,5 mm) de chuoi lech nua lat khong bi gan nham sang lat ke ben.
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

/** Xep mask thanh bo dem labelmap theo THU TU CHUOI dang xem (anh i <-> offset i*rows*cols). */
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

/** Lat co nhieu voxel mask nhat (de nhay toi do khi bat overlay). */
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
 * Bo dieu khien overlay dung chung (singleton): giu trang thai bat/tat + do trong suot giua cac lan mo/dong
 * panel, vi labelmap van dang ve tren anh khi component panel bi huy.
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

  // Cau hinh cornerstone-tools la TOAN CUC (anh huong ca net to tay cua bac si) nen KHONG tat renderFill/
  // renderOutline de an overlay: tat = xoa labelmap cua minh (clearAll) va tra lai do trong suot ban dau.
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

  /** Xoa mask khoi cac o da ve (ghi de bang labelmap rong cung kich thuoc). */
  function clearAll() {
    st.applied.forEach((info) => {
      seg().setters.labelmap3DByFirstImageId(info.first, new Uint16Array(info.len).buffer, 0, [], info.n,
        Array.from({ length: info.n }, () => []), LUT_INDEX);
    });
    st.applied.clear();
  }

  function redrawAll() {
    cornerstone.getEnabledElements().forEach((e) => { try { cornerstone.updateImage(e.element); } catch (err) { /* element dang huy */ } });
  }

  function ensureBrush(el) {
    // Brush duoc OHIF them san; labelmap chi hien khi tool nay khong o che do disabled.
    const tool = cornerstoneTools.getToolForElement && cornerstoneTools.getToolForElement(el, 'Brush');
    if (!tool) {
      cornerstoneTools.addToolForElement(el, cornerstoneTools.BrushTool);
      cornerstoneTools.setToolPassiveForElement(el, 'Brush');
    } else if (tool.mode === 'disabled') {
      cornerstoneTools.setToolPassiveForElement(el, 'Brush');
    }
  }

  /** Gan mask vao mot element neu chuoi dang xem khop luoi. Tra so lat khop (0 = khong ve). */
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
    if (done && done.first === first) return matched; // da ve cho chuoi nay
    ensureBrush(el);
    seg().setters.colorLUT(LUT_INDEX, buildColorLut());
    seg().setters.labelmap3DByFirstImageId(first, buffer.buffer, 0, [], stack.imageIds.length, perFrame, LUT_INDEX);
    st.applied.set(el, { first, n: stack.imageIds.length, len: buffer.length });
    return matched;
  }

  function attach(el) {
    if (st.attached.has(el)) return;
    st.attached.add(el);
    // Doi chuoi trong cung o xem (bac si bam chuoi khac) -> ve lai neu dang bat.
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

  // Element moi duoc bat (doi layout) -> gan listener de theo doi doi chuoi.
  if (cornerstone.events && cornerstone.events.addEventListener) {
    cornerstone.events.addEventListener('cornerstoneelementenabled', (ev) => {
      if (ev.detail && ev.detail.element) attach(ev.detail.element);
    });
  }

  return {
    get visible() { return st.visible; },
    get opacity() { return st.opacity; },
    /** Bat/tat. Tra { drawn: so o xem da ve }. Throw neu khong tai duoc mask. */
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
    /** Ca moi -> bo mask cu. */
    forget() {
      st.visible = false;
      try { clearAll(); configure(); redrawAll(); } catch (e) { /* chua co viewer */ }
      st.mask = null; st.uid = null; st.applied.clear();
    },
  };
}
