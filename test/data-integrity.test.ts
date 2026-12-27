import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  DEFAULT_81_LUCK_MAP, STROKE_DICT, PINYIN_DICT, DICT_DATA, POEM_INDEX,
  isKangxiVerified, generateNames, compareNames, generateBrandNames,
  analyzePhonetics, parsePinyinSyllable,
} from '../packages/core-naming/src/index';
import { KANGXI_VERIFIED_STROKES } from '../packages/core-naming/src/kangxi-corrections';
import { computeAll, type BirthForm } from '../apps/web/src/engine';

describe('取名数据完整性审查', () => {
  it('DEFAULT_81_LUCK_MAP 精确包含 1..81 全部条目且无缺失/兜底', () => {
    const keys = Object.keys(DEFAULT_81_LUCK_MAP).map(Number).sort((a, b) => a - b);
    expect(keys).toEqual(Array.from({ length: 81 }, (_, i) => i + 1));
    for (let n = 1; n <= 81; n++) {
      expect(DEFAULT_81_LUCK_MAP[n].title.length).toBeGreaterThan(1);
      expect(['DA_JI', 'JI', 'BAN_JI', 'XIONG']).toContain(DEFAULT_81_LUCK_MAP[n].luck);
    }
  });

  it('RAW 与 DICT_DATA 内部无重复字、跨表无重叠', () => {
    const src = readFileSync(new URL('../packages/core-naming/src/data.ts', import.meta.url), 'utf8');
    const rawBlock = src.slice(src.indexOf('const RAW: RawEntry[] = ['), src.indexOf('export const STROKE_DICT'));
    const rawChars = [...rawBlock.matchAll(/^  \['([^']+)',/gm)].map(m => m[1]);
    expect(new Set(rawChars).size).toBe(rawChars.length);
    const dictChars = DICT_DATA.map(r => r[0]);
    expect(new Set(dictChars).size).toBe(dictChars.length);
    const overlap = rawChars.filter(c => dictChars.includes(c));
    expect(overlap).toEqual([]);
  });

  it('POEM_INDEX 每条原句包含该 2 字组合，且无张冠李戴/凄苦条目', () => {
    const entries = Object.entries(POEM_INDEX);
    expect(entries.length).toBeGreaterThanOrEqual(10);
    for (const [name, item] of entries) {
      expect(item.poem.includes(name), `诗句不包含 ${name}：${item.poem}`).toBe(true);
      expect(item.author.length).toBeGreaterThan(0);
    }
    expect(POEM_INDEX['雨霖']).toBeUndefined();
    expect(POEM_INDEX['佳期']).toBeUndefined();
    expect(POEM_INDEX['凌云']?.poem).toContain('凌云');
  });

  it('康熙笔画抽检：氵/艹/玉/扌/忄 与简繁差异字均已校准', () => {
    const expected: Record<string, number> = {
      清: 12, 润: 16, 洁: 16, 泽: 17, 涵: 12,
      芳: 10, 蕴: 22, 薇: 19,
      瑞: 14, 瑾: 16, 琼: 20,
      扬: 13, 择: 17,
      怡: 9, 悦: 11,
      宁: 14, 贤: 15, 仪: 15, 优: 17, 丰: 18, 礼: 18, 义: 13, 诚: 14,
      谦: 17, 飞: 9, 鸿: 17, 鹏: 19, 锐: 15, 锋: 15,
    };
    for (const [char, strokes] of Object.entries(expected)) {
      expect(KANGXI_VERIFIED_STROKES[char]?.strokesKangxi, `${char} 校准表`).toBe(strokes);
      expect(STROKE_DICT.get(char)?.strokesKangxi, `${char} 字库康熙笔画`).toBe(strokes);
      expect(isKangxiVerified(char), `${char} 已校准标记`).toBe(true);
    }
    // 演示字库中未校准字必须显式标记 false
    expect(STROKE_DICT.size).toBeGreaterThan(100);
    const verifiedCount = [...STROKE_DICT.values()].filter(e => e.kangxiVerified).length;
    expect(verifiedCount).toBeLessThan(STROKE_DICT.size);
  });

  it('错音修正与不适于起名字清理', () => {
    expect(PINYIN_DICT['清']).toEqual({ pinyin: 'qing', tone: 1 });
    expect(PINYIN_DICT['拓']).toEqual({ pinyin: 'tuo', tone: 4 });
    for (const ch of ['妲', '私', '沼', '沧', '目', '用', '甘']) {
      expect(STROKE_DICT.has(ch), `${ch} 应剔除`).toBe(false);
    }
    for (const ch of ['霖', '碧', '英']) {
      expect(isKangxiVerified(ch)).toBe(true);
    }
  });

  it('繁简一对多典型字已挂载 tradVariants', () => {
    expect(STROKE_DICT.get('发')?.tradVariants?.map(v => v.trad)).toEqual(['發', '髮']);
    expect(STROKE_DICT.get('里')?.tradVariants?.map(v => v.trad)).toEqual(['里', '裏']);
  });
});

describe('取名算法与断链修复', () => {
  it('warnHits 文案改为“需留意近似谐音”', () => {
    const rows = compareNames('李', ['思珍'], { usefulElements: [] });
    expect(rows[0].candidate.reasons.join(' ')).toContain('需留意近似谐音');
    expect(rows[0].candidate.reasons.join(' ')).not.toContain('避开“湿疹/失真”谐音');
  });

  it('isCurrent 高亮按「姓氏 + 名」精确匹配', () => {
    const form: BirthForm = {
      calendar: 'GREGORIAN', date: '1990-06-15', time: '08:30', lunarLeap: false, gender: 'FEMALE',
      cityId: 'shanghai', lat: 31.2304, lon: 121.4737, ianaTz: 'Asia/Shanghai', precision: 'CITY',
      useTrueSolar: true, trueSolarAffectsDate: true, dstFold: 0,
      ziHourRule: 'SPLIT_23_00', lateZiStemRule: 'LATE_STEM', luckStartMethod: '3D_1Y', yearDivide: 'LI_CHUN',
      style: 'MODERN_PLAIN', locale: 'zh-Hans', zwdsLunarOrigin: 'BEIJING_UTC8', zwdsZiHourRule: 'SPLIT_23_00',
      surname: '张', givenName: '子涵', generationChar: '', avoidChars: '', namingMode: 'PERSONAL', brandPrefix: '',
    };
    const res = computeAll(form);
    expect(res.naming?.comparison?.some(c => c.isCurrent && c.name === '张子涵')).toBe(true);
    expect(res.naming?.comparison?.filter(c => c.isCurrent)).toHaveLength(1);
  });

  it('unfavorableElements 避让：硬过滤开关生效，软扣分生效', () => {
    const base = { surname: '李', gender: 'MALE' as const, usefulElements: [] as Array<'WOOD' | 'FIRE' | 'EARTH' | 'METAL' | 'WATER'>, count: 8 };
    const soft = generateNames({ ...base, unfavorableElements: ['WOOD'] });
    const hard = generateNames({ ...base, unfavorableElements: ['WOOD'], avoidUnfavorable: true });
    expect(hard.length).toBeGreaterThan(0);
    for (const c of hard) {
      for (const ch of c.chars) {
        const entry = STROKE_DICT.get(ch);
        // 硬过滤仅针对显式木属性偏旁/字义；不以音律五行误杀
        const meta = DICT_DATA.find(r => r[0] === ch);
        void entry;
        if (meta) expect(['WOOD']).not.toContain(meta[5]);
        if (meta) expect(['WOOD']).not.toContain(meta[6]);
      }
    }
    expect(soft.length).toBeGreaterThan(0);
  });

  it('fixedPosition: SECOND 强制固定字位于第二位', () => {
    const rows = generateNames({ surname: '李', gender: 'NEUTRAL', usefulElements: ['WOOD'], fixedChars: ['思'], fixedPosition: 'SECOND', count: 8 });
    expect(rows.length).toBeGreaterThan(0);
    for (const c of rows) expect(c.name.endsWith('思')).toBe(true);
    const first = generateNames({ surname: '李', gender: 'NEUTRAL', usefulElements: ['WOOD'], fixedChars: ['思'], fixedPosition: 'FIRST', count: 8 });
    for (const c of first) expect(c.name.startsWith('思')).toBe(true);
  });

  it('移除 GENERATION_CHARS 自动误杀：其他辈分字可与固定字共存', () => {
    // “明”在 GENERATION_CHARS 中；仅显式 bannedChars/同音才过滤
    const rows = generateNames({ surname: '李', gender: 'NEUTRAL', usefulElements: [], fixedChars: ['思'], count: 20 });
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.some(c => c.name.includes('明'))).toBe(true);
  });

  it('generateBrandNames 拦截 BLOCK 级谐音', () => {
    const rows = generateBrandNames({ prefix: '沙', mode: 'COMPANY', usefulElements: [], count: 20 });
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      const syllables = [...'沙', ...r.chars].map(ch => {
        const py = PINYIN_DICT[ch];
        return py ? parsePinyinSyllable(ch, py.pinyin, py.tone) : null;
      }).filter((x): x is ReturnType<typeof parsePinyinSyllable> => x !== null);
      const ph = analyzePhonetics(syllables);
      expect(ph.homophones.every(h => h.severity !== 'BLOCK'), `${r.name} 命中 BLOCK 谐音`).toBe(true);
    }
  });

  it('scoreMeaning 无 preferredImagery 时按正向字义/诗词给合理基准（不再锁死 50 分）', () => {
    const a = generateNames({ surname: '李', gender: 'NEUTRAL', usefulElements: [], preferredImagery: [], count: 3 });
    const b = generateNames({ surname: '李', gender: 'NEUTRAL', usefulElements: [], preferredImagery: ['清正'], count: 3 });
    expect(a.length).toBeGreaterThan(0);
    expect(b.length).toBeGreaterThan(0);
    // 无偏好意象时 meaning 维度基于字义覆盖与诗词出处，落在 72–90 合理区间
    for (const c of a) {
      expect(c.dimensions.meaning).toBeGreaterThanOrEqual(72);
      expect(c.dimensions.meaning).toBeLessThanOrEqual(90);
    }
  });
});
