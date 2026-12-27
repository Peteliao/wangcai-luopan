import { describe, expect, it } from 'vitest';
import { resolveHistoricalTz } from '../../packages/core-time/src/historical-tz';
import { computeTrueSolarTime } from '../../packages/core-time/src/true-solar';
import { getEquationOfTimeMinutes } from '../../packages/core-time/src/eot';
import type { BoundaryWarning, CivilDateTime, TimeLocation, UtcInstant } from '../../packages/core-time/src/types';

/** 固定经纬度的出生地；precision 决定时辰/换日预警阈值（CITY=30min，其余=15min） */
const loc = (ianaTz: string, lon: number, precision: TimeLocation['precision'] = 'CITY'): TimeLocation => ({
  lat: 0,
  lon,
  ianaTz,
  precision,
});

const SHANGHAI = loc('Asia/Shanghai', 121.4737);
const HONG_KONG = loc('Asia/Hong_Kong', 114.1694);
const TAIPEI = loc('Asia/Taipei', 121.5654);
const NEW_YORK = loc('America/New_York', -74.006);
const KASHGAR = loc('Asia/Shanghai', 75.9898);

const civil = (year: number, month: number, day: number, hour: number, minute: number): CivilDateTime => ({
  year, month, day, hour, minute, second: 0,
});

describe('Golden · 历史时区 DST 边界', () => {
  it('上海 1986-05-04 02:30 落在夏令时空洞 → NON_EXISTENT_DST_TIME', () => {
    const r = resolveHistoricalTz(civil(1986, 5, 4, 2, 30), SHANGHAI);
    expect(r.status).toBe('NON_EXISTENT_DST_TIME');
    expect(r.selected).toBeUndefined();
    expect(r.candidates).toHaveLength(0);
    expect(r.warning).toBeTruthy();
  });

  it('上海 1986-05-04 03:30 空洞之后 → CDT +540', () => {
    const r = resolveHistoricalTz(civil(1986, 5, 4, 3, 30), SHANGHAI);
    expect(r.status).toBe('OK');
    expect(r.selected?.appliedOffsetMinutes).toBe(540);
    expect(r.selected?.standardOffsetMinutes).toBe(480);
    expect(r.selected?.dstOffsetMinutes).toBe(60);
  });

  it('上海 1986-09-14 01:30 回拨重叠 → 两个候选，dstFold 0/1 分别取 +540 / +480', () => {
    const target = civil(1986, 9, 14, 1, 30);
    const r = resolveHistoricalTz(target, SHANGHAI);
    expect(r.status).toBe('AMBIGUOUS_DST_TIME');
    expect(r.candidates).toHaveLength(2);

    const fold0 = resolveHistoricalTz(target, SHANGHAI, 0);
    const fold1 = resolveHistoricalTz(target, SHANGHAI, 1);
    expect(fold0.status).toBe('AMBIGUOUS_DST_TIME');
    expect(fold1.status).toBe('AMBIGUOUS_DST_TIME');
    expect(fold0.selected?.appliedOffsetMinutes).toBe(540);
    expect(fold1.selected?.appliedOffsetMinutes).toBe(480);
    // 两个候选相差整整一小时
    expect(Math.abs((fold0.selected?.utcInstant ?? 0) - (fold1.selected?.utcInstant ?? 0))).toBe(60 * 60_000);
  });

  it('香港 1941-11-15 → HKWT +8:30（510 分钟）', () => {
    const r = resolveHistoricalTz(civil(1941, 11, 15, 12, 0), HONG_KONG);
    expect(r.status).toBe('OK');
    expect(r.selected?.appliedOffsetMinutes).toBe(510);
    expect(r.selected?.label).toBe('HKWT');
  });

  it('香港 1942-06-15 → 日占期 JST +9（540 分钟）', () => {
    const r = resolveHistoricalTz(civil(1942, 6, 15, 12, 0), HONG_KONG);
    expect(r.status).toBe('OK');
    expect(r.selected?.appliedOffsetMinutes).toBe(540);
    expect(r.selected?.label).toBe('JST');
  });

  it('台北 1945-07-01 → JST +9 是标准时而非夏令时', () => {
    const r = resolveHistoricalTz(civil(1945, 7, 1, 10, 0), TAIPEI);
    expect(r.status).toBe('OK');
    expect(r.selected?.label).toBe('JST');
    expect(r.selected?.appliedOffsetMinutes).toBe(540);
    expect(r.selected?.standardOffsetMinutes).toBe(540);
    expect(r.selected?.dstOffsetMinutes).toBe(0);
  });

  it('台北 1946-05-10 尚未进入夏令时 → +480 且 dst=0', () => {
    const r = resolveHistoricalTz(civil(1946, 5, 10, 10, 0), TAIPEI);
    expect(r.status).toBe('OK');
    expect(r.selected?.appliedOffsetMinutes).toBe(480);
    expect(r.selected?.dstOffsetMinutes).toBe(0);
  });

  it('台北 1955-06-15 处于夏令时 → +540 且 dst=60', () => {
    const r = resolveHistoricalTz(civil(1955, 6, 15, 10, 0), TAIPEI);
    expect(r.status).toBe('OK');
    expect(r.selected?.appliedOffsetMinutes).toBe(540);
    expect(r.selected?.dstOffsetMinutes).toBe(60);
    expect(r.selected?.standardOffsetMinutes).toBe(480);
  });
});

