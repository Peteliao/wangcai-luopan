/**
 * 四柱排盘主流程。
 *
 * 口径默认值（与既有实现保持向后兼容）：
 * - yearDivide = 'LI_CHUN'（立春换年柱）
 * - ziHourRule = 'SPLIT_23_00'（23:00 换日柱，子时分割）
 * - lateZiStemRule = 'LATE_STEM'（晚子时时干取次日日干，与 tyme4ts 既有输出一致）
 * - luckStartMethod = '3D_1Y'（三天折一年）
 */
import { EightChar, HeavenStem, SolarTime, SixtyCycle } from 'tyme4ts';
import type { CivilDateTime } from '../../core-time/src/types';
import { elementOfBranch, elementOfStem, ratHourStem, sixtyIndexOf, stemIndexOf } from './ganzhi';
import { DEFAULT_LATE_ZI_STEM_RULE, DEFAULT_ZI_HOUR_RULE, lateZiHourStemSource, resolveZiHour } from './zi-hour';
import { computeAuxiliary } from './auxiliary';
import { analyzeTransforms } from './transforms';
import { DEFAULT_LUCK_START_METHOD, buildLuckPillars, computeLuckStart } from './luck';
import {
  DAY_MASTER_STRENGTH_NOTE,
  type BaziChart,
  type BaziOptions,
  type BaziPillar,
  type BaziSlot,
  type FiveElement,
  type ResolvedBaziChart,
  type YearDivide,
} from './types';

const ELEMENTS: FiveElement[] = ['木', '火', '土', '金', '水'];
const GENERATES: Record<FiveElement, FiveElement> = { 木: '火', 火: '土', 土: '金', 金: '水', 水: '木' };
const OVERCOMES: Record<FiveElement, FiveElement> = { 木: '土', 土: '水', 水: '火', 火: '金', 金: '木' };

const DEFAULT_YEAR_DIVIDE: YearDivide = 'LI_CHUN';

function buildPillar(name: BaziPillar['name'], cycle: SixtyCycle, dayStem: HeavenStem): BaziPillar {
  const stem = cycle.getHeavenStem();
  const branch = cycle.getEarthBranch();
  const hidden = branch.getHideHeavenStems().map((h) => h.getHeavenStem().getName());
  return {
    name,
    stem: stem.getName(),
    branch: branch.getName(),
    stemElement: elementOfStem(stem.getIndex()),
    branchElement: elementOfBranch(branch.getIndex()),
    tenGod: stem.getTenStar(dayStem).getName(),
    hiddenStems: hidden,
    nayin: cycle.getSound().getName(),
  };
}

