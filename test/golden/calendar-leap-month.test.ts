import { describe, expect, it } from 'vitest';
import { lunarToSolar, solarToLunar, getLunarYearInfo, CALENDAR_VERSION } from '../../packages/core-calendar/src';

describe('Golden · 农历闰月严格校验', () => {
  it('历法真源版本已锁定', () => {
    expect(CALENDAR_VERSION).toBe('tyme4ts@1.5.7+cal-1');
  });

  it('2023 闰二月存在 → 接受', () => {
    expect(getLunarYearInfo(2023).leapMonth).toBe(2);
    const solar = lunarToSolar(2023, 2, 1, true);
    expect(solar).toEqual({ year: 2023, month: 3, day: 22 });
  });

  it('1990 闰五月存在 → 接受', () => {
    expect(getLunarYearInfo(1990).leapMonth).toBe(5);
    expect(() => lunarToSolar(1990, 5, 1, true)).not.toThrow();
  });

  it('不存在的闰月 → 抛 INVALID_LEAP_MONTH', () => {
    // 2024 无闰月；2025 闰六月
    expect(getLunarYearInfo(2024).leapMonth).toBe(0);
    expect(getLunarYearInfo(2025).leapMonth).toBe(6);
    expect(() => lunarToSolar(2024, 2, 1, true)).toThrow(/INVALID_LEAP_MONTH/);
    expect(() => lunarToSolar(2025, 2, 1, true)).toThrow(/INVALID_LEAP_MONTH/);
    expect(() => lunarToSolar(1990, 2, 1, true)).toThrow(/INVALID_LEAP_MONTH/);
    // 月份越界属于参数非法，core-calendar 在闰月校验之前先行拒绝
    expect(() => lunarToSolar(1990, 99, 1, true)).toThrow(/INVALID_LUNAR_MONTH/);
    expect(() => lunarToSolar(1990, 2, 31, true)).toThrow(/INVALID_LUNAR_DAY/);
  });

  it('农历 → 公历 → 农历 往返一致（含闰月标记）', () => {
    const lunar = solarToLunar(2023, 3, 22);
    expect(lunar.isLeap).toBe(true);
    expect(lunar.month).toBe(2);
    const back = lunarToSolar(lunar.year, lunar.month, lunar.day, lunar.isLeap);
    expect(back).toEqual({ year: 2023, month: 3, day: 22 });
  });
});