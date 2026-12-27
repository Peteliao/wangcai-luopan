import { computeTrueSolarTime, appendSolarTermWarning } from '../../core-time/src/true-solar';
import { pseudoUtcMsToCivil, type CivilDateTime } from '../../core-time/src/types';
import type { UniversalConfig } from '../../core-time/src/birth-input';
import { getCalendarSnapshot, lunarToSolar, getSolarTermBoundary, SOLAR_TERM_THRESHOLD_MINUTES } from '../../core-calendar/src';
import { computeBazi, type BaziOptions } from '../../core-bazi/src';
import { computeZwds } from '../../core-zwds/src';
import type { CouplePersonInput, ResolvedSynastryPerson, SynastryParty } from './types';

export const DEFAULT_SHARED_CONFIG: UniversalConfig = {
  useTrueSolar: true,
  trueSolarAffectsDate: true,
  dstFold: 0,
  yearDivide: 'LI_CHUN',
  ziHourRule: 'SPLIT_23_00',
  lateZiStemRule: 'LATE_STEM',
  luckStartMethod: '3D_1Y',
  zwdsLunarOrigin: 'BEIJING_UTC8',
  zwdsZiHourRule: 'SPLIT_23_00',
  style: 'MODERN_PLAIN',
  locale: 'zh-Hans',
};

function mergeConfig(shared: UniversalConfig, override?: Partial<UniversalConfig>): UniversalConfig {
  return { ...DEFAULT_SHARED_CONFIG, ...shared, ...(override ?? {}) };
}

/**
 * 单人独立排盘管道（复用 core-time / core-calendar / core-bazi / core-zwds）。
 * 与 apps/web/src/engine.ts 同口径，但不依赖应用层，确保合盘模块可独立运行于 Worker。
 */
export function resolveSynastryPerson(
  party: SynastryParty,
  person: CouplePersonInput,
  shared: UniversalConfig,
): ResolvedSynastryPerson {
  const config = mergeConfig(shared, person.configOverride);
  const gender = person.gender ?? person.birth.gender ?? 'UNSPECIFIED';
  const chartGender: 'MALE' | 'FEMALE' = gender === 'FEMALE' ? 'FEMALE' : 'MALE';
  const configNotes: string[] = [];
  if (gender === 'UNSPECIFIED') {
    configNotes.push('性别未指定：大运顺逆按默认口径（男命）估算，仅作参考。');
  }

  const birth = person.birth;
  const local = birth.localDateTime;
  let solar = { year: local.year, month: local.month, day: local.day };
  if (birth.calendar === 'LUNAR') {
    try {
      solar = lunarToSolar(local.year, local.month, local.day, birth.lunarLeap);
    } catch (e) {
      return {
        party: party as 'A' | 'B', name: person.name, gender, input: birth, config,
        civil: local, effectiveCivil: local, warnings: [], configNotes,
        error: `农历日期非法：${e instanceof Error ? e.message : String(e)}`,
      };
    }
  }
  const civil: CivilDateTime = { ...local, ...solar };
  const location = {
    lat: birth.location.lat,
    lon: birth.location.lon,
    ianaTz: birth.location.ianaTz,
    precision: birth.location.precision,
    tzOverrideOffsetMinutes: birth.location.tzOverrideOffsetMinutes,
  };
  const ts = computeTrueSolarTime(civil, location, config.dstFold);
  if (ts.resolutionError) {
    return {
      party: party as 'A' | 'B', name: person.name, gender, input: birth, config,
      civil, effectiveCivil: civil, warnings: [], configNotes,
      error: `${ts.resolutionError.status}：${ts.resolutionError.warning ?? '该时刻无法解析时区'}`,
    };
  }
  const trueSolar = ts.result!;
  // 轨 A 唯一输入：由 UtcInstant + UTC+8 得到，绝不拼接真太阳时的时分到当地民用日期
  // （与 apps/web/src/engine.ts 严格同口径）
  const utc8WallClock = pseudoUtcMsToCivil(trueSolar.utcInstant + 8 * 3_600_000);
  // useTrueSolar=true 且 trueSolarAffectsDate=false 时退回 civil，仅展示真太阳时双轨
  const effectiveCivil: CivilDateTime = config.useTrueSolar && config.trueSolarAffectsDate
    ? trueSolar.trueSolarWallClock
    : civil;

  const calendar = getCalendarSnapshot(utc8WallClock);
  const baziOptions: BaziOptions = {
    yearDivide: config.yearDivide as BaziOptions['yearDivide'],
    ziHourRule: config.ziHourRule as BaziOptions['ziHourRule'],
    lateZiStemRule: config.lateZiStemRule as BaziOptions['lateZiStemRule'],
    luckStartMethod: config.luckStartMethod as BaziOptions['luckStartMethod'],
    astroUtc8: utc8WallClock,
  };
  const bazi = computeBazi(effectiveCivil, chartGender, baziOptions);

  const currentYear = new Date().getFullYear();
  let zwds;
  try {
    zwds = computeZwds(effectiveCivil, chartGender, currentYear, {
      lunarOrigin: config.zwdsLunarOrigin,
      ziHourRule: config.zwdsZiHourRule,
      civilWallClock: civil,
      trueSolarCivil: trueSolar.trueSolarWallClock,
      astroUtc8: utc8WallClock,
    });
  } catch {
    zwds = undefined;
  }

  const warnings = [...trueSolar.boundaryWarnings];
  try {
    const termBoundary = getSolarTermBoundary(utc8WallClock);
    appendSolarTermWarning(warnings, termBoundary, SOLAR_TERM_THRESHOLD_MINUTES);
  } catch {
    // 节气边界不可用时忽略
  }

  return {
    party: party as 'A' | 'B',
    name: person.name,
    gender,
    input: birth,
    config,
    civil,
    trueSolar,
    effectiveCivil,
    calendar,
    bazi,
    zwds,
    warnings,
    configNotes,
  };
}
