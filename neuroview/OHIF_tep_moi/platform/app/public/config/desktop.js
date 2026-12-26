/** @type {AppTypes.Config} */

// Cấu hình cho bản đóng gói thành phần mềm cài đặt trên máy (Electron).
//
// Khác bản dev ở ba điểm:
//   1. Bỏ hết các nguồn ảnh trên Internet của OHIF (AWS CloudFront). Phần mềm
//      chạy trong bệnh viện thì không được phép tự gọi ra ngoài.
//   2. Địa chỉ máy chủ nội bộ do tiến trình Electron cấp lúc chạy, nên ở đây để
//      dấu hiệu __ORIGIN__; máy chủ nội bộ thay bằng địa chỉ thật khi trả file
//      này về. Ghi cứng một số cổng vào đây là sai: cổng đó có thể đang bận.
//   3. Có homeRedirect — mở phần mềm lên là vào thẳng ca mẫu kèm theo, vì máy ở
//      bệnh viện không có sẵn ca nào.
window.config = {
  name: 'config/desktop.js',
  routerBasename: null,

  // Tên đơn vị hiện ở góc trái trên cùng, thay cho logo OHIF. Đặt bằng chữ chứ
  // không dùng ảnh logo thật: mình không có file logo gốc do bệnh viện cấp.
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

  // Tắt dải băng "chỉ dùng cho mục đích nghiên cứu" ở đáy màn hình cho gọn khi
  // demo. Khi nào bàn giao cho bệnh viện dùng thật thì đổi lại thành 'always':
  // phần mềm chưa được cấp phép làm công cụ chẩn đoán.
  investigationalUseDialog: { option: 'never' },

  // Bỏ hộp thoại "Mở kết quả phân đoạn này?" trước khi đặt mask lên ảnh.
  //
  // Hai lý do. Một: người dùng bấm NẠP trên chuỗi phân đoạn rồi thì họ đã nói
  // rõ ý muốn, hỏi lại một lần nữa chỉ tốn một cú bấm. Hai: sau khi bấm nút
  // Chạy AI, phần mềm tự đặt kết quả lên ảnh — còn hỏi thì bác sĩ chờ xong hai
  // phút lại phải bấm thêm một nút nữa mới thấy gì.
  disableConfirmationPrompts: true,

  // Bỏ nút bánh răng ở góc phải trên cùng. Thầy Tinh yêu cầu 04/09/2026: hộp
  // "Giới thiệu" trong đó là của OHIF, hiện tên OHIF Viewer và số phiên bản
  // 3.13.0 beta.89 — lệch hẳn với số phiên bản của phần mềm mình, bệnh
  // viện nhìn vào không hiểu là phần mềm nào. Hai mục còn lại (Giao diện, Thiết
  // lập phím tắt) cũng không dùng đến.
  showHeaderSettingsMenu: false,

  // Chế độ xem dùng khi người dùng nạp ảnh từ máy. Bản này chỉ bật chế độ
  // 'segmentation', không có 'viewer', nên phải ghi rõ — để mặc định thì nạp
  // ảnh xong ra trang trắng.
  localModePath: 'segmentation',

  defaultDataSourceName: 'dicomjson',

  // Mở phần mềm lên là vào thẳng ca mẫu. Không để nó dừng ở bảng danh sách ca:
  // nguồn 'dicomjson' không liệt kê được, bảng sẽ trống trơn và người dùng
  // tưởng phần mềm hỏng. Muốn mở ảnh khác thì vào menu Tệp > Mở ảnh trên máy.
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
        // Chỉ cho phép đọc từ chính máy này, không mở rộng ra địa chỉ Internet.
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
