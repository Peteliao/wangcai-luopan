import { describe, expect, it } from 'vitest';
import { computeAll, type BirthForm } from '../apps/web/src/engine';
import { computeBazi, analyzeTransforms, type BaziChart } from '../packages/core-bazi/src/index';
import { computeZwds } from '../packages/core-zwds/src/index';
import { resolveHistoricalTz } from '../packages/core-time/src/historical-tz';
import { getSolarTermBoundary } from '../packages/core-calendar/src/solar-term';

const base: BirthForm = {
  calendar: 'GREGORIAN', date: '1990-06-15', time: '08:30', lunarLeap: false, gender: 'FEMALE',
  cityId: 'shanghai', lat: 31.2304, lon: 121.4737, ianaTz: 'Asia/Shanghai', precision: 'CITY',
  useTrueSolar: true, trueSolarAffectsDate: true, dstFold: 0,
  ziHourRule: 'SPLIT_23_00', lateZiStemRule: 'LATE_STEM', luckStartMethod: '3D_1Y', yearDivide: 'LI_CHUN',
  style: 'MODERN_PLAIN', locale: 'zh-Hans', zwdsLunarOrigin: 'BEIJING_UTC8', zwdsZiHourRule: 'SPLIT_23_00',
  surname: '张', givenName: '子涵', generationChar: '', avoidChars: '', namingMode: 'PERSONAL', brandPrefix: '朔',
};

