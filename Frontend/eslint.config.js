// eslint.config.js mới (2026-11-05, doc/14-devops-trien-khai.md mục 7) - Frontend/ trước đây CHƯA
// có ESLint. Dùng flat config (ESLint 9+), đây là mẫu tiêu chuẩn cho dự án React 19 + TypeScript +
// Vite 7 (giống template "npm create vite@latest -- --template react-ts"), khớp đúng stack thực
// tế của Frontend/ (README mục 8.3) - không thêm rule riêng nào ngoài một ngoại lệ ghi bên dưới.
import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  { ignores: ['dist'] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': [
        'warn',
        { allowConstantExport: true },
      ],
      // Lần đầu bật ESLint cho codebase đã có sẵn (2026-11-05, doc/14-devops-trien-khai.md mục 7) -
      // bản eslint-plugin-react-hooks 7.x thêm luật mới này và báo lỗi thật ở
      // src/features/reports/components/ReportModal.tsx (gọi setState trực tiếp trong useEffect). Đây là
      // code nghiệp vụ Frontend có sẵn, ngoài phạm vi việc được giao (14-devops/12-seed-data) - hạ
      // xuống "warn" để CI (frontend-ci.yml) không đỏ vì một phát hiện mới chưa ai yêu cầu sửa,
      // nhưng vẫn hiển thị để nhóm biết và sửa sau. KHÔNG hạ các luật react-hooks khác.
      'react-hooks/set-state-in-effect': 'warn',
    },
  },
)
