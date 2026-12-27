import type { BaziChart } from '../../core-bazi/src';
import type { ZwdsChart } from '../../core-zwds/src';
import type { FlyState } from '../../core-zwds/src/fly';
import type { NormalizedSignal } from '../../core-report/src/schema';

/**
 * 事实层（facts）：把排盘结果归一化成扁平的标签集合，
 * 交给声明式规则引擎判定格局。事实只描述"盘上有什么"，不做任何断语。
 */

const SHA_STARS = ['擎羊', '陀罗', '火星', '铃星', '地空', '地劫'];
const HELPER_STARS = ['天魁', '天钺', '左辅', '右弼', '文昌', '文曲'];
const LEADERSHIP_STARS = ['紫微', '天府', '武曲', '太阳'];
const INSIGHT_STARS = ['太阴', '天同', '天机', '巨门'];

const tenGod = (chart: BaziChart, names: string[]): number =>
  names.reduce((sum, n) => sum + (chart.tenGodCounts[n] ?? 0), 0);

const BRANCHES = '子丑寅卯辰巳午未申酉戌亥';

function zwdsPalace(chart: ZwdsChart, names: string[]) {
  for (const n of names) {
    const found = chart.palaces.find(p => p.name === n);
    if (found) return found;
  }
  return undefined;
}

const starNames = (p: { majorStars: Array<{ name: string }>; minorStars: Array<{ name: string }> } | undefined): string[] =>
  p ? [...p.majorStars.map(s => s.name), ...p.minorStars.map(s => s.name)] : [];

const has = (p: { majorStars: Array<{ name: string }>; minorStars: Array<{ name: string }> } | undefined, names: string[]): boolean =>
  !!p && starNames(p).some(n => names.includes(n));

/** 八字侧事实 */
export function collectBaziFacts(chart: BaziChart, currentYear: number): Set<string> {
  const f = new Set<string>();
  const resource = tenGod(chart, ['正印', '偏印']);
  const output = tenGod(chart, ['食神', '伤官']);
  const wealth = tenGod(chart, ['正财', '偏财']);
  const peer = tenGod(chart, ['比肩', '劫财']);
  const officer = tenGod(chart, ['正官', '七杀']);

  if (resource >= 1) f.add('bazi.resource_present');
  if (resource >= 2) f.add('bazi.resource_strong');
  if (output >= 1) f.add('bazi.output_present');
  if (output <= 1) f.add('bazi.output_weak');
  if (wealth >= 1) f.add('bazi.wealth_present');
  if (wealth >= 2) f.add('bazi.wealth_strong');
  if (peer >= 1) f.add('bazi.peer_present');
  if (peer >= 2) f.add('bazi.peer_strong');
  if (officer >= 1) f.add('bazi.officer_present');
  if (officer >= 2) f.add('bazi.officer_heavy');

  f.add(`bazi.day_master_${chart.dayMasterStrength.toLowerCase()}`);
  if (chart.luckStart.years <= 2) f.add('bazi.luck_start_early');
  if (chart.luckStart.years >= 7) f.add('bazi.luck_start_late');
  f.add(chart.luckStart.forward ? 'bazi.luck_forward' : 'bazi.luck_reverse');

  for (const el of chart.usefulElements) f.add(`bazi.useful_${el}`);

  // 流年与日支：同支或相冲视为结构变动年
  const dayBranch = chart.pillars[2]?.branch ?? '';
  const dayIndex = BRANCHES.indexOf(dayBranch);
  const yearIndex = ((currentYear - 4) % 12 + 12) % 12;
  if (dayIndex >= 0) {
    const diff = Math.abs(dayIndex - yearIndex);
    if (diff === 0 || diff === 6) f.add('bazi.flow_year_conflict');
    else if (diff === 3 || diff === 9) f.add('bazi.flow_year_joining');
  }
  return f;
}

