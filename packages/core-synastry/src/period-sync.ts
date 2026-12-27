import type { BaziChart } from '../../core-bazi/src/index';
import { branchRelations } from './bazi-synastry';
import type {
  PeriodSyncResult, ResolvedSynastryPerson, SyncWindowKind, SyncYear,
} from './types';

/** 十神加减分随日主强弱切换：身旺喜克泄耗、身弱喜生扶，不再一律把比劫记为减分 */
const TEN_GOD_BY_STRENGTH: Record<'STRONG' | 'BALANCED' | 'WEAK', Record<string, number>> = {
  STRONG: { 正印: -2, 偏印: -2, 食神: 4, 伤官: 3, 正财: 5, 偏财: 5, 正官: 4, 七杀: 3, 比肩: -4, 劫财: -5 },
  BALANCED: { 正印: 3, 偏印: 3, 食神: 3, 伤官: 2, 正财: 3, 偏财: 3, 正官: 1, 七杀: 1, 比肩: 1, 劫财: 1 },
  WEAK: { 正印: 5, 偏印: 5, 食神: -3, 伤官: -4, 正财: -4, 偏财: -4, 正官: -5, 七杀: -6, 比肩: 4, 劫财: 4 },
};

function ganzhiOfYear(year: number): { stem: string; branch: string; ganzhi: string } {
  const STEMS = '甲乙丙丁戊己庚辛壬癸';
  const BRANCHES = '子丑寅卯辰巳午未申酉戌亥';
  const idx = ((year - 4) % 60 + 60) % 60;
  const stem = STEMS[idx % 10];
  const branch = BRANCHES[idx % 12];
  return { stem, branch, ganzhi: `${stem}${branch}` };
}

const STEM_EL: Record<string, string> = { 甲: '木', 乙: '木', 丙: '火', 丁: '火', 戊: '土', 己: '土', 庚: '金', 辛: '金', 壬: '水', 癸: '水' };
const BR_EL: Record<string, string> = { 子: '水', 丑: '土', 寅: '木', 卯: '木', 辰: '土', 巳: '火', 午: '火', 未: '土', 申: '金', 酉: '金', 戌: '土', 亥: '水' };
const GEN: Record<string, string> = { 木: '火', 火: '土', 土: '金', 金: '水', 水: '木' };
const OVR: Record<string, string> = { 木: '土', 土: '水', 水: '火', 火: '金', 金: '木' };

function tenGodOf(dayStem: string, targetStem: string): string {
  const d = STEM_EL[dayStem];
  const t = STEM_EL[targetStem];
  if (!d || !t) return '—';
  const same = '甲乙丙丁戊己庚辛壬癸'.indexOf(dayStem) % 2 === '甲乙丙丁戊己庚辛壬癸'.indexOf(targetStem) % 2;
  if (d === t) return same ? '比肩' : '劫财';
  if (GEN[d] === t) return same ? '食神' : '伤官';
  if (GEN[t] === d) return same ? '偏印' : '正印';
  if (OVR[d] === t) return same ? '偏财' : '正财';
  if (OVR[t] === d) return same ? '七杀' : '正官';
  return '—';
}

interface YearContext {
  pillar: string;
  tenGod: string;
  decadal?: string;
}

function contextForYear(chart: BaziChart, birthYear: number, year: number): YearContext {
  const age = year - birthYear;
  const luck = chart.luckPillars ?? [];
  let pillar: string;
  let tenGod: string;
  if (luck.length > 0 && age >= luck[0].startAge) {
    const hit = luck.find(l => age >= l.startAge && age <= l.endAge) ?? luck[luck.length - 1];
    pillar = `${hit.stem}${hit.branch}`;
    tenGod = hit.tenGod;
  } else {
    const month = chart.pillars[1];
    pillar = `${month.stem}${month.branch}`;
    tenGod = month.tenGod;
  }
  return { pillar, tenGod };
}

function decadalLabel(person: ResolvedSynastryPerson, year: number): string | undefined {
  const chart = person.zwds;
  if (!chart?.decadalList) return undefined;
  const suiAge = year - person.effectiveCivil.year + 1;
  const hit = chart.decadalList.find(d => suiAge >= d.range[0] && suiAge <= d.range[1]);
  return hit ? `${hit.palaceName || hit.name}（${hit.range[0]}–${hit.range[1]}）` : undefined;
}

