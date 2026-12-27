/**
 * core-bazi 公共类型定义。
 * 说明：新增字段一律可选，保证既有 BaziChart 对象字面量（如 core-rules 的测试夹具）仍可编译。
 */
import type { CivilDateTime } from '../../core-time/src/types';
export type FiveElement = '木' | '火' | '土' | '金' | '水';

/** 柱位角色：本命柱 / 大运 / 流年 / 流月 / 流日 / 辅助（胎元·命宫·身宫） */
export type SlotRole = 'NATAL' | 'LUCK_DECADE' | 'FLOW_YEAR' | 'FLOW_MONTH' | 'FLOW_DAY' | 'AUX';

/** 子时三态 */
export type ZiHourRule = 'SPLIT_23_00' | 'WHOLE_AT_23' | 'WHOLE_AT_00';

/** 晚子时（23:00-23:59）时干两态 */
export type LateZiStemRule = 'EARLY_STEM' | 'LATE_STEM';

/** 起运折算口径 */
export type LuckStartMethod = '3D_1Y' | '365.2422';

/** 年柱分界：立春 / 农历正月初一 */
export type YearDivide = 'LI_CHUN' | 'LUNAR_NEW_YEAR';

export interface BaziOptions {
  /** 默认 'LI_CHUN' */
  yearDivide?: YearDivide;
  /** 默认 'SPLIT_23_00' */
  ziHourRule?: ZiHourRule;
  /** 默认 'LATE_STEM'（与既有 tyme4ts 输出一致，向后兼容） */
  lateZiStemRule?: LateZiStemRule;
  /** 默认 '3D_1Y' */
  luckStartMethod?: LuckStartMethod;
  /** 轨 A（UTC+8 绝对时刻墙上钟）：年柱/月柱/起运唯一输入；缺省回退原输入保兼容 */
  astroUtc8?: CivilDateTime;
}

export interface BaziPillar {
  name: '年柱' | '月柱' | '日柱' | '时柱';
  stem: string;
  branch: string;
  stemElement: FiveElement;
  branchElement: FiveElement;
  tenGod: string;
  hiddenStems: string[];
  nayin: string;
}

export interface TransformResult {
  /** 合化的两天干，如 ['甲','己']（己土克甲木） */
  pair: [string, string];
  /** 化出的格局类型 */
  type: '化食神' | '化伤官' | '化财' | '化官' | '化印';
  /** SUCCESS=成立；BOUND=合而不化；FAILED=不成 */
  status: 'SUCCESS' | 'BOUND' | 'FAILED';
  confidence: 'CONSENSUS' | 'DEBATED' | 'EXPERIMENTAL';
  /** 简短中文说明，如「月令不透、日主不扶」 */
  note: string;
}

export interface LuckPillar {
  /** 1 起算的大运序号 */
  index: number;
  role: 'LUCK_DECADE';
  stem: string;
  branch: string;
  /** 相对日主的十神 */
  tenGod: string;
  startAge: number;
  endAge: number;
  /** 'YYYY-MM-DD' */
  startSolar: string;
}

export interface AuxiliarySlot {
  stem: string;
  branch: string;
  /** 胎元/命宫/身宫均归 AUX */
  role?: 'AUX';
}

export interface AuxiliarySlots {
  /** 胎元：月干进一位、月支进三位 */
  taiyuan: AuxiliarySlot;
  /** 命宫：寅起正月顺数至生月，逆数生时所在宫 */
  minggong: AuxiliarySlot;
  /** 身宫：寅起正月顺数至生月，顺数生时所在宫 */
  shengong: AuxiliarySlot;
}

export interface BaziSlot {
  role: SlotRole;
  /** 柱位名称，如 年柱 / 大运一 / 胎元 */
  name: string;
  stem: string;
  branch: string;
  tenGod?: string;
}

export interface ReverseCandidate {
  solar: { year: number; month: number; day: number; hour: number; minute: number };
  /** 年月日时干支 */
  pillars: string[];
  /** 0..1 */
  confidence: number;
  note: string;
}

export interface LuckStartInfo {
  years: number;
  months: number;
  days: number;
  /** 'YYYY-MM-DD' */
  startSolar: string;
  /** 顺行 / 逆行 */
  forward: boolean;
}

export interface BaziChart {
  pillars: BaziPillar[];
  dayMaster: { stem: string; element: FiveElement };
  elementScores: Record<FiveElement, number>;
  usefulElements: FiveElement[];
  /** 启发式参考：旺衰量化非定论 */
  dayMasterStrength: 'STRONG' | 'WEAK' | 'BALANCED';
  luckStart: LuckStartInfo;
  tenGodCounts: Record<string, number>;
  /* ---- 新增字段（可选，既有字面量仍可编译） ---- */
  transforms?: TransformResult[];
  luckPillars?: LuckPillar[];
  auxiliary?: AuxiliarySlots;
  ziHourRule?: ZiHourRule;
  lateZiStemRule?: LateZiStemRule;
  luckStartMethod?: LuckStartMethod;
  yearDivide?: YearDivide;
  slots?: BaziSlot[];
  /** 旺衰说明（启发式参考） */
  dayMasterStrengthNote?: string;
  /** 喜神 / 用神（语义化别名，与 usefulElements 一致；供合盘等下游消费） */
  favorableElements?: FiveElement[];
  /** 忌神（启发式：五行得分较高且不在喜用集合中的元素） */
  unfavorableElements?: FiveElement[];
  /** 调候倾向：COOL 偏寒需暖 / WARM 偏暖需润 / NEUTRAL 中和 */
  climateHint?: 'COOL' | 'WARM' | 'NEUTRAL';
  /** 调候用神（启发式） */
  climateUseful?: FiveElement;
}

/** computeBazi 的返回类型：新字段均为必填 */
export interface ResolvedBaziChart extends BaziChart {
  transforms: TransformResult[];
  luckPillars: LuckPillar[];
  auxiliary: AuxiliarySlots;
  ziHourRule: ZiHourRule;
  lateZiStemRule: LateZiStemRule;
  luckStartMethod: LuckStartMethod;
  yearDivide: YearDivide;
  slots: BaziSlot[];
  dayMasterStrengthNote: string;
}

/** 旺衰量化的口径说明（启发式参考） */
export const DAY_MASTER_STRENGTH_NOTE =
  '日主旺衰为启发式参考：按五行得分与十神分布加权估算，非定论，与格局判定并列展示。';
