import { describe, expect, it } from 'vitest';
import { resolveHistoricalTz } from '../src/historical-tz';
import { computeTrueSolarTime } from '../src/true-solar';
import { ensureTzShard } from '../src/tz-shards';

const loc = (ianaTz: string, lat = 22.3, lon = 114.17) => ({ lat, lon, ianaTz, precision: 'CITY' as const });
const civil = (year: number, month: number, day: number, hour = 12) => ({ year, month, day, hour, minute: 0, second: 0 });

describe('华语历史时区补齐（1946–1979 香港 / 澳门 / 新马 / 上海 1919·1940s）', () => {
  it('香港 1960 年夏令时为 +9，冬季为 +8', () => {
    const summer = resolveHistoricalTz(civil(1960, 7, 1), loc('Asia/Hong_Kong'));
    expect(summer.selected?.appliedOffsetMinutes).toBe(540);
    expect(summer.selected?.dstOffsetMinutes).toBe(60);
    expect(summer.selected?.source).toBe('BUILTIN_HISTORICAL');
    const winter = resolveHistoricalTz(civil(1960, 1, 15), loc('Asia/Hong_Kong'));
    expect(winter.selected?.appliedOffsetMinutes).toBe(480);
    expect(winter.selected?.dstOffsetMinutes).toBe(0);
  });

  it('香港 1979-05-13 起夏令时、1979-10-21 结束，1980 年不再有夏令时', () => {
    expect(resolveHistoricalTz(civil(1979, 5, 13, 5), loc('Asia/Hong_Kong')).selected?.appliedOffsetMinutes).toBe(540);
    expect(resolveHistoricalTz(civil(1979, 10, 21, 5), loc('Asia/Hong_Kong')).selected?.appliedOffsetMinutes).toBe(480);
    expect(resolveHistoricalTz(civil(1980, 7, 1), loc('Asia/Hong_Kong')).selected?.appliedOffsetMinutes).toBe(480);
  });

  it('澳门与新加坡历史偏移正确（含 1942 日占 +9、1982 起 +8）', () => {
    expect(resolveHistoricalTz(civil(1945, 7, 1), loc('Asia/Macau', 22.2, 113.55)).selected?.appliedOffsetMinutes).toBe(540);
    expect(resolveHistoricalTz(civil(1970, 7, 1), loc('Asia/Macau', 22.2, 113.55)).selected?.appliedOffsetMinutes).toBe(540);
    expect(resolveHistoricalTz(civil(1980, 1, 1), loc('Asia/Singapore', 1.35, 103.82)).selected?.appliedOffsetMinutes).toBe(450);
    expect(resolveHistoricalTz(civil(1982, 1, 1), loc('Asia/Singapore', 1.35, 103.82)).selected?.appliedOffsetMinutes).toBe(480);
    expect(resolveHistoricalTz(civil(1965, 1, 1), loc('Asia/Kuala_Lumpur', 3.14, 101.69)).selected?.appliedOffsetMinutes).toBe(450);
  });

  it('上海 1919 与 1940s 夏令时/日占期偏移正确', () => {
    expect(resolveHistoricalTz(civil(1919, 7, 1), loc('Asia/Shanghai', 31.23, 121.47)).selected?.appliedOffsetMinutes).toBe(540);
    expect(resolveHistoricalTz(civil(1919, 11, 1), loc('Asia/Shanghai', 31.23, 121.47)).selected?.appliedOffsetMinutes).toBe(480);
    expect(resolveHistoricalTz(civil(1943, 7, 1), loc('Asia/Shanghai', 31.23, 121.47)).selected?.appliedOffsetMinutes).toBe(540);
    expect(resolveHistoricalTz(civil(1948, 7, 1), loc('Asia/Shanghai', 31.23, 121.47)).selected?.appliedOffsetMinutes).toBe(540);
    expect(resolveHistoricalTz(civil(1949, 7, 1), loc('Asia/Shanghai', 31.23, 121.47)).selected?.appliedOffsetMinutes).toBe(480);
  });

  it('海外 tzdata 分片懒加载后使用 TZDATA_SHARD（纽约 2020 夏 -4 / 冬 -5）', async () => {
    const ok = await ensureTzShard('America/New_York');
    expect(ok).toBe(true);
    const summer = resolveHistoricalTz(civil(2020, 7, 1), loc('America/New_York', 40.71, -74.0));
    expect(summer.selected?.appliedOffsetMinutes).toBe(-240);
    expect(summer.selected?.source).toBe('TZDATA_SHARD');
    const winter = resolveHistoricalTz(civil(2020, 1, 15), loc('America/New_York', 40.71, -74.0));
    expect(winter.selected?.appliedOffsetMinutes).toBe(-300);
    // 未知时区仍回退 ICU
    const fallback = resolveHistoricalTz(civil(2020, 1, 15), loc('Africa/Cairo', 30.04, 31.23));
    expect(fallback.selected?.source).toBe('ICU_FALLBACK');
  });

  it('南半球出生附加「实验性 / 传统无定论」预警', () => {
    const res = computeTrueSolarTime(civil(2010, 9, 10, 9), { lat: -33.8688, lon: 151.2093, ianaTz: 'Australia/Sydney', precision: 'CITY' });
    expect(res.result?.boundaryWarnings.some(w => w.kind === 'SOUTHERN_HEMISPHERE')).toBe(true);
  });
});
