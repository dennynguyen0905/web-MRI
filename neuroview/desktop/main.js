// Vo Electron cho phan mem xem anh MRI — BV TUQD 108.
//
// Vi sao phai co mot may chu nho o day, khong mo thang file HTML:
// giao dien dung web worker, WebAssembly va fetch. Mo bang duong dan tep
// (file://) thi trinh duyet coi moi tep la mot nguon khac nhau, worker khong
// nap duoc, anh khong hien ma cung khong bao loi gi ro rang. Bat mot may chu
// tren chinh may nay la cach don gian nhat de moi thu cung mot nguon.

const { app, BrowserWindow, Menu, dialog, shell } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const LA_BAN_DONG_GOI = app.isPackaged;

// Khi da dong goi, hai thu muc nay nam trong resources/ chu khong nam canh
// main.js nua.
const GOC = LA_BAN_DONG_GOI ? process.resourcesPath : path.join(__dirname);
const THU_MUC_GIAO_DIEN = path.join(GOC, 'giao_dien');
const THU_MUC_DU_LIEU = path.join(GOC, 'du_lieu');
const THU_MUC_AI = path.join(GOC, 'ai');
const AI_EXE = path.join(THU_MUC_AI, 'chay_ai', 'chay_ai.exe');
const AI_MODEL = fs.existsSync(path.join(THU_MUC_AI, 'model.pt')) ? path.join(THU_MUC_AI, 'model.pt') : path.join(__dirname, '..', 'model_brats_gli_dice0.9017.pt');
const AI_PY = path.join(__dirname, 'ai_build', 'chay_ai.py');
function coAI() { return (fs.existsSync(AI_EXE) || fs.existsSync(AI_PY)) && fs.existsSync(AI_MODEL); }
function goiAI(thamSo) { return fs.existsSync(AI_EXE) ? spawn(AI_EXE, thamSo, { windowsHide: true }) : spawn('python', [AI_PY, ...thamSo], { windowsHide: true, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } }); }

// Moi luot chay AI mot ban ghi, de giao dien hoi tien do. Khong chay hai luot
// cung luc: may chi co ngan ay nhan, chay chong nhau thi ca hai cung cham.
const luotAI = new Map();
let dangChayAI = null;

// Cua so chinh — can de mo hop thoai chon thu muc gan dung vao no.
let cuaSoChinh = null;

// Thu muc anh tho ma nguoi dung DA chon qua hop thoai cua Windows. Trang web
// khong duoc tu goi mot duong dan bat ky: no chi gui lai duong dan da nam trong
// danh sach nay. Khong co hang rao nay thi mot trang bat ky co the bao phan mem
// doc thu muc nao cung duoc.
const thuMucThoDaChon = new Set();

const MODULE_HOP_LE = new Set(['t1n', 't1c', 't2w', 't2f']);

// Bac si co the doi chuoi may chon san. Chi nhan dung bon khoa, va duong dan
// phai nam trong thu muc da chon.
function locChon(chon) {
  const ra = {};
  for (const [mod, duongDan] of Object.entries(chon || {})) {
    if (!MODULE_HOP_LE.has(mod) || typeof duongDan !== 'string') {
      continue;
    }
    const goc = [...thuMucThoDaChon].find(t => trongThuMuc(t, duongDan));
    if (goc) {
      ra[mod] = duongDan;
    }
  }
  return ra;
}

const KIEU_TEP = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.map': 'application/json; charset=utf-8',
  '.dcm': 'application/dicom',
};

function kieuTep(p) {
  // File DICOM do minh sinh ra khong co duoi .dcm o mot so ca — mac dinh cho no
  // la application/dicom con hon tra ve octet-stream roi trinh duyet doan sai.
  return KIEU_TEP[path.extname(p).toLowerCase()] || 'application/octet-stream';
}

// Chan duong dan kieu ../../ tro nguoc ra ngoai thu muc duoc phep.
function trongThuMuc(goc, dich) {
  const r = path.relative(goc, dich);
  return r === '' || (!r.startsWith('..') && !path.isAbsolute(r));
}

