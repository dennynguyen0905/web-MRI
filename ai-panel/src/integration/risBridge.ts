import type { ReportDraftFields } from '@/types/reportDraft'

/**
 * ============================================================================================
 * GIẢ ĐỊNH VÀ KHOẢNG HỞ KIẾN TRÚC — ĐỌC TRƯỚC KHI DÙNG FILE NÀY
 * ============================================================================================
 *
 * Nhiệm vụ yêu cầu: 3 nút hành động ở AI Panel phải CHÉP nội dung nháp sang form báo cáo
 * chính của RIS (`ReportModal`). AI Panel chạy BÊN TRONG OHIF; OHIF và RIS là hai app ở hai tab
 * riêng — KHÔNG có chung store trong trình duyệt.
 *
 * Cơ chế giữa hai tab là `postMessage` qua `window.opener`. Hiện trạng của RIS
 * (`Frontend/src/features/studies/api/viewerApi.ts`): mở OHIF bằng `window.open(url, '_blank')`,
 * KHÔNG dùng `noopener`, nên tab OHIF có `window.opener`. Nhưng RIS chỉ nhận message
 * `AI_DRAFT_APPLY` / `AI_DRAFT_DISMISS` (`Frontend/src/features/reports/integration/aiDraftBridge.ts`),
 * do bản port chạy trong OHIF gửi (`deploy/ohif-extensions/vr-ris-demo-panel/src/risBridge.js`).
 *
 * File này (gói component độc lập, chạy demo) vẫn gửi kiểu message riêng
 * `vr-ris-pacs/ai-panel-draft-handoff`, RIS hiện KHÔNG lắng nghe — `delivered: true` ở đây chỉ có
 * nghĩa là đã gọi `postMessage`. Khi không có `window.opener` (trang mở trực tiếp), nó rơi về một
 * fallback rõ ràng là tạm (chép nội dung vào clipboard + thông báo cho bác sĩ) thay vì âm thầm
 * không làm gì hoặc giả vờ đã gửi thành công.
 * ============================================================================================
 */

export type RisActionKind = 'USE_AS_IS' | 'EDIT_BEFORE_USE' | 'DISMISS'

export interface AiDraftHandoff {
  study_instance_uid: string
  action: RisActionKind
  /** `null` khi `action = DISMISS` — mở form báo cáo trống, không tham chiếu nháp AI nào. */
  draft: ReportDraftFields | null
  source_finding_label: string | null
  model_name: string
  model_version: string
}

export type AiAuditAction =
  | 'AI_SUGGESTION_VIEWED'
  | 'AI_SUGGESTION_ACCEPTED'
  | 'AI_SUGGESTION_EDITED'
  | 'AI_SUGGESTION_REJECTED'

export interface AiAuditDetail {
  study_instance_uid: string
  model_name?: string
  model_version?: string
}

export type RisBridgeChannel = 'postMessage' | 'clipboard-fallback' | 'none'

export interface RisBridgeResult {
  delivered: boolean
  channel: RisBridgeChannel
  message: string
}

export interface RisBridge {
  /** Chép nội dung nháp sang `ReportModal` của RIS (ba nút hành động ở mục 5.2.5.d). */
  sendDraftToReportForm(payload: AiDraftHandoff): Promise<RisBridgeResult>
  /**
   * Ghi audit_log phía RIS (doc/11-ai-design.md mục 6.1). KHÔNG bịa endpoint — AI Panel (chạy
   * trong OHIF, không có session/JWT của bác sĩ) không thể tự gọi API RIS có xác thực; hàm này
   * chỉ CHUYỂN TIẾP event qua cùng cơ chế với `sendDraftToReportForm`, để phía RIS (đang có
   * session bác sĩ) tự gọi API audit thật của nó. Khi không chuyển tiếp được, chỉ log ra
   * console kèm TODO — không throw, không chặn luồng UI.
   *
   * Trả về `RisBridgeResult` (cùng hình dạng với `sendDraftToReportForm`) để UI biết CHẮC là
   * event đã chuyển tiếp được hay chưa, thay vì âm thầm coi như đã ghi — bác sĩ cần thấy rõ nếu
   * hành động của mình KHÔNG vào được audit log.
   */
  logAiAction(action: AiAuditAction, detail: AiAuditDetail): RisBridgeResult
}

