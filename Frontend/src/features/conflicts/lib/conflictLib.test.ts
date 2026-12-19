import { describe, expect, it } from 'vitest'
import { ApiError } from '@/shared/api/http'
import { messageForConflictError } from './conflictErrors'
import { APPLICABLE_FIELDS, conflictFieldLabel, conflictValueLabel } from './conflictFields'

/* Dịch mã lỗi của IdentityConflictServiceImpl và nhãn trường/giá trị của identity_conflict. */

describe('messageForConflictError', () => {
  const msg = (status: number, code: string, message = 'chi tiết', details: { field?: string; issue?: string }[] = []) =>
    messageForConflictError(new ApiError(status, code, message, details))

  it('mỗi mã lỗi đã biết có câu riêng', () => {
    expect(msg(409, 'IDENTITY_CONFLICT_ALREADY_RESOLVED')).toMatch(/vừa được người khác xử lý/)
    expect(msg(422, 'IDENTITY_CONFLICT_VALUE_INVALID', 'Giới tính sai')).toBe('Giá trị không hợp lệ. Giới tính sai')
    expect(msg(422, 'IDENTITY_CONFLICT_PATIENT_NOT_LINKED')).toMatch(/chưa gắn với bệnh nhân nào/)
    expect(msg(422, 'IDENTITY_CONFLICT_FIELD_UNSUPPORTED', 'blood_type')).toBe('Trường này chưa áp tự động được. blood_type')
    expect(msg(404, 'IDENTITY_CONFLICT_NOT_FOUND')).toMatch(/Không còn thấy dòng lệch này/)
    expect(msg(409, 'PATIENT_DUPLICATE_CODE')).toMatch(/đã thuộc một hồ sơ khác/)
    expect(msg(409, 'PATIENT_SUSPECTED_DUPLICATE')).toMatch(/Số BHXH này đã gắn với bệnh nhân khác/)
    expect(msg(409, 'PATIENT_SUSPECTED_DUPLICATE_PHONE')).toMatch(/trùng số điện thoại/)
  })

  it('VALIDATION_ERROR liệt kê từng trường lỗi, không có chi tiết thì dùng message', () => {
    expect(msg(400, 'VALIDATION_ERROR', 'x', [{ field: 'manual_value', issue: 'bắt buộc' }, { field: 'note', issue: 'quá dài' }]))
      .toBe('Dữ liệu chưa hợp lệ. manual_value: bắt buộc; note: quá dài')
    expect(msg(400, 'VALIDATION_ERROR', 'resolution sai')).toBe('Dữ liệu chưa hợp lệ. resolution sai')
  })

  it('403 nói rõ là thiếu quyền; mã lạ thì trả nguyên message', () => {
    expect(msg(403, 'FORBIDDEN', 'Chỉ ADMIN hoặc KTV')).toBe('Bạn không đủ quyền xử lý lệch dữ liệu. Chỉ ADMIN hoặc KTV')
    expect(msg(500, 'INTERNAL', 'Máy chủ lỗi')).toBe('Máy chủ lỗi')
  })
})

describe('conflictFields', () => {
  it('nhãn tiếng Việt cho cột đã biết, cột lạ giữ nguyên tên', () => {
    expect(conflictFieldLabel('social_insurance_no')).toBe('Số BHXH')
    expect(conflictFieldLabel('blood_type')).toBe('blood_type')
    expect(APPLICABLE_FIELDS).toContain('address')
    expect(APPLICABLE_FIELDS).not.toContain('blood_type')
  })

  it('giới tính đọc bằng chữ (không phân biệt hoa thường), giá trị rỗng hiện gạch ngang', () => {
    expect(conflictValueLabel('gender', 'f')).toBe('Nữ')
    expect(conflictValueLabel('gender', 'U')).toBe('Không rõ')
    expect(conflictValueLabel('gender', 'X')).toBe('X')
    expect(conflictValueLabel('full_name', 'Nguyễn Văn A')).toBe('Nguyễn Văn A')
    expect(conflictValueLabel('phone', null)).toBe('—')
    expect(conflictValueLabel('phone', '')).toBe('—')
  })
})
