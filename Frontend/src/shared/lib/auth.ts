import type { AppUser, RoleCode } from './types'

/**
 * RBAC 5 vai trò (IN-14). Frontend chỉ ẩn/khóa nút cho gọn mắt;
 * việc chặn thật nằm ở tầng API backend — scope doc ghi rõ "chặn ở tầng API chứ không chỉ ẩn nút".
 * Quy tắc gán quyền dưới đây là suy luận từ UI tham chiếu và state machine (giả định G-04).
 */

export const ROLE_META: Record<RoleCode, { label: string; short: string }> = {
  ADMIN: { label: 'Quản trị hệ thống', short: 'Admin' },
  CLINICIAN: { label: 'Bác sĩ lâm sàng', short: 'Lâm sàng' },
  TECHNICIAN: { label: 'Kỹ thuật viên', short: 'KTV' },
  RADIOLOGIST: { label: 'Bác sĩ chẩn đoán hình ảnh', short: 'BS CĐHA' },
  APPROVER: { label: 'Bác sĩ duyệt', short: 'BS duyệt' },
}

export type Permission =
  | 'patient.create'      // thêm bệnh nhân / ca chụp
  | 'patient.update'      // cập nhật ca chụp
  | 'patient.history'     // xem lịch sử khám (timeline) của bệnh nhân — chỉ đọc, cả 5 vai trò (IN-27)
  | 'order.sync'          // cập nhật chỉ định từ HIS
  | 'clinical.view'       // mở modal thông tin lâm sàng
  | 'clinical.edit'       // sửa thông tin lâm sàng (bệnh án, xét nghiệm, đơn thuốc, phẫu thuật) — V15
  | 'report.write'        // nhập, sửa, lưu báo cáo
  | 'report.approve'      // duyệt / trả lại báo cáo
  | 'study.markReceived'  // xác nhận PACS đã nhận đủ ảnh
  | 'study.reopen'        // mở lại ca đã duyệt xong (T9)
  | 'study.cancel'        // hủy ca chưa có ảnh (T10, doc/06-rbac-matrix.md mục 6)
  | 'study.release'       // giải phóng khóa mềm của ca đang đọc/duyệt (T4 do ADMIN thực hiện, D20)
  | 'conflict.resolve'    // xử lý ca lệch dữ liệu HIS/RIS (identity_conflict, D22)
  | 'audit.view'          // xem audit log (IN-15)
  | 'list.print'          // in / tải danh sách
  | 'report.print'        // in phiếu kết quả của một bệnh nhân (khác list.print)
  | 'study.viewImage'     // xem ảnh DICOM trong OHIF Viewer (IN-19, IN-23, doc/06-rbac-matrix.md)
  | 'bed.assign'          // chọn / chuyển giường khi tạo hoặc sửa chỉ định nội trú (doc/17)
  | 'bed.release'         // trả giường (xuất viện / rời giường) — chưa có nút, API đã có (doc/17)
  | 'config.system'       // popover cấu hình hệ thống

/**
 * `report.print` là **đề xuất mới** kèm Task 5, chưa có trong `doc/06-rbac-matrix.md` mục 3.
 * Gán cho cả 5 vai trò vì ai đọc được báo cáo trên màn hình thì in ra không lộ thêm dữ liệu nào;
 * đổi lại mỗi lần in **bắt buộc** ghi `audit_log` action `PRINT` kèm `patient_id` (`doc/09` mục 2.2).
 * Cần nhóm xác nhận rồi bổ sung vào `openapi.yaml` (`x-allowed-roles`) và `doc/06` mục 3.
 *
 * Đã đồng bộ theo `doc/06-rbac-matrix.md` mục 6 (bảng đối chiếu, 2026-11-08):
 * - `report.write`, `report.approve`: bỏ `ADMIN` — `ADMIN` không đọc và không duyệt báo cáo (D15).
 * - `study.reopen`: thêm `APPROVER` (T9 cho phép cả `ADMIN`, `APPROVER`, D16).
 * - `study.cancel`, `study.release`, `conflict.resolve`, `audit.view`: quyền mới, chưa có nút/màn
 *   nào trong Frontend dùng tới — xem `doc/06b-ui-permission-spec.md` cột "Trạng thái".
 */
export const ROLE_ORDER: RoleCode[] = ['ADMIN', 'CLINICIAN', 'TECHNICIAN', 'RADIOLOGIST', 'APPROVER']

