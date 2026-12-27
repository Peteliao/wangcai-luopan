import { describe, expect, it } from 'vitest';
import {
  lunarToSolar, solarToLunar, getCalendarSnapshot, getLunarYearInfo, CALENDAR_VERSION,
  getSolarTermBoundary, SOLAR_TERM_THRESHOLD_MINUTES,
} from '../src';

describe('core-calendar', () => {
  it('exposes a pinned calendar version', () => {
    expect(CALENDAR_VERSION).toBe('tyme4ts@1.5.7+cal-1');
  });

  it('round-trips a solar date through the lunar calendar', () => {
    const solar = { year: 1990, month: 6, day: 15 };
    const lunar = solarToLunar(solar.year, solar.month, solar.day);
    const back = lunarToSolar(lunar.year, lunar.month, lunar.day, lunar.isLeap);
    expect(back).toEqual(solar);
  });

  it('accepts a real leap month and rejects a non-existent one', () => {
    const leap2023 = getLunarYearInfo(2023).leapMonth;
    expect(leap2023).toBe(2);
    expect(() => lunarToSolar(2023, 2, 1, true)).not.toThrow();
    expect(() => lunarToSolar(2023, 4, 1, true)).toThrow(/INVALID_LEAP_MONTH/);
    expect(() => lunarToSolar(1990, 99, 1, true)).toThrow(/INVALID_LEAP_MONTH|INVALID_LUNAR_MONTH/);
    expect(() => lunarToSolar(1990, 5, 99, false)).toThrow(/INVALID_LUNAR_DAY/);
  });

  it('produces a consistent calendar snapshot', () => {
    const snap = getCalendarSnapshot({ year: 1990, month: 6, day: 15, hour: 8, minute: 30, second: 0 });
    expect(snap.solar).toEqual({ year: 1990, month: 6, day: 15 });
    expect(snap.lunar.year).toBe(1990);
    expect(snap.yearSixtyCycle).toMatch(/^[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]$/);
    expect(snap.daySixtyCycle).toMatch(/^[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]$/);
    expect(snap.hourSixtyCycle).toMatch(/^[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]$/);
  });

  it('keeps the 60-cycle continuous across consecutive days', () => {
    const STEMS = '甲乙丙丁戊己庚辛壬癸';
    const BRANCHES = '子丑寅卯辰巳午未申酉戌亥';
    const CYCLE = Array.from({ length: 60 }, (_, i) => STEMS[i % 10] + BRANCHES[i % 12]);
    const idx = (s: string) => CYCLE.indexOf(s);
    const a = getCalendarSnapshot({ year: 2024, month: 2, day: 9, hour: 12, minute: 0, second: 0 });
    const b = getCalendarSnapshot({ year: 2024, month: 2, day: 10, hour: 12, minute: 0, second: 0 });
    expect((idx(b.daySixtyCycle) - idx(a.daySixtyCycle) + 60) % 60).toBe(1);
    // 连续 30 天日柱必须不重复（3 月有 31 天，取 3/1–3/30）
    const seq = Array.from({ length: 30 }, (_, i) =>
      getCalendarSnapshot({ year: 2024, month: 3, day: 1 + i, hour: 12, minute: 0, second: 0 }).daySixtyCycle);
    expect(new Set(seq).size).toBe(30);
  });
describe('节气临界判定', () => {
  it('返回当前节气与前后交节距离', () => {
    const b = getSolarTermBoundary({ year: 2024, month: 2, day: 4, hour: 12, minute: 0, second: 0 });
    expect(b.termName.length).toBeGreaterThan(0);
    expect(b.minutesFromPrevious).toBeGreaterThan(0);
    expect(b.minutesToNext).toBeGreaterThan(0);
    expect(b.minutesToNearest).toBe(Math.min(b.minutesFromPrevious, b.minutesToNext));
    expect(SOLAR_TERM_THRESHOLD_MINUTES).toBe(30);
  });

  it('距立春 15 分钟内会被判定为临界', () => {
    // 2024 立春 = 2024-02-04 16:26:53 (UTC+8)
    const near = getSolarTermBoundary({ year: 2024, month: 2, day: 4, hour: 16, minute: 20, second: 0 });
    expect(near.minutesToNearest).toBeLessThan(SOLAR_TERM_THRESHOLD_MINUTES);
    expect(near.nearestDirection).toBe('next');
    // 临界预警必须报「最近的交节」，而不是当前仍生效的节气
    expect(near.nearestTermName).toBe('立春');
    expect(near.termName).toBe('大寒');
    const far = getSolarTermBoundary({ year: 2024, month: 2, day: 4, hour: 18, minute: 0, second: 0 });
    expect(far.minutesToNearest).toBeGreaterThan(SOLAR_TERM_THRESHOLD_MINUTES);
  });
});

});