function scoreYear(chart: BaziChart, year: number, ctx: YearContext, birthYear: number): { score: number; tags: string[] } {
  const gz = ganzhiOfYear(year);
  const useful = chart.usefulElements as string[];
  const unfavorable = (chart.unfavorableElements ?? []) as string[];
  const strength = chart.dayMasterStrength ?? 'BALANCED';
  const table = TEN_GOD_BY_STRENGTH[strength] ?? TEN_GOD_BY_STRENGTH.BALANCED;
  const stemEl = STEM_EL[gz.stem];
  const branchEl = BR_EL[gz.branch];
  const flowTenGod = tenGodOf(chart.dayMaster.stem, gz.stem);
  const tags: string[] = [];
  let score = 52;
  if (useful.includes(stemEl) || useful.includes(branchEl)) { score += 10; tags.push('喜用'); }
  if (unfavorable.includes(stemEl) || unfavorable.includes(branchEl)) { score -= 6; tags.push('忌神'); }
  // 流年天干十神为主、大运十神半权重辅助，按日主强弱分别加减
  score += table[flowTenGod] ?? 0;
  score += Math.round((table[ctx.tenGod] ?? 0) * 0.5);
  if (flowTenGod !== '—') tags.push(`流年${flowTenGod}`);
  const dayBranch = chart.pillars[2].branch;
  const relDay = branchRelations(dayBranch, gz.branch);
  if (relDay.includes('六冲')) { score -= 8; tags.push('冲日支'); }
  if (relDay.includes('六合') || relDay.includes('三合')) { score += 4; tags.push('合日支'); }
  if (relDay.includes('伏吟')) { score -= 3; tags.push('伏吟'); }
  if (gz.ganzhi === ctx.pillar) { score -= 5; tags.push('岁运并临'); }
  if (year === birthYear + (chart.luckPillars?.[0]?.startAge ?? -99)) tags.push('换大运');
  void birthYear;
  return { score: Math.max(18, Math.min(92, Math.round(score))), tags };
}

function spousePalaceBranch(person: ResolvedSynastryPerson): string | undefined {
  return person.zwds?.palaces.find(p => p.name === '夫妻')?.earthlyBranch;
}

function relationFocus(person: ResolvedSynastryPerson, year: number): string[] {
  const gz = ganzhiOfYear(year);
  const flags: string[] = [];
  const spouseBr = spousePalaceBranch(person);
  if (spouseBr) {
    const rel = branchRelations(spouseBr, gz.branch);
    if (rel.includes('六合')) flags.push('流年合紫微夫妻宫');
    if (rel.includes('六冲')) flags.push('流年冲紫微夫妻宫');
    if (rel.includes('伏吟')) flags.push('流年伏吟紫微夫妻宫');
  }
  const dayBr = person.bazi?.pillars[2].branch;
  if (dayBr) {
    const rel = branchRelations(dayBr, gz.branch);
    if (rel.includes('六冲')) flags.push('流年冲日支');
    if (rel.includes('六合')) flags.push('流年合日支');
  }
  return flags;
}

function classify(aScore: number, bScore: number, focus: boolean): SyncWindowKind {
  if (aScore >= 62 && bScore >= 62) return 'SYNC_HIGH';
  if (aScore <= 46 && bScore <= 46) return 'MUTUAL_PRESSURE';
  if (focus) return 'RELATIONSHIP_FOCUS';
  if ((aScore >= 58 && bScore <= 48) || (bScore >= 58 && aScore <= 48)) return 'ONE_SUPPORT';
  return 'NEUTRAL';
}

const WINDOW_LABEL: Record<SyncWindowKind, string> = {
  SYNC_HIGH: '同频高光期',
  ONE_SUPPORT: '一方托底期',
  MUTUAL_PRESSURE: '共同承压期',
  RELATIONSHIP_FOCUS: '关系变动关注窗',
  NEUTRAL: '平稳期',
};

const WINDOW_NOTE: Record<SyncWindowKind, string> = {
  SYNC_HIGH: '双方阶段信号均偏顺畅，适合一起推进长期计划、旅行、置业或重要合作，但仍需保留沟通与复盘。',
  ONE_SUPPORT: '一方阶段信号偏紧、另一方相对稳健，适合由稳健方多承担协调与情绪支持，避免把压力变成指责。',
  MUTUAL_PRESSURE: '双方阶段信号同步偏紧，容易出现节奏冲突或情绪叠加；避免在同一时期做高杠杆决策或翻旧账，重大决定留冷静期。',
  RELATIONSHIP_FOCUS: '流年引动关系宫位/日支，适合主动安排沟通、讨论关系推进或共同调整生活安排；不是“必出事”，而是提醒多沟通。',
  NEUTRAL: '节奏相对平稳，按日常约定维持沟通与分工即可。',
};

