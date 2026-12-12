import { describe, expect, it } from 'vitest'
import { holderBlockReason, type HolderContext } from '@/shared/lib/transitionHolder'
import type { AppUser, RoleCode, Study, UserRef } from '@/shared/lib/types'

/**
 * KHÓA MỀM — "ai đang giữ ca thì mới thao tác được trên ca đó".
 *
 * Gương của `Backend/src/main/java/com/vrris/pacs/rule/TransitionPolicy.java`; bảng luật nằm ở
 * Javadoc của `transitionHolder.ts`:
 *
 * | Bước | Điều kiện | Mã lỗi backend |
 * |---|---|---|
 * | T4 Bỏ dở    | người bấm = `reading_user`              | `REPORT_NOT_HOLDER` |
 * | T5 Chốt đọc | người bấm = `reading_user`              | `REPORT_NOT_HOLDER` |
 * | T6 Mở duyệt | người bấm ≠ người đọc / người viết BC   | `APPROVER_CANNOT_BE_READER` |
 * | T7 Duyệt    | người bấm = `approving_user`, và ≠ người đọc | `NOT_APPROVING_HOLDER` |
 * | T8 Trả lại  | người bấm = `approving_user`            | `NOT_APPROVING_HOLDER` |
 *
 * Mục đích của hàm: nút nào bấm vào chắc chắn ăn 403 thì phải khóa sẵn kèm câu giải thích, chứ
 * không để sáng rồi báo lỗi (xem Javadoc, sự cố trước 2026-12-05).
 */

const BS_DOC: UserRef = { id: 11, username: 'bs.doc', fullName: 'BS Đọc A' }
const BS_DUYET: UserRef = { id: 22, username: 'bs.duyet', fullName: 'BS Duyệt B' }

const userOf = (ref: UserRef, roles: RoleCode[] = ['RADIOLOGIST']): AppUser => ({
  id: ref.id,
  username: ref.username ?? 'u',
  fullName: ref.fullName,
  email: '',
  departmentId: null,
  roles,
})

const studyOf = (over: Partial<Study> = {}): Study => ({
  id: 1,
  accessionNumber: 'ACC-TEST-0001',
  orderId: 1,
  serviceItemId: 1,
  deviceId: null,
  status: 'READING',
  studyInstanceUid: null,
  scheduledAt: '2026-12-10T08:00:00',
  startedAt: null,
  completedAt: null,
  dueAt: null,
  performedBy: null,
  readingUser: null,
  approvingUser: null,
  ...over,
})

const ctx = (over: Partial<HolderContext> & Pick<HolderContext, 'user'>): HolderContext => ({
  study: studyOf(),
  ...over,
})

describe('T4 Bỏ dở / T5 Chốt đọc — chỉ người đang đọc', () => {
  const study = studyOf({ readingUser: BS_DOC })

  it('người đang giữ ca thì không bị chặn', () => {
    const c = ctx({ user: userOf(BS_DOC), study })
    expect(holderBlockReason('T4', c)).toBeUndefined()
    expect(holderBlockReason('T5', c)).toBeUndefined()
  })

  it('người khác bị chặn, câu giải thích nêu tên người đang giữ ca và đúng động từ', () => {
    const c = ctx({ user: userOf(BS_DUYET), study })
    expect(holderBlockReason('T4', c)).toBe(
      'Ca đang do BS Đọc A đọc — chỉ người đang giữ ca mới bỏ dở được')
    expect(holderBlockReason('T5', c)).toBe(
      'Ca đang do BS Đọc A đọc — chỉ người đang giữ ca mới chốt đọc được')
  })

  it('ca chưa có người đọc thì vẫn chặn, gọi chung là "người khác"', () => {
    // readingUser == null nghĩa là chưa ai mở đọc — không ai "đang giữ" nên không ai chốt được.
    const c = ctx({ user: userOf(BS_DOC), study: studyOf({ readingUser: null }) })
    expect(holderBlockReason('T5', c)).toContain('người khác')
  })

  it('trùng tên nhưng khác id vẫn bị chặn (so theo id, không so theo tên)', () => {
    const songTrung: UserRef = { id: 99, username: 'bs.doc2', fullName: 'BS Đọc A' }
    const c = ctx({ user: userOf(songTrung), study })
    expect(holderBlockReason('T4', c)).toBeDefined()
  })
})

