import { describe, expect, it, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import {
  calculateWuGe, compareNames, generateNames, NAME_WEIGHT_PRESETS,
  loadHanziDictV2, loadHanziDictV2FromJson, resetHanziDictV2State,
  getActiveDictVersion, getHanziDictStats, getRadicalIndex, getRadicalElementByIndex,
  getCommonLevel, getPolyphonicReadings, HANZI_DICT_V2_URL,
  STROKE_DICT, PINYIN_DICT, describeChar,
} from '../packages/core-naming/src/index';
import type { HanziDictV2Raw } from '../packages/core-naming/src/dict-v2';

const DICT_PATH = resolve('apps/web/public/data/hanzi-dict-v2.json');
const DICT_TEXT = readFileSync(DICT_PATH, 'utf8');
const DICT = JSON.parse(DICT_TEXT) as HanziDictV2Raw;
const ENTRY = new Map(DICT.entries.map(e => [e[0], e]));
const CODE_TO_ELEMENT: Record<string, string> = { O: 'WOOD', F: 'FIRE', E: 'EARTH', M: 'METAL', W: 'WATER' };

afterEach(() => { resetHanziDictV2State(); });

describe('取名 v2 · 权威字库构建产物与康熙笔画', () => {
  it('收录 ≥ 8105 字、校验和有效、gzip ≤ 500 KB，验收字拼音与康熙笔画全部准确', () => {
    expect(DICT.entries.length).toBeGreaterThanOrEqual(8105);
    expect(DICT.radicalElements.length).toBe(214);
    const { checksumSha256, ...rest } = DICT;
    expect(createHash('sha256').update(JSON.stringify({ ...rest, checksumSha256: '' })).digest('hex')).toBe(checksumSha256);
    expect(gzipSync(Buffer.from(DICT_TEXT, 'utf8')).length).toBeLessThanOrEqual(500 * 1024);

    const expected: Record<string, [number, string]> = {
      海: [11, 'hai3'], 建: [9, 'jian4'], 国: [11, 'guo2'], 湖: [13, 'hu2'],
      波: [9, 'bo1'], 雪: [11, 'xue3'], 云: [4, 'yun2'], 风: [9, 'feng1'],
      松: [8, 'song1'], 柏: [9, 'bai3'], 花: [10, 'hua1'], 乐: [5, 'le4'],
      心: [4, 'xin1'], 爱: [13, 'ai4'], 善: [12, 'shan4'], 美: [9, 'mei3'],
      清: [12, 'qing1'], 拓: [9, 'tuo4'], 王: [4, 'wang2'], 蕴: [22, 'yun4'],
    };
    for (const [ch, [strokes, py]] of Object.entries(expected)) {
      const e = ENTRY.get(ch);
      expect(e, `缺字 ${ch}`).toBeDefined();
      expect(e![1], `${ch} 康熙笔画`).toBe(strokes);
      expect(e![3], `${ch} 拼音`).toBe(py);
    }
  });

  it('Unihan 50 字黄金康熙断言与关键部首、一对多繁体变体通过', () => {
    // 金/水/木/火/土典型部首 + 简繁差异字，合计 50+ 字
    const golden: Array<[string, number]> = [
      ['海', 11], ['清', 12], ['芳', 10], ['瑞', 14], ['扬', 13], ['怡', 9], ['宁', 14],
      ['泽', 17], ['王', 4], ['飞', 9], ['鸿', 17], ['鹏', 19], ['锐', 15], ['锋', 15],
      ['润', 16], ['洁', 16], ['蕴', 22], ['琳', 13], ['琪', 13], ['发', 12], ['里', 7],
      ['建', 9], ['国', 11], ['湖', 13], ['波', 9], ['雪', 11], ['云', 4], ['风', 9],
      ['松', 8], ['柏', 9], ['花', 10], ['乐', 5], ['心', 4], ['爱', 13], ['善', 12],
      ['美', 9], ['明', 8], ['浩', 11], ['涵', 12], ['梓', 11], ['晨', 11], ['思', 9],
      ['嘉', 14], ['安', 6], ['然', 12], ['诗', 13], ['语', 14], ['博', 12], ['文', 4],
      ['天', 4], ['辰', 7], ['星', 9], ['月', 4], ['光', 6], ['凯', 12], ['珍', 10],
    ];
    for (const [ch, strokes] of golden) expect(ENTRY.get(ch)?.[1], `${ch}`).toBe(strokes);
    expect(DICT.tradVariants['发']).toEqual(expect.arrayContaining([['發', 12, expect.any(String)], ['髮', 15, expect.any(String)]]));
    expect(DICT.tradVariants['里']).toEqual(expect.arrayContaining([['里', 7, expect.any(String)], ['裏', 13, expect.any(String)]]));
    expect(DICT.tradVariants['干']).toEqual(expect.arrayContaining([['干', 3, expect.any(String)], ['乾', 11, expect.any(String)], ['幹', 13, expect.any(String)]]));
  });

  it('偏旁五行直接来自 Unihan 真实 radIdx，不依赖整字正则', () => {
    loadHanziDictV2FromJson(DICT_TEXT);
    const check = (ch: string, expectedRad: number, expectedElement: string) => {
      expect(getRadicalIndex(ch)).toBe(expectedRad);
      expect(getRadicalElementByIndex(expectedRad)).toBe(expectedElement);
      expect(describeChar(ch)?.radicalElement).toBe(expectedElement);
    };
    check('海', 85, 'WATER');   // 氵→水部
    check('清', 85, 'WATER');
    check('芳', 140, 'WOOD');   // 艹→艸部
    check('瑞', 96, 'EARTH');   // 玉旁→玉部（独体王仍 4 画）
    check('怡', 61, 'FIRE');    // 忄→心部
    check('铭', 167, 'METAL');  // 钅→金部
    expect(getCommonLevel('海')).toBe('CORE');
    expect(getCommonLevel('妲')).toBe('UNSUITABLE');
    expect(getPolyphonicReadings('行').length).toBeGreaterThan(1);
  });
});

describe('取名 v2 · 单字名 / 双字名、权重预设与评分校准', () => {
  it('nameLength SINGLE/DOUBLE/BOTH 互斥且公平配额；美学音律派单字名可达 85+', () => {
    loadHanziDictV2FromJson(DICT_TEXT);
    const base = { surname: '张', gender: 'FEMALE' as const, usefulElements: ['WATER' as const, 'WOOD' as const], unfavorableElements: ['EARTH' as const], count: 12 };
    const single = generateNames({ ...base, nameLength: 'SINGLE' });
    const double = generateNames({ ...base, nameLength: 'DOUBLE' });
    const both = generateNames({ ...base, nameLength: 'BOTH' });
    expect(single.length).toBeGreaterThan(0);
    expect(single.every(c => c.chars.length === 1)).toBe(true);
    expect(double.length).toBeGreaterThan(0);
    expect(double.every(c => c.chars.length === 2)).toBe(true);
    expect(both.filter(c => c.chars.length === 1).length).toBe(4);
    expect(both.filter(c => c.chars.length === 2).length).toBe(8);
    expect(both.some(c => c.reasons.some(r => r.includes('单字名：侧重人格/地格/总格与音律')))).toBe(true);

    const aestheticSingle = generateNames({
      ...base, nameLength: 'SINGLE',
      weights: NAME_WEIGHT_PRESETS.AESTHETIC_PHONETIC.weights,
    });
    console.log('[分布] BOTH 均衡派:', both.map(c => c.score).join(','));
    console.log('[分布] 美学音律派单字:', aestheticSingle.map(c => c.score).join(','), aestheticSingle.map(c => c.name).join(' '));
    expect(Math.max(...aestheticSingle.map(c => c.score))).toBeGreaterThanOrEqual(85);
  });

  it('四套权重预设一键切换：Top 候选落在 82–96 且拉开梯度，不全员虚高', () => {
    loadHanziDictV2FromJson(DICT_TEXT);
    const base = { surname: '林', gender: 'MALE' as const, usefulElements: ['WOOD' as const, 'WATER' as const], unfavorableElements: ['METAL' as const], count: 12 };
    for (const [key, preset] of Object.entries(NAME_WEIGHT_PRESETS)) {
      const list = generateNames({ ...base, nameLength: 'BOTH', weights: preset.weights });
      const scores = list.map(c => c.score);
      console.log(`[分布] ${preset.label}:`, scores.join(','));
      expect(scores.length).toBe(12);
      expect(Math.max(...scores)).toBeLessThanOrEqual(96);
      expect(Math.min(...scores)).toBeGreaterThanOrEqual(82);
      expect(new Set(scores).size).toBeGreaterThanOrEqual(2); // 存在梯度
    }
  });

  it('区分度：好名明显高于忌神/谐音/生僻/重名差名', () => {
    loadHanziDictV2FromJson(DICT_TEXT);
    const opt = { surname: '杜', usefulElements: ['WATER' as const], unfavorableElements: ['FIRE' as const] };
    const good = generateNames({ ...opt, gender: 'FEMALE', nameLength: 'DOUBLE', count: 20, weights: NAME_WEIGHT_PRESETS.BALANCED.weights });
    const bad = compareNames('杜', ['子腾', '炎焱', '龘龘', '子涵', good[0].name], {
      usefulElements: opt.usefulElements,
      candidatePool: good,
    });
    const byName = new Map(bad.map(r => [r.name, r.candidate.score]));
    console.log('[分布] 好名 Top5:', good.slice(0, 5).map(c => `${c.name}:${c.score}`).join(' '));
    console.log('[分布] 差名:', bad.map(r => `${r.name}:${r.candidate.score}`).join(' '));
    expect(good[0].score).toBeGreaterThanOrEqual(82);
    expect(good[0].score).toBeLessThanOrEqual(96);
    expect(byName.get('杜子腾')!).toBeLessThan(good[0].score - 15); // BLOCK 谐音
    expect(byName.get('杜龘龘')!).toBeLessThan(good[0].score - 15); // 生僻字
    expect(byName.get('杜子涵')!).toBeLessThan(good[0].score - 8);  // 高频重名
  });

  it('confirmedTraditional 在五格/起名/改名对比三处完全同步', () => {
    loadHanziDictV2FromJson(DICT_TEXT);
    const confirmed = { 发: '髮' };
    const opt = {
      surname: '张', gender: 'FEMALE' as const, usefulElements: ['WATER' as const],
      nameLength: 'SINGLE' as const, fixedChars: ['发'],
    };
    const wuge1 = calculateWuGe('张', '发', { strokeDict: STROKE_DICT, confirmedTraditional: confirmed });
    expect(wuge1.givenStrokes).toEqual([15]); // 髮=15 画
    expect(wuge1.pendingVariantConfirm).toHaveLength(0);

    const gen = generateNames({ ...opt, confirmedTraditional: confirmed });
    expect(gen.map(c => c.name)).toEqual(['发']);
    expect(gen[0].wuge.givenStrokes).toEqual([15]);

    const cmp = compareNames('张', ['发', '清'], {
      usefulElements: opt.usefulElements,
      confirmedTraditional: confirmed,
    });
    expect(cmp.find(r => r.name === '张发')?.candidate.wuge.givenStrokes).toEqual([15]);
  });
});

describe('取名 v2 · 懒加载与 IndexedDB 缓存', () => {
  it('按 dictVersion 缓存到 IndexedDB，校验和损坏时拒绝注入', async () => {
    const store = new Map<string, unknown>();
    const fakeIdb = {
      open: () => {
        const req: Record<string, unknown> = {};
        queueMicrotask(() => {
          const db = {
            objectStoreNames: { contains: () => true },
            transaction: () => {
              const tx: Record<string, unknown> = {};
              tx.objectStore = () => ({
                get: (key: string) => {
                  const r: Record<string, unknown> = { result: store.get(key) };
                  queueMicrotask(() => (r.onsuccess as (() => void) | undefined)?.());
                  return r;
                },
                getAll: () => {
                  const r: Record<string, unknown> = { result: [...store.values()] };
                  queueMicrotask(() => (r.onsuccess as (() => void) | undefined)?.());
                  return r;
                },
                getAllKeys: () => {
                  const r: Record<string, unknown> = { result: [...store.keys()] };
                  queueMicrotask(() => (r.onsuccess as (() => void) | undefined)?.());
                  return r;
                },
                put: (v: HanziDictV2Raw) => { store.set(v.dictVersion, v); return {}; },
                delete: (k: string) => { store.delete(k); return {}; },
              });
              queueMicrotask(() => (tx.oncomplete as (() => void) | undefined)?.());
              return tx;
            },
            close: () => undefined,
          };
          req.result = db;
          (req.onsuccess as (() => void) | undefined)?.();
        });
        return req;
      },
    } as unknown as IDBFactory;
    const fakeFetch = (async (url: string | URL | Request) => {
      expect(String(url)).toBe(HANZI_DICT_V2_URL);
      return new Response(DICT_TEXT, { status: 200 });
    }) as typeof fetch;

    expect(await loadHanziDictV2({ fetchImpl: fakeFetch, idbFactory: fakeIdb })).toBe(true);
    expect(getActiveDictVersion()).toBe(DICT.dictVersion);
    expect(getHanziDictStats().count).toBe(DICT.entries.length);
    expect(store.has(DICT.dictVersion)).toBe(true);

    // 第二次从 IndexedDB 命中，不需要网络
    resetHanziDictV2State();
    expect(await loadHanziDictV2({ fetchImpl: (async () => { throw new Error('SHOULD_NOT_FETCH'); }) as typeof fetch, idbFactory: fakeIdb })).toBe(true);
    expect(getActiveDictVersion()).toBe(DICT.dictVersion);

    // 空缓存下校验和不匹配的包拒绝加载（Node 环境无 indexedDB，直接走 fetch）
    resetHanziDictV2State();
    const broken = JSON.stringify({ ...DICT, checksumSha256: '0'.repeat(64) });
    expect(await loadHanziDictV2({ fetchImpl: (async () => new Response(broken, { status: 200 })) as typeof fetch })).toBe(false);
    expect(getActiveDictVersion()).toBe('dict-demo-2');
    expect(PINYIN_DICT['海']).toBeDefined();
  });
});
