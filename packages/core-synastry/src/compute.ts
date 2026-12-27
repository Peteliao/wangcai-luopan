import { resolveSynastryPerson, DEFAULT_SHARED_CONFIG } from './resolve-person';
import { buildBaziSynastry } from './bazi-synastry';
import { buildZwdsSynastry } from './zwds-synastry';
import { computePeriodSync } from './period-sync';
import { buildDimensions } from './dimensions';
import { buildSynastrySignals, buildSynastryFacts } from './signals';
import { buildCoupleNamingContext } from './naming';
import type { AggregatedWarning, CoupleInput, SynastryResult } from './types';

export interface ComputeSynastryOptions {
  /** 默认当前年份 */
  fromYear?: number;
  /** 默认 20 年（10–30 可调） */
  yearsAhead?: number;
}

/**
 * 双人合盘主入口：A、B 各自独立走 core-time/calendar/bazi/zwds 管道后交叉推算。
 * 纯函数、确定性（除 generatedAt），可在主线程或 Web Worker 中运行。
 */
export function computeSynastry(input: CoupleInput, options: ComputeSynastryOptions = {}): SynastryResult {
  const shared = { ...DEFAULT_SHARED_CONFIG, ...input.sharedConfig };
  const resolvedA = resolveSynastryPerson('A', input.personA, shared);
  const resolvedB = resolveSynastryPerson('B', input.personB, shared);
  if (resolvedA.error) throw new Error(`PERSON_A_ERROR: ${resolvedA.error}`);
  if (resolvedB.error) throw new Error(`PERSON_B_ERROR: ${resolvedB.error}`);
  if (!resolvedA.bazi || !resolvedB.bazi) throw new Error('SYNASTRY_BAZI_UNAVAILABLE');

  const warnings: AggregatedWarning[] = [];
  for (const w of resolvedA.warnings) {
    warnings.push({ party: 'A', kind: w.kind, suggestion: w.suggestion, deltaMinutes: w.deltaMinutes, thresholdMinutes: w.thresholdMinutes });
  }
  for (const w of resolvedB.warnings) {
    warnings.push({ party: 'B', kind: w.kind, suggestion: w.suggestion, deltaMinutes: w.deltaMinutes, thresholdMinutes: w.thresholdMinutes });
  }
  for (const note of [...resolvedA.configNotes, ...resolvedB.configNotes]) {
    warnings.push({ party: 'CROSS', kind: 'CONFIG_NOTE', suggestion: note });
  }

  const cfgA = resolvedA.config;
  const cfgB = resolvedB.config;
  const sameDayDivide = cfgA.ziHourRule === cfgB.ziHourRule && cfgA.yearDivide === cfgB.yearDivide;
  const sameLunarOrigin = cfgA.zwdsLunarOrigin === cfgB.zwdsLunarOrigin;
  const sameZiHourRule = cfgA.ziHourRule === cfgB.ziHourRule && cfgA.zwdsZiHourRule === cfgB.zwdsZiHourRule;
  if (!sameDayDivide || !sameLunarOrigin || !sameZiHourRule) {
    warnings.push({
      party: 'CROSS',
      kind: 'CONFIG_MISMATCH',
      suggestion: '双方采用的换日/农历/子时口径不完全一致，对比结论时请留意口径差异，必要时统一口径后重算。',
    });
  }
  const configConsistency = {
    sameDayDivide, sameLunarOrigin, sameZiHourRule,
    note: sameDayDivide && sameLunarOrigin && sameZiHourRule
      ? '双方采用一致的换日、农历与子时口径。'
      : '双方存在口径差异，已在结果顶部提示受影响方与差异项。',
  };

  const bazi = buildBaziSynastry(resolvedA.bazi, resolvedB.bazi, input.relationshipMode, { zodiacAuxiliary: input.options?.zodiacAuxiliary });
  const zwds = buildZwdsSynastry(resolvedA.zwds, resolvedB.zwds, {
    natalMutagenCross: input.options?.natalMutagenCross ?? true,
    palaceStemFly: input.options?.palaceStemFly ?? false,
    starMirror: input.options?.starMirror ?? true,
  });

  const fromYear = options.fromYear ?? new Date().getFullYear();
  const yearsAhead = Math.max(10, Math.min(30, options.yearsAhead ?? 20));
  const periodSync = computePeriodSync(resolvedA, resolvedB, fromYear, fromYear + yearsAhead - 1);
  const dimensions = buildDimensions(bazi, zwds, periodSync);
  const signals = buildSynastrySignals(bazi, zwds, periodSync, input.relationshipMode);
  const namingContext = buildCoupleNamingContext(resolvedA, resolvedB);

  return {
    input,
    resolvedA,
    resolvedB,
    warnings,
    configConsistency,
    bazi,
    zwds,
    dimensions,
    periodSync,
    signals,
    namingContext,
    heuristicNote: '所有合盘评分、六维画像与周期窗口均为离线确定性启发式参考，非确定预测；关系走向取决于现实沟通与双方意愿。',
    generatedAt: new Date().toISOString(),
  };
}

export { buildSynastryFacts };

/** 供 UI/规则层直接调用：扫描候选日期 */

