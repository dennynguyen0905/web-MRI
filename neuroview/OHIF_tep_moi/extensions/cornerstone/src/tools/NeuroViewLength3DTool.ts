import { LengthTool } from '@cornerstonejs/tools';
import { getEnabledElement, Enums as csEnums } from '@cornerstonejs/core';
import vtkCellPicker from '@kitware/vtk.js/Rendering/Core/CellPicker';

/**
 * Thuoc do lam viec ngay tren khoi 3D.
 *
 * Vi sao phai co cong cu rieng: thuoc do goc cua Cornerstone lay toa do bang
 * `viewport.canvasToWorld(...)`. Tren khung cat lat thi dung, vi moi diem tren
 * man hinh ung voi dung mot diem trong khong gian. Nhung khung dung hinh ba
 * chieu khong co mat phang anh — mot diem tren man hinh la ca mot tia xuyen
 * qua khoi, nen `canvasToWorld` tra ve diem nam tren mat phang gan camera chu
 * khong phai diem tren be mat khoi u. Ket qua la ban ve duoc mot doan thang lo
 * lung o ria khung nhin, so do vo nghia — day chinh la loi thay bao 05/09.
 *
 * Cach sua: ban mot tia tu diem chuot vao canh, lay giao diem dau tien voi be
 * mat dang hien (mat khoi u dung boi nut "Tach khoi u", hoac khoi nao neu chua
 * tach). Hai diem lay duoc deu nam that tren be mat, nen khoang cach giua chung
 * la khoang cach thuc trong khong gian, tinh bang mi-li-met.
 *
 * Neu tia khong cham vao gi (bam ra vung nen den) thi khong tao so do — tha
 * khong ve con hon ve sai cho.
 */
class NeuroViewLength3DTool extends LengthTool {
  static toolName = 'NeuroViewLength3D';

  _boChon = null;
  _danhSachChon = null;
  _lanBanCuoi = 0;
  _diemBanCuoi = null;

  // Moi lan ban tia phai duyet toan bo tam giac cua mat khoi u, o luoi 256 diem
  // anh la vai chuc nghin tam giac. Chuot keo bap ra hang tram su kien mot giay
  // nen ban theo tung su kien thi giat hinh. Cach nhau chung nay mi-li-giay moi
  // ban lai mot lan, giua hai lan thi dung lai diem cu — mat thuong khong nhan
  // ra, ma dau tha chuot van ban lai cho chinh xac.
  static KHOANG_BAN_MS = 60;

  // Giu lai ban goc truoc khi ghi de. Cac ham nay duoc lop cha gan trong ham
  // dung, con dong nay chay sau `super()` nen van bat duoc ban goc.
  _themGoc = this.addNewAnnotation;
  _keoGoc = this._dragCallback;
  _ketGoc = this._endCallback;

  addNewAnnotation = evt => {
    if (!this._doiSangDiemTrenBeMat(evt, true)) {
      // Bam trung nen den: khong bat dau ve.
      return;
    }
    return this._themGoc(evt);
  };

  _dragCallback = evt => {
    if (!this._doiSangDiemTrenBeMat(evt)) {
      // Keo ra ngoai khoi: giu nguyen diem cuoi cung con hop le.
      return;
    }
    return this._keoGoc(evt);
  };

  _endCallback = evt => {
    // Tha chuot sau khi da keo that thi ban lai lan cuoi cho dung diem, bu cho
    // nhung lan bi bo qua o tren. Bam mot phat roi tha (chua keo) thi de yen,
    // vi luc do cong cu dang cho bam diem thu hai.
    if (this.editData?.hasMoved && this._doiSangDiemTrenBeMat(evt, true)) {
      this._keoGoc(evt);
    }
    return this._ketGoc(evt);
  };

  /**
   * Thay toa do khong gian cua su kien chuot bang diem nam tren be mat khoi.
   * Tra ve false neu tia khong cham vao gi.
   *
   * `batBuoc` = ban lai bang duoc, khong ne khoang cach thoi gian. Dung cho luc
   * dat diem dau va luc tha chuot, la hai luc phai chinh xac.
   */
  _doiSangDiemTrenBeMat(evt, batBuoc = false) {
    const { element, currentPoints } = evt.detail;
    const enabledElement = getEnabledElement(element);
    const viewport = enabledElement?.viewport;

    if (!viewport || viewport.type !== csEnums.ViewportType.VOLUME_3D) {
      // Khung cat lat thi cach tinh san co da dung roi.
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
      // Nguong do duc thap: mat khoi u dung tu mask gan nhu dac, con khoi nao
      // dung dam may thi lay lop vo dau tien nhin thay duoc.
      this._boChon = vtkCellPicker.newInstance({ opacityThreshold: 0.0001 });
      this._boChon.setTolerance(0);
    }

    // Mac dinh vtkPicker chi duyet cac vtkActor, bo qua vtkVolume. Tu liet ke
    // ra thi ban duoc ca hai: mat khoi u (vtkActor) lan khoi nao (vtkVolume).
    const dangHien = (viewport.getActors?.() || [])
      .map(muc => muc.actor)
      .filter(actor => actor?.getVisibility?.());

    if (!dangHien.length) {
      return null;
    }

    // Chi dung lai danh sach khi tap actor thay doi (bam "Tach khoi u" chang
    // han), khong dung lai theo tung su kien chuot.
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
   * Doi toa do tren the canvas sang toa do man hinh cua vtk (goc o goc duoi
   * trai, tinh bang diem anh that cua thiet bi). Cornerstone da co san ham nay
   * cho tung kieu ve; neu ban dang chay khong co thi tu tinh lai y het cach
   * `getVtkDisplayCoordsContextPool` cua Cornerstone lam.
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
   * Khung 3D khong gan voi mot lat anh nao nen khong co `targetId` theo lat.
   * Dung mot khoa co dinh de cho so lieu vao dung mot cho.
   */
  getTargetId(viewport?, data?) {
    if (viewport?.type === csEnums.ViewportType.VOLUME_3D) {
      return 'neuroview3d';
    }
    return super.getTargetId(viewport, data);
  }

  /**
   * Khong dung `referencedImageId`: so do nay khong thuoc ve lat anh nao.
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
   * Loc theo he toa do benh nhan thoi. Ban goc con loc theo lat anh dang xem,
   * ma khung 3D thi khong co lat nao nen so do se bi giau mat.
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
   * Khoang cach thang trong khong gian benh nhan. Toa do the gioi cua
   * Cornerstone tinh bang mi-li-met nen tru truc tiep la ra so do that.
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