export const PERMISSION_META: Record<Permission, { label: string; group: string; note: string }> = {
  'patient.create': { label: 'Tạo bệnh nhân / chỉ định', group: 'Chỉ định & Hồ sơ', note: 'Đăng ký ca chụp mới' },
  'patient.update': { label: 'Cập nhật bệnh nhân / chỉ định', group: 'Chỉ định & Hồ sơ', note: 'Sửa hành chính & thông tin ca (US-ADMIN-05)' },
  'patient.history': { label: 'Xem lịch sử khám bệnh nhân', group: 'Chỉ định & Hồ sơ', note: 'Timeline các lần khám, ca chụp, báo cáo; phần lâm sàng theo D34 (CLINICIAN chỉ thấy chỉ định của mình)' },
  'order.sync': { label: 'Đồng bộ chỉ định từ HIS', group: 'Tích hợp HIS', note: 'Lấy phiếu chỉ định mới từ HIS' },
  'clinical.view': { label: 'Xem thông tin lâm sàng', group: 'Lâm sàng', note: 'Đọc bệnh sử, xét nghiệm, đơn thuốc' },
  'clinical.edit': { label: 'Sửa thông tin lâm sàng', group: 'Lâm sàng', note: 'CLINICIAN chỉ sửa chỉ định do mình chỉ định (D34); mỗi lần sửa ghi một phiên bản' },
  'report.write': { label: 'Đọc ảnh & nhập báo cáo', group: 'Chẩn đoán hình ảnh', note: 'Bị cấm với ADMIN theo nguyên tắc D15' },
  'report.approve': { label: 'Ký duyệt / trả lại báo cáo', group: 'Chẩn đoán hình ảnh', note: 'Bị cấm với ADMIN (D15), người duyệt ≠ người đọc' },
  'study.markReceived': { label: 'Xác nhận PACS nhận đủ ảnh (T2)', group: 'Kỹ thuật & PACS', note: 'Nạp ảnh MRI NeuroView & chuyển SCHEDULED → UNREAD' },
  'study.reopen': { label: 'Mở lại ca đã duyệt (T9)', group: 'Xử lý ngoại lệ', note: 'Tạo phiên bản báo cáo mới có lý do (US-ADMIN-01)' },
  'study.cancel': { label: 'Hủy ca chưa có ảnh (T10)', group: 'Xử lý ngoại lệ', note: 'Chỉ hủy khi chưa có study_instance_uid' },
  'study.release': { label: 'Giải phóng khóa mềm đọc (T4)', group: 'Xử lý ngoại lệ', note: 'Thu hồi ca READING bị treo khóa (US-ADMIN-06)' },
  'conflict.resolve': { label: 'Xử lý lệch định danh HIS–RIS', group: 'Tích hợp HIS', note: 'KEEP_RIS / TAKE_HIS / MANUAL_EDIT (US-ADMIN-02/03)' },
  'audit.view': { label: 'Xem nhật ký kiểm toán (IN-15)', group: 'Bảo mật & Kiểm toán', note: 'Độc quyền Quản trị hệ thống (US-ADMIN-04)' },
  'list.print': { label: 'In / xuất danh sách ca chụp', group: 'Báo cáo & Xuất dữ liệu', note: 'Ghi nhận audit_log EXPORT/PRINT' },
  'report.print': { label: 'In phiếu kết quả bệnh nhân', group: 'Báo cáo & Xuất dữ liệu', note: 'Bắt buộc ghi audit_log PRINT kèm patient_id' },
  'study.viewImage': { label: 'Mở ảnh DICOM / NeuroView AI', group: 'Kỹ thuật & PACS', note: 'Deep-link sang trình xem MRI & phân vùng AI' },
  'bed.assign': { label: 'Xếp / chuyển giường nội trú', group: 'Buồng & Giường', note: 'Gắn bệnh nhân nội trú vào giường trống' },
  'bed.release': { label: 'Trả giường nội trú', group: 'Buồng & Giường', note: 'Giải phóng giường khi BN xuất viện hoặc cưỡng bức' },
  'config.system': { label: 'Quản trị & cấu hình hệ thống', group: 'Quản trị hệ thống', note: 'Truy cập Cổng Quản trị /admin, tài khoản, danh mục' },
}

export const PERMISSIONS: Record<RoleCode, Permission[]> = {
  // ADMIN chỉ quản trị và xử lý ngoại lệ: không nhập dữ liệu nghiệp vụ (bệnh nhân, chỉ định, lâm sàng, ảnh, T2) — gỡ 2026-12-11.
  ADMIN: [
    'clinical.view', 'patient.history', 'study.reopen', 'study.cancel', 'study.release', 'conflict.resolve', 'audit.view',
    'list.print', 'report.print', 'study.viewImage', 'bed.assign', 'bed.release', 'config.system',
  ],
  CLINICIAN: [
    'patient.create', 'patient.update', 'order.sync', 'clinical.view', 'clinical.edit', 'patient.history',
    'list.print', 'report.print', 'study.viewImage', 'bed.assign', 'bed.release',
  ],
  TECHNICIAN: [
    'patient.create', 'patient.update', 'order.sync', 'clinical.view', 'patient.history', 'study.markReceived',
    'study.cancel', 'conflict.resolve', 'list.print', 'report.print', 'study.viewImage',
  ],
  RADIOLOGIST: ['clinical.view', 'patient.history', 'report.write', 'list.print', 'report.print', 'study.viewImage'],
  APPROVER: [
    'clinical.view', 'patient.history', 'report.approve', 'study.reopen', 'list.print', 'report.print', 'study.viewImage',
  ],
}

export function can(user: AppUser | null, permission: Permission): boolean {
  if (!user) return false
  return user.roles.some(r => PERMISSIONS[r].includes(permission))
}

export function isAdminUser(user: AppUser | null): boolean {
  return Boolean(user?.roles.includes('ADMIN'))
}

export function defaultRouteForUser(user: AppUser | null): string {
  return isAdminUser(user) ? '/admin' : '/worklist'
}

/** Nhãn vai trò hiển thị cạnh tên người dùng, ví dụ "Admin · BS CĐHA". */
export function roleLabel(user: AppUser): string {
  return user.roles.map(r => ROLE_META[r].short).join(' · ')
}

/** Lý do một nút bị khóa — hiện trên tooltip để người dùng biết cần vai trò nào. */
export function deniedReason(permission: Permission): string {
  const roles = (Object.keys(PERMISSIONS) as RoleCode[])
    .filter(r => PERMISSIONS[r].includes(permission))
    .map(r => ROLE_META[r].short)
    .join(', ')
  return `Cần vai trò: ${roles}`
}
