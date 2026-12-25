// Trinh xem anh nam cung dia chi voi RIS, duoi duong dan /api/xem-anh/ (deploy/docker/viewer-gateway.conf). Vi vay moi
// dia chi deu suy ra tu trang dang mo: dung duoc ca o localhost lan mri.dtree.dev, khong can CORS.
var VR_RIS_VIEWER_BASE = window.location.origin + '/api/xem-anh';

window.config = {
  routerBasename: '/api/xem-anh',
  extensions: [],
  // Cong anh khong cho liet ke ca: danh sach ca chi co trong RIS.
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

// risOrigin: allowlist cho kenh postMessage AI Panel (OHIF) <-> ReportModal (RIS), xem
// deploy/ohif-extensions/vr-ris-demo-panel/src/risBridge.js.
// aiApiUrl: dich vu suy luan AI chay tren GPU cua may chu (ai-panel/inference-server, run.ps1). Dich vu chi nghe
// loopback va khong co dang nhap, nen trinh duyet goi qua cong anh. Dat 'mock' de dung 5 trang thai mau
// (?aiStatus=READY|FAILED|...) khi khong co GPU.
window.VR_RIS_CONFIG = { risOrigin: window.location.origin, aiApiUrl: VR_RIS_VIEWER_BASE + '/ai' };

// Nap "vr-ris-ai-panel" - AI Panel that (port tu ai-panel.html, xem deploy/ohif-extensions/
// vr-ris-demo-panel/src/index.js) qua co che extension "nhe" (khong fork source, khong tu build
// lai image ohif/viewer). Co che nay dung dung mau co san trong chinh index.html cua anh
// ohif/viewer:v4.12.51.21579 (xem khoi comment "<!-- EXTENSIONS -->" trong index.html goc, da kiem
// bang tay 2026-11-09): nap 1 the <script> ngoai dinh nghia 1 bien global, roi them bien do vao
// window.config.extensions. Vi sao khong dat truc tiep trong index.html: anh nay khong cho sua
// index.html rieng (chi app-config.js la file duoc mount/volume vao), nen dung document.write de
// tu "chen" script ma khong phai thay ca index.html (an toan hon khi image cap nhat ban moi).
// Thu muc package van ten "vr-ris-demo-panel" (giu nguyen duong dan/volume da wire san, khong doi
// de giam rui ro) nhung noi dung + ten bien global da doi sang AI Panel that. Source + cach build
// lai: xem deploy/ohif-extensions/vr-ris-demo-panel/ va doc/07-pacs-dicom.md muc 6.4.
// ?v=: doi so nay moi khi build lai bundle, neu khong trinh duyet giu ban cu (da gap 2026-11-30: panel van la ban mau).
document.write('<script src="/api/xem-anh/extensions/vr-ris-demo-panel.bundle.js?v=0.3.1"><' + '/script>');
document.write(
  '<script>window.config.extensions = (window.config.extensions || []).concat([window.VrRisAiPanelExtension]);<' +
    '/script>'
);
