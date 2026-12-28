import { describe, expect, it } from 'vitest'
import {
  STATUS_META, STATUS_ORDER, WORKLIST_TABS, isStudyStatus, tabCount, tabLabel, tabOfStatus, tabStatuses,
} from '@/shared/lib/status'
import type { StudyStatus } from '@/shared/lib/types'

/**
 * TC-16 (`doc/12` mục 3.1): worklist phải đếm đủ 7 nhóm trạng thái, kể cả `CANCELLED`, để ca đã
 * hủy vẫn tra cứu được chứ không biến mất khỏi giao diện. Nối tiếp bộ test cũ
 * `Test_cases/unit/status.spec.ts` (xóa ở commit `5b615f0`).
 *
 * LƯU Ý VỀ TÀI LIỆU: `doc/12` phiên bản 0.1 (2026-11-05) ghi TC-16 bị chặn vì "Frontend chưa có
 * CANCELLED trong src/lib/types.ts". Điều này ĐÃ LỖI THỜI — từ 2026-11-12 Frontend có đủ 7 giá
 * trị tại `src/shared/lib/types.ts`. Test dưới đây chốt lại điều đó.
 */
describe('TC-16: đủ 7 nhóm trạng thái', () => {
  const EXPECTED: StudyStatus[] = [
    'SCHEDULED', 'UNREAD', 'READING', 'READ', 'APPROVING', 'APPROVED', 'CANCELLED',
  ]

  it('STATUS_ORDER có đúng 7 trạng thái, đúng thứ tự vòng đời', () => {
    expect(STATUS_ORDER).toEqual(EXPECTED)
    expect(STATUS_ORDER).toHaveLength(7)
  })

  it('STATUS_META phủ đủ 7 trạng thái, mỗi trạng thái có nhãn tiếng Việt không rỗng', () => {
    expect(Object.keys(STATUS_META)).toHaveLength(7)
    for (const s of EXPECTED) {
      expect(STATUS_META[s], `thiếu meta cho ${s}`).toBeDefined()
      expect(STATUS_META[s].key).toBe(s)
      expect(STATUS_META[s].label.trim().length).toBeGreaterThan(0)
      expect(STATUS_META[s].color.trim().length).toBeGreaterThan(0)
      expect(STATUS_META[s].shape.trim().length).toBeGreaterThan(0)
    }
  })

  it('CANCELLED tồn tại và có nhãn "Đã hủy" (chốt lại dòng lỗi thời của doc/12)', () => {
    expect(isStudyStatus('CANCELLED')).toBe(true)
    expect(STATUS_META.CANCELLED.label).toBe('Đã hủy')
  })

  it('hình dáng chốt chỉ dùng trong tập đã định nghĩa', () => {
    const allowed = ['clock', 'dot', 'ring', 'check', 'square', 'cross']
    for (const s of EXPECTED) expect(allowed).toContain(STATUS_META[s].shape)
  })

  it('READING và READ dùng chung shape "dot", phân biệt bằng màu (có chủ ý)', () => {
    // Không phải lỗi: 6 shape cho 7 trạng thái. Hai trạng thái "đang đọc"/"đọc xong" cùng là
    // chấm tròn, khác màu. Chốt lại để ai đổi shape thì biết mình đang đổi quy ước hiển thị.
    expect(STATUS_META.READING.shape).toBe('dot')
    expect(STATUS_META.READ.shape).toBe('dot')
    expect(STATUS_META.READING.color).not.toBe(STATUS_META.READ.color)
  })

  it('màu chữ lấy từ biến CSS --color-st-*, không viết mã màu cứng', () => {
    // Màu trạng thái là một nguồn duy nhất trong CSS; hard-code ở đây là lệch khỏi theme.
    for (const s of EXPECTED) expect(STATUS_META[s].color).toMatch(/^var\(--color-st-[a-z]+\)$/)
  })
})

