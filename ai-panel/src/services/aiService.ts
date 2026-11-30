import type { AiAnalysis, AiEligibility } from '@/types/aiAnalysis'

/**
 * Không nối được tới AI Backend (dịch vụ suy luận cục bộ chưa bật, sai địa chỉ, bị chặn CORS…).
 * KHÁC với `ai_status = FAILED` (AI chạy nhưng lỗi) và `NOT_TRIGGERED` (chưa chạy) — panel phải
 * nói rõ "dịch vụ AI chưa chạy", không được giả vờ là "chưa có kết quả".
 */
export class AiServiceUnavailableError extends Error {
  constructor(message = 'Không kết nối được dịch vụ AI') {
    super(message)
    this.name = 'AiServiceUnavailableError'
  }
}

/** AI Backend từ chối chạy (ca thiếu chuỗi ảnh…). `message` là câu tiếng Việt hiển thị được. */
export class AiRequestRejectedError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AiRequestRejectedError'
  }
}

/**
 * Cổng đọc dữ liệu AI (doc/11-ai-design.md mục 1.1 bảng "AI ↔ RIS", mục 3.2). AI Panel đọc
 * dữ liệu phi ảnh (nhãn, điểm tin cậy, văn bản nháp) trực tiếp từ API đọc của AI Backend theo
 * `StudyInstanceUID` — KHÔNG đọc qua RIS, KHÔNG gọi thẳng MySQL của RIS.
 *
 * Hai implementation: `MockAiClient` (fixture, demo 5 trạng thái) và `HttpAiClient` (dịch vụ suy
 * luận cục bộ chạy GPU — `inference-server/`). `AiPanel` nhận `aiService` qua props nên đổi
 * implementation không sửa UI.
 */
export interface AiService {
  /**
   * Trả `null` nghĩa là `ai_status = NOT_TRIGGERED` — chưa từng có lượt xử lý AI nào cho study
   * này (không có bản ghi `ai_analysis`, doc/11 mục 2 bước 1). Không throw cho trường hợp này.
   * Throw `AiServiceUnavailableError` khi không nối được AI Backend.
   */
  getAnalysis(studyInstanceUid: string, signal?: AbortSignal): Promise<AiAnalysis | null>

  /** Ca này đủ điều kiện để chạy AI không (chỉ xem siêu dữ liệu, không tải ảnh). */
  getEligibility(studyInstanceUid: string, signal?: AbortSignal): Promise<AiEligibility>

  /**
   * Yêu cầu chạy AI cho ca này (bác sĩ bấm nút) → trả bản ghi `PENDING`. `force` = chạy lại cả
   * khi đã có kết quả/đã lỗi. Throw `AiRequestRejectedError` nếu AI Backend từ chối.
   */
  triggerAnalysis(studyInstanceUid: string, opts?: { force?: boolean; signal?: AbortSignal }): Promise<AiAnalysis>
}
