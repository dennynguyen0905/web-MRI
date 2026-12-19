import { describe, expect, it } from 'vitest'
import {
  toAppUser, toBed, toDepartment, toDevice, toIdentityConflict, toImagingOrder, toPage, toPatient, toReport,
  toPatientTimeline, toReportSummary, toRoom, toServiceItem, toStatusCounts, toStatusHistoryEntry, toStudy, toUserRef, toWorklistRow,
} from '@/shared/api/mappers'
import type {
  ImagingOrderDto, PatientDto, PatientTimelineDto, ServiceItemDto, StudyDto, UserRefDto, WorklistRowDto,
} from '@/shared/api/dto'
import { STATUS_ORDER } from '@/shared/lib/status'

/**
 * `mappers.ts` là chỗ duy nhất đổi DTO snake_case của API sang kiểu miền camelCase
 * (`doc/15-kien-truc-backend.md` mục 7). Test ở đây khóa ba thứ dễ vỡ nhất:
 *
 * 1. Tên trường đổi đúng (sai một chữ là cả màn hình trống mà không có lỗi nào).
 * 2. Trường thiếu (`undefined`) thành `null` chứ không lọt `undefined` vào kiểu miền.
 * 3. Nhánh dự phòng khi backend trả người dùng dạng phẳng (`*_user_id`) thay vì dạng object.
 *
 * Dữ liệu mẫu đều là tên/mã **giả**, đúng nguyên tắc không dùng dữ liệu bệnh nhân thật.
 */

const userRefDto: UserRefDto = { id: 4, username: 'bscdha', full_name: 'BS. CĐHA (demo)' }

const patientDto: PatientDto = {
  id: 9,
  patient_code: 'BN0000001',
  his_patient_id: null,
  full_name: 'Nguyễn Văn A (demo)',
  date_of_birth: '1970-01-02',
  dob_precision: 'DAY',
  age: 56,
  age_approximate: false,
  gender: 'M',
  social_insurance_no: 'XX0000000000000',
  phone: '0900000000',
  address: 'Số 1 đường Thử Nghiệm',
  health_check_code: null,
}

const orderDto: ImagingOrderDto = {
  id: 31,
  order_code: 'CD0000031',
  patient_id: 9,
  visit_code: 'LSVV0000031',
  source: 'HIS',
  his_order_id: 'HIS-31',
  sync_status: 'SYNCED',
  ordering_department_id: 7,
  ordering_doctor_name: 'BS. Lâm Sàng (demo)',
  patient_class: 'INPATIENT',
  room: '103',
  bed: '103.2',
  clinical_diagnosis: 'Theo dõi sau tai biến',
  ordered_at: '2026-12-01T08:00:00',
}

const studyDto: StudyDto = {
  id: 77,
  accession_number: 'ACC0000077',
  order_id: 31,
  service_item_id: 5,
  device_id: 2,
  status: 'READING',
  study_instance_uid: '1.2.826.0.1.3680043.9.9999.77',
  scheduled_at: '2026-12-01T09:00:00',
  started_at: '2026-12-01T09:20:00',
  completed_at: null,
  due_at: '2026-12-01T17:00:00',
  performed_by: { id: 3, username: 'ktv', full_name: 'KTV. Kỹ Thuật (demo)' },
  reading_user: userRefDto,
  approving_user: null,
}

const serviceDto: ServiceItemDto = {
  id: 5,
  code: 'MR-BRAIN',
  name: 'MRI sọ não không thuốc',
  modality: 'MR',
  body_part: 'HEAD',
}