describe('Golden · 海外 ICU 兜底', () => {
  it('纽约 2021-02-14（跨春节）经 ICU 兜底解析为 UTC-5 标准时', () => {
    const r = resolveHistoricalTz(civil(2021, 2, 14, 12, 0), NEW_YORK);
    expect(r.status).toBe('OK');
    expect(r.selected?.source).toBe('ICU_FALLBACK');
    // 2021-02-14 处于美国标准时（EST），偏移 -300 分钟
    expect(r.selected?.appliedOffsetMinutes).toBe(-300);
    expect([-300, -240]).toContain(r.selected?.appliedOffsetMinutes);
  });
});

describe('Golden · 真太阳时跨日与跨时辰', () => {
  it('喀什 1990-01-01 00:30 真太阳时跨日（相对当地标准时）', () => {
    const r = computeTrueSolarTime(civil(1990, 1, 1, 0, 30), KASHGAR);
    const res = r.result;
    expect(res).toBeDefined();
    expect(res?.crossDayVsStandard).toBe(true);

    // 经度 75.9898°E 对应的经度差约 -176 分钟；叠加 EoT 后与标准时相差约 179 分钟（约 3 小时）
    const diffMinutes = Math.abs(
      (res!.trueSolarWallClock.hour - res!.standardWallClock.hour) * 60
      + (res!.trueSolarWallClock.minute - res!.standardWallClock.minute)
      + (res!.trueSolarWallClock.second - res!.standardWallClock.second) / 60,
    );
    expect(diffMinutes).toBeGreaterThan(170);
    expect(res?.longitudeDeltaMinutes).toBeLessThan(-170);
  });

  it('上海 1990-06-15 11:58 真太阳时逼近 11:00 时辰交界 → HOUR_BRANCH 预警', () => {
    // 1990-06-15 处于大陆夏令时（CDT +540），标准时墙上钟为 10:58；
    // 真太阳时 = UTC + 经度×4min + EoT ≈ 11:03:35，距 11:00 时辰交界仅约 3.6 分钟。
    const r = computeTrueSolarTime(civil(1990, 6, 15, 11, 58), SHANGHAI);
    const warning = r.result?.boundaryWarnings.find((w: BoundaryWarning) => w.kind === 'HOUR_BRANCH');
    expect(warning).toBeDefined();
    expect(warning?.deltaMinutes).toBeLessThanOrEqual(30);
    expect(warning?.thresholdMinutes).toBe(30);
    expect(warning?.affectedSystems).toContain('BAZI');
    expect(warning?.affectedSystems).toContain('ZWDS');
  });

  it('上海 1990-06-15 12:54 真太阳时远离时辰交界 → 不预警', () => {
    // 同样受 1990 夏令时影响，真太阳时 ≈ 11:59:35，距最近交界约 59.6 分钟，超过 CITY 阈值。
    const r = computeTrueSolarTime(civil(1990, 6, 15, 12, 54), SHANGHAI);
    expect(r.result?.boundaryWarnings.find((w: BoundaryWarning) => w.kind === 'HOUR_BRANCH')).toBeUndefined();
  });
});

describe('Golden · 均时差 EoT', () => {
  /**
   * 用公开 API 取一个 branded UtcInstant：
   * 手动覆盖偏移为 0 时，UTC 瞬间 = 当作 UTC 的墙上钟 epoch。
   * 这样本用例不依赖 core-time 内部的时间换算辅助函数。
   */
  const utcInstantOf = (year: number, month: number, day: number, hour: number): UtcInstant => {
    const r = resolveHistoricalTz(
      { year, month, day, hour, minute: 0, second: 0 },
      { lat: 0, lon: 0, ianaTz: 'UTC', precision: 'MANUAL', tzOverrideOffsetMinutes: 0 },
    );
    expect(r.status).toBe('OK');
    return r.selected!.utcInstant;
  };

  const eotAt = (month: number, day: number) =>
    getEquationOfTimeMinutes(utcInstantOf(2024, month, day, 12));

  it('2024 四个自检基准点误差在 ±0.5 分钟内（实际 ±30 秒级）', () => {
    expect(eotAt(2, 11)).toBeCloseTo(-14.23, 2);
    expect(eotAt(5, 14)).toBeCloseTo(3.64, 2);
    expect(eotAt(7, 26)).toBeCloseTo(-6.56, 2);
    expect(eotAt(11, 3)).toBeCloseTo(16.49, 2);

    for (const [m, d, expected] of [[2, 11, -14.23], [5, 14, 3.64], [7, 26, -6.56], [11, 3, 16.49]] as const) {
      expect(Math.abs(eotAt(m, d) - expected)).toBeLessThanOrEqual(0.5);
    }
  });
});