describe('第 1 批代码审查 · P0 回归', () => {
  it('P0-1 纽约出生 + 立春前约 2 小时：轨 A 按 UTC+8 不偏 13 小时', () => {
    // 2024 立春 = 2024-02-04 16:26:53 (UTC+8)；纽约 2024-02-04 01:30 EST = 14:30 UTC+8
    const res = computeAll({
      ...base,
      date: '2024-02-04', time: '01:30',
      cityId: 'newyork', lat: 40.7128, lon: -74.006, ianaTz: 'America/New_York',
      ziHourRule: 'WHOLE_AT_00', zwdsZiHourRule: 'SPLIT_23_00',
    });
    expect(res.error).toBeUndefined();
    const utc8 = new Date(res.trueSolar!.utcInstant + 8 * 3_600_000).toISOString().slice(0, 16);
    expect(utc8).toBe('2024-02-04T14:30');
    expect(res.calendar?.yearSixtyCycle).toBe('癸卯'); // 立春前仍属癸卯年
    expect(res.bazi!.pillars[0].stem + res.bazi!.pillars[0].branch).toBe('癸卯');
    expect(res.calendar?.solar).toEqual({ year: 2024, month: 2, day: 4 });
  });

  it('P0-2 喀什 2024-05-02 00:30 且 trueSolarAffectsDate=false：不产出 21:30 缝合时间', () => {
    const res = computeAll({
      ...base,
      date: '2024-05-02', time: '00:30',
      cityId: 'kashgar', lat: 39.4704, lon: 75.9898, ianaTz: 'Asia/Shanghai',
      useTrueSolar: true, trueSolarAffectsDate: false,
    });
    expect(res.error).toBeUndefined();
    expect(res.effectiveCivil).toEqual({ year: 2024, month: 5, day: 2, hour: 0, minute: 30, second: 0 });
    expect(res.trueSolar?.trueSolarWallClock.hour).toBeLessThan(23); // 真太阳时约为前一日 21 时
    expect(res.trueSolar?.trueSolarWallClock.day).toBe(1);
    expect(res.effectiveCivil.hour).not.toBe(21);
  });

  it('P0-3 23:30 八字与紫微三态矩阵', () => {
    const late = { year: 1990, month: 6, day: 15, hour: 23, minute: 30, second: 0 };
    const split = computeBazi(late, 'MALE', { ziHourRule: 'SPLIT_23_00', lateZiStemRule: 'LATE_STEM' });
    const whole23 = computeBazi(late, 'MALE', { ziHourRule: 'WHOLE_AT_23' });
    const whole00 = computeBazi(late, 'MALE', { ziHourRule: 'WHOLE_AT_00' });
    expect(split.pillars[2].stem + split.pillars[2].branch).toBe('辛亥'); // 留当日
    expect(split.pillars[3].stem + split.pillars[3].branch).toBe('庚子'); // 次日日干
    expect(whole23.pillars[2].stem + whole23.pillars[2].branch).toBe('壬子'); // 切次日
    expect(whole23.pillars[3].stem + whole23.pillars[3].branch).toBe('庚子'); // 次日日干
    expect(whole00.pillars[2].stem + whole00.pillars[2].branch).toBe('辛亥'); // 留当日
    expect(whole00.pillars[3].stem + whole00.pillars[3].branch).toBe('戊子'); // 当日日干

    // 紫微 dayDivide：SPLIT_23_00 / WHOLE_AT_00 农历日期不进位，WHOLE_AT_23 进位
    const noon = computeZwds({ ...late, hour: 12 }, 'MALE', 2026, { ziHourRule: 'SPLIT_23_00' });
    const zSplit = computeZwds(late, 'MALE', 2026, { ziHourRule: 'SPLIT_23_00' });
    const zWhole23 = computeZwds(late, 'MALE', 2026, { ziHourRule: 'WHOLE_AT_23' });
    const zWhole00 = computeZwds(late, 'MALE', 2026, { ziHourRule: 'WHOLE_AT_00' });
    expect(zSplit.lunarDate).toBe(noon.lunarDate);
    expect(zWhole00.lunarDate).toBe(noon.lunarDate);
    expect(zWhole23.lunarDate).not.toBe(noon.lunarDate);
    // 年柱/月柱/起运不受 23:00 换日影响
    expect(split.pillars[0].stem + split.pillars[0].branch).toBe(whole00.pillars[0].stem + whole00.pillars[0].branch);
    expect(split.pillars[1].stem + split.pillars[1].branch).toBe(whole00.pillars[1].stem + whole00.pillars[1].branch);
    expect(split.luckStart.startSolar).toBe(whole00.luckStart.startSolar);
  });

  it('P0-4 Asia/Shanghai 1899-12-31 不报 NON_EXISTENT_DST_TIME', () => {
    const res = resolveHistoricalTz(
      { year: 1899, month: 12, day: 31, hour: 12, minute: 0, second: 0 },
      { lat: 31.23, lon: 121.47, ianaTz: 'Asia/Shanghai', precision: 'CITY' },
    );
    expect(res.status).toBe('OK');
    expect(res.selected?.appliedOffsetMinutes).toBe(480);
  });

  it('P0-5 立春前 10 分钟 getSolarTermBoundary 返回 立春 且 isJie=true', () => {
    const b = getSolarTermBoundary({ year: 2024, month: 2, day: 4, hour: 16, minute: 16, second: 53 });
    expect(b.nearestDirection).toBe('next');
    expect(b.nearestTermName).toBe('立春');
    expect(b.isJie).toBe(true);
    expect(b.minutesToNearest).toBeGreaterThanOrEqual(9);
    expect(b.minutesToNearest).toBeLessThanOrEqual(11);
  });

  it('P0-6 天干透出 + 同支有根不报争合妒合', () => {
    const chart: BaziChart = {
      pillars: [
        { name: '年柱', stem: '甲', branch: '亥', stemElement: '木', branchElement: '水', tenGod: '比肩', hiddenStems: ['壬', '甲'], nayin: '海中金' },
        { name: '月柱', stem: '己', branch: '丑', stemElement: '土', branchElement: '土', tenGod: '偏财', hiddenStems: ['己', '癸', '辛'], nayin: '霹雳火' },
        { name: '日柱', stem: '甲', branch: '寅', stemElement: '木', branchElement: '木', tenGod: '比肩', hiddenStems: ['甲', '丙', '戊'], nayin: '大溪水' },
        { name: '时柱', stem: '丙', branch: '午', stemElement: '火', branchElement: '火', tenGod: '食神', hiddenStems: ['丁', '己'], nayin: '沙中土' },
      ],
      dayMaster: { stem: '甲', element: '木' },
      elementScores: { 木: 4, 火: 2, 土: 3, 金: 0.5, 水: 1.5 },
      usefulElements: ['火', '土'],
      dayMasterStrength: 'STRONG',
      luckStart: { years: 3, months: 0, days: 0, startSolar: '1993-01-01', forward: true },
      tenGodCounts: { 比肩: 2, 偏财: 1, 食神: 1 },
    };
    const jiaJi = analyzeTransforms(chart).find(t => t.pair.includes('甲') && t.pair.includes('己'));
    expect(jiaJi).toBeDefined();
    expect(jiaJi!.note).not.toContain('争合妒合');
  });

  it('P0-7 parseDate 拦截非法月日（平年 2 月 29 日）', () => {
    const bad = computeAll({ ...base, date: '2025-02-29' });
    expect(bad.error).toContain('出生日期或时间非法');
    const good = computeAll({ ...base, date: '2024-02-29' });
    expect(good.error).toBeUndefined();
  });

  it('appendSolarTermWarning 使用 utc8WallClock 写入 trueSolar.boundaryWarnings', () => {
    // 2024 立春 16:26:53 UTC+8，取 16:10（距交节约 17 分钟）
    const res = computeAll({
      ...base,
      date: '2024-02-04', time: '16:10',
      cityId: 'beijing', lat: 39.9042, lon: 116.4074, ianaTz: 'Asia/Shanghai',
      useTrueSolar: false, trueSolarAffectsDate: false,
    });
    expect(res.trueSolar?.boundaryWarnings.some(w => w.kind === 'SOLAR_TERM' && w.suggestion.includes('立春'))).toBe(true);
  });
});

