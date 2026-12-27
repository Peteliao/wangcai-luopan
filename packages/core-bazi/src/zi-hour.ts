/**
 * 子时三态与晚子时干两态（第 1 批审查修正版）。
 *
 * 规则表（23:00-23:59 晚子时）：
 * | 规则 | 日柱 | 时干 |
 * | SPLIT_23_00 | 留当日（00:00 才切日柱） | 由 lateZiStemRule 决定：EARLY=当日日干、LATE=次日日干 |
 * | WHOLE_AT_23 | 切次日（23:00 换日柱） | 必须取次日日干 |
 * | WHOLE_AT_00 | 留当日（00:00 换日柱） | 必须取当日日干 |
 * 00:00-22:59 三态一致：日柱为当日柱，时干取当日日干（五鼠遁）。
 */
import type { CivilDateTime } from '../../core-time/src/types';
import type { BaziOptions, LateZiStemRule, ZiHourRule } from './types';

export const DEFAULT_ZI_HOUR_RULE: ZiHourRule = 'SPLIT_23_00';
/** 默认取晚子时干（次日日干），与既有 tyme4ts 输出一致，保证向后兼容 */
export const DEFAULT_LATE_ZI_STEM_RULE: LateZiStemRule = 'LATE_STEM';

export interface ZiHourResolution {
  /** 实际用于日柱/时柱干支推算的民用时刻 */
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
 * 解析子时口径，给出真正用于日柱/时柱干支推算的民用时刻。
 * - SPLIT_23_00 / WHOLE_AT_00：日柱留当日，时支为子（hour=0）。
 * - WHOLE_AT_23：日柱切次日，时支为次日早子（hour=0）。
 */
export function resolveZiHour(civil: CivilDateTime, options?: BaziOptions): ZiHourResolution {
  const rule = options?.ziHourRule ?? DEFAULT_ZI_HOUR_RULE;
  const lateZiApplied = isLateZi(civil);
  if (!lateZiApplied) {
    return { effectiveCivil: { ...civil }, rule, lateZiApplied };
  }
  if (rule === 'WHOLE_AT_23') {
    const nd = civilDayShift(civil, 1);
    return {
      effectiveCivil: { ...civil, ...nd, hour: 0, minute: civil.minute, second: civil.second },
      rule,
      lateZiApplied,
    };
  }
  // SPLIT_23_00 / WHOLE_AT_00：日柱留当日，仅把时支视作子时
  return {
    effectiveCivil: { ...civil, hour: 0 },
    rule,
    lateZiApplied,
  };
}

/**
 * 晚子时时干取哪一天的日干。
 * - SPLIT_23_00：EARLY_STEM 取当日日干、LATE_STEM 取次日日干。
 * - WHOLE_AT_23：必须取次日日干。
 * - WHOLE_AT_00：必须取当日日干。
 * nextDayStemIdx 缺省时以 effectiveDayStemIdx 兜底（保持既有调用兼容）。
 */
export function lateZiHourStemSource(
  rule: ZiHourRule,
  lateZiStemRule: LateZiStemRule,
  currentDayStemIdx: number,
  effectiveDayStemIdx: number,
  nextDayStemIdx: number = effectiveDayStemIdx,
): number {
  if (rule === 'SPLIT_23_00') {
    return lateZiStemRule === 'EARLY_STEM' ? currentDayStemIdx : nextDayStemIdx;
  }
  if (rule === 'WHOLE_AT_23') return nextDayStemIdx;
  return currentDayStemIdx;
}