const RIS_MESSAGE_TYPE = 'vr-ris-pacs/ai-panel-draft-handoff'
const RIS_AUDIT_MESSAGE_TYPE = 'vr-ris-pacs/ai-panel-audit'

/**
 * Implementation duy nhất hôm nay — xem ghi chú đầu file về giới hạn `window.opener`.
 * `risOrigin` dùng để giới hạn `targetOrigin` của `postMessage` (không gửi cho "*") — truyền
 * đúng origin RIS (ví dụ `http://localhost:8090`), không hardcode trong file này.
 */
export function createWindowOpenerRisBridge(risOrigin: string): RisBridge {
  function tryPostMessage(type: string, payload: unknown): boolean {
    if (typeof window === 'undefined' || !window.opener) return false
    try {
      window.opener.postMessage({ type, payload }, risOrigin)
      return true
    } catch (err) {
      console.error('RisBridge: postMessage tới RIS thất bại', err)
      return false
    }
  }

  return {
    async sendDraftToReportForm(payload) {
      if (tryPostMessage(RIS_MESSAGE_TYPE, payload)) {
        return { delivered: true, channel: 'postMessage', message: 'Đã gửi nội dung sang tab RIS.' }
      }

      // Fallback TẠM (xem ghi chú đầu file): không có window.opener (trang không được mở từ RIS)
      // hoặc postMessage lỗi. Chép nội dung ra clipboard để bác sĩ tự dán — không giả vờ đã
      // gửi thành công.
      const text = formatDraftForClipboard(payload)
      const copied = await copyToClipboard(text)
      return {
        delivered: false,
        channel: copied ? 'clipboard-fallback' : 'none',
        message: copied
          ? 'Không tự chuyển được sang RIS (xem integration/risBridge.ts). Đã chép nội dung nháp — mở tab RIS và dán vào đúng ô trong "Báo cáo kết quả".'
          : 'Không tự chuyển được sang RIS và cũng không chép được vào clipboard. Vui lòng mở lại nội dung gợi ý trong AI Panel và nhập tay vào "Báo cáo kết quả".',
      }
    },

    logAiAction(action, detail) {
      const delivered = tryPostMessage(RIS_AUDIT_MESSAGE_TYPE, { action, ...detail })
      if (!delivered) {
        // TODO(H-04 / endpoint audit AI): RIS cần lắng nghe message này (xem ghi chú đầu file)
        // và tự gọi API audit_log của nó bằng session bác sĩ hiện tại.
        console.debug('[AI Panel audit — stub, chưa chuyển tiếp được tới RIS]', action, detail)
      }
      return {
        delivered,
        channel: delivered ? 'postMessage' : 'none',
        message: delivered
          ? 'Đã ghi nhận vào audit log.'
          : 'KHÔNG tự ghi được vào audit log (chưa chuyển tiếp được sang tab RIS — xem integration/risBridge.ts). Hành động mới chỉ hiện trong phiên AI Panel này.',
      }
    },
  }
}

function formatDraftForClipboard(payload: AiDraftHandoff): string {
  if (payload.action === 'DISMISS' || !payload.draft) {
    return 'Bác sĩ đã bấm "Bỏ qua gợi ý" — không có nội dung nháp để dán.'
  }
  const d = payload.draft
  return [
    `Kỹ thuật: ${d.technique}`,
    `Mô tả: ${d.findings}`,
    `Chẩn đoán: ${d.diagnosis}`,
    `Kết luận: ${d.conclusion}`,
    `Khuyến nghị: ${d.recommendation}`,
  ].join('\n')
}

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}
