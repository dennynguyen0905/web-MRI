import { describe, expect, it } from 'vitest'
import type { PrintSection } from '../api/printApi'
import { type PrintSource, buildSheet } from './sheet'
import { SHEET_CSS, sheetPagesHtml } from './sheetHtml'

/* Dựng HTML phiếu với bề rộng chữ giả (mọi ký tự rộng 0,55 cỡ chữ). Đo bằng font thật chỉ có trong trình duyệt. */

const LABS = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ stt: i + 1, ten: `Xét nghiệm giả số ${i + 1} hết`, trang_thai: 'Bình thường' }))

const source = (extra: Partial<PrintSource> = {}): PrintSource => ({
  patient: {
    patient_code: 'TEST0001', full_name: 'Trần Thị <Giả> & Định', date_of_birth: '1958-03-15', dob_precision: 'DAY',
    age: 68, age_approximate: false, gender: 'F', social_insurance_no: null,
  },
  order: { order_code: 'PH20261031001', visit_code: null, ordering_doctor_name: 'BS. Lê Văn Chỉ Định', ordered_at_utc: '2026-10-31T01:10:00Z' },
  accession_number: '2026103100001',
  department_name: 'Khoa Cấp cứu', service_name: 'Chụp CT sọ não', device_name: null,
  report: {
    status: 'APPROVED', technique: 'Kỹ thuật', findings: 'Mô tả', diagnosis: null, conclusion: 'Kết luận',
    recommendation: null, created_by_name: 'BS. Phạm Thị Đọc Phim',
  },
  snapshot: {
    overview: { 'Huyết áp': '130/80 mmHg', 'Lý do khám': 'Đau đầu' },
    labs: LABS(2),
    drugs: [{ ten: 'Paracetamol 500 mg', so_luong: 20, don_vi: 'viên' }],
    surgery: [{ ten: 'Khâu vết thương', ngay: '2026-10-31', ghi_chu: 'Tại chỗ' }],
  },
  printed_by: 'KTV. Người Bấm In',
  printed_at_utc: '2026-12-25T00:57:00Z',
  ...extra,
})

const pagesOf = (section: PrintSection, extra?: Partial<PrintSource>) =>
  sheetPagesHtml(buildSheet(section, source(extra)), () => 550).map(html => {
    const page = document.createElement('div')
    page.innerHTML = html
    return page
  })

const texts = (root: Element, selector: string) => [...root.querySelectorAll(selector)].map(e => e.textContent)

/** Đầu trang, số trang ở mọi trang; bảng bệnh nhân chỉ ở trang đầu; khối ký chỉ ở trang cuối. */
function expectFrame(pages: Element[]) {
  pages.forEach((page, i) => {
    expect(page.querySelectorAll('header svg.barcode')).toHaveLength(2)
    expect(page.textContent).toContain('Mã hồ sơ: 2026103100001')
    expect(page.querySelector('.pageNumber')!.textContent).toBe(`Trang ${i + 1}/${pages.length}`)
    expect(page.textContent!.includes('THÔNG TIN BỆNH NHÂN')).toBe(i === 0)
    expect(page.querySelectorAll('.sign')).toHaveLength(i === pages.length - 1 ? 1 : 0)
  })
}