function traTep(res, tep, req) {
  let st;
  try {
    st = fs.statSync(tep);
  } catch {
    return false;
  }
  if (!st.isFile()) {
    return false;
  }

  const kieu = kieuTep(tep);
  // Anh DICOM cua mot ca nang toi 70 MB va giao dien doi tung doan mot, nen
  // phai tra loi duoc yeu cau dang "cho toi doan tu byte X den byte Y".
  const range = req.headers.range;
  if (range) {
    const m = /bytes=(\d*)-(\d*)/.exec(range);
    if (m) {
      const dau = m[1] ? parseInt(m[1], 10) : 0;
      const cuoi = m[2] ? parseInt(m[2], 10) : st.size - 1;
      res.writeHead(206, {
        'Content-Type': kieu,
        'Content-Length': cuoi - dau + 1,
        'Content-Range': `bytes ${dau}-${cuoi}/${st.size}`,
        'Accept-Ranges': 'bytes',
      });
      fs.createReadStream(tep, { start: dau, end: cuoi }).pipe(res);
      return true;
    }
  }

  res.writeHead(200, {
    'Content-Type': kieu,
    'Content-Length': st.size,
    'Accept-Ranges': 'bytes',
  });
  fs.createReadStream(tep).pipe(res);
  return true;
}

function traJson(res, ma, noiDung) {
  const buf = Buffer.from(JSON.stringify(noiDung), 'utf8');
  res.writeHead(ma, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': buf.length,
    // Tien do phai la so that o thoi diem hoi, khong duoc lay tu bo nho dem.
    'Cache-Control': 'no-store',
  });
  res.end(buf);
}

// Ten ca do giao dien gui len. Chi cho chu, so, gach ngang va gach duoi —
// khong co dau cham nen khong the viet '..' de tro nguoc ra ngoai du_lieu.
const TEN_CA_HOP_LE = /^[A-Za-z0-9_-]+$/;

// Hoi chuong trinh AI xem mot thu muc anh THO co nhung chuoi nao. Chay vai giay
// nen cho doi thang, khong can ban ghi tien do.
function khaoSatThuMucTho(duongDan) {
  return new Promise(resolve => {
    const tien = goiAI(['--khao-sat', '--tho', duongDan]);
    let ra = '';
    let loi = '';
    tien.stdout.setEncoding('utf8');
    tien.stdout.on('data', m => (ra += m));
    tien.stderr.setEncoding('utf8');
    tien.stderr.on('data', m => (loi = (loi + m).slice(-2000)));
    tien.on('error', e => resolve({ loi: `Không chạy được chương trình AI: ${e.message}` }));
    tien.on('close', () => {
      // Thu vien in lan ca dong khong phai JSON, nen lay dong JSON cuoi cung.
      const dong = ra.split(/\r?\n/).filter(d => d.trim().startsWith('{'));
      if (!dong.length) {
        resolve({ loi: `Không đọc được danh sách chuỗi. ${loi.slice(-300)}` });
        return;
      }
      try {
        resolve(JSON.parse(dong[dong.length - 1]));
      } catch (e) {
        resolve({ loi: `Không đọc được danh sách chuỗi: ${e.message}` });
      }
    });
  });
}