describe('người dùng & danh mục', () => {
  it('toUserRef giữ username rỗng là undefined, không tự bịa', () => {
    expect(toUserRef(userRefDto)).toEqual({ id: 4, username: 'bscdha', fullName: 'BS. CĐHA (demo)' })
    expect(toUserRef({ id: 8, full_name: 'Tài khoản hệ thống' }))
      .toEqual({ id: 8, username: undefined, fullName: 'Tài khoản hệ thống' })
  })

  it('toAppUser: thiếu email thành chuỗi rỗng, thiếu khoa thành null', () => {
    expect(toAppUser({ id: 1, username: 'admin', full_name: 'Quản trị viên (demo)', roles: ['ADMIN'] })).toEqual({
      id: 1, username: 'admin', fullName: 'Quản trị viên (demo)', email: '', departmentId: null, roles: ['ADMIN'],
    })
    expect(toAppUser({
      id: 3, username: 'ktv', full_name: 'KTV. Kỹ Thuật (demo)', email: 'ktv@vr-ris.local',
      department_id: 7, roles: ['TECHNICIAN', 'CLINICIAN'],
    })).toEqual({
      id: 3, username: 'ktv', fullName: 'KTV. Kỹ Thuật (demo)', email: 'ktv@vr-ris.local',
      departmentId: 7, roles: ['TECHNICIAN', 'CLINICIAN'],
    })
  })

  it('toDepartment: khoa gốc có parentId null, nhóm con giữ parentId', () => {
    expect(toDepartment({ id: 1, code: 'CDHA', name: 'Khoa CĐHA', parent_id: null, type: 'KHOA', sort_order: 1 }))
      .toEqual({ id: 1, code: 'CDHA', name: 'Khoa CĐHA', parentId: null, type: 'KHOA', sortOrder: 1 })
    expect(toDepartment({ id: 2, code: 'CDHA-MR', name: 'Nhóm MRI', parent_id: 1, type: 'NHOM', sort_order: 3 }))
      .toEqual({ id: 2, code: 'CDHA-MR', name: 'Nhóm MRI', parentId: 1, type: 'NHOM', sortOrder: 3 })
  })

  it('toRoom / toBed: cờ hết chỗ và cờ có người đổi đúng tên trường', () => {
    expect(toRoom({ id: 11, code: '103', floor_no: 1, department_id: 7, is_full: true }))
      .toEqual({ id: 11, code: '103', floorNo: 1, departmentId: 7, isFull: true })
    expect(toBed({ id: 44, room_id: 11, code: '103.2', bed_no: 2, is_occupied: false }))
      .toEqual({ id: 44, roomId: 11, code: '103.2', bedNo: 2, isOccupied: false })
  })

  it('toDevice: thiếu ae_title thành null (máy chưa cấu hình DICOM)', () => {
    expect(toDevice({ id: 2, code: 'MR01', name: 'MRI NeuroView', modality: 'MR', department_id: 1, ae_title: 'MR01_AE' }))
      .toEqual({ id: 2, code: 'MR01', name: 'MRI NeuroView', modality: 'MR', departmentId: 1, aeTitle: 'MR01_AE' })
    expect(toDevice({ id: 3, code: 'CT01', name: 'CT 128', modality: 'CT', department_id: 1 }).aeTitle).toBeNull()
  })

  it('toServiceItem: thiếu body_part thành chuỗi rỗng để không in "undefined" ra màn hình', () => {
    expect(toServiceItem(serviceDto))
      .toEqual({ id: 5, code: 'MR-BRAIN', name: 'MRI sọ não không thuốc', modality: 'MR', bodyPart: 'HEAD' })
    const thieuBodyPart = { ...serviceDto, body_part: undefined } as unknown as ServiceItemDto
    expect(toServiceItem(thieuBodyPart).bodyPart).toBe('')
  })
})

