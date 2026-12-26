import { LengthTool } from '@cornerstonejs/tools';
import { getEnabledElement, Enums as csEnums } from '@cornerstonejs/core';
import vtkCellPicker from '@kitware/vtk.js/Rendering/Core/CellPicker';

/**
 * Thước đo làm việc ngay trên khối 3D.
 *
 * Vì sao phải có công cụ riêng: thước đo gốc của Cornerstone lấy tọa độ bằng
 * `viewport.canvasToWorld(...)`. Trên khung cắt lát thì đúng, vì mỗi điểm trên
 * màn hình ứng với đúng một điểm trong không gian. Nhưng khung dựng hình ba
 * chiều không có mặt phẳng ảnh — một điểm trên màn hình là cả một tia xuyên
 * qua khối, nên `canvasToWorld` trả về điểm nằm trên mặt phẳng gần camera chứ
 * không phải điểm trên bề mặt khối u. Kết quả là bạn vẽ được một đoạn thẳng lơ
 * lửng ở rìa khung nhìn, số đo vô nghĩa — đây chính là lỗi thầy báo 05/09.
 *
 * Cách sửa: bắn một tia từ điểm chuột vào cảnh, lấy giao điểm đầu tiên với bề
 * mặt đang hiện (mặt khối u dựng bởi nút "Tách khối u", hoặc khối não nếu chưa
 * tách). Hai điểm lấy được đều nằm thật trên bề mặt, nên khoảng cách giữa chúng
 * là khoảng cách thực trong không gian, tính bằng mi-li-mét.
 *
 * Nếu tia không chạm vào gì (bấm ra vùng nền đen) thì không tạo số đo — thà
 * không vẽ còn hơn vẽ sai chỗ.
 */
class NeuroViewLength3DTool extends LengthTool {
  static toolName = 'NeuroViewLength3D';

  _boChon = null;
  _danhSachChon = null;
  _lanBanCuoi = 0;
  _diemBanCuoi = null;

  // Mỗi lần bắn tia phải duyệt toàn bộ tam giác của mặt khối u, ở lưới 256 điểm
  // ảnh là vài chục nghìn tam giác. Chuột kéo bắp ra hàng trăm sự kiện một giây
  // nên bắn theo từng sự kiện thì giật hình. Cách nhau chừng này mi-li-giây mới
  // bắn lại một lần, giữa hai lần thì dùng lại điểm cũ — mắt thường không nhận
  // ra, mà đầu thả chuột vẫn bắn lại cho chính xác.
  static KHOANG_BAN_MS = 60;

  // Giữ lại bản gốc trước khi ghi đè. Các hàm này được lớp cha gán trong hàm
  // dựng, còn dòng này chạy sau `super()` nên vẫn bắt được bản gốc.
  _themGoc = this.addNewAnnotation;
  _keoGoc = this._dragCallback;
  _ketGoc = this._endCallback;

  addNewAnnotation = evt => {
    if (!this._doiSangDiemTrenBeMat(evt, true)) {
      // Bấm trúng nền đen: không bắt đầu vẽ.
      return;
    }
    return this._themGoc(evt);
  };

  _dragCallback = evt => {
    if (!this._doiSangDiemTrenBeMat(evt)) {
      // Kéo ra ngoài khối: giữ nguyên điểm cuối cùng còn hợp lệ.
      return;
    }
    return this._keoGoc(evt);
  };

  _endCallback = evt => {
    // Thả chuột sau khi đã kéo thật thì bắn lại lần cuối cho đúng điểm, bù cho
    // những lần bị bỏ qua ở trên. Bấm một phát rồi thả (chưa kéo) thì để yên,
    // vì lúc đó công cụ đang chờ bấm điểm thứ hai.
    if (this.editData?.hasMoved && this._doiSangDiemTrenBeMat(evt, true)) {
      this._keoGoc(evt);
    }
    return this._ketGoc(evt);
  };

  /**
   * Thay tọa độ không gian của sự kiện chuột bằng điểm nằm trên bề mặt khối.
   * Trả về false nếu tia không chạm vào gì.
   *
   * `batBuoc` = bắn lại bằng được, không né khoảng cách thời gian. Dùng cho lúc
   * đặt điểm đầu và lúc thả chuột, là hai lúc phải chính xác.
   */
  _doiSangDiemTrenBeMat(evt, batBuoc = false) {
    const { element, currentPoints } = evt.detail;
    const enabledElement = getEnabledElement(element);
    const viewport = enabledElement?.viewport;

    if (!viewport || viewport.type !== csEnums.ViewportType.VOLUME_3D) {
      // Khung cắt lát thì cách tính sẵn có đã đúng rồi.
      return true;
    }

    const bayGio = Date.now();
    if (!batBuoc && bayGio - this._lanBanCuoi < NeuroViewLength3DTool.KHOANG_BAN_MS) {
      if (!this._diemBanCuoi) {
        return false;
      }
      currentPoints.world = [...this._diemBanCuoi];
      return true;
    }

    const diem = this._banTiaLayDiem(viewport, currentPoints.canvas);
    this._lanBanCuoi = bayGio;

    if (!diem) {
      this._diemBanCuoi = null;
      return false;
    }

    this._diemBanCuoi = diem;
    currentPoints.world = diem;
    return true;
  }

