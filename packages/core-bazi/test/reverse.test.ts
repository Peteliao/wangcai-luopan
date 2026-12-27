import { describe, expect, it } from 'vitest';
import { reverseInferSolarDate } from '../src/index';

describe('core-bazi 反推公历', () => {
  it('已知干支集返回含期望日期的候选集', () => {
    const candidates = reverseInferSolarDate({
      pillars: ['庚午', '壬午', '辛亥', '甲午'],
      yearFrom: 1988,
      yearTo: 1992,
    });
    expect(candidates.length).toBeGreaterThan(0);
    expect(
      candidates.some((c) => c.solar.year === 1990 && c.solar.month === 6 && c.solar.day === 15),
    ).toBe(true);
    for (const c of candidates) {
      expect(c.pillars).toEqual(['庚午', '壬午', '辛亥', '甲午']);
      expect(c.confidence).toBeGreaterThan(0);
      expect(c.confidence).toBeLessThan(1);
      expect(c.note.length).toBeGreaterThan(0);
    }
  });

  it('子时给出早晚子时两个候选', () => {
    const candidates = reverseInferSolarDate({
      pillars: ['庚午', '壬午', '辛亥', '戊子'],
      yearFrom: 1989,
      yearTo: 1991,
    });
    expect(candidates.some((c) => c.solar.day === 15 && c.solar.hour === 0)).toBe(true);
    expect(candidates.some((c) => c.solar.day === 14 && c.solar.hour === 23)).toBe(true);
  });

  it('跨度超过 20 年时在结果中说明计算范围', () => {
    const candidates = reverseInferSolarDate({
      pillars: ['庚午', '壬午', '辛亥', '甲午'],
      yearFrom: 1970,
      yearTo: 1995,
    });
    expect(candidates.length).toBeGreaterThan(0);
    expect(candidates[0].note).toContain('超过 20 年');
    expect(
      candidates.some((c) => c.solar.year === 1990 && c.solar.month === 6 && c.solar.day === 15),
    ).toBe(true);
  });
});
