import { describe, expect, it } from 'vitest';
import { loadKnownDiffs, runCrossCheck } from './cross-check';
import { findKnownDiff } from './known-diffs.schema';

describe('cross-check-zwds · 1900–2100 全量交叉对拍', () => {
  it(
    '覆盖 ≥73000 天且不存在未登记的 CRITICAL 差异',
    async () => {
      const stats = await runCrossCheck();
      const known = loadKnownDiffs();

      const bySeverity = { CRITICAL: 0, MAJOR: 0, MINOR: 0 } as Record<string, number>;
      for (const m of stats.mismatches) bySeverity[m.severity] = (bySeverity[m.severity] ?? 0) + 1;

      const unregisteredCritical = stats.mismatches.filter(
        m => m.severity === 'CRITICAL' && !findKnownDiff(known, m.date, m.field),
      );

      const summary = [
        '[cross-check] 覆盖天数 =', stats.days,
        '| 年份跨度 =', stats.years,
        '| 比较点 =', stats.compared,
        '| 八字柱比较 =', stats.stats.baziPillarChecks,
        '| 完整四柱采样 =', stats.stats.fullPillarChecks,
        `(每 ${stats.stats.fullPillarSampleEvery} 天一次)`,
        '| 农历校验 =', stats.stats.lunarChecks,
        '| 节气基准校验 =', stats.stats.solarTermChecks,
        '| iztro 宫盘校验 =', stats.stats.iztroPalaceChecks,
        '| 晚子时天数 =', stats.stats.lateZiDays,
        '| 差异 CRITICAL =', bySeverity.CRITICAL,
        'MAJOR =', bySeverity.MAJOR,
        'MINOR =', bySeverity.MINOR,
        '| 未登记 CRITICAL =', unregisteredCritical.length,
      ].join(' ');
      console.log(summary);

      if (stats.mismatches.length > 0) {
        console.log('[cross-check] 前 20 条差异样例：');
        for (const m of stats.mismatches.slice(0, 20)) {
          console.log(`  ${m.severity} ${m.date} ${m.field} expected=${m.expected} actual=${m.actual}`);
        }
      }

      // 防假绿灯：断言覆盖天数下限
      expect(stats.days).toBeGreaterThanOrEqual(73_000);
      expect(stats.years).toBe(201);
      expect(stats.stats.baziPillarChecks).toBeGreaterThan(0);
      expect(stats.stats.lunarChecks).toBeGreaterThan(0);
      expect(stats.stats.solarTermChecks).toBeGreaterThanOrEqual(7);

      // 未登记的 CRITICAL 差异直接 fail CI（架构方案.md §八.1）
      expect(unregisteredCritical.map(m => `${m.date} ${m.field}`)).toEqual([]);
    },
    180_000,
  );
});