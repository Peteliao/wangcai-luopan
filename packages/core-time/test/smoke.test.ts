import { describe, expect, it } from 'vitest';
import { computeTrueSolarTime, hourBranchIndex } from '../src/true-solar';
import { getEquationOfTimeMinutes } from '../src/eot';
import { resolveHistoricalTz } from '../src/historical-tz';
import { asUtcInstant } from '../src/types';

describe('core-time historical tz', () => {
  const loc = (ianaTz: string, lon: number) => ({ lat: 0, lon, ianaTz, precision: 'CITY' as const });

  it('1986-05-04 03:30 上海 → UTC+9 偏移', () => {
    const r = resolveHistoricalTz({ year: 1986, month: 5, day: 4, hour: 3, minute: 30, second: 0 }, loc('Asia/Shanghai', 121.47));
    expect(r.status).toBe('OK');
    expect(r.selected!.appliedOffsetMinutes).toBe(540);
  });

  it('1986-05-04 02:30 上海 → NON_EXISTENT_DST_TIME（空洞）', () => {
    const r = resolveHistoricalTz({ year: 1986, month: 5, day: 4, hour: 2, minute: 30, second: 0 }, loc('Asia/Shanghai', 121.47));
    expect(r.status).toBe('NON_EXISTENT_DST_TIME');
  });

  it('1986-09-14 01:30 上海 → dstFold 0/1 差 60 分钟（回拨歧义）', () => {
    const civil = { year: 1986, month: 9, day: 14, hour: 1, minute: 30, second: 0 };
    const locSh = loc('Asia/Shanghai', 121.47);
    const r0 = resolveHistoricalTz(civil, locSh, 0);
    const r1 = resolveHistoricalTz(civil, locSh, 1);
    expect(r0.status).toBe('AMBIGUOUS_DST_TIME');
    expect(r1.status).toBe('AMBIGUOUS_DST_TIME');
    expect(Math.abs(r0.selected!.utcInstant - r1.selected!.utcInstant)).toBe(60 * 60_000);
  });

  it('1945-07-01 台北 JST +540 且 TST 不偏 1 小时', () => {
    const r = resolveHistoricalTz({ year: 1945, month: 7, day: 1, hour: 10, minute: 0, second: 0 }, loc('Asia/Taipei', 121.5));
    expect(r.status).toBe('OK');
    expect(r.selected!.label).toBe('JST');
    expect(r.selected!.appliedOffsetMinutes).toBe(540);
    // 真太阳时：LMST = UTC + 121.5*4 = +486min ≈ +8h06m，比标准时 -54min，再加 EoT；绝不应再偏 +1h
    const ts = computeTrueSolarTime({ year: 1945, month: 7, day: 1, hour: 10, minute: 0, second: 0 }, loc('Asia/Taipei', 121.5));
    expect(ts.result?.trueSolarWallClock.hour).toBeLessThan(10);
    expect(ts.result?.trueSolarWallClock.hour).toBeGreaterThan(6);
  });

  it('1946-05-10 台北 → +480（非 DST）', () => {
    const r = resolveHistoricalTz({ year: 1946, month: 5, day: 10, hour: 10, minute: 0, second: 0 }, loc('Asia/Taipei', 121.5));
    expect(r.status).toBe('OK');
    expect(r.selected!.appliedOffsetMinutes).toBe(480);
  });

  it('1941-11-15 香港 → +510 (HKWT)', () => {
    const r = resolveHistoricalTz({ year: 1941, month: 11, day: 15, hour: 12, minute: 0, second: 0 }, loc('Asia/Hong_Kong', 114.17));
    expect(r.status).toBe('OK');
    expect(r.selected!.appliedOffsetMinutes).toBe(510);
  });
});

describe('core-time eot', () => {
  it('Meeus EoT 匹配 2024 基准点', () => {
    const eotOfDate = (month: number, day: number) => getEquationOfTimeMinutes(asUtcInstant(Date.UTC(2024, month - 1, day, 12, 0, 0)));
    expect(eotOfDate(2, 11)).toBeCloseTo(-14.23, 2);
    expect(eotOfDate(11, 3)).toBeCloseTo(16.49, 2);
    expect(eotOfDate(5, 14)).toBeCloseTo(3.64, 2);
    expect(eotOfDate(7, 26)).toBeCloseTo(-6.56, 2);
  });
});

describe('core-time hour branch', () => {
  it('时辰索引正确', () => {
    // 23:00-00:59 = 子(0); 01:00-02:59 = 丑(1); 12:00-13:59 = 午(6)
    expect(hourBranchIndex({ year: 2024, month: 1, day: 1, hour: 23, minute: 30, second: 0 })).toBe(0);
    expect(hourBranchIndex({ year: 2024, month: 1, day: 1, hour: 0, minute: 30, second: 0 })).toBe(0);
    expect(hourBranchIndex({ year: 2024, month: 1, day: 1, hour: 12, minute: 0, second: 0 })).toBe(6);
    expect(hourBranchIndex({ year: 2024, month: 1, day: 1, hour: 1, minute: 0, second: 0 })).toBe(1);
  });
});
