import React from 'react';
import { renderAiPanel, bindAiPanel } from './aiPanelCore';
import { injectAiPanelStylesOnce } from './aiPanelStyles';
import { MockAiPanelDataSource } from './aiPanelDataSource';
import { HttpAiPanelDataSource, resolveAiApiBase, POLL_INTERVAL_MS } from './aiApi';
import { createOverlay } from './aiOverlay';
import { draftToFields, sendDraftApply, sendDraftDismiss, listenForAck } from './risBridge';
import { showAiToast } from './aiPanelToast';

// AI Panel thật cho OHIF (tab thứ 3 "AI" ở cột phải, cạnh Segmentation/Measurements) - port từ
// ai-panel.html (gốc repo), xem khối comment đầu file đó để biết nguồn Figma + spec đầy đủ
// (doc/11-ai-design.md mục 4-7). Markup/CSS/event là DOM thuần (aiPanelCore.js, aiPanelStyles.js),
// KHÔNG dùng hook React - tránh lỗi "Invalid hook call" giữa bản React của OHIF và bản React mà
// chính extension này tự đóng gói riêng (đã gặp và sửa ở bản demo trước, xem doc/07-pacs-dicom.md
// mục 6.4). Component React dưới đây CHỈ là lớp vỏ mỏng để OHIF mount/unmount đúng chỗ; toàn bộ UI
// thật render qua renderAiPanel()/bindAiPanel() vào 1 div thuần.

function getStudyInstanceUidFromUrl() {
  // URL dạng "/viewer/<uid>" (xác nhận 2026-11-09, xem doc/07-pacs-dicom.md mục 6.1) - uid là segment
  // ngay sau "/viewer/".
  const m = window.location.pathname.match(/\/viewer\/([^/]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

// Nguồn dữ liệu: dịch vụ AI cục bộ chạy GPU (mặc định). Đặt window.VR_RIS_CONFIG.aiApiUrl = 'mock' trong
// app-config.js để quay lại 5 trạng thái mẫu (?aiStatus=...) khi không có GPU/dịch vụ.
function createDataSource() {
  return resolveAiApiBase() === 'mock' ? new MockAiPanelDataSource() : new HttpAiPanelDataSource();
}

// Overlay dùng CHUNG giữa các lần mở/đóng panel: labelmap vẫn vẽ trên ảnh khi component bị hủy, nên trạng
// thái bật/tắt phải sống lâu hơn component. Tạo lazily vì cornerstone chỉ có sau khi viewer khởi động.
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

// STUB: RIS chưa có endpoint ghi audit cho các hành động AI (doc/11-ai-design.md mục 6 - 7 giá trị
// audit_log.action mới cho AI là ĐỀ XUẤT, chưa có trong DB/migration thật). Không tự thêm endpoint/
// migration ở đây - chỉ log rõ để nhóm thấy được mỗi lần sự kiện này xảy ra.
function onAuditEvent(name, payload) {
  // eslint-disable-next-line no-console
  console.info('[ai-panel][audit-stub] ' + name, payload);
}

// Câu toast chung cho "audit stub" ở trên - KHÔNG để bác sĩ tưởng nhầm là đã ghi audit_log thực sự
// (phân biệt với "đã gửi sang RIS", việc này THẬT làm được qua window.opener postMessage).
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
      // Phản ánh trạng thái overlay THẬT (đang vẽ trên ảnh) vào công tắc, để mở lại panel không bị lệch.
      const ov = this.overlayCtl();
      if (ov) { state.overlay.on = ov.visible; state.overlay.opacity = ov.opacity; }
    }
    renderAiPanel(this.containerRef, state);
    if (!this.bound) {
      this.bound = true; // gắn event delegation ĐÚNG MỘT LẦN (gọi lại sẽ nhân đôi sự kiện)
      bindAiPanel(this.containerRef, (name, detail) => this.handleEvent(name, detail));
    }
  }

  overlayCtl() {
    return getOverlay(this.dataSource);
  }

  load() {
    this.dataSource.getState(this.studyInstanceUID).then((state) => {
      // doc/11-ai-design.md mục 5.2.6: mở ca với READY -> panel ở dạng thu gọn, chưa tự bung.
      if (state.status === 'READY') state.collapsed = true;
      this.show(state);
    });
  }

  // Bác sĩ bấm "Chạy phân tích AI": gửi yêu cầu rồi TỰ hỏi lại tiến độ (chỉ trong phiên này - mở ca đã PENDING
  // sẵn thì vẫn chỉ có nút "Làm mới", doc/11 mục 5.2.3). Dừng sau khi xong hoặc sau 10 phút.
  async run(force) {
    this.stopPolling();
    const ov = this.overlayCtl();
    if (ov) ov.forget(); // chạy lại -> mask cũ không còn đúng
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
        // "Dùng gợi ý này" / "Sửa trước khi dùng" -> chép draft vào form báo cáo chính (ReportModal)
        // qua postMessage AI_DRAFT_APPLY, CHƯA lưu (lưu luôn ở form chính để server tính
        // report.origin - quy tắc cứng, không tự thêm nút Lưu ở đây). Cần RIS mở OHIF bằng
        // window.open KHÔNG "noopener" mới có window.opener để gửi ngược - xem risBridge.js và
        // báo cáo cuối của task nối kênh này.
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
        // Không ghi nội dung nháp đầy đủ vào audit (doc/11-ai-design.md mục 6.2) - chỉ khóa + số lượng.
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
        // toggle-collapse — tùy chỉnh hiển thị, không phải hành động cần báo audit/toast cho bác sĩ.
        onAuditEvent(name, detail);
        break;
    }
  }

  // Bật/tắt vẽ mask THẬT lên ảnh. Lỗi (không có mask, chuỗi đang xem khác lưới) -> trả công tắc về TẮT và báo rõ.
  async toggleOverlay(on) {
    const st = this.containerRef && this.containerRef.__state;
    const revert = (msg) => {
      showAiToast('warning', msg);
      if (st && st.overlay) { st.overlay.on = false; renderAiPanel(this.containerRef, st); }
    };
    if (st && !(st.overlay && st.overlay.real)) return; // bản mẫu: khung minh họa, không có gì để vẽ
    const ov = this.overlayCtl();
    if (!ov) return revert('Không bật được vùng AI đánh dấu: viewer chưa sẵn sàng.');
    try {
      const { drawn } = await ov.setVisible(on, this.studyInstanceUID);
      if (on && drawn === 0) revert('Chuỗi ảnh đang xem không cùng lưới với ảnh AI phân tích nên không vẽ được vùng đánh dấu. Hãy mở T1, T1 sau tiêm, T2 hoặc T2 FLAIR của ca này.');
    } catch (e) {
      // eslint-disable-next-line no-console
      console.warn('[ai-panel] khong ve duoc overlay', e);
      const reason = e && e.reason;
      // Mask thiếu/hỏng -> hiện nút "Chạy lại phân tích AI" ngay trong panel (khỏi phải tìm lệnh curl).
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
    // "defaultContext" là BẮT BUỘC trong bản OHIF này - thiếu field này làm crash CẢ toolbar chính,
    // không chỉ panel mới (phát hiện và ghi lại ở doc/07-pacs-dicom.md mục 6.4).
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
