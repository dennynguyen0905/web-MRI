import { describe, it, expect, vi } from 'vitest';
import { analysisToState, HttpAiPanelDataSource, MaskError, levelOf, resolveAiApiBase, measurementRows } from './aiApi';
import { renderAiPanel, bindAiPanel } from './aiPanelCore';

const UID = '1.2.3';
const res = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body });
const ready = {
  study_instance_uid: UID, model_name: 'NeuroView SegResNetDS (BraTS 2023)', model_version: '1.2.1', status: 'READY',
  completed_at: '2026-11-30T10:00:09+00:00', findings: [
    { label: 'Lõi u (TC), ~9,9 mL', confidence: 0.6, draft_technique: 'T', draft_findings: 'F', draft_diagnosis: 'D', draft_conclusion: 'C', draft_recommendation: 'R' },
    { label: 'Toàn bộ (WT), ~10,7 mL', confidence: 0.97, draft_technique: 'T2', draft_findings: 'F2', draft_diagnosis: 'D2', draft_conclusion: 'C2', draft_recommendation: 'R2' },
  ],
  measurements: { wt_ml: 10.73, tc_ml: 9.86, et_ml: 9.09, ncr_ml: 0.77, ed_ml: 0.86, device: 'cuda', gpu: 'RTX', seconds: 5.3 },
};

describe('analysisToState', () => {
  it('READY: muc tin cay theo nguong, nhap lay tu finding co confidence cao nhat, overlay mac dinh TAT va la overlay THAT', () => {
    const s = analysisToState(ready);
    expect(s.status).toBe('READY');
    expect(s.findings.map((f) => f.level)).toEqual(['medium', 'high']);
    expect(s.draft.map((d) => d.key)).toEqual(['technique', 'findings', 'diagnosis', 'conclusion', 'recommendation']);
    expect(s.draft[0].text).toBe('T2');
    expect(s.overlay).toMatchObject({ on: false, real: true });
    expect(s.metaText).toContain('GPU RTX');
    expect(s.warning).toContain('không phải chẩn đoán chính thức');
  });

  it('READY khong co finding: noFinding, khong co nhap, van co canh bao', () => {
    const s = analysisToState({ ...ready, findings: [] });
    expect(s.noFinding).toBe(true);
    const root = document.createElement('div');
    renderAiPanel(root, s);
    expect(root.textContent).toContain('AI không đánh dấu vùng nghi ngờ nào');
    expect(root.querySelector('[data-act="accept"]')).toBeNull();
    expect(root.querySelector('.ai-warning')).not.toBeNull();
  });

  it('PENDING co tien do; FAILED/TIMEOUT cho phep thu lai THAT, khong lo ma loi ky thuat', () => {
    const p = analysisToState({ status: 'PENDING', progress: { step: 'x', ratio: 0.5, message: 'Đang đọc ảnh DICOM…' } }, { live: true });
    expect(p).toMatchObject({ status: 'PENDING', progress: 0.5, live: true });
    const f = analysisToState({ ...ready, status: 'FAILED', error_reason: 'SUY_LUAN_LOI' });
    expect(f.canRetry).toBe(true);
    const root = document.createElement('div');
    renderAiPanel(root, f);
    expect(root.querySelector('[data-act="run"]')).not.toBeNull();
    expect(root.textContent).not.toMatch(/SUY_LUAN_LOI/);
  });

  it('bang so do: 5 dong, mau trung chu giai', () => {
    const rows = measurementRows(ready.measurements);
    expect(rows).toHaveLength(5);
    expect(rows[2]).toMatchObject({ label: 'Bắt thuốc (ET)', value: '9,1 mL', color: '#ff463c' });
  });

  it('levelOf: <0,5 thap, 0,5-0,8 trung binh, >0,8 cao', () => {
    expect([0.49, 0.5, 0.8, 0.81].map(levelOf)).toEqual(['low', 'medium', 'medium', 'high']);
  });
});

