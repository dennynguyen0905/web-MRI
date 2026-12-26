import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'

/**
 * Cấu hình test riêng (không dùng chung vite.config.ts) để tránh nạp plugin Tailwind/React và proxy
 * dev server mà test không cần — chỉ cần alias "@" giống vite.config.ts.
 * Test gồm cả logic thuần lẫn component/trang chạy trên jsdom (file `*.test.ts`, `*.test.tsx` trong `src/`).
 */
export default defineConfig({
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    // Hạn mỗi test phải lớn hơn hạn chờ của waitFor/findBy (5 s, src/test/setup.ts): test giao diện có vài
    // bước chờ nối tiếp qua mock server (trễ 120 ms mỗi lời gọi); cả bộ chạy song song trên máy tải nặng thì
    // 5 s mặc định không đủ dù ứng dụng đúng. Test đạt vẫn xong ngay, chỉ test thật sự treo mới chờ hết hạn.
    testTimeout: 15_000,
    /*
     * Độ phủ test của Frontend. JaCoCo là công cụ của Java nên chỉ dùng được cho `Backend/`;
     * bên này dùng provider `v8` của Vitest.
     *
     *   npm run test:coverage        # in bảng + sinh báo cáo HTML ở coverage/
     *
     * Ngưỡng để ở mức hiện đang đạt được, không đặt cao hơn thực tế: ngưỡng cao hơn cái đang có
     * chỉ làm build đỏ mỗi lần chạy, hoặc đẩy người ta viết test rỗng cho đủ số.
     */
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'lcov', 'json'],
      reportsDirectory: './coverage',
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'src/main.tsx',
        'src/vite-env.d.ts',
        'src/**/*.test.{ts,tsx}',
        // Mock server chỉ phục vụ dev/test, không phải mã chạy thật khi deploy.
        'src/shared/api/mock/**',
        // Hàm dựng giao diện dùng chung cho test, không phải mã ứng dụng.
        'src/test/**',
      ],
    },
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
})
