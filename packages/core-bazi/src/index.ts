/**
 * @armiloom/core-bazi —— 四柱、十神、Slot(role)、独立合化判定、起运双口径、反推候选集。
 *
 * 既有导出（FiveElement / BaziPillar / BaziChart / buildBaziSignals / computeBazi）保持不变；
 * 新增：子时三态与晚子时干两态、合化判定、大运序列、胎元命宫身宫、反推公历。
 */
export type {
  AuxiliarySlot,
  AuxiliarySlots,
  BaziChart,
  BaziOptions,
  BaziPillar,
  BaziSlot,
  FiveElement,
  LateZiStemRule,
  LuckPillar,
  LuckStartInfo,
  LuckStartMethod,
  ReverseCandidate,
  ResolvedBaziChart,
  SlotRole,
  TransformResult,
  YearDivide,
  ZiHourRule,
} from './types';
export { DAY_MASTER_STRENGTH_NOTE } from './types';

export { computeBazi } from './chart';
export { buildBaziSignals } from './signals';
export { analyzeTransforms } from './transforms';
export { computeAuxiliary } from './auxiliary';
export { buildLuckPillars, computeLuckStart, isForwardLuck } from './luck';
export { reverseInferSolarDate } from './reverse';
export {
  DEFAULT_LATE_ZI_STEM_RULE,
  DEFAULT_ZI_HOUR_RULE,
  isLateZi,
  resolveZiHour,
  type ZiHourResolution,
} from './zi-hour';
export { DEFAULT_LUCK_START_METHOD } from './luck';
export {
  BRANCHES,
  COMBINE_PAIRS,
  STEMS,
  branchIndexOf,
  elementOfBranch,
  elementOfStem,
  ratHourStem,
  sixtyIndexOf,
  stemIndexOf,
  tigerMonthStem,
} from './ganzhi';
