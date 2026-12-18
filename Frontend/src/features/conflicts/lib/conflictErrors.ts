import type { ApiError } from '@/shared/api/http'

/** Dịch mã lỗi của `IdentityConflictServiceImpl` sang câu người dùng đọc được. */
export function messageForConflictError(err: ApiError): string {
  switch (err.code) {
    case 'IDENTITY_CONFLICT_ALREADY_RESOLVED':
      return 'Dòng lệch này vừa được người khác xử lý. Tải lại danh sách để xem kết quả.'
    case 'IDENTITY_CONFLICT_VALUE_INVALID':
      return `Giá trị không hợp lệ. ${err.message}`
    case 'IDENTITY_CONFLICT_PATIENT_NOT_LINKED':
      return 'Dòng lệch chưa gắn với bệnh nhân nào nên không áp được giá trị — chọn "Giữ dữ liệu RIS".'
    case 'IDENTITY_CONFLICT_FIELD_UNSUPPORTED':
      return `Trường này chưa áp tự động được. ${err.message}`
    case 'IDENTITY_CONFLICT_NOT_FOUND':
      return 'Không còn thấy dòng lệch này — có thể dữ liệu đã thay đổi. Tải lại danh sách.'
    case 'PATIENT_DUPLICATE_CODE':
      return 'Mã bệnh nhân này đã thuộc một hồ sơ khác — không áp được.'
    case 'PATIENT_SUSPECTED_DUPLICATE':
      return 'Số BHXH này đã gắn với bệnh nhân khác — nghi trùng người, cần đối chiếu trước.'
    case 'PATIENT_SUSPECTED_DUPLICATE_PHONE':
      return 'Áp giá trị này thì hồ sơ trùng số điện thoại, họ tên và ngày sinh với một bệnh nhân khác — nghi trùng người, cần đối chiếu trước.'
    case 'VALIDATION_ERROR':
      return `Dữ liệu chưa hợp lệ. ${err.details.map(d => `${d.field}: ${d.issue}`).join('; ') || err.message}`
    default:
      return err.isForbidden ? `Bạn không đủ quyền xử lý lệch dữ liệu. ${err.message}` : err.message
  }
}
