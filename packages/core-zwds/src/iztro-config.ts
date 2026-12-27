import { astro } from 'iztro';
import type { ZiHourRule } from '../../core-bazi/src/types';

/**
 * iztro 单盘配置（v2.1 审查修正）：
 * 不再调用全局 `astro.config()` 污染单例，全部改为 `astro.withOptions({ ..., config })`。
 * - yearDivide/horoscopeDivide: 'exact'（立春），与 core-bazi 年柱一致
 * - dayDivide: WHOLE_AT_23 → 'forward'（晚子时算来日）；
 *             SPLIT_23_00 / WHOLE_AT_00 → 'current'（晚子时算当日，不静默进位）
 */
export function dayDivideOf(rule?: ZiHourRule): 'current' | 'forward' {
  return rule === 'WHOLE_AT_23' ? 'forward' : 'current';
}

export function iztroConfigOf(rule?: ZiHourRule) {
  return {
    yearDivide: 'exact' as const,
    horoscopeDivide: 'exact' as const,
    dayDivide: dayDivideOf(rule),
  };
}

export function withIztroOptions(
  params: Omit<Parameters<typeof astro.withOptions>[0], 'config'> & { ziHourRule?: ZiHourRule },
): ReturnType<typeof astro.withOptions> {
  const { ziHourRule, ...rest } = params;
  return astro.withOptions({ ...rest, config: iztroConfigOf(ziHourRule) } as Parameters<typeof astro.withOptions>[0]);
}

/** @deprecated 保留导出向后兼容；新代码应使用 withIztroOptions，禁止修改 iztro 全局配置 */
export function ensureIztroYearDivide(): void {
  // no-op：全局单例不再被污染
}