// yeuCau: { ca } cho ca da co trong du_lieu, hoac { tho, tenCa, chon } cho thu
// muc anh tho lay thang tu may chup.
function batDauChayAI(yeuCau) {
  const laTho = Boolean(yeuCau.tho);
  const ban = {
    ca: laTho ? yeuCau.tenCa : yeuCau.ca,
    tho: laTho,
    buoc: 'bat_dau',
    tyLe: 0,
    loiNhan: 'Đang khởi động…',
    xong: false,
    loi: null,
    ketQua: null,
    batDau: Date.now(),
  };

  const thamSo = laTho
    ? ['--tho', yeuCau.tho,
       '--du-lieu', THU_MUC_DU_LIEU,
       '--ten-ca', yeuCau.tenCa,
       '--ckpt', AI_MODEL]
    : ['--ca', path.join(THU_MUC_DU_LIEU, yeuCau.ca),
       '--ckpt', AI_MODEL];
  // Bac si chon de chuoi khac voi chuoi may doan: moi lua chon mot tham so
  // rieng, khong ghep chuoi nen khong co chuyen chen lenh.
  for (const [mod, duongDan] of Object.entries(yeuCau.chon || {})) {
    thamSo.push('--chon', `${mod}=${duongDan}`);
  }

  const tien = goiAI(thamSo);

  let du = '';
  tien.stdout.setEncoding('utf8');
  tien.stdout.on('data', manh => {
    du += manh;
    const dong = du.split(/\r?\n/);
    du = dong.pop();                      // doan cuoi co the chua tron dong
    for (const d of dong) {
      const s = d.trim();
      // Chuong trinh AI con in ca dong khong phai JSON (log cua thu vien).
      // Bo qua chung thay vi coi la loi.
      if (!s.startsWith('{')) {
        continue;
      }
      let tin;
      try {
        tin = JSON.parse(s);
      } catch {
        continue;
      }
      if (tin.xong) {
        ban.xong = true;
        ban.tyLe = 1;
        ban.loiNhan = 'Xong';
        ban.ketQua = tin;
      } else if (tin.loi) {
        ban.xong = true;
        ban.loi = tin.loi;
      } else {
        ban.buoc = tin.buoc ?? ban.buoc;
        ban.tyLe = tin.ty_le ?? ban.tyLe;
        ban.loiNhan = tin.loi_nhan ?? ban.loiNhan;
      }
    }
  });

  let loiChuan = '';
  tien.stderr.setEncoding('utf8');
  tien.stderr.on('data', m => {
    loiChuan = (loiChuan + m).slice(-4000);
  });

  tien.on('error', e => {
    ban.xong = true;
    ban.loi = `Không chạy được chương trình AI: ${e.message}`;
    dangChayAI = null;
  });

  tien.on('close', ma => {
    // Tien trinh chet giua chung ma chua kip bao loi qua stdout: van phai
    // ket thuc ban ghi, neu khong giao dien quay vong mai.
    if (!ban.xong) {
      ban.xong = true;
      ban.loi = `Chương trình AI dừng bất thường (mã ${ma}). ${loiChuan.slice(-300)}`;
    }
    ban.giay = Math.round((Date.now() - ban.batDau) / 1000);
    dangChayAI = null;
  });

  return ban;
}

function xuLyAI(req, res, duongDan) {
  if (duongDan === '/api/ai-san-sang') {
    traJson(res, 200, {
      sanSang: coAI(),
      dangChay: dangChayAI,
    });
    return;
  }

  // Mo hop thoai chon thu muc cua Windows roi khao sat luon xem trong do co
  // nhung chuoi nao. Gop hai viec vao mot de bac si chi cho mot lan.
  if (duongDan === '/api/ai/chon-thu-muc' && req.method === 'POST') {
    if (!coAI()) {
      traJson(res, 503, { loi: 'Bản cài này không kèm AI.' });
      return;
    }
    dialog
      .showOpenDialog(cuaSoChinh, {
        title: 'Chọn thư mục ca chụp lấy từ máy chụp',
        properties: ['openDirectory'],
      })
      .then(async ket => {
        if (ket.canceled || !ket.filePaths.length) {
          traJson(res, 200, { huy: true });
          return;
        }
        const tho = ket.filePaths[0];
        thuMucThoDaChon.add(tho);
        const khao = await khaoSatThuMucTho(tho);
        traJson(res, khao.loi ? 500 : 200, { tho, ...khao });
      })
      .catch(e => traJson(res, 500, { loi: String(e?.message ?? e) }));
    return;
  }

  // /api/ai/<ma> — hoi tien do cua mot luot dang chay
  const khop = /^\/api\/ai\/([A-Za-z0-9_-]+)$/.exec(duongDan);
  if (khop) {
    const ban = luotAI.get(khop[1]);
    if (!ban) {
      traJson(res, 404, { loi: 'Không có lượt chạy này' });
      return;
    }
    traJson(res, 200, ban);
    return;
  }

  if (duongDan !== '/api/ai' || req.method !== 'POST') {
    traJson(res, 404, { loi: 'Không có đường dẫn này' });
    return;
  }

  let than = '';
  req.on('data', m => {
    than += m;
    if (than.length > 4096) {
      req.destroy();
    }
  });
  req.on('end', () => {
    let yeuCau;
    try {
      yeuCau = JSON.parse(than || '{}');
    } catch {
      traJson(res, 400, { loi: 'Nội dung gửi lên không đọc được' });
      return;
    }

    if (!coAI()) {
      traJson(res, 503, {
        loi: 'Bản cài này không kèm AI. Cần bản cài đầy đủ có thư mục ai/.',
      });
      return;
    }
    if (dangChayAI) {
      traJson(res, 409, { loi: 'Đang có một lượt chạy khác, xin chờ.' });
      return;
    }

    let chay;
    if (yeuCau.tho) {
      // Thu muc tho do nguoi dung tu chon qua hop thoai cua Windows, khong phai
      // do trang web gui len, nen chi can chac chan la no co that.
      const tho = String(yeuCau.tho);
      if (!thuMucThoDaChon.has(tho)) {
        traJson(res, 400, { loi: 'Thư mục này chưa được chọn trong phần mềm' });
        return;
      }
      const tenCa = String(yeuCau.tenCa || `Ca_${Date.now()}`);
      if (!TEN_CA_HOP_LE.test(tenCa)) {
        traJson(res, 400, { loi: 'Tên ca không hợp lệ' });
        return;
      }
      if (fs.existsSync(path.join(THU_MUC_DU_LIEU, tenCa))) {
        traJson(res, 409, { loi: `Đã có ca tên ${tenCa}` });
        return;
      }
      chay = { tho, tenCa, chon: locChon(yeuCau.chon) };
    } else {
      const tenCa = String(yeuCau.ca ?? '');
      if (!TEN_CA_HOP_LE.test(tenCa)) {
        traJson(res, 400, { loi: 'Tên ca không hợp lệ' });
        return;
      }
      if (!fs.existsSync(path.join(THU_MUC_DU_LIEU, tenCa))) {
        traJson(res, 404, { loi: `Không tìm thấy ca ${tenCa}` });
        return;
      }
      chay = { ca: tenCa };
    }

    const ma = `ai_${Date.now()}`;
    dangChayAI = ma;
    luotAI.set(ma, batDauChayAI(chay));
    traJson(res, 202, { ma });
  });
}

