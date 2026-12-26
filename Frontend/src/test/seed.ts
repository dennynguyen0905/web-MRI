import { mockDbForTests } from '@/shared/api/mock/mockClient'
import type { StudyStatus } from '@/shared/lib/types'

/**
 * Số ca theo trạng thái trong dữ liệu mock, đọc lúc gọi.
 *
 * Seed lớn dần theo từng migration dữ liệu demo (V13, V16, V17…): test lấy số từ đây thay vì ghi cứng,
 * để thêm ca mẫu không làm đỏ test không liên quan. Gọi SAU `resetMockState()` và TRƯỚC khi đổi trạng thái ca.
 */
export const seedCount = (...statuses: StudyStatus[]): number =>
  mockDbForTests.studies.filter(s => statuses.includes(s.status)).length

/** Số dòng trên trang đầu của worklist khi lọc theo các trạng thái này. */
export const seedFirstPage = (statuses: StudyStatus[], pageSize = 20): number =>
  Math.min(pageSize, seedCount(...statuses))
