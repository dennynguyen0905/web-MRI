// Lop du lieu THAT cua AI Panel trong OHIF: goi dich vu suy luan AI cuc bo chay tren GPU
// (ai-panel/inference-server, mac dinh http://127.0.0.1:8050) va doi `AiAnalysis` cua no
// (ai-panel/src/types/aiAnalysis.ts) sang object state ma aiPanelCore.renderAiPanel() ve.
//
// Chi doc/ghi theo StudyInstanceUID. KHONG goi RIS, KHONG goi MySQL (doc/11-ai-design.md muc 1.1).
// Dich vu khong bat xac thuc va chi nghe 127.0.0.1 - khong tro URL nay ra mang.

export const DEFAULT_AI_API = 'http://127.0.0.1:8050';
export const POLL_INTERVAL_MS = 2000;

// Cau canh bao co dinh, khong the an (doc/11-ai-design.md muc 5.2.5.c) - dung nguyen van.
export const WARNING_TEXT =
  'Đây là gợi ý do AI sinh ra, không phải chẩn đoán chính thức. AI chỉ đánh dấu một số vùng nghi ngờ, ' +
  'không thay thế việc đọc toàn bộ ảnh. Bác sĩ chịu trách nhiệm xác nhận.';

// Mau PHAI trung mau DICOM SEG ghi vao PACS (inference-server/app/seg_writer.py REGIONS) va mau
// overlay ve len anh (aiOverlay.js) de bac si nhin mau tren anh la biet dong nao trong chu giai.
export const SEG_COLORS = { ncr: '#3c82ff', ed: '#3cc85a', et: '#ff463c' };
export const SEG_LEGEND = [
  { label: 'Bắt thuốc (ET)', color: SEG_COLORS.et },
  { label: 'Hoại tử / không bắt thuốc', color: SEG_COLORS.ncr },
  { label: 'Phù quanh u', color: SEG_COLORS.ed },
];

const DRAFT_FIELDS = [
  { key: 'technique', title: 'Kỹ thuật', from: 'draft_technique' },
  { key: 'findings', title: 'Mô tả', from: 'draft_findings' },
  { key: 'diagnosis', title: 'Chẩn đoán', from: 'draft_diagnosis' },
  { key: 'conclusion', title: 'Kết luận', from: 'draft_conclusion' },
  { key: 'recommendation', title: 'Khuyến nghị', from: 'draft_recommendation' },
];

