import { describe, expect, it } from 'vitest';
import {
  CHARACTER_POOL,
  DICT_DATA,
  DICT_VERSION,
  PINYIN_DICT,
  STROKE_DICT,
  compareNames,
  generateNames,
  normalizeWeights,
  rerankMMR,
  type GenerateNamesOptions,
  type NameCandidate,
  type NameDimension,
} from '../src/index';
import { handleNameWorkerRequest } from '../src/worker';

/** demo 演示字库的原始快照（回归护栏：扩展字库不得改动任何既有取值） */
const ORIGINAL_DEMO: Array<[string, number, number, string, number]> = [
  ['张', 7, 11, 'zhang', 1], ['王', 4, 4, 'wang', 2], ['李', 7, 7, 'li', 3], ['刘', 6, 15, 'liu', 2],
  ['陈', 7, 16, 'chen', 2], ['杨', 7, 13, 'yang', 2], ['黄', 11, 12, 'huang', 2], ['赵', 9, 14, 'zhao', 4],
  ['吴', 7, 7, 'wu', 2], ['周', 8, 8, 'zhou', 1], ['徐', 10, 10, 'xu', 2], ['孙', 6, 10, 'sun', 1],
  ['马', 3, 10, 'ma', 3], ['朱', 6, 6, 'zhu', 1], ['胡', 9, 11, 'hu', 2], ['郭', 10, 15, 'guo', 1],
  ['何', 7, 7, 'he', 2], ['高', 10, 10, 'gao', 1], ['林', 8, 8, 'lin', 2], ['罗', 8, 20, 'luo', 2],
  ['郑', 8, 19, 'zheng', 4], ['梁', 11, 11, 'liang', 2], ['谢', 12, 17, 'xie', 4], ['宋', 7, 7, 'song', 4],
  ['唐', 10, 10, 'tang', 2], ['许', 6, 11, 'xu', 3], ['韩', 12, 17, 'han', 2], ['冯', 5, 12, 'feng', 2],
  ['邓', 4, 19, 'deng', 4], ['曹', 11, 11, 'cao', 2], ['彭', 12, 12, 'peng', 2], ['曾', 12, 12, 'zeng', 1],
  ['田', 5, 5, 'tian', 2], ['董', 12, 15, 'dong', 3], ['袁', 10, 10, 'yuan', 2], ['潘', 15, 16, 'pan', 1],
  ['于', 3, 3, 'yu', 2], ['蒋', 12, 17, 'jiang', 3], ['蔡', 14, 17, 'cai', 4], ['余', 7, 7, 'yu', 2],
  ['杜', 7, 7, 'du', 4], ['叶', 5, 15, 'ye', 4], ['程', 12, 12, 'cheng', 2], ['苏', 7, 22, 'su', 1],
  ['魏', 17, 18, 'wei', 4], ['吕', 6, 7, 'lv', 3], ['丁', 2, 2, 'ding', 1], ['任', 6, 6, 'ren', 2],
  ['沈', 7, 8, 'shen', 3], ['姚', 9, 9, 'yao', 2], ['卢', 5, 16, 'lu', 2], ['姜', 9, 9, 'jiang', 1],
  ['崔', 11, 11, 'cui', 1], ['钟', 9, 17, 'zhong', 1], ['谭', 14, 19, 'tan', 2], ['陆', 7, 16, 'lu', 4],
  ['汪', 7, 8, 'wang', 1], ['范', 8, 11, 'fan', 4], ['金', 8, 8, 'jin', 1], ['石', 5, 5, 'shi', 2],
  ['廖', 14, 14, 'liao', 4], ['贾', 10, 13, 'jia', 3], ['夏', 10, 10, 'xia', 4], ['韦', 4, 9, 'wei', 2],
  ['方', 4, 4, 'fang', 1], ['白', 5, 5, 'bai', 2], ['孟', 8, 8, 'meng', 4], ['熊', 14, 14, 'xiong', 2],
  ['秦', 10, 10, 'qin', 2], ['邱', 7, 12, 'qiu', 1], ['江', 6, 7, 'jiang', 1], ['尹', 4, 4, 'yin', 3],
  ['薛', 16, 19, 'xue', 1], ['段', 9, 9, 'duan', 4], ['雷', 13, 13, 'lei', 2], ['侯', 9, 9, 'hou', 2],
  ['龙', 5, 16, 'long', 2], ['史', 5, 5, 'shi', 3], ['陶', 10, 16, 'tao', 2], ['黎', 15, 15, 'li', 2],
  ['贺', 9, 12, 'he', 4], ['顾', 10, 21, 'gu', 4], ['毛', 4, 4, 'mao', 2], ['郝', 9, 14, 'hao', 3],
  ['龚', 11, 22, 'gong', 1], ['邵', 7, 12, 'shao', 4], ['万', 3, 15, 'wan', 4], ['钱', 10, 16, 'qian', 2],
  ['严', 7, 20, 'yan', 2], ['武', 8, 8, 'wu', 3], ['戴', 17, 18, 'dai', 4], ['莫', 10, 13, 'mo', 4],
  ['孔', 4, 4, 'kong', 3], ['向', 6, 6, 'xiang', 4], ['汤', 6, 13, 'tang', 1],
  ['伟', 6, 11, 'wei', 3], ['芳', 7, 10, 'fang', 1], ['娜', 9, 10, 'na', 4], ['敏', 11, 11, 'min', 3],
  ['静', 14, 16, 'jing', 4], ['丽', 7, 19, 'li', 4], ['强', 12, 11, 'qiang', 2], ['磊', 15, 15, 'lei', 3],
  ['军', 6, 9, 'jun', 1], ['洋', 9, 10, 'yang', 2], ['勇', 9, 9, 'yong', 3], ['艳', 10, 24, 'yan', 4],
  ['杰', 8, 12, 'jie', 2], ['娟', 10, 10, 'juan', 1], ['涛', 10, 18, 'tao', 1], ['明', 8, 8, 'ming', 2],
  ['超', 12, 12, 'chao', 1], ['秀', 7, 7, 'xiu', 4], ['霞', 17, 17, 'xia', 2], ['平', 5, 5, 'ping', 2],
  ['刚', 6, 10, 'gang', 1], ['桂', 10, 10, 'gui', 4], ['英', 8, 11, 'ying', 1], ['华', 6, 14, 'hua', 2],
  ['玉', 5, 5, 'yu', 4], ['兰', 5, 23, 'lan', 2], ['萍', 11, 14, 'ping', 2], ['红', 6, 9, 'hong', 2],
  ['玲', 9, 10, 'ling', 2], ['梅', 11, 11, 'mei', 2], ['鑫', 24, 24, 'xin', 1], ['宇', 6, 6, 'yu', 3],
  ['浩', 10, 11, 'hao', 4], ['轩', 7, 10, 'xuan', 1], ['子', 3, 3, 'zi', 3], ['涵', 11, 12, 'han', 2],
  ['欣', 8, 8, 'xin', 1], ['怡', 8, 9, 'yi', 2], ['梓', 11, 11, 'zi', 3], ['晨', 11, 11, 'chen', 2],
  ['雨', 8, 8, 'yu', 3], ['思', 9, 9, 'si', 1], ['嘉', 14, 14, 'jia', 1], ['一', 1, 1, 'yi', 1],
  ['安', 6, 6, 'an', 1], ['然', 12, 12, 'ran', 2], ['可', 5, 5, 'ke', 3], ['馨', 20, 20, 'xin', 1],
  ['悦', 10, 11, 'yue', 4], ['诗', 8, 13, 'shi', 1], ['语', 9, 14, 'yu', 3], ['博', 12, 12, 'bo', 2],
  ['文', 4, 4, 'wen', 2], ['天', 4, 4, 'tian', 1], ['佑', 7, 7, 'you', 4], ['泽', 8, 17, 'ze', 2],
  ['瑞', 13, 14, 'rui', 4], ['辰', 7, 7, 'chen', 2], ['星', 9, 9, 'xing', 1], ['月', 4, 4, 'yue', 4],
  ['日', 4, 4, 'ri', 4], ['阳', 6, 17, 'yang', 2], ['光', 6, 6, 'guang', 1], ['凯', 8, 12, 'kai', 3],
  ['珍', 9, 10, 'zhen', 1], ['三', 3, 3, 'san', 1],
];

