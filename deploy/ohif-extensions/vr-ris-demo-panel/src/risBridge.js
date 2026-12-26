// Kênh postMessage OHIF (AI Panel) <-> RIS (ReportModal) - doc/11-ai-design.md mục 4, 5.2.5.d;
// doc/07-pacs-dicom.md mục 6 (deep-link, window.open/window.opener). Thiết kế đầy đủ ở báo cáo
// cuối task "Nối kênh OHIF AI Panel <-> ReportModal bằng postMessage" (xem lịch sử commit).
//
// Nguyên tắc cứng:
//   - KHÔNG BAO GIỜ dùng targetOrigin "*".
//   - RIS_ORIGIN lấy từ cấu hình (window.VR_RIS_CONFIG.risOrigin, đặt trong app-config.js mỗi
//     môi trường - xem deploy/docker/ohif-app-config.js), KHÔNG hard-code trong file này.
//   - Kiểm event.source === window.opener trước khi tin bất kỳ message nào (chống iframe/tab khác
//     giả origin đúng - dù origin đúng, source sai vẫn là nguồn lạ).
//   - Giới hạn độ dài mỗi trường (5000 ký tự), chỉ nhận chuỗi thuần, chỉ nhận đúng 5 key đã biết.

export const AI_DRAFT_SCHEMA_VERSION = 1;
export const ALLOWED_DRAFT_KEYS = ['technique', 'findings', 'diagnosis', 'conclusion', 'recommendation'];
const MAX_FIELD_LENGTH = 5000;

export function getRisOrigin() {
  const cfg = window.VR_RIS_CONFIG;
  const origin = cfg && cfg.risOrigin;
  return typeof origin === 'string' && origin ? origin : null;
}

function sanitizeFields(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const key of ALLOWED_DRAFT_KEYS) {
    const v = raw[key];
    if (typeof v === 'string' && v.length > 0 && v.length <= MAX_FIELD_LENGTH) out[key] = v;
  }
  return out;
}

/**
 * Chuyển "draft" của AI Panel (mảng {key,title,text}, xem aiPanelDataSource.js) sang "fields"
 * cho AI_DRAFT_APPLY. Ánh xạ theo "key", KHÔNG theo "title" hiển thị (yêu cầu cứng của task).
 */
export function draftToFields(draft) {
  const out = {};
  (draft || []).forEach((item) => {
    if (item && typeof item.key === 'string' && typeof item.text === 'string') {
      out[item.key] = item.text;
    }
  });
  return sanitizeFields(out);
}

function canSend() {
  const origin = getRisOrigin();
  if (!origin) {
    // eslint-disable-next-line no-console
    console.warn('[ai-panel][ris-bridge] Chua cau hinh RIS_ORIGIN (window.VR_RIS_CONFIG.risOrigin) - khong gui duoc.');
    return null;
  }
  if (!window.opener) {
    // eslint-disable-next-line no-console
    console.warn('[ai-panel][ris-bridge] window.opener rong - OHIF khong duoc RIS mo bang window.open (hoac bi noopener chan).');
    return null;
  }
  return origin;
}

/** OHIF -> RIS: AI_DRAFT_APPLY. Trả true nếu đã gọi postMessage (không đảm bảo RIS nhận/đồng ý). */
export function sendDraftApply(mode, studyInstanceUID, rawFields) {
  const origin = canSend();
  if (!origin || !studyInstanceUID) return false;
  const fields = sanitizeFields(rawFields);
  if (Object.keys(fields).length === 0) return false;
  window.opener.postMessage(
    { v: AI_DRAFT_SCHEMA_VERSION, type: 'AI_DRAFT_APPLY', mode, studyInstanceUID, fields },
    origin,
  );
  return true;
}

/** OHIF -> RIS: AI_DRAFT_DISMISS (RIS chỉ ghi nhận cục bộ, không gọi API - doc/11 mục 4.2). */
export function sendDraftDismiss(studyInstanceUID) {
  const origin = canSend();
  if (!origin || !studyInstanceUID) return false;
  window.opener.postMessage(
    { v: AI_DRAFT_SCHEMA_VERSION, type: 'AI_DRAFT_DISMISS', studyInstanceUID },
    origin,
  );
  return true;
}

/**
 * Đăng ký lắng nghe AI_DRAFT_ACK từ RIS. Chỉ tin message có event.origin == RIS_ORIGIN cấu hình
 * VÀ event.source === window.opener; sai thì im lặng bỏ qua (console.debug), KHÔNG báo lỗi to.
 * Trả về hàm hủy đăng ký.
 */
export function listenForAck(onAck) {
  const handler = (event) => {
    const origin = getRisOrigin();
    if (!origin || event.origin !== origin) {
      // eslint-disable-next-line no-console
      console.debug('[ai-panel][ris-bridge] bo message tu origin la', event.origin);
      return;
    }
    if (!window.opener || event.source !== window.opener) {
      // eslint-disable-next-line no-console
      console.debug('[ai-panel][ris-bridge] bo message tu window la (khong phai window.opener)');
      return;
    }
    const data = event.data;
    if (!data || typeof data !== 'object') return;
    if (data.v !== AI_DRAFT_SCHEMA_VERSION || data.type !== 'AI_DRAFT_ACK') return;
    if (typeof data.studyInstanceUID !== 'string' || typeof data.ok !== 'boolean') return;
    onAck(data);
  };
  window.addEventListener('message', handler);
  return () => window.removeEventListener('message', handler);
}