function batMayChu() {
  return new Promise((resolve, reject) => {
    const may = http.createServer((req, res) => {
      let duongDan;
      try {
        duongDan = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
      } catch {
        res.writeHead(400).end();
        return;
      }

      // Cau hinh phai duoc sua luc tra ve: dia chi may chu chi biet sau khi da
      // xin duoc cong, khong ghi cung vao file duoc.
      if (duongDan === '/app-config.js') {
        const goc = `http://127.0.0.1:${may.address().port}`;
        let noiDung = fs.readFileSync(path.join(THU_MUC_GIAO_DIEN, 'app-config.js'), 'utf8');
        noiDung = noiDung.split('__ORIGIN__').join(goc);
        const buf = Buffer.from(noiDung, 'utf8');
        res.writeHead(200, {
          'Content-Type': 'text/javascript; charset=utf-8',
          'Content-Length': buf.length,
        });
        res.end(buf);
        return;
      }

      if (duongDan.startsWith('/api/ai')) {
        xuLyAI(req, res, duongDan);
        return;
      }

      if (duongDan.startsWith('/du_lieu/')) {
        const tep = path.join(THU_MUC_DU_LIEU, duongDan.slice('/du_lieu/'.length));
        if (!trongThuMuc(THU_MUC_DU_LIEU, tep)) {
          res.writeHead(404).end('khong tim thay');
          return;
        }
        // File JSON mo ta ca chup chua dia chi cua tung anh, cung phai thay dau
        // hieu __ORIGIN__ bang dia chi that giong nhu file cau hinh.
        if (tep.toLowerCase().endsWith('.json') && fs.existsSync(tep)) {
          const goc = `http://127.0.0.1:${may.address().port}`;
          const buf = Buffer.from(
            fs.readFileSync(tep, 'utf8').split('__ORIGIN__').join(goc),
            'utf8'
          );
          res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Content-Length': buf.length,
            // Chay AI xong la file nay doi (them chuoi mask moi). De trinh
            // duyet dem lai thi tai lai trang van ra danh sach cu, mask vua
            // sinh khong bao gio hien ra.
            'Cache-Control': 'no-store',
          });
          res.end(buf);
          return;
        }
        if (!traTep(res, tep, req)) {
          res.writeHead(404).end('khong tim thay');
        }
        return;
      }

      const tep = path.join(THU_MUC_GIAO_DIEN, duongDan === '/' ? 'index.html' : duongDan);
      if (trongThuMuc(THU_MUC_GIAO_DIEN, tep) && traTep(res, tep, req)) {
        return;
      }

      // Giao dien tu quan ly duong dan trong trang (/viewer, /local...). Duong
      // dan khong ung voi tep nao thi tra ve trang chinh de no tu xu ly.
      if (!path.extname(duongDan)) {
        traTep(res, path.join(THU_MUC_GIAO_DIEN, 'index.html'), req);
        return;
      }
      res.writeHead(404).end('khong tim thay');
    });

    may.on('error', reject);
    // Cong 0 = xin he dieu hanh mot cong con trong. Ghi cung mot so cong thi gap
    // may dang chay thu khac la hong.
    may.listen(0, '127.0.0.1', () => resolve(may));
  });
}