export function computeBazi(
  solarCivil: CivilDateTime,
  gender: 'MALE' | 'FEMALE',
  options?: BaziOptions,
): ResolvedBaziChart {
  const yearDivide = options?.yearDivide ?? DEFAULT_YEAR_DIVIDE;
  const ziHourRule = options?.ziHourRule ?? DEFAULT_ZI_HOUR_RULE;
  const lateZiStemRule = options?.lateZiStemRule ?? DEFAULT_LATE_ZI_STEM_RULE;
  const luckStartMethod = options?.luckStartMethod ?? DEFAULT_LUCK_START_METHOD;

  // 子时口径解析：晚子时（23:00-23:59）前移到次日早子时
  const resolved = resolveZiHour(solarCivil, options);
  const effective = resolved.effectiveCivil;
  const solarTime = SolarTime.fromYmdHms(
    effective.year,
    effective.month,
    effective.day,
    effective.hour,
    effective.minute,
    effective.second,
  );
  const lunarHour = solarTime.getLunarHour();
  const ec: EightChar = lunarHour.getEightChar();
  const dayStem = ec.getDay().getHeavenStem();

  // 年柱：立春换年柱 或 农历正月初一换年柱
  // 农历年干支：农历年号 Y 的六十甲子索引为 (Y - 4) mod 60（1984 年为甲子年，索引 0）
  let yearCycle = ec.getYear();
  if (yearDivide === 'LUNAR_NEW_YEAR') {
    const lunarYearNum = lunarHour.getLunarDay().getLunarMonth().getLunarYear().getYear();
    yearCycle = SixtyCycle.fromIndex(((lunarYearNum - 4) % 60 + 60) % 60);
  }

  // 时柱：晚子时时干按 lateZiStemRule 取当日或次日日干
  let hourCycle = ec.getHour();
  if (resolved.lateZiApplied) {
    const civilDayTime = SolarTime.fromYmdHms(solarCivil.year, solarCivil.month, solarCivil.day, 0, 0, 0);
    const civilDayStem = civilDayTime.getLunarHour().getEightChar().getDay().getHeavenStem();
    const sourceIdx = lateZiHourStemSource(
      ziHourRule,
      lateZiStemRule,
      civilDayStem.getIndex(),
      dayStem.getIndex(),
    );
    hourCycle = SixtyCycle.fromIndex(sixtyIndexOf(ratHourStem(sourceIdx), 0));
  }

  const pillars: BaziPillar[] = [
    buildPillar('年柱', yearCycle, dayStem),
    buildPillar('月柱', ec.getMonth(), dayStem),
    buildPillar('日柱', ec.getDay(), dayStem),
    buildPillar('时柱', hourCycle, dayStem),
  ];

  const elementScores: Record<FiveElement, number> = { 木: 0, 火: 0, 土: 0, 金: 0, 水: 0 };
  for (const p of pillars) {
    elementScores[p.stemElement] += 1;
    elementScores[p.branchElement] += 1;
    for (const h of p.hiddenStems) {
      const hs = HeavenStem.fromName(h);
      elementScores[elementOfStem(hs.getIndex())] += 0.5;
    }
  }

  const dayElement = elementOfStem(dayStem.getIndex());
  const tenGodCounts: Record<string, number> = {};
  const bump = (k: string, v = 1) => {
    tenGodCounts[k] = (tenGodCounts[k] ?? 0) + v;
  };
  for (const p of pillars) {
    bump(p.tenGod, 1);
    for (const h of p.hiddenStems) {
      bump(HeavenStem.fromName(h).getTenStar(dayStem).getName(), 0.5);
    }
  }
  const sumBy = (names: string[]) => names.reduce((a, n) => a + (tenGodCounts[n] ?? 0), 0);
  const resource = sumBy(['正印', '偏印']);
  const output = sumBy(['食神', '伤官']);
  const wealth = sumBy(['正财', '偏财']);
  const peer = sumBy(['比肩', '劫财']);
  const officer = sumBy(['正官', '七杀']);

  // 旺衰量化（启发式参考，非定论）
  const selfSide = elementScores[dayElement] + resource * 0.9;
  const otherSide = output * 0.8 + wealth * 0.8 + officer * 0.9;
  const dayMasterStrength: BaziChart['dayMasterStrength'] =
    selfSide > otherSide * 1.25 ? 'STRONG' : selfSide * 1.25 < otherSide ? 'WEAK' : 'BALANCED';

  const resourceEl = ELEMENTS.find((e) => GENERATES[e] === dayElement) as FiveElement;
  const outputEl = GENERATES[dayElement];
  const wealthEl = OVERCOMES[dayElement];
  const officerEl = ELEMENTS.find((e) => OVERCOMES[e] === dayElement) as FiveElement;
  const usefulElements: FiveElement[] =
    dayMasterStrength === 'WEAK'
      ? [dayElement, resourceEl]
      : dayMasterStrength === 'STRONG'
        ? [outputEl, wealthEl]
        : [outputEl, officerEl];

  // 忌神 / 调候（启发式参考，供合盘等下游消费；不改变既有字段语义）
  const unfavorableElements: FiveElement[] = ELEMENTS
    .filter((e) => !usefulElements.includes(e))
    .sort((a, b) => elementScores[b] - elementScores[a])
    .filter((e) => elementScores[e] > 0)
    .slice(0, 2);
  const monthBranch = pillars[1].branch;
  const climateHint: 'COOL' | 'WARM' | 'NEUTRAL' =
    ['亥', '子', '丑'].includes(monthBranch) ? 'COOL' : ['巳', '午', '未'].includes(monthBranch) ? 'WARM' : 'NEUTRAL';
  const climateUseful: FiveElement = climateHint === 'COOL' ? '火' : climateHint === 'WARM' ? '水' : usefulElements[0];

  // 起运：沿用出生时刻本身（与既有实现一致），双口径由 luckStartMethod 切换
  const rawSolarTime = SolarTime.fromYmdHms(
    solarCivil.year,
    solarCivil.month,
    solarCivil.day,
    solarCivil.hour,
    solarCivil.minute,
    solarCivil.second,
  );
  const luckStart = computeLuckStart(rawSolarTime, gender, luckStartMethod);

  const base: BaziChart = {
    pillars,
    dayMaster: { stem: dayStem.getName(), element: dayElement },
    elementScores,
    usefulElements,
    dayMasterStrength,
    luckStart,
    tenGodCounts,
  };

  const transforms = analyzeTransforms(base);
  const luckPillars = buildLuckPillars(base, 8);
  const auxiliary = computeAuxiliary(pillars);

  const slots: BaziSlot[] = [
    ...pillars.map((p) => ({ role: 'NATAL' as const, name: p.name, stem: p.stem, branch: p.branch, tenGod: p.tenGod })),
    ...luckPillars.map((p) => ({
      role: 'LUCK_DECADE' as const,
      name: `大运${p.index}`,
      stem: p.stem,
      branch: p.branch,
      tenGod: p.tenGod,
    })),
    { role: 'AUX', name: '胎元', stem: auxiliary.taiyuan.stem, branch: auxiliary.taiyuan.branch },
    { role: 'AUX', name: '命宫', stem: auxiliary.minggong.stem, branch: auxiliary.minggong.branch },
    { role: 'AUX', name: '身宫', stem: auxiliary.shengong.stem, branch: auxiliary.shengong.branch },
  ];

  return {
    ...base,
    transforms,
    luckPillars,
    auxiliary,
    ziHourRule,
    lateZiStemRule,
    luckStartMethod,
    yearDivide,
    slots,
    dayMasterStrengthNote: DAY_MASTER_STRENGTH_NOTE,
    favorableElements: usefulElements,
    unfavorableElements,
    climateHint,
    climateUseful,
  };
}