describe('bệnh nhân & chỉ định', () => {
  it('toPatient đổi đủ tên trường, trường thiếu thành null', () => {
    expect(toPatient(patientDto)).toEqual({
      id: 9,
      patientCode: 'BN0000001',
      hisPatientId: null,
      fullName: 'Nguyễn Văn A (demo)',
      dateOfBirth: '1970-01-02',
      dobPrecision: 'DAY',
      age: 56,
      ageApproximate: false,
      gender: 'M',
      socialInsuranceNo: 'XX0000000000000',
      phone: '0900000000',
      address: 'Số 1 đường Thử Nghiệm',
      healthCheckCode: null,
    })

    const thieuHet: PatientDto = { id: 10, patient_code: 'BN0000002', full_name: 'Trần Thị B (demo)', dob_precision: 'DAY', gender: 'F' }
    const mapped = toPatient(thieuHet)
    expect(mapped.hisPatientId).toBeNull()
    expect(mapped.dateOfBirth).toBeNull()
    expect(mapped.age).toBeNull()
    expect(mapped.socialInsuranceNo).toBeNull()
    expect(mapped.phone).toBeNull()
    expect(mapped.address).toBeNull()
    expect(mapped.healthCheckCode).toBeNull()
  })

  it('ageApproximate: backend trả thì tin backend, thiếu thì suy từ dob_precision', () => {
    // Backend nói chính xác dù chỉ biết năm sinh → vẫn tin backend, không tự sửa.
    expect(toPatient({ ...patientDto, dob_precision: 'YEAR', age_approximate: false }).ageApproximate).toBe(false)
    // Thiếu cờ: DAY là tuổi chính xác, MONTH/YEAR là tuổi xấp xỉ.
    expect(toPatient({ ...patientDto, age_approximate: undefined }).ageApproximate).toBe(false)
    expect(toPatient({ ...patientDto, dob_precision: 'MONTH', age_approximate: undefined }).ageApproximate).toBe(true)
    expect(toPatient({ ...patientDto, dob_precision: 'YEAR', age_approximate: undefined }).ageApproximate).toBe(true)
  })

  it('toImagingOrder đổi đủ tên trường, buồng/giường/chẩn đoán thiếu thành null', () => {
    expect(toImagingOrder(orderDto)).toEqual({
      id: 31,
      orderCode: 'CD0000031',
      patientId: 9,
      visitCode: 'LSVV0000031',
      source: 'HIS',
      hisOrderId: 'HIS-31',
      syncStatus: 'SYNCED',
      orderingDepartmentId: 7,
      orderingDoctorName: 'BS. Lâm Sàng (demo)',
      patientClass: 'INPATIENT',
      room: '103',
      bed: '103.2',
      clinicalDiagnosis: 'Theo dõi sau tai biến',
      orderedAt: '2026-12-01T08:00:00',
    })

    const ngoaiTru: ImagingOrderDto = {
      id: 32, order_code: 'CD0000032', patient_id: 10, source: 'MANUAL', sync_status: 'NOT_SYNCED',
      ordering_department_id: 7, ordering_doctor_name: 'BS. Lâm Sàng (demo)', patient_class: 'OUTPATIENT',
      ordered_at: '2026-12-02T08:00:00',
    }
    const mapped = toImagingOrder(ngoaiTru)
    expect(mapped.visitCode).toBeNull()
    expect(mapped.hisOrderId).toBeNull()
    expect(mapped.room).toBeNull()
    expect(mapped.bed).toBeNull()
    expect(mapped.clinicalDiagnosis).toBeNull()
  })
})

describe('ca chụp', () => {
  it('toStudy đổi đủ tên trường và lấy người dùng dạng object khi có', () => {
    expect(toStudy(studyDto)).toEqual({
      id: 77,
      accessionNumber: 'ACC0000077',
      orderId: 31,
      serviceItemId: 5,
      deviceId: 2,
      status: 'READING',
      studyInstanceUid: '1.2.826.0.1.3680043.9.9999.77',
      scheduledAt: '2026-12-01T09:00:00',
      startedAt: '2026-12-01T09:20:00',
      completedAt: null,
      dueAt: '2026-12-01T17:00:00',
      performedBy: { id: 3, username: 'ktv', fullName: 'KTV. Kỹ Thuật (demo)' },
      readingUser: { id: 4, username: 'bscdha', fullName: 'BS. CĐHA (demo)' },
      approvingUser: null,
    })
  })

  it('backend chỉ trả id người dùng thì dựng nhãn tạm theo vai trò', () => {
    const phang: StudyDto = {
      id: 78, accession_number: 'ACC0000078', order_id: 31, service_item_id: 5, status: 'APPROVING',
      scheduled_at: '2026-12-01T09:00:00',
      performed_by_user_id: 3, reading_user_id: 4, approving_user_id: 5,
    }
    const mapped = toStudy(phang)
    expect(mapped.performedBy).toEqual({ id: 3, username: undefined, fullName: 'KTV #3' })
    expect(mapped.readingUser).toEqual({ id: 4, username: undefined, fullName: 'BS CĐHA #4' })
    expect(mapped.approvingUser).toEqual({ id: 5, username: undefined, fullName: 'BS duyệt #5' })
    // Không có người dùng và không có máy chụp → null, không phải undefined.
    expect(mapped.deviceId).toBeNull()
    expect(mapped.studyInstanceUid).toBeNull()
    expect(mapped.startedAt).toBeNull()
    expect(mapped.completedAt).toBeNull()
    expect(mapped.dueAt).toBeNull()
  })

  it('không có cả object lẫn id thì người dùng là null', () => {
    const chuaAi: StudyDto = {
      id: 79, accession_number: 'ACC0000079', order_id: 31, service_item_id: 5, status: 'SCHEDULED',
      scheduled_at: '2026-12-01T09:00:00', performed_by: null, reading_user: null, approving_user: null,
      performed_by_user_id: null, reading_user_id: null, approving_user_id: null,
    }
    const mapped = toStudy(chuaAi)
    expect(mapped.performedBy).toBeNull()
    expect(mapped.readingUser).toBeNull()
    expect(mapped.approvingUser).toBeNull()
  })
})

