// Thanh thông báo nổi (toast) góc trên-phải VIEWPORT - bác sĩ biết NGAY "thao tác vừa bấm đã làm
// được gì" (gửi nháp sang RIS, RIS xác nhận/từ chối, ghi audit...) mà không cần tự đọc lại console.
// Vanilla DOM, KHÔNG dùng React/hook - cùng nguyên tắc với aiPanelCore.js (tránh lỗi "Invalid hook
// call" giữa bản React của OHIF và bản React mà extension này tự đóng gói riêng).
const STACK_ID = 'vr-ris-ai-panel-toast-stack';
const DURATION_MS = 3500;

function getStack() {
  let stack = document.getElementById(STACK_ID);
  if (!stack) {
    stack = document.createElement('div');
    stack.id = STACK_ID;
    stack.className = 'ai-toast-stack';
    stack.setAttribute('role', 'status');
    stack.setAttribute('aria-live', 'polite');
    document.body.appendChild(stack);
  }
  return stack;
}

/** kind: 'success' | 'warning'. Tự ẩn sau DURATION_MS; bấm vào thì ẩn sớm. */
export function showAiToast(kind, message) {
  const stack = getStack();
  const el = document.createElement('div');
  el.className = 'ai-toast ai-toast--' + kind;
  el.textContent = message;
  el.addEventListener('click', () => el.remove());
  stack.appendChild(el);
  setTimeout(() => el.remove(), DURATION_MS);
  return el;
}