/** URL dich vu AI: localStorage "vrRisAiApiUrl" (chi de thu/dev) > window.VR_RIS_CONFIG.aiApiUrl > mac dinh. */
export function resolveAiApiBase(win) {
  const w = win || window;
  try {
    const o = w.localStorage && w.localStorage.getItem('vrRisAiApiUrl');
    if (o && /^https?:\/\//.test(o)) return o.replace(/\/+$/, '');
  } catch (e) {
    /* localStorage bi chan - bo qua */
  }
  const cfg = w.VR_RIS_CONFIG && w.VR_RIS_CONFIG.aiApiUrl;
  return String(cfg || DEFAULT_AI_API).replace(/\/+$/, '');
}

// Nguong TAM, chua hieu chinh (doc/11 muc 1.2, 7) - giong ai-panel/src/lib/confidence.ts.
export function levelOf(confidence) {
  if (confidence < 0.5) return 'low';
  if (confidence <= 0.8) return 'medium';
  return 'high';
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const mlText = (ml) => `${Number(ml).toFixed(1).replace('.', ',')} mL`;

/** Nhap bao cao: lay finding co confidence cao nhat (giong primaryDraftOf() trong ai-panel). */
export function primaryFinding(findings) {
  if (!findings || findings.length === 0) return null;
  return [...findings].sort((a, b) => b.confidence - a.confidence)[0];
}

export function measurementRows(m) {
  return [
    { label: 'Toàn bộ vùng nghi u + phù (WT)', value: mlText(m.wt_ml) },
    { label: 'Lõi u (TC)', value: mlText(m.tc_ml) },
    { label: 'Bắt thuốc (ET)', value: mlText(m.et_ml), color: SEG_COLORS.et, sub: true },
    { label: 'Hoại tử / không bắt thuốc', value: mlText(m.ncr_ml), color: SEG_COLORS.ncr, sub: true },
    { label: 'Phù quanh u', value: mlText(m.ed_ml), color: SEG_COLORS.ed, sub: true },
  ];
}

/** `AiAnalysis` (dich vu AI) -> state cua aiPanelCore. `live` = panel dang tu hoi lai tien do. */
export function analysisToState(a, { live = false } = {}) {
  const meta = `${a.model_name} v${a.model_version}`;
  switch (a.status) {
    case 'PENDING':
      return {
        status: 'PENDING', collapsed: false,
        pendingText: (a.progress && a.progress.message) || 'Đang phân tích ảnh (ước tính còn vài phút)',
        progress: a.progress ? Math.min(Math.max(a.progress.ratio, 0), 1) : null,
        live,
      };
    case 'READY': {
      const m = a.measurements || null;
      const primary = primaryFinding(a.findings);
      const where = m && m.device ? `\nChạy trên ${m.device === 'cuda' ? `GPU${m.gpu ? ' ' + m.gpu : ''}` : 'CPU'}${m.seconds != null ? ` · ${String(m.seconds).replace('.', ',')} giây` : ''}` : '';
      return {
        status: 'READY', collapsed: false,
        metaText: `${meta} · hoàn tất ${formatDateTime(a.completed_at)}${where}`,
        noFinding: a.findings.length === 0,
        // real = ve mask THAT len anh (aiOverlay.js) thay cho khung minh hoa cua ban mau.
        overlay: { on: false, opacity: 65, legend: SEG_LEGEND, real: !!m },
        findings: a.findings.map((f) => ({ label: f.label, level: levelOf(f.confidence) })),
        measurements: m ? measurementRows(m) : null,
        draft: primary ? DRAFT_FIELDS.map((d) => ({ key: d.key, title: d.title, text: primary[d.from] })) : [],
        warning: WARNING_TEXT,
        dismissed: false,
      };
    }
    case 'FAILED':
      return {
        status: 'FAILED', collapsed: false, metaText: `${meta} · ${formatDateTime(a.completed_at)}`,
        message: 'AI không trả được kết quả cho ca này.', hint: 'Vui lòng đọc ảnh như bình thường.', canRetry: true,
      };
    default: // TIMEOUT
      return {
        status: 'TIMEOUT', collapsed: false, metaText: `${meta} · không phản hồi sau thời gian chờ`,
        message: 'AI không phản hồi cho ca này.', hint: 'Vui lòng đọc ảnh như bình thường.', canRetry: true,
      };
  }
}

export const offlineState = () => ({
  status: 'OFFLINE', collapsed: false,
  message: 'Dịch vụ AI trên máy này chưa chạy.',
  hint: 'Vui lòng đọc ảnh như bình thường. Nhờ kỹ thuật viên bật dịch vụ AI nếu cần dùng.',
});

const MASK_ERROR_TEXT = {
  // 404: dich vu chay ban cu (khong co /mask) HOAC ca nay phan tich truoc khi co tinh nang mask -> deu giai quyet bang chay lai.
  missing: 'Dịch vụ AI chưa có vùng đánh dấu cho ca này (ca chạy bằng bản cũ, hoặc dịch vụ chưa được khởi động lại sau khi cập nhật). Bấm "Chạy lại phân tích AI"; nếu vẫn lỗi, nhờ kỹ thuật viên khởi động lại dịch vụ AI.',
  offline: 'Mất kết nối tới dịch vụ AI trên máy này nên chưa tải được vùng đánh dấu. Hãy kiểm tra dịch vụ AI đang chạy rồi bật lại.',
  server: 'Dịch vụ AI báo lỗi khi trả vùng đánh dấu. Thử lại sau, hoặc chạy lại phân tích AI.',
  decode: 'Dữ liệu vùng đánh dấu từ dịch vụ AI không đọc được (hỏng hoặc trình duyệt không hỗ trợ giải nén). Thử chạy lại phân tích AI.',
};

/** Loi khi lay mask. reason: missing | offline | server | decode. userMessage la cau tieng Viet hien cho nguoi dung. */
export class MaskError extends Error {
  constructor(reason, cause, status) {
    super(`mask ${reason}${status ? ` ${status}` : ''}${cause && cause.message ? `: ${cause.message}` : ''}`);
    this.name = 'MaskError';
    this.reason = reason;
    this.userMessage = MASK_ERROR_TEXT[reason] || MASK_ERROR_TEXT.server;
  }
}

export class HttpAiPanelDataSource {
  constructor(base, fetchImpl) {
    this.base = (base || resolveAiApiBase()).replace(/\/+$/, '');
    this.fetch = fetchImpl || ((...args) => window.fetch(...args));
  }

  url(uid, tail) {
    return `${this.base}/api/ai/studies/${encodeURIComponent(uid)}/${tail}`;
  }

  async getState(uid, opts) {
    try {
      const res = await this.fetch(this.url(uid, 'analysis'));
      if (res.status === 404) return this.notTriggered(uid);
      if (!res.ok) return offlineState();
      return analysisToState(await res.json(), opts);
    } catch (e) {
      return offlineState(); // fetch chi throw khi khong co phan hoi (tat dich vu, CORS)
    }
  }

  async notTriggered(uid) {
    const base = { status: 'NOT_TRIGGERED', collapsed: false, message: 'Chưa có kết quả AI cho ca này.' };
    try {
      const res = await this.fetch(this.url(uid, 'eligibility'));
      if (!res.ok) return offlineState();
      const el = await res.json();
      return el.eligible
        ? { ...base, hint: 'Có thể chạy AI ngay trên máy này (GPU cục bộ). Ảnh không rời khỏi máy.', canRun: true }
        : { ...base, hint: el.reason || 'Loại ảnh này chưa được AI hỗ trợ cho ca này.' };
    } catch (e) {
      return offlineState();
    }
  }

  /** Bam "Chay phan tich AI" / "Thu phan tich lai". Tra state (thuong la PENDING). */
  async run(uid, { force = false } = {}) {
    try {
      const res = await this.fetch(this.url(uid, 'analysis') + (force ? '?force=true' : ''), { method: 'POST' });
      if (res.status === 409) return this.getState(uid, { live: true }); // da co luot dang chay
      if (res.status === 422) {
        let detail = 'AI không chạy được cho ca này.';
        try { detail = (await res.json()).detail || detail; } catch (e) { /* khong phai JSON */ }
        return { status: 'NOT_TRIGGERED', collapsed: false, message: 'Chưa có kết quả AI cho ca này.', hint: detail };
      }
      if (!res.ok) return offlineState();
      return analysisToState(await res.json(), { live: true });
    } catch (e) {
      return offlineState();
    }
  }

  /** Mask nhan 0..3 [lat, hang, cot] + hinh hoc lat. Throw neu chua co / khong giai nen duoc. */
  async fetchMask(uid) {
    let res;
    try {
      res = await this.fetch(this.url(uid, 'mask'));
    } catch (e) {
      throw new MaskError('offline', e);
    }
    if (res.status === 404) throw new MaskError('missing');
    if (!res.ok) throw new MaskError('server', null, res.status);
    try {
      const meta = await res.json();
      const bin = Uint8Array.from(atob(meta.data_gzip_b64), (c) => c.charCodeAt(0));
      if (typeof DecompressionStream === 'undefined') throw new Error('Trình duyệt không hỗ trợ DecompressionStream');
      const stream = new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'));
      const data = new Uint8Array(await new Response(stream).arrayBuffer());
      if (data.length !== meta.frames * meta.rows * meta.cols) throw new Error('mask sai kích thước');
      delete meta.data_gzip_b64;
      return { meta, data };
    } catch (e) {
      throw new MaskError('decode', e);
    }
  }
}