describe('5 tab worklist (WORKLIST_TABS)', () => {
  const STATUS_TABS = WORKLIST_TABS.filter(t => t.key !== 'ALL')

  it('đúng 5 tab theo thứ tự hiển thị, nhãn tiếng Việt', () => {
    expect(WORKLIST_TABS.map(t => [t.key, t.label])).toEqual([
      ['ALL', 'Tất cả'],
      ['ACTION', 'Chờ chụp / Chờ đọc'],
      ['REVIEW', 'Đang duyệt'],
      ['APPROVED', 'Duyệt xong'],
      ['CANCELLED', 'Đã hủy'],
    ])
  })

  it('mỗi tab gửi đúng danh sách trạng thái; "Tất cả" không lọc trạng thái', () => {
    expect(tabStatuses('ALL')).toEqual([])
    expect(tabStatuses('ACTION')).toEqual(['SCHEDULED', 'UNREAD', 'READING'])
    expect(tabStatuses('REVIEW')).toEqual(['READ', 'APPROVING'])
    expect(tabStatuses('APPROVED')).toEqual(['APPROVED'])
    expect(tabStatuses('CANCELLED')).toEqual(['CANCELLED'])
  })

  it('bốn tab trạng thái phủ kín 7 trạng thái và không chồng lấn nhau', () => {
    const union = STATUS_TABS.flatMap(t => t.statuses)
    expect(union).toHaveLength(7)
    expect(new Set(union).size).toBe(7)
    expect([...union].sort()).toEqual([...STATUS_ORDER].sort())
  })

  it('tabOfStatus trả đúng tab cho cả 7 trạng thái, không bao giờ là "Tất cả"', () => {
    const expected: Record<StudyStatus, string> = {
      SCHEDULED: 'ACTION', UNREAD: 'ACTION', READING: 'ACTION',
      READ: 'REVIEW', APPROVING: 'REVIEW', APPROVED: 'APPROVED', CANCELLED: 'CANCELLED',
    }
    for (const s of STATUS_ORDER) {
      expect(tabOfStatus(s)).toBe(expected[s])
      expect(tabStatuses(tabOfStatus(s))).toContain(s)
    }
  })

  it('chỉ tab "Đã hủy" giảm độ nổi bật', () => {
    expect(WORKLIST_TABS.filter(t => t.muted).map(t => t.key)).toEqual(['CANCELLED'])
  })

  it('tabLabel và tabCount: "Tất cả" = tổng, tab khác = tổng các trạng thái của tab; chưa có số đếm thì 0', () => {
    expect(tabLabel('REVIEW')).toBe('Đang duyệt')
    const byStatus: Record<StudyStatus, number> = {
      SCHEDULED: 1, UNREAD: 2, READING: 3, READ: 4, APPROVING: 5, APPROVED: 6, CANCELLED: 7,
    }
    const counts = { total: 28, byStatus }
    expect(tabCount('ALL', counts)).toBe(28)
    expect(tabCount('ACTION', counts)).toBe(6)
    expect(tabCount('REVIEW', counts)).toBe(9)
    expect(tabCount('APPROVED', counts)).toBe(6)
    expect(tabCount('CANCELLED', counts)).toBe(7)
    expect(tabCount('ACTION', null)).toBe(0)
    expect(tabCount('ALL', undefined)).toBe(0)
  })
})

describe('isStudyStatus chặn giá trị lạ', () => {
  it('nhận đúng 7 mã hợp lệ', () => {
    for (const s of STATUS_ORDER) expect(isStudyStatus(s)).toBe(true)
  })

  it('từ chối mã không thuộc ERD', () => {
    expect(isStudyStatus('COMPLETED')).toBe(false)
    expect(isStudyStatus('')).toBe(false)
    expect(isStudyStatus('scheduled')).toBe(false)
    expect(isStudyStatus('SCHEDULED ')).toBe(false)
  })

  // CHƯA CHỐT — lỗ hổng đã biết, KHÔNG viết test chốt hành vi sai: `value in STATUS_META` đi
  // theo cả prototype chain, nên `isStudyStatus('toString')` và `isStudyStatus('constructor')`
  // hiện trả `true`. Chưa có nơi nào gọi `isStudyStatus` nên chưa gây lỗi thật; sửa thì dùng
  // `Object.hasOwn(STATUS_META, value)` rồi bỏ chú thích này và thêm test.
})