const DIMENSIONS: NameDimension[] = ['wuge', 'phonetics', 'element', 'meaning', 'common', 'imagery'];

const baseOptions: GenerateNamesOptions = {
  surname: '李',
  gender: 'MALE',
  usefulElements: ['WOOD', 'FIRE'],
  count: 8,
};

describe('core-naming 扩展字库', () => {
  it('demo 演示字库的既有字与取值完全不变（回归护栏）', () => {
    for (const [char, modern, kangxi, pinyin, tone] of ORIGINAL_DEMO) {
      const entry = STROKE_DICT.get(char);
      expect(entry, `字库缺少 demo 字 ${char}`).toBeDefined();
      expect(entry?.strokesModern, `${char} 现代笔画`).toBe(modern);
      expect(entry?.strokesKangxi, `${char} 康熙笔画`).toBe(kangxi);
      expect(PINYIN_DICT[char]?.pinyin, `${char} 拼音`).toBe(pinyin);
      expect(PINYIN_DICT[char]?.tone, `${char} 声调`).toBe(tone);
    }
  });

  it('新增 300+ 常用取名字，且不覆盖 demo 既有字', () => {
    expect(DICT_DATA.length).toBeGreaterThanOrEqual(300);
    const demoChars = new Set(ORIGINAL_DEMO.map(([c]) => c));
    for (const row of DICT_DATA) {
      expect(demoChars.has(row[0]), `新字 ${row[0]} 与 demo 字库重复`).toBe(false);
    }
    expect(STROKE_DICT.size).toBeGreaterThanOrEqual(ORIGINAL_DEMO.length + 300);
  });

  it('字池包含扩展字，且每个字都有三分法五行与常用度', () => {
    expect(CHARACTER_POOL.length).toBeGreaterThanOrEqual(300);
    for (const c of CHARACTER_POOL) {
      expect(['WOOD', 'FIRE', 'EARTH', 'METAL', 'WATER']).toContain(c.radicalElement);
      expect(['WOOD', 'FIRE', 'EARTH', 'METAL', 'WATER']).toContain(c.meaningElement);
      expect(['WOOD', 'FIRE', 'EARTH', 'METAL', 'WATER']).toContain(c.soundElement);
      expect(c.commonality).toBeGreaterThanOrEqual(0);
      expect(c.commonality).toBeLessThanOrEqual(100);
      expect(c.pinyin).toMatch(/^[a-z]+$/);
    }
  });

  it('字库版本号可导出', () => {
    expect(typeof DICT_VERSION).toBe('string');
    expect(DICT_VERSION.length).toBeGreaterThan(0);
  });
});

