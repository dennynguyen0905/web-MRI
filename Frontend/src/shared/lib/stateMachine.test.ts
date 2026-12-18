import { describe, expect, it } from 'vitest'
import { TRANSITIONS, canEditReport, transitionsFrom } from '@/shared/lib/stateMachine'
import { STATUS_ORDER } from '@/shared/lib/status'
import type { StudyStatus } from '@/shared/lib/types'

/**
 * State machine ca chụp — `doc/03-state-machine.md` mục 2.2/2.5, đối chiếu
 * `doc/06-rbac-matrix.md` mục 4 (T1–T10). Nối tiếp bộ test cũ
 * `Test_cases/unit/stateMachine.spec.ts` (xóa ở commit `5b615f0` khi bộ QA chuyển sang Java).
 *
 * `auth.test.ts` đã chốt bảng TRANSITIONS (from/to/permission/exceptional) theo `doc/06b`. Phần
 * CHƯA được phủ là hai hàm dẫn xuất `transitionsFrom()` và `canEditReport()` — đó là phần test
 * này nhắm vào.
 */
describe('transitionsFrom', () => {
  it('SCHEDULED có đúng 2 nhánh: T2 (nhận ảnh) và T10 (hủy ca)', () => {
    const codes = transitionsFrom('SCHEDULED').map(t => t.code).sort()
    expect(codes).toEqual(['T10', 'T2'])
  })

  it('UNREAD chỉ có T3 (mở ca để đọc)', () => {
    expect(transitionsFrom('UNREAD').map(t => t.code)).toEqual(['T3'])
  })

  it('READING có T5 (chốt báo cáo) và T4 (bỏ dở)', () => {
    const codes = transitionsFrom('READING').map(t => t.code).sort()
    expect(codes).toEqual(['T4', 'T5'])
  })

  it('READ chỉ có T6; APPROVING có T7 và T8; APPROVED chỉ có T9', () => {
    expect(transitionsFrom('READ').map(t => t.code)).toEqual(['T6'])
    expect(transitionsFrom('APPROVING').map(t => t.code).sort()).toEqual(['T7', 'T8'])
    expect(transitionsFrom('APPROVED').map(t => t.code)).toEqual(['T9'])
  })

  it('CANCELLED là trạng thái cuối: không có bước chuyển nào đi ra', () => {
    expect(transitionsFrom('CANCELLED')).toEqual([])
  })

  it('giữ nguyên thứ tự khai báo trong TRANSITIONS (T5 trước T4 ở màn đọc)', () => {
    // Thứ tự này là thứ tự nút trên giao diện: "Lưu báo cáo chính thức" đứng trước "Bỏ dở".
    expect(transitionsFrom('READING').map(t => t.code)).toEqual(['T5', 'T4'])
  })

  it('mọi bước trả về đều có `from` khớp trạng thái được hỏi', () => {
    for (const s of STATUS_ORDER) {
      for (const t of transitionsFrom(s)) expect(t.from).toBe(s)
    }
  })

  it('tổng các nhánh trên 7 trạng thái đúng bằng số bước trong TRANSITIONS', () => {
    const total = STATUS_ORDER.reduce((n, s) => n + transitionsFrom(s).length, 0)
    expect(total).toBe(TRANSITIONS.length)
    expect(TRANSITIONS).toHaveLength(9)
  })

  it('mọi đích đến đều là trạng thái hợp lệ của ERD', () => {
    for (const t of TRANSITIONS) {
      expect(STATUS_ORDER).toContain(t.from)
      expect(STATUS_ORDER).toContain(t.to)
    }
  })

  it('mã bước không trùng nhau', () => {
    const codes = TRANSITIONS.map(t => t.code)
    expect(new Set(codes).size).toBe(codes.length)
  })
})

describe('canEditReport', () => {
  it('cho gõ khi ca đang READING', () => {
    expect(canEditReport('READING')).toBe(true)
  })

  it('cho gõ khi ca còn UNREAD — vì reportSteps tự mở ca (T3) trước khi PUT', () => {
    expect(canEditReport('UNREAD')).toBe(true)
  })

  it('chỉ xem ở các trạng thái còn lại', () => {
    const readOnly: StudyStatus[] = ['SCHEDULED', 'READ', 'APPROVING', 'APPROVED', 'CANCELLED']
    for (const s of readOnly) {
      expect(canEditReport(s), `${s} phải là chỉ xem`).toBe(false)
    }
  })

  it('phủ đủ 7 trạng thái: đúng 2 trạng thái cho gõ', () => {
    expect(STATUS_ORDER.filter(canEditReport)).toEqual(['UNREAD', 'READING'])
  })

  it('ca đã duyệt xong không cho gõ (phải T9 mở lại trước)', () => {
    // Chốt lại luật: sửa báo cáo của ca APPROVED chỉ qua "Mở lại ca", không gõ thẳng.
    expect(canEditReport('APPROVED')).toBe(false)
    expect(transitionsFrom('APPROVED').map(t => t.to)).toEqual(['READING'])
  })
})

describe('nhánh ngoại lệ bắt buộc nhập lý do', () => {
  it('đúng 4 bước ngoại lệ: T4, T8, T9, T10', () => {
    const codes = TRANSITIONS.filter(t => t.exceptional).map(t => t.code).sort()
    expect(codes).toEqual(['T10', 'T4', 'T8', 'T9'])
  })

  it('các bước thông thường không bắt lý do', () => {
    const normal = TRANSITIONS.filter(t => !t.exceptional).map(t => t.code).sort()
    expect(normal).toEqual(['T2', 'T3', 'T5', 'T6', 'T7'])
  })
})
