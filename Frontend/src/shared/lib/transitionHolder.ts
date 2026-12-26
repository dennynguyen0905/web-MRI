import type { AppUser, Study, UserRef } from './types'

/**
 * KHÓA MỀM — ai đang giữ ca thì mới thao tác được trên ca đó.
 *
 * Gương của `Backend/src/main/java/com/vrris/pacs/rule/TransitionPolicy.java` (và bản sao trong
 * `shared/api/mock/mockClient.ts`):
 *
 * | Bước | Điều kiện backend | Mã lỗi khi vi phạm |
 * |---|---|---|
 * | T4 Bỏ dở     | người bấm = `reading_user` (ADMIN được miễn, đó là "Giải phóng khóa") | `REPORT_NOT_HOLDER` |
 * | T5 Chốt đọc  | người bấm = `reading_user`                                            | `REPORT_NOT_HOLDER` |
 * | T6 Mở duyệt  | người bấm ≠ người đọc / người viết báo cáo                            | `APPROVER_CANNOT_BE_READER` |
 * | T7 Duyệt     | người bấm = `approving_user`, và ≠ người đọc                          | `NOT_APPROVING_HOLDER` |
 * | T8 Trả lại   | người bấm = `approving_user`                                          | `NOT_APPROVING_HOLDER` |
 *
 * **Vì sao cần ở Frontend.** Backend vẫn là nơi chốt (Frontend không phải lớp bảo vệ, AGENTS.md
 * mục 4). Nhưng trước 2026-12-05 giao diện chỉ hỏi VAI TRÒ (`can(user, 'report.approve')`) nên
 * mọi BS duyệt đều thấy nút "Duyệt" sáng trên **mọi** ca đang duyệt, kể cả ca do đồng nghiệp
 * khác mở — bấm vào thì chắc chắn ăn 403 *"Chỉ người đã mở duyệt được duyệt ca chụp này."*
 * Nút sáng mà bấm vào chắc chắn hỏng là lỗi của giao diện, không phải của luật.
 *
 * Hàm này trả về **câu giải thích** khi bước đi bị chặn, hoặc `undefined` khi được phép — dùng
 * thẳng cho `disabled` và `title` của nút.
 */
export interface HolderContext {
  user: AppUser
  study: Study
  /** `created_by` của báo cáo hiện hành, nếu đã tải. */
  reportAuthor?: UserRef | null
}

const nameOf = (u: UserRef | null | undefined) => u?.fullName ?? 'người khác'

function isHolder(holder: UserRef | null | undefined, user: AppUser): boolean {
  return holder != null && holder.id === user.id
}

/** Người duyệt không được là người đọc hay người viết báo cáo (`APPROVER_CANNOT_BE_READER`). */
function isReaderOfStudy({ user, study, reportAuthor }: HolderContext): boolean {
  return isHolder(study.readingUser, user) || isHolder(reportAuthor, user)
}

const NOT_READER = 'Bạn là người đọc ca này — người duyệt phải khác người đọc'

/**
 * Lý do chặn bước `code` với người đang đăng nhập, hoặc `undefined` nếu không chặn.
 *
 * Chỉ xét **khóa mềm**; quyền theo vai trò vẫn do `can(user, …)` lo, và các điều kiện khác
 * (báo cáo chưa đủ kỹ thuật/kết luận, ca đã có ảnh…) do nơi gọi tự kiểm.
 */
export function holderBlockReason(code: string, ctx: HolderContext): string | undefined {
  const { user, study } = ctx
  switch (code) {
    case 'T4':
    case 'T5': {
      if (isHolder(study.readingUser, user)) return undefined
      const verb = code === 'T5' ? 'chốt đọc' : 'bỏ dở'
      return `Ca đang do ${nameOf(study.readingUser)} đọc — chỉ người đang giữ ca mới ${verb} được`
    }
    case 'T6':
      return isReaderOfStudy(ctx) ? NOT_READER : undefined
    case 'T7': {
      if (!isHolder(study.approvingUser, user)) {
        return `${nameOf(study.approvingUser)} đang mở duyệt ca này — chỉ người đã mở duyệt mới duyệt được`
      }
      return isReaderOfStudy(ctx) ? NOT_READER : undefined
    }
    case 'T8':
      return isHolder(study.approvingUser, user)
        ? undefined
        : `${nameOf(study.approvingUser)} đang mở duyệt ca này — chỉ người đã mở duyệt mới trả lại được`
    default:
      // T2, T3, T9, T10 không chặn theo khóa mềm ở đây. Backend vẫn kiểm thêm: T3 từ chối nếu ca đã có
      // người đọc khác, T2/T10 xét ca đã có ảnh chưa, T9/T10 bắt buộc lý do.
      return undefined
  }
}
