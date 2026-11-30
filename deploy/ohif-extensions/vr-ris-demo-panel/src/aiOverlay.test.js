import { describe, it, expect, vi } from 'vitest';
import { buildColorLut, buildLabelmap, matchSlices, bestSlice, createOverlay } from './aiOverlay';

// Mask 3 lat 2x2 (hang x cot), lat cach nhau 1 mm theo z.
const mask = () => ({
  meta: { frames: 3, rows: 2, cols: 2, positions: [[0, 0, 0], [0, 0, 1], [0, 0, 2]] },
  data: Uint8Array.from([0, 0, 0, 0, /* lat 1 */ 3, 3, 2, 0, /* lat 2 */ 1, 0, 0, 0]),
});

describe('matchSlices', () => {
  it('khop theo vi tri, khong theo thu tu: chuoi xep nguoc van ra dung lat', () => {
    expect(matchSlices(mask().meta.positions, [[0, 0, 2], [0, 0, 1], [0, 0, 0]])).toEqual([2, 1, 0]);
  });
  it('chap nhan toa do dang {x,y,z} cua cornerstone; lat ngoai dung sai -> -1', () => {
    expect(matchSlices(mask().meta.positions, [{ x: 0, y: 0, z: 1.2 }, { x: 0, y: 0, z: 1.7 }, { x: 0, y: 0, z: 9 }])).toEqual([1, 2, -1]);
  });
  it('vi tri NaN (khong co metadata) -> khong khop', () => {
    expect(matchSlices(mask().meta.positions, [[NaN, NaN, NaN]])).toEqual([-1]);
  });
});

describe('buildLabelmap', () => {
  it('sap theo thu tu CHUOI dang xem, lat khong khop de 0, liet ke doan co mat tung lat', () => {
    const { buffer, perFrame, matched } = buildLabelmap(mask(), [1, -1, 2, 0]);
    expect(Array.from(buffer)).toEqual([3, 3, 2, 0, /* -1 */ 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0]);
    expect(perFrame.map((a) => a.sort())).toEqual([[2, 3], [], [1], []]);
    expect(matched).toBe(3);
  });
  it('bestSlice: lat nhieu voxel nhat', () => {
    expect(bestSlice(mask())).toBe(1);
  });
});

describe('buildColorLut', () => {
  it('cornerstone-tools 4.x: doan i dung LUT[i-1] -> doan 3 (bat thuoc) la MAU DO o vi tri 2', () => {
    const lut = buildColorLut();
    expect(lut).toHaveLength(3);
    expect(lut[2]).toEqual([255, 70, 60, 255]);
    expect(lut[0]).toEqual([60, 130, 255, 255]);
  });
});

describe('createOverlay (cornerstone gia)', () => {
  function fake(stackPositions) {
    const calls = { labelmap: [], colorLUT: [] };
    const cfg = { fillAlpha: 0.2, fillAlphaInactive: 0.1, outlineAlpha: 0.7, outlineAlphaInactive: 0.35, renderFill: true, renderOutline: true };
    const el = document.createElement('div');
    const cornerstone = {
      getEnabledElements: () => [{ element: el }],
      updateImage: vi.fn(),
      events: { addEventListener: vi.fn() },
      metaData: { get: (_t, id) => ({ imagePositionPatient: stackPositions[Number(id.split(':')[1])] }) },
    };
    const cornerstoneTools = {
      getToolState: () => ({ data: [{ imageIds: stackPositions.map((_, i) => `img:${i}`) }] }),
      getToolForElement: () => ({ mode: 'passive' }),
      getModule: () => ({
        configuration: cfg,
        setters: {
          colorLUT: (...a) => calls.colorLUT.push(a),
          labelmap3DByFirstImageId: (...a) => calls.labelmap.push(a),
        },
      }),
      import: () => vi.fn(),
    };
    return { cornerstone, cornerstoneTools, calls, cfg };
  }

  it('bat: ve labelmap + dat do trong suot, KHONG dong vao renderFill toan cuc; tat: xoa labelmap va tra lai do trong suot', async () => {
    const f = fake([[0, 0, 0], [0, 0, 1], [0, 0, 2]]);
    const ov = createOverlay({ ...f, loadMask: async () => mask() });
    const r = await ov.setVisible(true, 'uid');
    expect(r.drawn).toBe(1); // so O XEM da ve (1 element), khong phai so lat
    expect(f.calls.labelmap).toHaveLength(1);
    expect(f.cfg.fillAlpha).toBe(0.65);
    expect(f.cfg.renderFill).toBe(true);

    ov.setOpacity(30);
    expect(f.cfg.fillAlpha).toBe(0.3);

    await ov.setVisible(false, 'uid');
    expect(f.calls.labelmap).toHaveLength(2); // lan 2 = labelmap rong
    expect(Array.from(new Uint16Array(f.calls.labelmap[1][1])).every((v) => v === 0)).toBe(true);
    expect(f.cfg.fillAlpha).toBe(0.2);
    expect(ov.visible).toBe(false);
  });

  it('chuoi khac luoi (khong du lat khop) -> drawn = 0, khong ve gi', async () => {
    const f = fake([[50, 50, 50], [50, 50, 51], [50, 50, 52]]);
    const ov = createOverlay({ ...f, loadMask: async () => mask() });
    expect((await ov.setVisible(true, 'uid')).drawn).toBe(0);
    expect(f.calls.labelmap).toHaveLength(0);
  });

  it('khong tai duoc mask -> throw va giu cong tac TAT', async () => {
    const f = fake([[0, 0, 0]]);
    const ov = createOverlay({ ...f, loadMask: async () => { throw new Error('mask 404'); } });
    await expect(ov.setVisible(true, 'uid')).rejects.toThrow('mask 404');
    expect(ov.visible).toBe(false);
  });
});