describe('T6 Mở duyệt — người duyệt phải khác người đọc', () => {
  const NOT_READER = 'Bạn là người đọc ca này — người duyệt phải khác người đọc'

  it('người đọc ca tự mở duyệt thì bị chặn (APPROVER_CANNOT_BE_READER)', () => {
    const c = ctx({ user: userOf(BS_DOC), study: studyOf({ readingUser: BS_DOC }) })
    expect(holderBlockReason('T6', c)).toBe(NOT_READER)
  })

  it('người viết báo cáo cũng bị chặn, dù không còn là `reading_user`', () => {
    // Ca đã chốt đọc nên reading_user có thể đã bị xóa; vẫn phải nhìn tác giả báo cáo.
    const c = ctx({
      user: userOf(BS_DOC),
      study: studyOf({ status: 'READ', readingUser: null }),
      reportAuthor: BS_DOC,
    })
    expect(holderBlockReason('T6', c)).toBe(NOT_READER)
  })

  it('người khác mở duyệt thì không bị chặn', () => {
    const c = ctx({
      user: userOf(BS_DUYET, ['APPROVER']),
      study: studyOf({ status: 'READ', readingUser: BS_DOC }),
      reportAuthor: BS_DOC,
    })
    expect(holderBlockReason('T6', c)).toBeUndefined()
  })

  it('chưa tải báo cáo (reportAuthor undefined/null) thì chỉ xét người đọc', () => {
    const study = studyOf({ status: 'READ', readingUser: BS_DOC })
    expect(holderBlockReason('T6', ctx({ user: userOf(BS_DUYET), study }))).toBeUndefined()
    expect(holderBlockReason('T6', { user: userOf(BS_DUYET), study, reportAuthor: null }))
      .toBeUndefined()
    expect(holderBlockReason('T6', ctx({ user: userOf(BS_DOC), study }))).toBe(NOT_READER)
  })
})

describe('T7 Duyệt — phải là người đã mở duyệt, và không phải người đọc', () => {
  const NOT_READER = 'Bạn là người đọc ca này — người duyệt phải khác người đọc'

  it('người đã mở duyệt thì duyệt được', () => {
    const c = ctx({
      user: userOf(BS_DUYET, ['APPROVER']),
      study: studyOf({ status: 'APPROVING', readingUser: BS_DOC, approvingUser: BS_DUYET }),
      reportAuthor: BS_DOC,
    })
    expect(holderBlockReason('T7', c)).toBeUndefined()
  })

  it('bác sĩ duyệt khác bị chặn, câu giải thích nêu tên người đang mở duyệt', () => {
    // Đây đúng là sự cố đã xảy ra: nút "Duyệt" sáng trên mọi ca đang duyệt vì giao diện chỉ
    // hỏi vai trò.
    const khac: UserRef = { id: 33, username: 'bs.duyet2', fullName: 'BS Duyệt C' }
    const c = ctx({
      user: userOf(khac, ['APPROVER']),
      study: studyOf({ status: 'APPROVING', approvingUser: BS_DUYET }),
    })
    expect(holderBlockReason('T7', c)).toBe(
      'BS Duyệt B đang mở duyệt ca này — chỉ người đã mở duyệt mới duyệt được')
  })

  it('ca chưa có người mở duyệt thì chặn và gọi chung là "người khác"', () => {
    const c = ctx({
      user: userOf(BS_DUYET, ['APPROVER']),
      study: studyOf({ status: 'APPROVING', approvingUser: null }),
    })
    expect(holderBlockReason('T7', c)).toBe(
      'người khác đang mở duyệt ca này — chỉ người đã mở duyệt mới duyệt được')
  })

  it('đã mở duyệt nhưng chính mình là người đọc thì vẫn chặn (hai lớp luật)', () => {
    const c = ctx({
      user: userOf(BS_DOC),
      study: studyOf({ status: 'APPROVING', readingUser: BS_DOC, approvingUser: BS_DOC }),
    })
    expect(holderBlockReason('T7', c)).toBe(NOT_READER)
  })

  it('đã mở duyệt nhưng là tác giả báo cáo thì cũng chặn', () => {
    const c = ctx({
      user: userOf(BS_DOC),
      study: studyOf({ status: 'APPROVING', readingUser: null, approvingUser: BS_DOC }),
      reportAuthor: BS_DOC,
    })
    expect(holderBlockReason('T7', c)).toBe(NOT_READER)
  })
})

