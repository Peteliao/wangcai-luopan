import { describe, expect, it } from 'vitest';
import { generateNames, compareNames, CHARACTER_POOL, DICT_VERSION, STROKE_DICT, PINYIN_DICT } from '../src';

describe('取名字库与生成器回归', () => {
  it('字库版本与候选池规模可用', () => {
    expect(DICT_VERSION).toMatch(/^dict-/);
    expect(CHARACTER_POOL.length).toBeGreaterThan(200);
  });

  it('候选池中的每个字都能查到笔画与拼音', () => {
    for (const c of CHARACTER_POOL) {
      expect(STROKE_DICT.has(c.char), `缺笔画: ${c.char}`).toBe(true);
      expect(PINYIN_DICT[c.char], `缺拼音: ${c.char}`).toBeTruthy();
    }
  });

  it('生成结果确定且可复现', () => {
    const opts = { surname: '张', gender: 'FEMALE' as const, usefulElements: ['WATER' as const], count: 10 };
    const a = generateNames(opts).map(c => c.name);
    const b = generateNames(opts).map(c => c.name);
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThan(0);
  });

  it('喜用神为空时不执行"缺什么补什么"', () => {
    const r = generateNames({ surname: '王', gender: 'MALE', usefulElements: [], count: 6 });
    for (const c of r) {
      expect(c.reasons.join(' ')).not.toMatch(/补[木火土金水]/);
    }
  });

  it('改名对比给出与最优的差距', () => {
    const ranked = compareNames('张', ['子涵', '轩嘉'], { usefulElements: ['WATER'] });
    expect(ranked.length).toBe(2);
    expect(ranked[0].deltaToBest).toBe(0);
    expect(ranked[1].deltaToBest).toBeGreaterThanOrEqual(0);
  });
});