describe('HTML phiếu in', () => {
  it.each<[PrintSection, string, string[]]>([
    ['OVERVIEW', 'PK-01', ['THÔNG TIN BỆNH NHÂN', 'SINH HIỆU', 'KHÁM VÀ CHẨN ĐOÁN']],
    ['LABS', 'PK-02', ['THÔNG TIN BỆNH NHÂN', 'DANH SÁCH XÉT NGHIỆM']],
    ['FUNCTIONAL', 'PK-03', ['THÔNG TIN BỆNH NHÂN', 'THÔNG TIN DỊCH VỤ', 'KẾT QUẢ', 'KỸ THUẬT', 'MÔ TẢ', 'KẾT LUẬN', 'KHUYẾN NGHỊ']],
    ['DRUGS', 'PK-04', ['THÔNG TIN BỆNH NHÂN', 'DANH MỤC THUỐC / VẬT TƯ']],
    ['SURGERY', 'PK-05', ['THÔNG TIN BỆNH NHÂN', 'DANH SÁCH PHẪU THUẬT / THỦ THUẬT']],
  ])('%s: một tờ đủ khung, đủ mục, đúng thứ tự', (section, code, headings) => {
    const pages = pagesOf(section)
    expect(pages).toHaveLength(1)
    expectFrame(pages)
    expect(pages[0].querySelector('.form')!.textContent).toBe(`Mẫu ${code} · PHIẾU KẾT QUẢ`)
    expect(texts(pages[0], 'h2')).toEqual(headings)
    expect(pages[0].querySelector('.qr path')!.getAttribute('d')).toMatch(/^M0 0h7/)
  })

  it('phẫu thuật thủ thuật đọc dữ liệu thật, đủ bốn cột', () => {
    const [page] = pagesOf('SURGERY')
    expect(texts(page, 'th')).toEqual(['STT', 'Phẫu thuật / thủ thuật', 'Ngày thực hiện', 'Ghi chú'])
    const rows = [...page.querySelectorAll('thead + tbody tr')].map(r => texts(r, 'td'))
    expect(rows).toEqual([['1', 'Khâu vết thương', '31/10/2026', 'Tại chỗ']])
  })

  it.each<PrintSection>(['OVERVIEW', 'LABS', 'DRUGS', 'SURGERY'])('%s không có dữ liệu: in câu báo, khung giữ nguyên', section => {
    const pages = pagesOf(section, { snapshot: null })
    expectFrame(pages)
    expect(pages[0].textContent).toContain('Chưa có dữ liệu — chờ tích hợp HIS')
    expect(texts(pages[0], '.signer')).toEqual(['BS. Lê Văn Chỉ Định'])
  })

  it('người ký tờ chẩn đoán hình ảnh là người đọc, người in chỉ ở dòng "In bởi"', () => {
    const [page] = pagesOf('FUNCTIONAL')
    expect(texts(page, '.signRole')).toEqual(['BÁC SĨ ĐỌC KẾT QUẢ'])
    expect(texts(page, '.signer')).toEqual(['BS. Phạm Thị Đọc Phim'])
    expect(texts(page, '.printed')[0]).toBe('In bởi: KTV. Người Bấm In')
  })

  it('giá trị có ký tự HTML in ra nguyên văn, không thành thẻ', () => {
    const nasty = '<img src=x onerror="alert(1)"> đậm độ < 40 & > 5 "mm" \'x\''
    const [page] = pagesOf('FUNCTIONAL', { report: { ...source().report!, findings: nasty }, printed_by: '<b>Người in</b>' })
    expect(page.querySelector('img, b')).toBeNull()
    expect(page.textContent).toContain(nasty)
    expect(page.textContent).toContain('TRẦN THỊ <GIẢ> & ĐỊNH')
    expect(page.textContent).toContain('In bởi: <b>Người in</b>')
  })

  it('mô tả rất dài sang trang, không mất dòng nào, khối ký chỉ ở trang cuối', () => {
    const lines = Array.from({ length: 150 }, (_, i) => `Dòng mô tả số ${i + 1} kết thúc.`)
    const pages = pagesOf('FUNCTIONAL', { report: { ...source().report!, findings: lines.join('\n') } })
    expect(pages.length).toBeGreaterThan(2)
    expectFrame(pages)
    expect(pages.flatMap(p => texts(p, '.text')).filter(t => t?.startsWith('Dòng mô tả'))).toEqual(lines)
  })

  it('bảng trên 40 dòng lặp tiêu đề cột, không mất hàng, trang cuối luôn có nội dung cùng khối ký', () => {
    for (let count = 10; count <= 65; count++) {
      const pages = pagesOf('LABS', { snapshot: { labs: LABS(count) } })
      expectFrame(pages)
      const names = pages.map(p => texts(p, 'thead + tbody tr td:nth-child(2)'))
      expect(names.flat()).toEqual(LABS(count).map(l => l.ten))
      expect(names.at(-1)!.length).toBeGreaterThan(0)
      pages.forEach(p => expect(texts(p, 'th')).toEqual(['STT', 'Tên xét nghiệm', 'Trạng thái']))
    }
  })

  it('chỉ dùng đen trắng, không bo góc, không đổ bóng, không cắt nội dung', () => {
    expect(SHEET_CSS.match(/#[0-9a-f]{3,6}\b/gi)!.every(c => /^#(000|fff)$/i.test(c))).toBe(true)
    expect(SHEET_CSS).not.toMatch(/border-radius|box-shadow|overflow|rgb/)
  })
})