function menuTiengViet(cuaSo, diaChi) {
  return Menu.buildFromTemplate([
    {
      label: 'Tệp',
      submenu: [
        {
          label: 'Mở ca mẫu kèm theo',
          accelerator: 'CmdOrCtrl+H',
          click: () => cuaSo.loadURL(diaChi),
        },
        {
          label: 'Mở ảnh trên máy…',
          accelerator: 'CmdOrCtrl+O',
          click: () => cuaSo.loadURL(`${diaChi}/local`),
        },
        { type: 'separator' },
        { label: 'Thoát', role: 'quit' },
      ],
    },
    {
      label: 'Xem',
      submenu: [
        { label: 'Tải lại', role: 'reload' },
        { label: 'Phóng to', role: 'zoomIn' },
        { label: 'Thu nhỏ', role: 'zoomOut' },
        { label: 'Cỡ gốc', role: 'resetZoom' },
        { type: 'separator' },
        { label: 'Toàn màn hình', role: 'togglefullscreen' },
      ],
    },
    // Truoc day co menu "Tro giup -> Gioi thieu". Thay Tinh yeu cau bo di
    // 04/09/2026. Cau "phan mem phuc vu nghien cuu, chua duoc cap phep lam cong
    // cu chan doan" van con trong tai lieu huong dan, muc 5.2.
  ]);
}

async function moCuaSo() {
  const may = await batMayChu();
  const diaChi = `http://127.0.0.1:${may.address().port}`;

  const cuaSo = new BrowserWindow({
    width: 1600,
    height: 950,
    show: false,
    backgroundColor: '#000000',
    title: 'Phân tích ảnh MRI u não — BV TƯQĐ 108',
    icon: path.join(GOC, 'bieu_tuong.ico'),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  cuaSoChinh = cuaSo;
  Menu.setApplicationMenu(menuTiengViet(cuaSo, diaChi));

  // Log cua giao dien nam trong cua so trinh duyet, khong ai nhin thay. Day
  // nguoc ra cua so dong lenh de con go loi duoc khi phan mem da dong goi.
  // Chi bat khi dat NEUROVIEW_LOG=1, ban phat cho benh vien khong in gi.
  if (process.env.NEUROVIEW_LOG === '1') {
    cuaSo.webContents.on('console-message', (_e, muc, tin, dong, nguon) => {
      const ten = ['debug', 'log', 'canh bao', 'loi'][muc] ?? String(muc);
      console.log(`[giao dien/${ten}] ${tin}  (${nguon}:${dong})`);
    });
  }

  // Giu ten cua so. Trang web tu dat tieu de cua no ("OHIF Viewer") va Windows
  // lay tieu de do lam ten cua so lan ten tren thanh tac vu.
  cuaSo.on('page-title-updated', e => e.preventDefault());
  cuaSo.once('ready-to-show', () => cuaSo.maximize());
  cuaSo.once('ready-to-show', () => cuaSo.show());

  // Bat cu lien ket ra ngoai nao cung mo bang trinh duyet, khong mo de trong
  // cua so phan mem.
  cuaSo.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  await cuaSo.loadURL(diaChi);
}

app.whenReady().then(moCuaSo);

app.on('window-all-closed', () => app.quit());
app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    moCuaSo();
  }
});
