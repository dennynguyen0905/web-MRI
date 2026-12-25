/*
 * Cấu hình chung cho mọi file test (vitest `setupFiles`).
 *
 * `waitFor`/`findBy*` mặc định chỉ chờ 1 giây. Test giao diện đi qua mock server (trễ 120 ms mỗi lời
 * gọi, nhiều lời gọi nối tiếp) và cả bộ chạy song song nhiều luồng — trên máy tải nặng (CI, máy sinh
 * viên) 1 giây đôi khi không đủ, test hỏng chập chờn dù ứng dụng đúng. Nới lên 5 giây; test vẫn kết
 * thúc ngay khi điều kiện thỏa, chỉ trường hợp thật sự lỗi mới chờ hết hạn.
 */
import { configure } from '@testing-library/react'

configure({ asyncUtilTimeout: 5000 })