/** 双人大运/流年同步时间轴（确定性启发式，非确定预测） */
export function computePeriodSync(
  resolvedA: ResolvedSynastryPerson,
  resolvedB: ResolvedSynastryPerson,
  fromYear: number,
  toYear: number,
): PeriodSyncResult {
  const years: SyncYear[] = [];
  if (!resolvedA.bazi || !resolvedB.bazi) {
    return {
      fromYear, toYear,
      heuristicNote: '启发式参考，非确定预测',
      years: [], windows: [],
      summary: '缺少完整八字盘面，无法生成周期同步时间轴。',
    };
  }
  const birthA = resolvedA.effectiveCivil.year;
  const birthB = resolvedB.effectiveCivil.year;
  for (let year = fromYear; year <= toYear; year++) {
    const gz = ganzhiOfYear(year);
    const ctxA = contextForYear(resolvedA.bazi, birthA, year);
    const ctxB = contextForYear(resolvedB.bazi, birthB, year);
    const sA = scoreYear(resolvedA.bazi, year, ctxA, birthA);
    const sB = scoreYear(resolvedB.bazi, year, ctxB, birthB);
    const focusFlags = [...relationFocus(resolvedA, year), ...relationFocus(resolvedB, year)];
    const focus = focusFlags.length > 0;
    const window = classify(sA.score, sB.score, focus);
    const tags = [...new Set([...sA.tags.map(t => `A:${t}`), ...sB.tags.map(t => `B:${t}`), ...focusFlags])];
    const note = window === 'ONE_SUPPORT'
      ? `${sA.score >= sB.score ? 'A' : 'B'} 阶段信号相对更稳，${sA.score >= sB.score ? 'B' : 'A'} 承压更明显；建议由较稳的一方多承担协调与支持。`
      : window === 'SYNC_HIGH'
        ? '双方阶段信号同步偏顺，适合共同推进重要安排。'
        : window === 'MUTUAL_PRESSURE'
          ? '双方阶段信号同步偏紧，建议减少同时做出重大变动，保留冷静期。'
          : window === 'RELATIONSHIP_FOCUS'
            ? `流年引动关系宫位（${[...new Set(focusFlags)].join('、')}），适合多沟通或讨论关系推进。`
            : '节奏平稳，维持日常沟通与分工。';
    years.push({
      year,
      utcStart: `${year}-01-01T00:00:00Z`,
      utcEnd: `${year}-12-31T23:59:59Z`,
      ageA: year - birthA,
      ageB: year - birthB,
      pillarA: ctxA.pillar,
      tenGodA: ctxA.tenGod,
      scoreA: sA.score,
      pillarB: ctxB.pillar,
      tenGodB: ctxB.tenGod,
      scoreB: sB.score,
      decadalA: decadalLabel(resolvedA, year),
      decadalB: decadalLabel(resolvedB, year),
      window,
      tags: [gz.ganzhi, ...tags],
      note,
    });
  }

  // 合并连续同类型窗口
  const windows: PeriodSyncResult['windows'] = [];
  let cur: PeriodSyncResult['windows'][number] | null = null;
  for (const y of years) {
    if (y.window === 'NEUTRAL') { cur = null; continue; }
    if (cur && cur.kind === y.window && cur.toYear === y.year - 1) {
      cur.toYear = y.year;
    } else {
      cur = { kind: y.window, label: WINDOW_LABEL[y.window], fromYear: y.year, toYear: y.year, note: WINDOW_NOTE[y.window] };
      windows.push(cur);
    }
  }
  const highYears = years.filter(y => y.window === 'SYNC_HIGH').length;
  const pressureYears = years.filter(y => y.window === 'MUTUAL_PRESSURE').length;
  const focusYears = years.filter(y => y.window === 'RELATIONSHIP_FOCUS').length;
  const summary =
    `未来 ${years.length} 年（${fromYear}–${toYear}）同步节奏：同频高光 ${highYears} 年、共同承压 ${pressureYears} 年、关系变动关注 ${focusYears} 年。` +
    `其中 ${windows.slice(0, 4).map(w => `${w.fromYear}${w.fromYear !== w.toYear ? `–${w.toYear}` : ''} ${w.label}`).join('；') || '暂无显著窗口'}。` +
    '以上均为启发式参考，非确定预测。';

  return {
    fromYear, toYear,
    heuristicNote: '启发式参考，非确定预测（大运 × 流年五行/十神/冲合加权）',
    years, windows, summary,
  };
}