describe('core-naming generateNames', () => {
  it('返回指定数量的候选，且字段完整', () => {
    const result = generateNames(baseOptions);
    expect(result.length).toBe(baseOptions.count);
    for (const cand of result) {
      expect(cand.name.length).toBeGreaterThan(0);
      expect(cand.score).toBeGreaterThanOrEqual(0);
      expect(cand.score).toBeLessThanOrEqual(100);
      for (const d of DIMENSIONS) {
        expect(cand.dimensions[d], `缺维度 ${d}`).toBeTypeOf('number');
        expect(cand.dimensions[d]).toBeGreaterThanOrEqual(0);
        expect(cand.dimensions[d]).toBeLessThanOrEqual(100);
      }
      expect(cand.reasons.length).toBeGreaterThanOrEqual(2);
      expect(cand.dictVersion).toBe(DICT_VERSION);
      expect(cand.chars.join('')).toBe(cand.name);
      expect(cand.wuge.totalScore).toBeGreaterThanOrEqual(0);
      expect(cand.phonetics.score).toBeGreaterThanOrEqual(0);
    }
  });

  it('可用候选不足时返回全部可用结果', () => {
    const result = generateNames({ ...baseOptions, count: 999 });
    expect(result.length).toBeGreaterThan(0);
    expect(result.length).toBeLessThanOrEqual(999);
  });

  it('输出确定性：同参数两次调用结果完全一致', () => {
    const a = generateNames(baseOptions);
    const b = generateNames(baseOptions);
    expect(a.map((x) => x.name)).toEqual(b.map((x) => x.name));
    expect(a.map((x) => x.score)).toEqual(b.map((x) => x.score));
  });

  it('禁用字（长辈名讳）绝不会出现在结果中，并做字音避讳', () => {
    const result = generateNames({ ...baseOptions, bannedChars: ['浩'], count: 12 });
    expect(result.length).toBeGreaterThan(0);
    for (const cand of result) {
      expect(cand.name).not.toContain('浩');
      // 同音避讳：昊/皓/豪 与 浩 同为 hao
      expect(cand.name).not.toContain('昊');
      expect(cand.name).not.toContain('皓');
      expect(cand.name).not.toContain('豪');
    }
  });

  it('固定辈分字出现在每一个结果中', () => {
    const result = generateNames({ ...baseOptions, fixedChars: ['思'], count: 6 });
    expect(result.length).toBeGreaterThan(0);
    for (const cand of result) expect(cand.name).toContain('思');
  });

  it('BLOCK 级谐音组合不会出现在结果中', () => {
    // “沙碧…” 与 “沙碧”（不雅粗口）同音，属 BLOCK 级
    const result = generateNames({ ...baseOptions, surname: '沙', gender: 'FEMALE', count: 10 });
    expect(result.length).toBeGreaterThan(0);
    for (const cand of result) {
      expect(cand.phonetics.homophones.every((h) => h.severity !== 'BLOCK')).toBe(true);
      expect(cand.name.startsWith('碧')).toBe(false);
    }
  });

  it('喜用神为空时不做“补缺”，五行维度取中性 60', () => {
    const result = generateNames({ ...baseOptions, usefulElements: [], count: 5 });
    expect(result.length).toBeGreaterThan(0);
    for (const cand of result) {
      expect(cand.dimensions.element).toBe(60);
      expect(cand.reasons.join('')).not.toContain('补');
      expect(cand.reasons.some((r) => r.includes('喜用神未提供'))).toBe(true);
    }
  });

  it('姓氏不在字库时仍可出结果（降级测算而非淘汰）', () => {
    const result = generateNames({ ...baseOptions, surname: '欧阳', count: 4 });
    expect(result.length).toBeGreaterThan(0);
    for (const cand of result) {
      expect(cand.wuge.totalScore).toBeGreaterThanOrEqual(0);
      expect(cand.reasons.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('权重可自定义并归一化', () => {
    const w = normalizeWeights({ wuge: 1 });
    const sum = DIMENSIONS.reduce((s, d) => s + w[d], 0);
    expect(Math.abs(sum - 1)).toBeLessThan(1e-9);
    expect(w.wuge).toBeGreaterThan(w.imagery);
    const result = generateNames({ ...baseOptions, weights: { element: 1 } });
    expect(result.length).toBeGreaterThan(0);
  });
});

describe('core-naming rerankMMR', () => {
  const pool: NameCandidate[] = generateNames({ ...baseOptions, count: 12 });

  it('返回数量不超过 limit', () => {
    expect(rerankMMR(pool, 0.8, 3).length).toBe(3);
    expect(rerankMMR(pool, 0.8, 0).length).toBe(0);
    expect(rerankMMR(pool, 0.8).length).toBe(pool.length);
  });

  it('结果确定', () => {
    const a = rerankMMR(pool, 0.7, 5).map((c) => c.name);
    const b = rerankMMR(pool, 0.7, 5).map((c) => c.name);
    expect(a).toEqual(b);
  });

  it('lambda=1 时最高分候选排在首位', () => {
    const sorted = [...pool].sort((x, y) => y.score - x.score);
    const out = rerankMMR(pool, 1, 5);
    expect(out[0].name).toBe(sorted[0].name);
    expect(out[0].score).toBe(sorted[0].score);
  });

  it('lambda=0 时按多样性选取，结果不同于纯分数排序', () => {
    const byScore = [...pool].sort((x, y) => y.score - x.score).slice(0, 3).map((c) => c.name);
    const diverse = rerankMMR(pool, 0, 3).map((c) => c.name);
    expect(diverse.length).toBe(3);
    // 首项仍是分数最高者（此时无已选集合可比较），其后按与已选项的重合度递减选取
    expect(diverse).not.toEqual(byScore);
  });
});

describe('core-naming compareNames', () => {
  it('按分数降序返回，首位 deltaToBest 为 0', () => {
    const rows = compareNames('李', ['思远', '嘉言', '明轩'], {
      usefulElements: ['WOOD'],
    });
    expect(rows.length).toBe(3);
    for (let i = 1; i < rows.length; i++) {
      expect(rows[i].candidate.score).toBeLessThanOrEqual(rows[i - 1].candidate.score);
    }
    expect(rows[0].rank).toBe(1);
    expect(rows[0].deltaToBest).toBe(0);
    expect(rows[0].name.startsWith('李')).toBe(true);
  });

  it('相同权重下比较结果稳定', () => {
    const a = compareNames('王', ['子涵', '思齐'], { usefulElements: ['WATER'] });
    const b = compareNames('王', ['子涵', '思齐'], { usefulElements: ['WATER'] });
    expect(a.map((r) => r.name)).toEqual(b.map((r) => r.name));
    expect(a.map((r) => r.candidate.score)).toEqual(b.map((r) => r.candidate.score));
  });
});

describe('core-naming worker', () => {
  it('合法请求返回 RESULT', () => {
    const res = handleNameWorkerRequest({
      id: 'req-1',
      type: 'GENERATE',
      payload: { ...baseOptions, count: 3 },
    });
    expect(res.id).toBe('req-1');
    expect(res.type).toBe('RESULT');
    expect(res.error).toBeUndefined();
    expect(res.payload?.length).toBe(3);
  });

  it('非法请求返回 ERROR', () => {
    const bad = handleNameWorkerRequest({
      id: 'req-2',
      type: 'UNKNOWN' as 'GENERATE',
      payload: baseOptions,
    });
    expect(bad.type).toBe('ERROR');
    expect(bad.error).toBeTruthy();

    const noSurname = handleNameWorkerRequest({
      id: 'req-3',
      type: 'GENERATE',
      payload: { ...baseOptions, surname: '' },
    });
    expect(noSurname.type).toBe('ERROR');
    expect(noSurname.error).toBeTruthy();
  });
});
