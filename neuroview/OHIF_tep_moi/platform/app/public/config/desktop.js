/** @type {AppTypes.Config} */

// Cau hinh cho ban dong goi thanh phan mem cai dat tren may (Electron).
//
// Khac ban dev o ba diem:
//   1. Bo het cac nguon anh tren Internet cua OHIF (AWS CloudFront). Phan mem
//      chay trong benh vien thi khong duoc phep tu goi ra ngoai.
//   2. Dia chi may chu noi bo do tien trinh Electron cap luc chay, nen o day de
//      dau hieu __ORIGIN__; may chu noi bo thay bang dia chi that khi tra file
//      nay ve. Ghi cung mot so cong vao day la sai: cong do co the dang ban.
//   3. Khong co homeRedirect — mo phan mem len la vao trang nhap anh, vi may o
//      benh vien khong co san ca nao.
window.config = {
  name: 'config/desktop.js',
  routerBasename: null,

  // Ten don vi hien o goc trai tren cung, thay cho logo OHIF. Dat bang chu chu
  // khong dung anh logo that: minh khong co file logo goc do benh vien cap.
  whiteLabeling: {
    createLogoComponentFn: React =>
      React.createElement(
        'div',
        { className: 'flex flex-col justify-center leading-tight' },
        React.createElement(
          'span',
          { className: 'text-primary text-[17px] font-bold tracking-wide' },
          'BV TƯQĐ 108'
        ),
        React.createElement(
          'span',
          { className: 'text-muted-foreground text-[11px]' },
          'Phân tích ảnh MRI u não'
        )
      ),
  },
  extensions: [],
  modes: [],
  customizationService: ['@ohif/extension-default.customizationModule.theme'],

  showStudyList: true,
  maxNumberOfWebWorkers: 3,
  showWarningMessageForCrossOrigin: false,
  showCPUFallbackMessage: true,
  showLoadingIndicator: true,
  experimentalStudyBrowserSort: false,
  strictZSpacingForVolumeViewport: true,
  groupEnabledModesFirst: true,
  allowMultiSelectExport: false,
  maxNumRequests: {
    interaction: 100,
    thumbnail: 5,
    prefetch: 25,
  },
  showErrorDetails: 'always',

  // Tat dai bang "chi dung cho muc dich nghien cuu" o day man hinh cho gon khi
  // demo. Khi nao ban giao cho benh vien dung that thi doi lai thanh 'always':
  // phan mem chua duoc cap phep lam cong cu chan doan.
  investigationalUseDialog: { option: 'never' },

  // Bo hop thoai "Mo ket qua phan doan nay?" truoc khi dat mask len anh.
  //
  // Hai ly do. Mot: nguoi dung bam NAP tren chuoi phan doan roi thi ho da noi
  // ro y muon, hoi lai mot lan nua chi ton mot cu bam. Hai: sau khi bam nut
  // Chay AI, phan mem tu dat ket qua len anh — con hoi thi bac si cho xong hai
  // phut lai phai bam them mot nut nua moi thay gi.
  disableConfirmationPrompts: true,

  // Bo nut banh rang o goc phai tren cung. Thay Tinh yeu cau 04/09/2026: hop
  // "Gioi thieu" trong do la cua OHIF, hien ten OHIF Viewer va so phien ban
  // 3.13.0 beta.89 — lech han voi so phien ban 1.0.0 cua phan mem minh, benh
  // vien nhin vao khong hieu la phan mem nao. Hai muc con lai (Giao dien, Thiet
  // lap phim tat) cung khong dung den.
  showHeaderSettingsMenu: false,

  // Che do xem dung khi nguoi dung nap anh tu may. Ban nay chi bat che do
  // 'segmentation', khong co 'viewer', nen phai ghi ro — de mac dinh thi nap
  // anh xong ra trang trang.
  localModePath: 'segmentation',

  defaultDataSourceName: 'dicomjson',

  // Mo phan mem len la vao thang ca mau. Khong de no dung o bang danh sach ca:
  // nguon 'dicomjson' khong liet ke duoc, bang se trong tron va nguoi dung
  // tuong phan mem hong. Muon mo anh khac thi vao menu Tep > Mo anh tren may.
  homeRedirect:
    '/segmentation/dicomjson' +
    '?url=__ORIGIN__/du_lieu/BraTS-GLI-01748-000.json' +
    '&StudyInstanceUIDs=1.2.826.0.1.3680043.8.498.83019335643386594543874784204881962649',

  dataSources: [
    {
      namespace: '@ohif/extension-default.dataSourcesModule.dicomjson',
      sourceName: 'dicomjson',
      configuration: {
        friendlyName: 'Ca mẫu kèm theo phần mềm',
        name: 'json',
        url: '__ORIGIN__/du_lieu/BraTS-GLI-01748-000.json',
        // Chi cho phep doc tu chinh may nay, khong mo rong ra dia chi Internet.
        dangerouslyAllowedOriginsForAuthenticatedEnvironments: ['__ORIGIN__'],
      },
    },
    {
      namespace: '@ohif/extension-default.dataSourcesModule.dicomlocal',
      sourceName: 'dicomlocal',
      configuration: {
        friendlyName: 'Ảnh trên máy này',
      },
    },
  ],
  httpErrorHandler: error => {
    console.warn(error.status);
  },
};