describe('HttpAiPanelDataSource', () => {
  const ds = (f) => new HttpAiPanelDataSource('http://x/', f);

  it('404 + ca du chuoi -> NOT_TRIGGERED co nut chay', async () => {
    const f = vi.fn().mockResolvedValueOnce(res(404, {})).mockResolvedValueOnce(res(200, { eligible: true, reason: null }));
    const s = await ds(f).getState(UID);
    expect(s).toMatchObject({ status: 'NOT_TRIGGERED', canRun: true });
    expect(f.mock.calls[0][0]).toBe('http://x/api/ai/studies/1.2.3/analysis');
  });

  it('404 + ca thieu chuoi -> NOT_TRIGGERED, hien ly do, KHONG co nut chay', async () => {
    const f = vi.fn().mockResolvedValueOnce(res(404, {})).mockResolvedValueOnce(res(200, { eligible: false, reason: 'Ca này thiếu chuỗi T2.' }));
    const s = await ds(f).getState(UID);
    expect(s.canRun).toBeUndefined();
    expect(s.hint).toBe('Ca này thiếu chuỗi T2.');
  });

  it('khong ket noi duoc -> OFFLINE (khac NOT_TRIGGERED)', async () => {
    const s = await ds(vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))).getState(UID);
    expect(s.status).toBe('OFFLINE');
    const root = document.createElement('div');
    renderAiPanel(root, s);
    expect(root.querySelector('.ai-badge').textContent).toContain('Không nối được AI');
    expect(root.querySelector('[data-act="refresh"]')).not.toBeNull();
  });

  it('run: POST, ?force=true khi thu lai; 422 -> giu nguyen NOT_TRIGGERED kem ly do; 409 -> doc trang thai dang chay', async () => {
    const f = vi.fn().mockResolvedValue(res(202, { status: 'PENDING', progress: { ratio: 0, message: 'Đang xếp hàng…' } }));
    const s = await ds(f).run(UID, { force: true });
    expect(s).toMatchObject({ status: 'PENDING', live: true });
    expect(f.mock.calls[0]).toEqual(['http://x/api/ai/studies/1.2.3/analysis?force=true', { method: 'POST' }]);

    const r422 = await ds(vi.fn().mockResolvedValue(res(422, { detail: 'thiếu chuỗi' }))).run(UID);
    expect(r422).toMatchObject({ status: 'NOT_TRIGGERED', hint: 'thiếu chuỗi' });

    const f409 = vi.fn().mockResolvedValueOnce(res(409, {})).mockResolvedValueOnce(res(200, { status: 'PENDING', progress: null }));
    expect((await ds(f409).run(UID)).status).toBe('PENDING');
  });
});

describe('resolveAiApiBase', () => {
  it('uu tien localStorage (chi http/https) > VR_RIS_CONFIG > mac dinh; bo dau / cuoi', () => {
    const mk = (ls, cfg) => ({ localStorage: { getItem: () => ls }, VR_RIS_CONFIG: cfg });
    expect(resolveAiApiBase(mk('http://127.0.0.1:8051/', { aiApiUrl: 'http://a' }))).toBe('http://127.0.0.1:8051');
    expect(resolveAiApiBase(mk('javascript:alert(1)', { aiApiUrl: 'http://a/' }))).toBe('http://a');
    expect(resolveAiApiBase(mk(null, undefined))).toBe('http://127.0.0.1:8050');
  });
});

describe('nut chay trong panel', () => {
  it('NOT_TRIGGERED co canRun -> bam nut phat su kien run; canRetry -> run kem force', () => {
    const root = document.createElement('div');
    const got = [];
    renderAiPanel(root, { status: 'NOT_TRIGGERED', collapsed: false, message: 'm', hint: 'h', canRun: true });
    bindAiPanel(root, (n, d) => got.push([n, d]));
    root.querySelector('[data-act="run"]').click();
    renderAiPanel(root, analysisToState({ ...ready, status: 'TIMEOUT' }));
    root.querySelector('[data-act="run"]').click();
    expect(got).toEqual([['run', { force: false }], ['run', { force: true }]]);
  });
});

describe('fetchMask: loi co nguyen nhan ro rang', () => {
  const ds = (f) => new HttpAiPanelDataSource('http://x', f);
  const reasonOf = async (f) => ds(f).fetchMask(UID).then(() => null, (e) => e);

  it('404 -> missing (goi y chay lai / khoi dong lai dich vu), khong phai thong bao chung chung', async () => {
    const e = await reasonOf(vi.fn().mockResolvedValue(res(404, {})));
    expect(e).toBeInstanceOf(MaskError);
    expect(e.reason).toBe('missing');
    expect(e.userMessage).toContain('Chạy lại phân tích AI');
    expect(e.userMessage).toContain('khởi động lại');
  });

  it('khong co phan hoi -> offline; 500 -> server; JSON hong -> decode', async () => {
    expect((await reasonOf(vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))).reason).toBe('offline');
    expect((await reasonOf(vi.fn().mockResolvedValue(res(500, {})))).reason).toBe('server');
    const bad = { status: 200, ok: true, json: async () => ({ data_gzip_b64: '!!!', frames: 1, rows: 1, cols: 1 }) };
    expect((await reasonOf(vi.fn().mockResolvedValue(bad))).reason).toBe('decode');
  });

  it('moi nguyen nhan co cau tieng Viet rieng', async () => {
    const msgs = new Set(['missing', 'offline', 'server', 'decode'].map((r) => new MaskError(r).userMessage));
    expect(msgs.size).toBe(4);
  });
});

describe('panel khi thieu mask', () => {
  it('overlay.canRerun -> hien nut "Chay lai phan tich AI" phat su kien run kem force', () => {
    const root = document.createElement('div');
    const got = [];
    const s = analysisToState(ready);
    renderAiPanel(root, s);
    bindAiPanel(root, (n, d) => got.push([n, d]));
    expect(root.textContent).not.toContain('Chạy lại phân tích AI');
    s.overlay.canRerun = true;
    renderAiPanel(root, s);
    const btn = root.querySelector('[data-act="run"][data-force="1"]');
    expect(btn.textContent).toContain('Chạy lại phân tích AI');
    btn.click();
    expect(got).toEqual([['run', { force: true }]]);
  });
});