  _banTiaLayDiem(viewport, canvasPos) {
    const renderer = viewport.getRenderer?.();
    if (!renderer) {
      return null;
    }

    if (!this._boChon) {
      // Ngưỡng độ đục thấp: mặt khối u dựng từ mask gần như đặc, còn khối não
      // dựng đám mây thì lấy lớp vỏ đầu tiên nhìn thấy được.
      this._boChon = vtkCellPicker.newInstance({ opacityThreshold: 0.0001 });
      this._boChon.setTolerance(0);
    }

    // Mặc định vtkPicker chỉ duyệt các vtkActor, bỏ qua vtkVolume. Tự liệt kê
    // ra thì bắn được cả hai: mặt khối u (vtkActor) lẫn khối não (vtkVolume).
    const dangHien = (viewport.getActors?.() || [])
      .map(muc => muc.actor)
      .filter(actor => actor?.getVisibility?.());

    if (!dangHien.length) {
      return null;
    }

    // Chỉ dựng lại danh sách khi dãy tên lớp của các actor đang hiện thay đổi
    // (bấm "Tách khối u" chẳng hạn), không dựng lại theo từng sự kiện chuột.
    const dau = dangHien.map(actor => actor.getClassName?.()).join(',');
    if (this._danhSachChon !== dau) {
      this._boChon.initializePickList();
      dangHien.forEach(actor => this._boChon.addPickList(actor));
      this._boChon.setPickFromList(true);
      this._danhSachChon = dau;
    }

    const toaDoManHinh = this._toaDoManHinh(viewport, renderer, canvasPos);
    if (!toaDoManHinh) {
      return null;
    }
    this._boChon.pick([toaDoManHinh[0], toaDoManHinh[1], 0], renderer);

    if (!this._boChon.getActors()?.length) {
      return null;
    }

    const diem = this._boChon.getPickPosition();
    if (!diem || diem.length < 3 || diem.some(so => !Number.isFinite(so))) {
      return null;
    }

    return [diem[0], diem[1], diem[2]];
  }

  /**
   * Đổi tọa độ trên thẻ canvas sang tọa độ màn hình của vtk (gốc ở góc dưới
   * trái, tính bằng điểm ảnh thật của thiết bị). Cornerstone đã có sẵn hàm này
   * cho từng kiểu vẽ; nếu bản đang chạy không có thì tự tính lại y hệt cách
   * `getVtkDisplayCoordsContextPool` của Cornerstone làm.
   */
  _toaDoManHinh(viewport, renderer, canvasPos) {
    if (typeof viewport.getVtkDisplayCoords === 'function') {
      return viewport.getVtkDisplayCoords(canvasPos);
    }

    const canvas = viewport.canvas;
    if (!canvas || typeof renderer.getViewport !== 'function') {
      return null;
    }

    const tyLe = window.devicePixelRatio || 1;
    const { width, height } = canvas;
    const [xMin, yMin, xMax, yMax] = renderer.getViewport();
    const rong = xMax - xMin;
    const cao = yMax - yMin;

    return [
      ((canvasPos[0] * tyLe) / width) * rong * width,
      cao * height - ((canvasPos[1] * tyLe) / height) * cao * height,
      0,
    ];
  }

  /**
   * Khung 3D không gắn với một lát ảnh nào nên không có `targetId` theo lát.
   * Dùng một khóa cố định để cho số liệu vào đúng một chỗ.
   */
  getTargetId(viewport?, data?) {
    if (viewport?.type === csEnums.ViewportType.VOLUME_3D) {
      return 'neuroview3d';
    }
    return super.getTargetId(viewport, data);
  }

  /**
   * Không dùng `referencedImageId`: số đo này không thuộc về lát ảnh nào.
   */
  createAnnotation(evt, points, ...phanConLai) {
    const { element } = evt.detail;
    const { viewport } = getEnabledElement(element);
    const { viewPlaneNormal, viewUp, position } = viewport.getCamera();

    return NeuroViewLength3DTool.createAnnotation(
      {
        metadata: {
          toolName: this.getToolName(),
          FrameOfReferenceUID: viewport.getFrameOfReferenceUID(),
          viewPlaneNormal: [...viewPlaneNormal],
          viewUp: [...viewUp],
          cameraPosition: [...position],
        },
        data: {
          handles: {
            points: points || [],
          },
        },
      },
      ...phanConLai
    );
  }

  /**
   * Lọc theo hệ tọa độ bệnh nhân thôi. Bản gốc còn lọc theo lát ảnh đang xem,
   * mà khung 3D thì không có lát nào nên số đo sẽ bị giấu mất.
   */
  filterInteractableAnnotationsForElement(element, annotations) {
    if (!annotations?.length) {
      return [];
    }

    const enabledElement = getEnabledElement(element);
    const viewport = enabledElement?.viewport;

    if (viewport?.type !== csEnums.ViewportType.VOLUME_3D) {
      return super.filterInteractableAnnotationsForElement(element, annotations);
    }

    const heToaDo = viewport.getFrameOfReferenceUID();
    return annotations.filter(muc => muc.metadata?.FrameOfReferenceUID === heToaDo);
  }

  /**
   * Khoảng cách thẳng trong không gian bệnh nhân. Tọa độ thế giới của
   * Cornerstone tính bằng mi-li-mét nên trừ trực tiếp là ra số đo thật.
   */
  _calculateCachedStats(annotation, renderingEngine, enabledElement) {
    const { data } = annotation;
    const viewport = enabledElement?.viewport;

    if (viewport?.type !== csEnums.ViewportType.VOLUME_3D) {
      return super._calculateCachedStats(annotation, renderingEngine, enabledElement);
    }

    const [dau, cuoi] = data.handles.points;
    const dai = Math.sqrt(
      (dau[0] - cuoi[0]) ** 2 + (dau[1] - cuoi[1]) ** 2 + (dau[2] - cuoi[2]) ** 2
    );

    data.cachedStats[this.getTargetId(viewport)] = {
      length: dai,
      unit: 'mm',
      statsArray: [{ name: 'length', value: dai, unit: 'mm' }],
    };

    annotation.invalidated = false;
    return data.cachedStats;
  }
}

export default NeuroViewLength3DTool;
