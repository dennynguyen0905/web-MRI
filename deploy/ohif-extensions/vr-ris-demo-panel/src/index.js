import React from 'react';
import { renderAiPanel, bindAiPanel } from './aiPanelCore';
import { injectAiPanelStylesOnce } from './aiPanelStyles';
import { MockAiPanelDataSource } from './aiPanelDataSource';
import { HttpAiPanelDataSource, resolveAiApiBase, POLL_INTERVAL_MS } from './aiApi';
import { createOverlay } from './aiOverlay';
import { draftToFields, sendDraftApply, sendDraftDismiss, listenForAck } from './risBridge';
import { showAiToast } from './aiPanelToast';

// AI Panel that cho OHIF (tab thu 3 "AI" o cot phai, canh Segmentation/Measurements) - port tu
// ai-panel.html (goc repo), xem khoi comment dau file do de biet nguon Figma + spec day du
// (doc/11-ai-design.md muc 4-7). Markup/CSS/event la DOM thuan (aiPanelCore.js, aiPanelStyles.js),
// KHONG dung hook React - tranh loi "Invalid hook call" giua ban React cua OHIF va ban React ma
// chinh extension nay tu dong goi rieng (da gap va sua o ban demo truoc, xem doc/07-pacs-dicom.md
// muc 6.4). Component React duoi day CHI la lop vo mong de OHIF mount/unmount dung cho; toan bo UI
// that render qua renderAiPanel()/bindAiPanel() vao 1 div thuan.