describe('báo cáo', () => {
  it('toReportSummary: không có báo cáo thì null, có thì giữ phiên bản và kết luận', () => {
    expect(toReportSummary(null)).toBeNull()
    expect(toReportSummary(undefined)).toBeNull()
    expect(toReportSummary({ version: 2, status: 'FINAL', technique: 'MRI T1/T2', conclusion: 'Nhồi máu cũ' }))
      .toEqual({ version: 2, status: 'FINAL', technique: 'MRI T1/T2', conclusion: 'Nhồi máu cũ' })
    expect(toReportSummary({ version: 1, status: 'DRAFT' }))
      .toEqual({ version: 1, status: 'DRAFT', technique: null, conclusion: null })
  })

  it('toReport đổi đủ tên trường, phần nội dung còn trống thành null', () => {
    expect(toReport({
      id: 12, study_id: 77, version: 2, status: 'APPROVED', origin: 'AI_DRAFT_EDITED',
      technique: 'MRI T1/T2', findings: 'Có ổ giảm tín hiệu', diagnosis: null, conclusion: 'Nhồi máu cũ',
      recommendation: null, created_by: userRefDto, created_at: '2026-12-01T10:00:00',
      approved_by: { id: 5, username: 'bsduyet', full_name: 'BS. Duyệt (demo)' },
      approved_at: '2026-12-01T11:00:00',
    })).toEqual({
      id: 12, studyId: 77, version: 2, status: 'APPROVED', origin: 'AI_DRAFT_EDITED',
      technique: 'MRI T1/T2', findings: 'Có ổ giảm tín hiệu', diagnosis: null, conclusion: 'Nhồi máu cũ',
      recommendation: null,
      createdBy: { id: 4, username: 'bscdha', fullName: 'BS. CĐHA (demo)' },
      createdAt: '2026-12-01T10:00:00',
      approvedBy: { id: 5, username: 'bsduyet', fullName: 'BS. Duyệt (demo)' },
      approvedAt: '2026-12-01T11:00:00',
    })
  })

  it('báo cáo chỉ có id người đọc / chưa duyệt vẫn ra kiểu miền hợp lệ', () => {
    const mapped = toReport({
      id: 13, study_id: 77, version: 1, status: 'DRAFT', origin: 'MANUAL',
      created_by_user_id: 4, created_at: '2026-12-01T10:00:00',
    })
    expect(mapped.createdBy).toEqual({ id: 4, username: undefined, fullName: 'BS CĐHA #4' })
    expect(mapped.approvedBy).toBeNull()
    expect(mapped.approvedAt).toBeNull()
    expect(mapped.technique).toBeNull()
    expect(mapped.findings).toBeNull()
    expect(mapped.diagnosis).toBeNull()
    expect(mapped.conclusion).toBeNull()
    expect(mapped.recommendation).toBeNull()
  })

  it('không biết ai tạo báo cáo thì vẫn có createdBy (kiểu miền không cho null)', () => {
    const mapped = toReport({
      id: 14, study_id: 77, version: 1, status: 'DRAFT', origin: 'AI_DRAFT', created_at: '2026-12-01T10:00:00',
    })
    expect(mapped.createdBy).toEqual({ id: 0, fullName: 'BS CĐHA' })
  })
})

