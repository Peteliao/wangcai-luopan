import { getEquationOfTimeMinutes } from './eot';
import { resolveHistoricalTz } from './historical-tz';
import {
  BoundaryWarning, CivilDateTime, pseudoUtcMsToCivil,
  TimeLocation, TrueSolarResult,
} from './types';

const sameCalendarDay = (a: CivilDateTime, b: CivilDateTime) =>
  a.year === b.year && a.month === b.month && a.day === b.day;

/** 地支时辰索引：0=子(23:00-00:59) .. 11=亥(21:00-22:59) */
export function hourBranchIndex(dt: CivilDateTime): number {
  return Math.floor(((dt.hour + 1) % 24) / 2);
}

/** 距最近时辰交界（奇数点整）的最小分钟数 */
function distanceToNearestHourBranchMinutes(dt: CivilDateTime): number {
  const totalMin = dt.hour * 60 + dt.minute + dt.second / 60;
  // 交界点位于 60, 180, 300, ..., 1380（即奇数点 1,3,...,23）
  const mod = ((totalMin - 60) % 120 + 120) % 120;
  return Math.min(mod, 120 - mod);
}

/** 距最近 00:00 换日边界的最小分钟数 */
function distanceToMidnightMinutes(dt: CivilDateTime): number {
  const totalMin = dt.hour * 60 + dt.minute + dt.second / 60;
  return Math.min(totalMin, 1440 - totalMin);
}

/**
 * 轨 B 计算入口：
 * • 严格采用天文恒等式 LMST = UTC + lon*4min, TST = LMST + EoT
 * • 不依赖任何静态 standardMeridian 映射，免疫历史标准时区变更（如台湾日治 UTC+9）
 * • 返回 CivilDateTime 无时区墙上钟，严禁把真太阳时塞进 epoch
 */
export function computeTrueSolarTime(
  civil: CivilDateTime,
  location: TimeLocation,
  dstFold?: 0 | 1,
): { result?: TrueSolarResult; resolutionError?: { status: string; warning?: string; candidatesCount: number } } {
  const res = resolveHistoricalTz(civil, location, dstFold);
  if (!res.selected) {
    return {
      resolutionError: {
        status: res.status,
        warning: res.warning,
        candidatesCount: res.candidates.length,
      },
    };
  }

  const cand = res.selected;
  const eotMinutes = getEquationOfTimeMinutes(cand.utcInstant);

  const standardWallClock = pseudoUtcMsToCivil(cand.utcInstant + cand.standardOffsetMinutes * 60_000);
  const lmstPseudoMs = cand.utcInstant + location.lon * 4 * 60_000;
  const tstPseudoMs = lmstPseudoMs + eotMinutes * 60_000;
  const trueSolarWallClock = pseudoUtcMsToCivil(tstPseudoMs);

  const longitudeDeltaMinutes = location.lon * 4 - cand.standardOffsetMinutes;
  const crossDayVsCivil = !sameCalendarDay(trueSolarWallClock, civil);
  const crossDayVsStandard = !sameCalendarDay(trueSolarWallClock, standardWallClock);
  const crossHourBranch = hourBranchIndex(trueSolarWallClock) !== hourBranchIndex(standardWallClock);

  const threshold = location.precision === 'CITY' ? 30 : 15;
  const boundaryWarnings: BoundaryWarning[] = [];

  if (res.status === 'AMBIGUOUS_DST_TIME') {
    boundaryWarnings.push({
      kind: 'AMBIGUOUS_DST_TIME',
      affectedSystems: ['BAZI', 'ZWDS'],
      suggestion: res.warning ?? '位于回拨重复时刻，请确认 dstFold。',
    });
  }

  const branchDist = distanceToNearestHourBranchMinutes(trueSolarWallClock);
  if (branchDist < threshold) {
    boundaryWarnings.push({
      kind: 'HOUR_BRANCH',
      deltaMinutes: Number(branchDist.toFixed(1)),
      thresholdMinutes: threshold,
      affectedSystems: ['BAZI', 'ZWDS'],
      suggestion: `真太阳时距时辰交界仅约 ${branchDist.toFixed(1)} 分钟，建议核对出生记录或结合往事定盘。`,
    });
  }

  const dayDist = distanceToMidnightMinutes(trueSolarWallClock);
  if (crossDayVsStandard || dayDist < threshold) {
    boundaryWarnings.push({
      kind: 'DAY_ROLLOVER',
      deltaMinutes: Number(dayDist.toFixed(1)),
      thresholdMinutes: threshold,
      affectedSystems: ['BAZI', 'ZWDS'],
      suggestion: crossDayVsStandard
        ? '真太阳时相对当地标准时已跨日，请留意八字与紫微的 trueSolarAffectsDate 开关口径。'
        : `真太阳时距 00:00 换日边界仅约 ${dayDist.toFixed(1)} 分钟，请留意换日规则差异。`,
    });
  }

  if (location.lat < 0) {
    boundaryWarnings.push({
      kind: 'SOUTHERN_HEMISPHERE',
      affectedSystems: ['BAZI', 'ZWDS'],
      suggestion: '出生地位于南半球：月令与节气含义按天文计算，但传统命理对南半球无定论（实验性口径），请仅作参考。',
    });
  }

  return {
    result: {
      utcInstant: cand.utcInstant,
      appliedOffsetMinutes: cand.appliedOffsetMinutes,
      standardOffsetMinutes: cand.standardOffsetMinutes,
      dstOffsetMinutes: cand.dstOffsetMinutes,
      longitudeDeltaMinutes: Number(longitudeDeltaMinutes.toFixed(2)),
      eotMinutes: Number(eotMinutes.toFixed(2)),
      civilWallClock: civil,
      standardWallClock,
      trueSolarWallClock,
      crossDayVsCivil,
      crossDayVsStandard,
      crossHourBranch,
      tzSource: cand.source,
      dstAnomaly: res.status === 'AMBIGUOUS_DST_TIME' ? 'AMBIGUOUS_DST_TIME' : undefined,
      boundaryWarnings,
      precisionNote: '约（EoT 误差约 ±30 秒；受出生地实际经纬度与出生记录精度影响）',
    },
  };
}

export interface SolarTermBoundaryInfo {
  nearestTermName: string;
  minutesToNearest: number;
}

/**
 * 节气临界预警统一出口（架构方案 §三：节气判定走轨 A 当地标准时间）。
 * 由 core-calendar 计算临界信息后传入，避免 core-time 反向依赖 core-calendar。
 */
export function appendSolarTermWarning(
  warnings: BoundaryWarning[],
  info: SolarTermBoundaryInfo,
  thresholdMinutes: number,
): boolean {
  if (info.minutesToNearest >= thresholdMinutes) return false;
  warnings.push({
    kind: 'SOLAR_TERM',
    deltaMinutes: Number(info.minutesToNearest.toFixed(1)),
    thresholdMinutes,
    affectedSystems: ['BAZI', 'ZWDS'],
    suggestion: `出生时刻距「${info.nearestTermName}」交节仅约 ${info.minutesToNearest.toFixed(1)} 分钟，年柱与月柱的归属可能因取整方向不同而变化，建议核对出生记录后再定盘。`,
  });
  return true;
}