describe('T8 Trả lại để sửa — phải là người đã mở duyệt', () => {
  it('người đã mở duyệt thì trả lại được, kể cả khi là người đọc', () => {
    // T8 không có luật "khác người đọc": trả lại là nhả ca, không phải phê chuẩn kết quả.
    const c = ctx({
      user: userOf(BS_DOC),
      study: studyOf({ status: 'APPROVING', readingUser: BS_DOC, approvingUser: BS_DOC }),
      reportAuthor: BS_DOC,
    })
    expect(holderBlockReason('T8', c)).toBeUndefined()
  })

  it('người khác bị chặn, câu giải thích dùng động từ "trả lại"', () => {
    const c = ctx({
      user: userOf(BS_DOC),
      study: studyOf({ status: 'APPROVING', approvingUser: BS_DUYET }),
    })
    expect(holderBlockReason('T8', c)).toBe(
      'BS Duyệt B đang mở duyệt ca này — chỉ người đã mở duyệt mới trả lại được')
  })

  it('ca chưa có người mở duyệt thì chặn', () => {
    const c = ctx({ user: userOf(BS_DUYET), study: studyOf({ status: 'APPROVING' }) })
    expect(holderBlockReason('T8', c)).toContain('người khác')
  })
})

describe('các bước không có khóa mềm', () => {
  it('T2, T3, T9, T10 không bị chặn bởi khóa mềm (backend chỉ xét vai trò + trạng thái)', () => {
    // Ca đang do người khác giữ cả hai đầu mà T2/T3/T9/T10 vẫn không bị hàm này chặn — quyền
    // theo vai trò do `can(user, …)` lo, không phải việc của khóa mềm.
    const c = ctx({
      user: userOf(BS_DUYET),
      study: studyOf({ readingUser: BS_DOC, approvingUser: BS_DOC }),
      reportAuthor: BS_DOC,
    })
    for (const code of ['T2', 'T3', 'T9', 'T10']) {
      expect(holderBlockReason(code, c), `${code} không có khóa mềm`).toBeUndefined()
    }
  })

  it('mã lạ / mã rỗng cũng không bị chặn (nhánh default)', () => {
    const c = ctx({ user: userOf(BS_DOC), study: studyOf({ readingUser: BS_DUYET }) })
    expect(holderBlockReason('T1', c)).toBeUndefined()
    expect(holderBlockReason('', c)).toBeUndefined()
    expect(holderBlockReason('t5', c)).toBeUndefined() // phân biệt chữ hoa/thường
  })

  it('ADMIN không được miễn khóa mềm ở hàm này', () => {
    // Javadoc ghi "T4: ADMIN được miễn, đó là Giải phóng khóa" — miễn đó KHÔNG nằm ở đây mà do
    // nơi gọi xử lý qua quyền `study.release`. Chốt lại để không ai tưởng hàm này đã lo.
    const c = ctx({ user: userOf({ id: 1, fullName: 'Quản trị' }, ['ADMIN']), study: studyOf({ readingUser: BS_DOC }) })
    expect(holderBlockReason('T4', c)).toBeDefined()
  })
})
