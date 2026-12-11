import { describe, expect, it } from 'vitest'
import {
  buildUpdateBody, editableOf, emptySnapshot, normalizeDrugs, normalizeLabs, normalizeOverview,
  normalizeSurgery, parsePayload, toClinicalSnapshot, LIMITS,
  type ClinicalSnapshot,
} from './snapshotEdit'

/* Hàm thuần của việc sửa thông tin lâm sàng: dựng body PUT và kiểm tra form (giới hạn chép từ backend). */

const base = (): ClinicalSnapshot => ({
  orderId: 7, source: 'SEED', fetchedAt: '2026-10-31T03:00:00Z', versionNo: 3, updatedAt: null, updatedBy: null,
  overview: { 'Lý do khám': 'Đau đầu' },
  labs: [{ stt: 1, ten: 'Glucose: 5,6 mmol/L', trang_thai: 'Bình thường' }],
  functional: [{ ten_dich_vu: 'Điện tim', ket_qua: 'Nhịp xoang' }],
  drugs: [{ ten: 'Amlodipin 5 mg', so_luong: 30, don_vi: 'viên' }],
  surgery: [],
})

describe('dựng body PUT', () => {
  it('lấy base_version từ phiên bản đang xem và giữ nguyên các phần không sửa', () => {
    const body = buildUpdateBody(base(), { overview: { 'Bệnh sử': 'Ho 3 tuần' } }, '  Cập nhật bệnh sử  ')
    expect(body.base_version).toBe(3)
    expect(body.overview).toEqual({ 'Bệnh sử': 'Ho 3 tuần' })
    expect(body.labs).toEqual([{ ten: 'Glucose: 5,6 mmol/L', trang_thai: 'Bình thường' }]) // stt do server đánh
    expect(body.drugs).toEqual([{ ten: 'Amlodipin 5 mg', so_luong: 30, don_vi: 'viên' }])
    expect(body.surgery).toEqual([])
    expect(body.change_note).toBe('Cập nhật bệnh sử')
  })

  it('không gửi tab chẩn đoán chức năng (thuộc dữ liệu RIS) và ghi chú rỗng thành null', () => {
    const body = buildUpdateBody(base(), {}, '   ')
    expect(Object.keys(body).sort()).toEqual(['base_version', 'change_note', 'drugs', 'labs', 'overview', 'surgery'])
    expect(body.change_note).toBeNull()
  })

  it('chỉ định chưa có dữ liệu: snapshot trống có base_version = 0', () => {
    const body = buildUpdateBody(emptySnapshot(9), { labs: [{ ten: 'CRP', trang_thai: 'Tăng' }] })
    expect(body.base_version).toBe(0)
    expect(body.labs).toEqual([{ ten: 'CRP', trang_thai: 'Tăng' }])
    expect(body.overview).toEqual({})
  })

  it('editableOf trả bản sao: sửa bản sao không làm đổi snapshot gốc', () => {
    const s = base()
    const e = editableOf(s)
    e.overview['Lý do khám'] = 'Khác'
    e.drugs[0].so_luong = 99
    expect(s.overview['Lý do khám']).toBe('Đau đầu')
    expect(s.drugs[0].so_luong).toBe(30)
  })
})

describe('đọc payload', () => {
  it('chịu được payload thiếu khóa hoặc sai kiểu', () => {
    expect(parsePayload(null)).toEqual({ overview: {}, labs: [], functional: [], drugs: [], surgery: [] })
    const p = parsePayload({ overview: ['x'], labs: 'x', drugs: [{ ten: 'A', so_luong: '5', don_vi: 'viên' }], surgery: [{ ten: 'Mổ', ngay: '' }] })
    expect(p.overview).toEqual({})
    expect(p.labs).toEqual([])
    expect(p.drugs).toEqual([{ ten: 'A', so_luong: 5, don_vi: 'viên' }])
    expect(p.surgery).toEqual([{ ten: 'Mổ', ngay: null, ghi_chu: null }])
  })

  it('backend cũ chưa có version_no thì coi là phiên bản 1', () => {
    const s = toClinicalSnapshot({ order_id: 1, source: 'SEED', fetched_at: 'x', payload: {} })
    expect(s.versionNo).toBe(1)
    expect(s.updatedBy).toBeNull()
  })
})

