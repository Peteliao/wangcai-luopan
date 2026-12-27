/**
 * 子时三态与晚子时干两态。
 *
 * 规则表（23:00-23:59 晚子时）：
 * | 规则 | 日柱 | 时干 |
 * | SPLIT_23_00 | 次日柱（23:00 换日柱） | 由 lateZiStemRule 决定：EARLY=当日日干、LATE=次日日干 |
 * | WHOLE_AT_23 | 次日柱（23:00 换日柱） | 当日日干（子时整块 23:00-00:59 归当前日） |
 * | WHOLE_AT_00 | 当日柱（00:00 换日柱） | 当日日干（子时整块归当前日） |
 * 00:00-22:59 三态一致：日柱为当日柱，时干取当日日干（五鼠遁）。
 */
import type { CivilDateTime } from '../../core-time/src/types';
import type { BaziOptions, LateZiStemRule, ZiHourRule } from './types';

export const DEFAULT_ZI_HOUR_RULE: ZiHourRule = 'SPLIT_23_00';
/** 默认取晚子时干（次日日干），与既有 tyme4ts 输出完全一致，保证向后兼容 */
export const DEFAULT_LATE_ZI_STEM_RULE: LateZiStemRule = 'LATE_STEM';

export interface ZiHourResolution {
  /** 实际用于推算干支的民用时刻（晚子时会前移到次日早子时） */
  effectiveCivil: CivilDateTime;
  rule: ZiHourRule;
  /** 是否落入晚子时（23:00-23:59）并启用了子时特别处理 */
  lateZiApplied: boolean;
}

function civilDayShift(civil: CivilDateTime, days: number): { year: number; month: number; day: number } {
  const d = new Date(Date.UTC(civil.year, civil.month - 1, civil.day + days));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

/** 是否晚子时（23:00-23:59） */
export function isLateZi(civil: CivilDateTime): boolean {
  return civil.hour === 23;
}

/**
 * 解析子时口径，给出真正用于干支推算的民用时刻。
 * SPLIT_23_00 / WHOLE_AT_23：23:00-23:59 归次日早子时（日柱换为次日柱）。
 * WHOLE_AT_00：23:00-23:59 仍属当日。
 */
export function resolveZiHour(civil: CivilDateTime, options?: BaziOptions): ZiHourResolution {
  const rule = options?.ziHourRule ?? DEFAULT_ZI_HOUR_RULE;
  const lateZiApplied = isLateZi(civil);
  if (!lateZiApplied) {
    return { effectiveCivil: { ...civil }, rule, lateZiApplied };
  }
  if (rule === 'WHOLE_AT_00') {
    // 子时整块归当前日：干支按当日早子时（00:00-00:59）推算
    return {
      effectiveCivil: { ...civil, hour: 0 },
      rule,
      lateZiApplied,
    };
  }
  // SPLIT_23_00 / WHOLE_AT_23：23:00 换日柱，晚子时归次日早子时
  const nd = civilDayShift(civil, 1);
  return {
    effectiveCivil: { year: nd.year, month: nd.month, day: nd.day, hour: 0, minute: civil.minute, second: civil.second },
    rule,
    lateZiApplied,
  };
}

/**
 * 晚子时时干取哪一天的日干。
 * - SPLIT_23_00：子时分割派，EARLY_STEM 取当日日干、LATE_STEM 取次日日干（即换日后的日干）。
 * - WHOLE_AT_23 / WHOLE_AT_00：子时整块归当前日，时干恒取当日日干。
 */
export function lateZiHourStemSource(
  rule: ZiHourRule,
  lateZiStemRule: LateZiStemRule,
  currentDayStemIdx: number,
  effectiveDayStemIdx: number,
): number {
  if (rule === 'SPLIT_23_00') {
    return lateZiStemRule === 'EARLY_STEM' ? currentDayStemIdx : effectiveDayStemIdx;
  }
  return currentDayStemIdx;
}