describe('lịch sử trạng thái', () => {
  const base = { id: 101, study_id: 77, to_status: 'UNREAD' as const, changed_at: '2026-12-01T09:30:00' }

  it('đổi đủ tên trường, trạng thái đầu tiên có fromStatus null', () => {
    expect(toStatusHistoryEntry({ ...base, changed_by: userRefDto, reason: 'Nạp đủ ảnh', note: 'T2' })).toEqual({
      id: 101, studyId: 77, fromStatus: null, toStatus: 'UNREAD',
      changedBy: { id: 4, username: 'bscdha', fullName: 'BS. CĐHA (demo)' },
      changedAt: '2026-12-01T09:30:00', reason: 'Nạp đủ ảnh', note: 'T2',
    })
  })

  it('chỉ có id + username thì ghép nhãn "Người thực hiện (username)"', () => {
    expect(toStatusHistoryEntry({ ...base, changed_by_user_id: 3, changed_by_username: 'ktv' }).changedBy)
      .toEqual({ id: 3, username: 'ktv', fullName: 'Người thực hiện (ktv)' })
  })

  it('chỉ có id thì nhãn dùng số hiệu', () => {
    expect(toStatusHistoryEntry({ ...base, changed_by_user_id: 3 }).changedBy)
      .toEqual({ id: 3, username: undefined, fullName: 'Người thực hiện #3' })
  })

  it('chỉ có username (không có id) thì lấy username làm tên hiển thị', () => {
    expect(toStatusHistoryEntry({ ...base, changed_by_username: 'hisgateway' }).changedBy)
      .toEqual({ id: 0, fullName: 'hisgateway' })
  })

  it('không biết ai chuyển trạng thái thì ghi "Hệ thống"', () => {
    const mapped = toStatusHistoryEntry({ ...base, from_status: 'SCHEDULED' })
    expect(mapped.changedBy).toEqual({ id: 0, fullName: 'Hệ thống' })
    expect(mapped.fromStatus).toBe('SCHEDULED')
    expect(mapped.reason).toBeNull()
    expect(mapped.note).toBeNull()
  })
})

describe('một hàng worklist', () => {
  const rowDto: WorklistRowDto = {
    study: studyDto,
    order: orderDto,
    patient: patientDto,
    service_item: serviceDto,
    device: { id: 2, code: 'MR01', name: 'MRI NeuroView', modality: 'MR', department_id: 1, ae_title: 'MR01_AE' },
    department: { id: 7, code: 'NOI', name: 'Khoa Nội', parent_id: null, type: 'KHOA', sort_order: 2 },
    report_summary: { version: 1, status: 'DRAFT', technique: null, conclusion: null },
  }

  it('ghép đủ 7 phần của một hàng', () => {
    const row = toWorklistRow(rowDto)
    expect(row.study.accessionNumber).toBe('ACC0000077')
    expect(row.order.orderCode).toBe('CD0000031')
    expect(row.patient.patientCode).toBe('BN0000001')
    expect(row.service.code).toBe('MR-BRAIN')
    expect(row.device?.aeTitle).toBe('MR01_AE')
    expect(row.department?.name).toBe('Khoa Nội')
    expect(row.reportSummary?.status).toBe('DRAFT')
  })

  it('thiếu máy chụp / khoa / báo cáo thì ra null, không làm vỡ hàng', () => {
    const row = toWorklistRow({ ...rowDto, device: null, department: null, report_summary: null })
    expect(row.device).toBeNull()
    expect(row.department).toBeNull()
    expect(row.reportSummary).toBeNull()
    expect(row.study.id).toBe(77)
  })

  it('dạng cũ: trường của ca chụp nằm phẳng ngoài hàng, báo cáo ở current_report', () => {
    // Backend/mock cũ không bọc trong `study`/`report_summary`; mapper phải chấp nhận cả hai dạng.
    const phang = {
      ...studyDto,
      current_report: { version: 3, status: 'FINAL', technique: null, conclusion: 'Bình thường' },
      order: orderDto,
      patient: patientDto,
      service_item: serviceDto,
    } as unknown as WorklistRowDto
    const row = toWorklistRow(phang)
    expect(row.study.accessionNumber).toBe('ACC0000077')
    expect(row.study.status).toBe('READING')
    expect(row.reportSummary).toEqual({ version: 3, status: 'FINAL', technique: null, conclusion: 'Bình thường' })
    expect(row.device).toBeNull()
    expect(row.department).toBeNull()
  })
})