describe('kiểm tra form', () => {
  it('overview: bỏ dòng trống, bỏ mục thiếu nội dung, cắt khoảng trắng', () => {
    const r = normalizeOverview([
      { key: ' Bệnh sử ', value: '  Ho 3 tuần ' }, { key: '', value: '' }, { key: 'Tiền sử', value: '   ' },
    ])
    expect(r).toEqual({ ok: true, value: { 'Bệnh sử': 'Ho 3 tuần' } })
  })

  it('overview: báo lỗi khi có nội dung mà thiếu tên mục, hoặc tên mục trùng, hoặc quá dài', () => {
    expect(normalizeOverview([{ key: '', value: 'x' }])).toMatchObject({ ok: false })
    expect(normalizeOverview([{ key: 'A', value: '1' }, { key: ' A ', value: '2' }])).toMatchObject({ ok: false })
    expect(normalizeOverview([{ key: 'A', value: 'x'.repeat(LIMITS.overviewValue + 1) }])).toMatchObject({ ok: false })
  })

  it('xét nghiệm: dòng mới chưa nhập gì bị bỏ, thiếu tên thì lỗi', () => {
    expect(normalizeLabs([{ ten: '', trang_thai: 'Bình thường' }])).toEqual({ ok: true, value: [] })
    expect(normalizeLabs([{ ten: 'CRP 12', trang_thai: 'Tăng' }])).toEqual({ ok: true, value: [{ ten: 'CRP 12', trang_thai: 'Tăng' }] })
    expect(normalizeLabs([{ ten: '', trang_thai: 'Tăng' }])).toMatchObject({ ok: false })
  })

  it('đơn thuốc: số lượng phải là số nguyên 1..10000, cần đơn vị', () => {
    const row = (so_luong: string, don_vi = 'viên') => [{ ten: 'Paracetamol', so_luong, don_vi }]
    expect(normalizeDrugs(row('20'))).toEqual({ ok: true, value: [{ ten: 'Paracetamol', so_luong: 20, don_vi: 'viên' }] })
    for (const bad of ['0', '-1', '1.5', 'abc', '', '10001']) expect(normalizeDrugs(row(bad))).toMatchObject({ ok: false })
    expect(normalizeDrugs(row('5', ' '))).toMatchObject({ ok: false })
    expect(normalizeDrugs([{ ten: '', so_luong: '', don_vi: '' }])).toEqual({ ok: true, value: [] })
  })

  it('phẫu thuật: ngày để trống được, sai định dạng thì lỗi', () => {
    expect(normalizeSurgery([{ ten: 'Nội soi', ngay: '', ghi_chu: '' }]))
      .toEqual({ ok: true, value: [{ ten: 'Nội soi', ngay: null, ghi_chu: null }] })
    expect(normalizeSurgery([{ ten: 'Nội soi', ngay: '2026-12-01', ghi_chu: ' ổn ' }]))
      .toEqual({ ok: true, value: [{ ten: 'Nội soi', ngay: '2026-12-01', ghi_chu: 'ổn' }] })
    expect(normalizeSurgery([{ ten: 'Nội soi', ngay: '01/12/2026', ghi_chu: '' }])).toMatchObject({ ok: false })
    expect(normalizeSurgery([{ ten: 'Nội soi', ngay: '2026-13-40', ghi_chu: '' }])).toMatchObject({ ok: false })
    expect(normalizeSurgery([{ ten: '', ngay: '2026-12-01', ghi_chu: '' }])).toMatchObject({ ok: false })
  })
})
