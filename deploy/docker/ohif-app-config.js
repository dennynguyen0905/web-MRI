// Trình xem ảnh nằm cùng địa chỉ với RIS, dưới đường dẫn /api/xem-anh/ (deploy/docker/viewer-gateway.conf). Vì vậy mọi
// địa chỉ đều suy ra từ trang đang mở: dùng được cả ở localhost lẫn mri.dtree.dev, không cần CORS.
var VR_RIS_VIEWER_BASE = window.location.origin + '/api/xem-anh';

window.config = {
  routerBasename: '/api/xem-anh',
  extensions: [],
  // Cổng ảnh không cho liệt kê ca: danh sách ca chỉ có trong RIS.
  showStudyList: false,
  servers: {
    dicomWeb: [
      {
        name: 'VRRIS_PACS',
        qidoRoot: VR_RIS_VIEWER_BASE + '/dicom-web',
        wadoRoot: VR_RIS_VIEWER_BASE + '/dicom-web',
        wadoUriRoot: VR_RIS_VIEWER_BASE + '/dicom-web',
        qidoSupportsIncludeField: true,
        imageRendering: 'wadors',
        thumbnailRendering: 'wadors',
        supportsFuzzyMatching: true,
      },
    ],
  },
};

// risOrigin: allowlist cho kênh postMessage AI Panel (OHIF) <-> ReportModal (RIS), xem
// deploy/ohif-extensions/vr-ris-demo-panel/src/risBridge.js.
// aiApiUrl: dịch vụ suy luận AI chạy trên GPU của máy chủ (ai-panel/inference-server, run.ps1). Dịch vụ chỉ nghe
// loopback và không có đăng nhập, nên trình duyệt gọi qua cổng ảnh. Đặt 'mock' để dùng 5 trạng thái mẫu
// (?aiStatus=READY|FAILED|...) khi không có GPU.
window.VR_RIS_CONFIG = { risOrigin: window.location.origin, aiApiUrl: VR_RIS_VIEWER_BASE + '/ai' };

// Nạp "vr-ris-ai-panel" - AI Panel thật (port từ ai-panel.html, xem deploy/ohif-extensions/
// vr-ris-demo-panel/src/index.js) qua cơ chế extension "nhẹ" (không fork source, không tự build
// lại image ohif/viewer). Cơ chế này dùng đúng mẫu có sẵn trong chính index.html của ảnh
// ohif/viewer:v4.12.51.21579 (xem khối comment "<!-- EXTENSIONS -->" trong index.html gốc, đã kiểm
// bằng tay 2026-11-09): nạp 1 thẻ <script> ngoài định nghĩa 1 biến global, rồi thêm biến đó vào
// window.config.extensions. Vì sao không đặt trực tiếp trong index.html: ảnh này không cho sửa
// index.html riêng (chỉ app-config.js là file được mount/volume vào), nên dùng document.write để
// tự "chèn" script mà không phải thay cả index.html (an toàn hơn khi image cập nhật bản mới).
// Thư mục package vẫn tên "vr-ris-demo-panel" (giữ nguyên đường dẫn/volume đã wire sẵn, không đổi
// để giảm rủi ro) nhưng nội dung + tên biến global đã đổi sang AI Panel thật. Source + cách build
// lại: xem deploy/ohif-extensions/vr-ris-demo-panel/ và doc/07-pacs-dicom.md mục 6.4.
// ?v=: đổi số này mỗi khi build lại bundle, nếu không trình duyệt giữ bản cũ (đã gặp 2026-11-30: panel vẫn là bản mẫu).
document.write('<script src="/api/xem-anh/extensions/vr-ris-demo-panel.bundle.js?v=0.3.1"><' + '/script>');
document.write(
  '<script>window.config.extensions = (window.config.extensions || []).concat([window.VrRisAiPanelExtension]);<' +
    '/script>'
);