describe('phân trang & số đếm trạng thái', () => {
  it('toPage đổi page_size thành pageSize và map từng phần tử', () => {
    expect(toPage({ page: 2, page_size: 20, total: 41, items: [{ id: 1 }, { id: 2 }] }, (i: { id: number }) => i.id))
      .toEqual({ page: 2, pageSize: 20, total: 41, items: [1, 2] })
    expect(toPage({ page: 1, page_size: 20, total: 0, items: [] }, (i: number) => i).items).toEqual([])
  })

  it('toStatusCounts điền 0 cho trạng thái backend không trả và bỏ mã lạ', () => {
    const counts = toStatusCounts({ total: 5, by_status: { SCHEDULED: 3, UNREAD: 2, KHONG_CO_THAT: 9 } })
    expect(counts.total).toBe(5)
    expect(counts.byStatus).toEqual({
      SCHEDULED: 3, UNREAD: 2, READING: 0, READ: 0, APPROVING: 0, APPROVED: 0, CANCELLED: 0,
    })
    // Luôn đủ 7 nhóm, đúng thứ tự STATUS_ORDER (doc/12 TC-16).
    expect(Object.keys(counts.byStatus)).toEqual(STATUS_ORDER)
  })
})

describe('lệch dữ liệu HIS ↔ RIS', () => {
  const base = {
    id: 5, source: 'HIS' as const, field_name: 'date_of_birth', detected_at: '2026-12-05T07:00:00',
  }

  it('bản ghi chưa xử lý: resolvedBy / resolvedAt null', () => {
    expect(toIdentityConflict({
      ...base, patient_id: 9, order_id: 31, ris_value: '1970-01-02', his_value: '1970-01-20',
      resolution: 'PENDING',
    })).toEqual({
      id: 5, patientId: 9, orderId: 31, source: 'HIS', fieldName: 'date_of_birth',
      risValue: '1970-01-02', hisValue: '1970-01-20', detectedAt: '2026-12-05T07:00:00',
      resolution: 'PENDING', resolvedBy: null, resolvedAt: null,
    })
  })

  it('đã xử lý: lấy người xử lý dạng object, hoặc dựng nhãn từ id', () => {
    const theoObject = toIdentityConflict({ ...base, resolution: 'TAKE_HIS', resolved_by: userRefDto, resolved_at: '2026-12-05T08:00:00' })
    expect(theoObject.resolvedBy).toEqual({ id: 4, username: 'bscdha', fullName: 'BS. CĐHA (demo)' })
    expect(theoObject.resolvedAt).toBe('2026-12-05T08:00:00')

    const theoId = toIdentityConflict({ ...base, resolution: 'KEEP_RIS', resolved_by_user_id: 1 })
    expect(theoId.resolvedBy).toEqual({ id: 1, username: undefined, fullName: 'Người xử lý #1' })
    expect(theoId.patientId).toBeNull()
    expect(theoId.orderId).toBeNull()
    expect(theoId.risValue).toBeNull()
    expect(theoId.hisValue).toBeNull()
    expect(theoId.resolvedAt).toBeNull()
  })
})