/** 紫微侧事实：flyState 可选，传入后才能严格区分「生年忌入命」与「命宫自化忌」 */
export function collectZwdsFacts(chart: ZwdsChart, flyState?: FlyState): Set<string> {
  const f = new Set<string>();
  const ming = zwdsPalace(chart, ['命宫']);
  const spouse = zwdsPalace(chart, ['夫妻']);
  const wealth = zwdsPalace(chart, ['财帛']);
  const career = zwdsPalace(chart, ['官禄']);
  const health = zwdsPalace(chart, ['疾厄']);
  const travel = zwdsPalace(chart, ['迁移']);
  const friends = zwdsPalace(chart, ['仆役', '交友']);
  const home = zwdsPalace(chart, ['田宅']);
  const parents = zwdsPalace(chart, ['父母']);

  if (ming) {
    if (ming.majorStars.length === 0) f.add('zwds.empty_ming');
    if (has(ming, LEADERSHIP_STARS)) f.add('zwds.ming_leadership');
    if (has(ming, INSIGHT_STARS)) f.add('zwds.ming_insight');
    // 生年忌入命：命宫星曜带 mutagen==='忌'（本命盘生年四化落点）
    if ([...ming.majorStars, ...ming.minorStars].some(s => s.mutagen === '忌')) f.add('zwds.natal_ji_in_ming');
    // 命宫自化忌：仅由飞星状态机的命宫 BACKWARD + SELF_HUA 边触发，
    // 不可与生年忌入命混为一谈。
    const mingBranch = ming.earthlyBranch ?? chart.soulBranch;
    if (flyState?.edges.some(e =>
      e.huaType === '忌' &&
      e.direction === 'BACKWARD' &&
      e.conditionFlags.includes('SELF_HUA') &&
      (e.from === mingBranch || e.conditionFlags.includes('IS_MING')),
    )) f.add('zwds.ming_self_hua_ji');
  }
  if (spouse) {
    if (spouse.majorStars.length === 0) f.add('zwds.spouse_empty');
    if (spouse.majorStars.some(s => s.mutagen === '忌')) f.add('zwds.spouse_ji');
    if (has(spouse, SHA_STARS)) f.add('zwds.spouse_sha');
  }
  if (wealth) {
    if (wealth.majorStars.some(s => s.mutagen === '禄') || has(wealth, ['禄存'])) f.add('zwds.wealth_lu');
    if (has(wealth, SHA_STARS) || wealth.majorStars.some(s => s.mutagen === '忌')) f.add('zwds.wealth_sha');
  }
  if (career && career.majorStars.length > 0) f.add('zwds.career_strong');
  if (health && has(health, SHA_STARS)) f.add('zwds.health_sha');
  if (has(travel, HELPER_STARS) || has(friends, HELPER_STARS)) f.add('zwds.travel_helper');
  if (has(travel, SHA_STARS) || has(friends, SHA_STARS)) f.add('zwds.travel_drain');
  if (home && [...home.majorStars, ...home.minorStars].some(s => s.mutagen === '忌')) f.add('zwds.home_ji');
  if (parents && parents.majorStars.some(s => s.mutagen === '忌')) f.add('zwds.parents_ji');
  if (chart.soulBranch === chart.bodyBranch) f.add('zwds.body_palace_ming');
  return f;
}

/** 信号层事实：把引擎直接产出的标签并入事实集合 */
export function collectSignalFacts(signals: NormalizedSignal[]): Set<string> {
  const f = new Set<string>();
  for (const s of signals) for (const t of s.tags) f.add(t);
  return f;
}

/** 合并全部事实 */
export function collectAllFacts(
  bazi: BaziChart,
  currentYear: number,
  zwds?: ZwdsChart,
  signals: NormalizedSignal[] = [],
  flyState?: FlyState,
): Set<string> {
  const f = collectBaziFacts(bazi, currentYear);
  if (zwds) for (const t of collectZwdsFacts(zwds, flyState)) f.add(t);
  for (const t of collectSignalFacts(signals)) f.add(t);
  return f;
}