describe('补充核对：fetchScope 目标日期与语义开关', () => {
  it('buildOverlayLayer 的 targetDate 决定流年干支（非出生日期）', async () => {
    const { buildOverlayLayer } = await import('../packages/core-zwds/src/overlay');
    const chart = computeZwds({ year: 1990, month: 6, day: 15, hour: 8, minute: 30, second: 0 }, 'FEMALE', 2026);
    const a = buildOverlayLayer(chart, 'ANNUAL', {
      currentYear: 2026,
      gender: 'FEMALE',
      date: { year: 1990, month: 6, day: 15 },
      targetDate: { year: 2026, month: 12, day: 27 },
    });
    const b = buildOverlayLayer(chart, 'ANNUAL', {
      currentYear: 2027,
      gender: 'FEMALE',
      date: { year: 1990, month: 6, day: 15 },
      targetDate: { year: 2027, month: 6, day: 1 },
    });
    expect(a.siHuaStem).toBe('丙'); // 2026 丙午
    expect(b.siHuaStem).toBe('丁'); // 2027 丁未
  });

  it('useTrueSolar=true 且 trueSolarAffectsDate=false 时 effectiveCivil 退回民用日期', () => {
    const res = computeAll({
      ...base,
      date: '2024-05-02', time: '00:30',
      cityId: 'kashgar', lat: 39.4704, lon: 75.9898, ianaTz: 'Asia/Shanghai',
      useTrueSolar: true, trueSolarAffectsDate: false,
    });
    expect(res.effectiveCivil).toEqual({ year: 2024, month: 5, day: 2, hour: 0, minute: 30, second: 0 });
    expect(res.trueSolar?.trueSolarWallClock.day).toBe(1);
  });
});

describe('补充核对：fetchScope 目标日期与语义开关', () => {
  it('buildOverlayLayer 的 targetDate 决定流年干支（非出生日期）', async () => {
    const { buildOverlayLayer } = await import('../packages/core-zwds/src/overlay');
    const chart = computeZwds({ year: 1990, month: 6, day: 15, hour: 8, minute: 30, second: 0 }, 'FEMALE', 2026);
    const a = buildOverlayLayer(chart, 'ANNUAL', {
      currentYear: 2026,
      gender: 'FEMALE',
      date: { year: 1990, month: 6, day: 15 },
      targetDate: { year: 2026, month: 12, day: 27 },
    });
    const b = buildOverlayLayer(chart, 'ANNUAL', {
      currentYear: 2027,
      gender: 'FEMALE',
      date: { year: 1990, month: 6, day: 15 },
      targetDate: { year: 2027, month: 6, day: 1 },
    });
    expect(a.siHuaStem).toBe('丙'); // 2026 丙午
    expect(b.siHuaStem).toBe('丁'); // 2027 丁未
  });

  it('useTrueSolar=true 且 trueSolarAffectsDate=false 时 effectiveCivil 退回民用日期', () => {
    const res = computeAll({
      ...base,
      date: '2024-05-02', time: '00:30',
      cityId: 'kashgar', lat: 39.4704, lon: 75.9898, ianaTz: 'Asia/Shanghai',
      useTrueSolar: true, trueSolarAffectsDate: false,
    });
    expect(res.effectiveCivil).toEqual({ year: 2024, month: 5, day: 2, hour: 0, minute: 30, second: 0 });
    expect(res.trueSolar?.trueSolarWallClock.day).toBe(1);
  });
});