describe('toPatientTimeline', () => {
  const timelineDto: PatientTimelineDto = {
    patient: patientDto,
    encounters: [
      {
        order_id: 31,
        order_code: 'CD-TEST-31',
        visit_code: 'LK-TEST-31',
        ordered_at: '2026-12-01T08:00:00Z',
        patient_class: 'INPATIENT',
        ordering_department_name: 'Khoa Thần kinh (demo)',
        ordering_doctor_name: 'BS. Lâm sàng (demo)',
        clinical_diagnosis: 'Đau đầu',
        room: '103',
        bed: '103.2',
        studies: [
          {
            study_id: 77,
            accession_number: 'ACC-TEST-77',
            modality: 'MR',
            service_name: 'MRI sọ não',
            status: 'APPROVED',
            scheduled_at: '2026-12-01T09:00:00Z',
            completed_at: '2026-12-01T10:00:00Z',
            report: {
              version: 2,
              status: 'APPROVED',
              technique: 'T1, T2',
              findings: 'Không thấy bất thường',
              conclusion: 'Bình thường',
              created_at: '2026-12-01T11:00:00Z',
              approved_at: '2026-12-01T12:00:00Z',
            },
          },
          {
            study_id: 78,
            accession_number: 'ACC-TEST-78',
            modality: 'CT',
            service_name: 'CT sọ',
            status: 'SCHEDULED',
          },
        ],
        clinical: {
          version_no: 3,
          source: 'MANUAL',
          updated_at: '2026-12-01T08:30:00Z',
          updated_by: 'bslamsang',
          payload: { reason: 'Đau đầu' },
        },
      },
      {
        order_id: 32,
        order_code: 'CD-TEST-32',
        ordered_at: '2026-11-01T08:00:00Z',
        patient_class: 'OUTPATIENT',
        studies: [],
        // D34: bị ẩn thì kể cả backend lỡ trả dữ liệu cũng không hiện.
        clinical: { version_no: 1, source: 'HIS', payload: { secret: true } },
        clinical_restricted: true,
      },
    ],
  }

  it('đổi đủ các tầng lần khám → ca chụp → kết quả, trường thiếu thành null', () => {
    const t = toPatientTimeline(timelineDto)
    expect(t.patient.patientCode).toBe('BN0000001')
    expect(t.encounters).toHaveLength(2)

    const [e1, e2] = t.encounters
    expect(e1).toMatchObject({
      orderId: 31,
      orderCode: 'CD-TEST-31',
      visitCode: 'LK-TEST-31',
      patientClass: 'INPATIENT',
      orderingDepartmentName: 'Khoa Thần kinh (demo)',
      orderingDoctorName: 'BS. Lâm sàng (demo)',
      clinicalDiagnosis: 'Đau đầu',
      room: '103',
      bed: '103.2',
      clinicalRestricted: false,
    })
    expect(e1.clinical).toEqual({
      versionNo: 3, source: 'MANUAL', updatedAt: '2026-12-01T08:30:00Z', updatedBy: 'bslamsang',
      payload: { reason: 'Đau đầu' },
    })
    expect(e1.studies[0]).toMatchObject({
      studyId: 77, accessionNumber: 'ACC-TEST-77', modality: 'MR', serviceName: 'MRI sọ não',
      status: 'APPROVED', scheduledAt: '2026-12-01T09:00:00Z', completedAt: '2026-12-01T10:00:00Z',
    })
    expect(e1.studies[0].report).toEqual({
      version: 2, status: 'APPROVED', technique: 'T1, T2', findings: 'Không thấy bất thường',
      diagnosis: null, conclusion: 'Bình thường', recommendation: null,
      createdAt: '2026-12-01T11:00:00Z', approvedAt: '2026-12-01T12:00:00Z',
    })
    expect(e1.studies[1]).toMatchObject({ scheduledAt: null, completedAt: null, report: null })

    expect(e2).toMatchObject({
      visitCode: null, orderingDepartmentName: '', orderingDoctorName: null, room: null, bed: null,
      studies: [], clinical: null, clinicalRestricted: true,
    })
  })

  it('encounters / studies thiếu thì thành mảng rỗng; payload thiếu thành object rỗng', () => {
    const t = toPatientTimeline({
      patient: patientDto,
      encounters: [{
        order_id: 1, order_code: 'X', ordered_at: '2026-01-01', patient_class: 'OUTPATIENT',
        studies: undefined as unknown as [],
        clinical: { version_no: 1, source: 'SEED', payload: undefined as unknown as Record<string, unknown> },
      }],
    })
    expect(t.encounters[0].studies).toEqual([])
    expect(t.encounters[0].clinical?.payload).toEqual({})
    expect(t.encounters[0].clinical?.updatedAt).toBeNull()
    expect(toPatientTimeline({ patient: patientDto, encounters: undefined as unknown as [] }).encounters).toEqual([])
  })
})