function getStudyInstanceUidFromUrl() {
  // URL dang "/viewer/<uid>" (xac nhan 2026-11-09, xem doc/07-pacs-dicom.md muc 6.1) - uid la segment
  // ngay sau "/viewer/".
  const m = window.location.pathname.match(/\/viewer\/([^/]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

// Nguon du lieu: dich vu AI cuc bo chay GPU (mac dinh). Dat window.VR_RIS_CONFIG.aiApiUrl = 'mock' trong
// app-config.js de quay lai 5 trang thai mau (?aiStatus=...) khi khong co GPU/dich vu.
function createDataSource() {
  return resolveAiApiBase() === 'mock' ? new MockAiPanelDataSource() : new HttpAiPanelDataSource();
}

// Overlay dung CHUNG giua cac lan mo/dong panel: labelmap van ve tren anh khi component bi huy, nen trang
// thai bat/tat phai song lau hon component. Tao lazily vi cornerstone chi co sau khi viewer khoi dong.
let sharedOverlay = null;
function getOverlay(dataSource) {
  if (!sharedOverlay && window.cornerstone && window.cornerstoneTools && dataSource.fetchMask) {
    sharedOverlay = createOverlay({
      cornerstone: window.cornerstone,
      cornerstoneTools: window.cornerstoneTools,
      loadMask: (uid) => dataSource.fetchMask(uid),
    });
  }
  return sharedOverlay;
}

// STUB: RIS chua co endpoint ghi audit cho cac hanh dong AI (doc/11-ai-design.md muc 6 - 7 gia tri
// audit_log.action moi cho AI la DE XUAT, chua co trong DB/migration that). Khong tu them endpoint/
// migration o day - chi log ro de nhom thay duoc moi lan su kien nay xay ra.
function onAuditEvent(name, payload) {
  // eslint-disable-next-line no-console
  console.info('[ai-panel][audit-stub] ' + name, payload);
}

// Cau toast chung cho "audit stub" o tren - KHONG de bac si tuong nham la da ghi audit_log thuc su
// (phan biet voi "da gui sang RIS", viec nay THAT lam duoc qua window.opener postMessage).
const AUDIT_STUB_NOTE = 'Audit log: CHƯA có endpoint ghi audit cho hành động AI ở RIS (doc/11-ai-design.md mục 6.2) — hành động chỉ mới log ở console, chưa vào audit_log.';

class AiPanelHost extends React.Component {
  constructor(props) {
    super(props);
    this.containerRef = null;
    this.dataSource = createDataSource();
    this.studyInstanceUID = getStudyInstanceUidFromUrl();
    this.bound = false;
    this.pollTimer = null;
    this.setRef = (el) => {
      this.containerRef = el;
    };
  }

  componentDidMount() {
    injectAiPanelStylesOnce(document);
    this.load();
    this.unlistenAck = listenForAck((ack) => {
      if (ack.ok) {
        // eslint-disable-next-line no-console
        console.info('[ai-panel] RIS da dien gop y vao form bao cao', { studyInstanceUID: ack.studyInstanceUID });
        showAiToast('success', 'RIS đã nhận và điền gợi ý vào form báo cáo.');
      } else {
        // eslint-disable-next-line no-console
        console.warn('[ai-panel] RIS tu choi gop y AI', { studyInstanceUID: ack.studyInstanceUID, reason: ack.reason });
        showAiToast('warning', 'RIS đã TỪ CHỐI gợi ý AI' + (ack.reason ? `: ${ack.reason}` : '.'));
      }
    });
  }

  componentWillUnmount() {
    if (this.unlistenAck) this.unlistenAck();
    this.stopPolling();
    this.unmounted = true;
  }

  stopPolling() {
    if (this.pollTimer) clearTimeout(this.pollTimer);
    this.pollTimer = null;
  }

  show(state) {
    if (!this.containerRef || this.unmounted) return;
    if (state.status === 'READY' && state.overlay) {
      // Phan anh trang thai overlay THAT (dang ve tren anh) vao cong tac, de mo lai panel khong bi lech.
      const ov = this.overlayCtl();
      if (ov) { state.overlay.on = ov.visible; state.overlay.opacity = ov.opacity; }
    }
    renderAiPanel(this.containerRef, state);
    if (!this.bound) {
      this.bound = true; // gan event delegation DUNG MOT LAN (goi lai se nhan doi su kien)
      bindAiPanel(this.containerRef, (name, detail) => this.handleEvent(name, detail));
    }
  }

  overlayCtl() {
    return getOverlay(this.dataSource);
  }

  load() {
    this.dataSource.getState(this.studyInstanceUID).then((state) => {
      // doc/11-ai-design.md muc 5.2.6: mo ca voi READY -> panel o dang thu gon, chua tu bung.
      if (state.status === 'READY') state.collapsed = true;
      this.show(state);
    });
  }

  // Bac si bam "Chay phan tich AI": gui yeu cau roi TU hoi lai tien do (chi trong phien nay - mo ca da PENDING
  // san thi van chi co nut "Lam moi", doc/11 muc 5.2.3). Dung sau khi xong hoac sau 10 phut.
  async run(force) {
    this.stopPolling();
    const ov = this.overlayCtl();
    if (ov) ov.forget(); // chay lai -> mask cu khong con dung
    this.show({ status: 'PENDING', collapsed: false, pendingText: 'Đang gửi yêu cầu…', progress: null, live: true });
    const started = Date.now();
    let state = await this.dataSource.run(this.studyInstanceUID, { force });
    const tick = async () => {
      if (this.unmounted) return;
      this.show(state);
      if (state.status !== 'PENDING' || Date.now() - started > 10 * 60 * 1000) {
        if (state.status === 'READY') state.collapsed = true;
        return;
      }
      this.pollTimer = setTimeout(async () => {
        state = await this.dataSource.getState(this.studyInstanceUID, { live: true });
        tick();
      }, POLL_INTERVAL_MS);
    };
    tick();
  }

  handleEvent(name, detail) {
    switch (name) {
      case 'accept':
      case 'edit': {
        // "Dung goi y nay" / "Sua truoc khi dung" -> chep draft vao form bao cao chinh (ReportModal)
        // qua postMessage AI_DRAFT_APPLY, CHUA luu (luu luon o form chinh de server tinh
        // report.origin - quy tac cung, khong tu them nut Luu o day). Can RIS mo OHIF bang
        // window.open KHONG "noopener" moi co window.opener de gui nguoc - xem risBridge.js va
        // bao cao cuoi cua task noi kenh nay.
        const fields = draftToFields(detail && detail.draft);
        const mode = name === 'accept' ? 'use' : 'edit';
        const sent = sendDraftApply(mode, this.studyInstanceUID, fields);
        const label = name === 'accept' ? 'Dùng gợi ý này' : 'Sửa trước khi dùng';
        if (!sent) {
          // eslint-disable-next-line no-console
          console.warn('[ai-panel] Khong gui duoc AI_DRAFT_APPLY (thieu RIS_ORIGIN, window.opener, hoac studyInstanceUID).');
          showAiToast('warning', `KHÔNG gửi được nội dung nháp sang RIS ("${label}") — thiếu kết nối tới tab RIS. ${AUDIT_STUB_NOTE}`);
        } else {
          showAiToast('success', `Đã gửi nội dung nháp sang RIS ("${label}") — đang chờ bác sĩ lưu ở form báo cáo.\n${AUDIT_STUB_NOTE}`);
        }
        // Khong ghi noi dung nhap day du vao audit (doc/11-ai-design.md muc 6.2) - chi khoa + so luong.
        onAuditEvent(name, { studyInstanceUID: this.studyInstanceUID, fieldKeys: Object.keys(fields), sent });
        break;
      }
      case 'dismiss': {
        const sentDismiss = sendDraftDismiss(this.studyInstanceUID);
        showAiToast(
          sentDismiss ? 'success' : 'warning',
          (sentDismiss ? 'Đã báo RIS: bỏ qua gợi ý AI.' : 'KHÔNG báo được cho RIS — thiếu kết nối tới tab RIS.') +
            `\n${AUDIT_STUB_NOTE}`,
        );
        onAuditEvent(name, detail);
        break;
      }
      case 'refresh':
        this.load();
        break;
      case 'run':
        this.run(!!(detail && detail.force));
        break;
      case 'overlay-toggle':
        this.toggleOverlay(!!detail.on);
        break;
      case 'opacity-change': {
        const ov = this.overlayCtl();
        if (ov) ov.setOpacity(detail.value);
        break;
      }
      case 'suggestion-viewed':
        showAiToast('warning', `Đã mở "Nhãn AI đề xuất".\n${AUDIT_STUB_NOTE}`);
        onAuditEvent(name, detail);
        break;
      default:
        // toggle-collapse — tuy chinh hien thi, khong phai hanh dong can bao audit/toast cho bac si.
        onAuditEvent(name, detail);
        break;
    }
  }

  // Bat/tat ve mask THAT len anh. Loi (khong co mask, chuoi dang xem khac luoi) -> tra cong tac ve TAT va bao ro.
  async toggleOverlay(on) {
    const st = this.containerRef && this.containerRef.__state;
    const revert = (msg) => {
      showAiToast('warning', msg);
      if (st && st.overlay) { st.overlay.on = false; renderAiPanel(this.containerRef, st); }
    };
    if (st && !(st.overlay && st.overlay.real)) return; // ban mau: khung minh hoa, khong co gi de ve
    const ov = this.overlayCtl();
    if (!ov) return revert('Không bật được vùng AI đánh dấu: viewer chưa sẵn sàng.');
    try {
      const { drawn } = await ov.setVisible(on, this.studyInstanceUID);
      if (on && drawn === 0) revert('Chuỗi ảnh đang xem không cùng lưới với ảnh AI phân tích nên không vẽ được vùng đánh dấu. Hãy mở T1, T1 sau tiêm, T2 hoặc T2 FLAIR của ca này.');
    } catch (e) {
      // eslint-disable-next-line no-console
      console.warn('[ai-panel] khong ve duoc overlay', e);
      const reason = e && e.reason;
      // Mask thieu/hong -> hien nut "Chay lai phan tich AI" ngay trong panel (khoi phai tim lenh curl).
      if (st && (reason === 'missing' || reason === 'decode')) st.overlay.canRerun = true;
      revert((e && e.userMessage) || 'Không tải được vùng AI đánh dấu từ dịch vụ AI.');
    }
  }

  render() {
    return React.createElement('div', { className: 'ai-panel-root', ref: this.setRef });
  }
}

function getPanelModule() {
  return {
    // "defaultContext" la BAT BUOC trong ban OHIF nay - thieu field nay lam crash CA toolbar chinh,
    // khong chi panel moi (phat hien va ghi lai o doc/07-pacs-dicom.md muc 6.4).
    defaultContext: ['VIEWER'],
    menuOptions: [
      {
        icon: 'list',
        label: 'AI',
        target: 'vr-ris-ai-panel',
      },
    ],
    components: [
      {
        id: 'vr-ris-ai-panel',
        component: AiPanelHost,
      },
    ],
  };
}

function preRegistration() {
  // eslint-disable-next-line no-console
  console.log('[vr-ris-ai-panel] extension da nap thanh cong');
}

window.VrRisAiPanelExtension = {
  id: 'vr-ris-ai-panel',
  preRegistration,
  getPanelModule,
};
