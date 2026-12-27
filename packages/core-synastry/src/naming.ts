import type { BaziChart, FiveElement } from '../../core-bazi/src/index';
import type { CandidateDate, CoupleNamingContext, ResolvedSynastryPerson } from './types';
import { getCalendarSnapshot } from '../../core-calendar/src';

const ELEMENTS: FiveElement[] = ['木', '火', '土', '金', '水'];

/** 家庭/宝宝取名联合诊断上下文：汇聚父母双方喜用 + 姓名避讳字 */
export function buildCoupleNamingContext(
  a: ResolvedSynastryPerson,
  b: ResolvedSynastryPerson,
): CoupleNamingContext {
  const usefulA = (a.bazi?.usefulElements ?? []) as FiveElement[];
  const usefulB = (b.bazi?.usefulElements ?? []) as FiveElement[];
  const merged = ELEMENTS.filter(e => usefulA.includes(e) || usefulB.includes(e));
  const avoid = new Set<string>();
  for (const person of [a, b]) {
    for (const ch of person.name ?? '') {
      if (ch.trim()) avoid.add(ch);
    }
  }
  const climateNotes: string[] = [];
  if (a.bazi?.climateHint) climateNotes.push(`A 调候倾向 ${a.bazi.climateHint}，调候用神 ${a.bazi.climateUseful ?? '—'}`);
  if (b.bazi?.climateHint) climateNotes.push(`B 调候倾向 ${b.bazi.climateHint}，调候用神 ${b.bazi.climateUseful ?? '—'}`);
  return {
    fatherUsefulElements: usefulA,
    motherUsefulElements: usefulB,
    mergedUsefulElements: merged,
    avoidChars: [...avoid],
    climateNotes,
    parentsProvidedNames: avoid.size > 0,
  };
}

const BRANCHES = '子丑寅卯辰巳午未申酉戌亥';
const BRANCH_EL: Record<string, string> = { 子: '水', 丑: '土', 寅: '木', 卯: '木', 辰: '土', 巳: '火', 午: '火', 未: '土', 申: '金', 酉: '金', 戌: '土', 亥: '水' };

function branchRelation(a: string, b: string): string[] {
  const out: string[] = [];
  const he: Array<[string, string]> = [['子', '丑'], ['寅', '亥'], ['卯', '戌'], ['辰', '酉'], ['巳', '申'], ['午', '未']];
  const chong: Array<[string, string]> = [['子', '午'], ['丑', '未'], ['寅', '申'], ['卯', '酉'], ['辰', '戌'], ['巳', '亥']];
  const hai: Array<[string, string]> = [['子', '未'], ['丑', '午'], ['寅', '巳'], ['卯', '辰'], ['申', '亥'], ['酉', '戌']];
  const po: Array<[string, string]> = [['子', '酉'], ['卯', '午'], ['辰', '丑'], ['未', '戌'], ['寅', '亥'], ['巳', '申']];
  const match = (pairs: Array<[string, string]>) => pairs.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
  if (match(he)) out.push('六合');
  if (match(chong)) out.push('六冲');
  if (match(hai)) out.push('相害');
  if (match(po)) out.push('相破');
  if (a === b) out.push('伏吟');
  return out;
}

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function parseDate(s: string): { y: number; m: number; d: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
}

/**
 * 订婚/领证/婚礼择日扫描（民俗参考，非确定吉凶）。
 * 避开冲双方年支/日支，结合双方喜用五行输出候选日期区间。
 */
export function scanCandidateDates(
  a: ResolvedSynastryPerson,
  b: ResolvedSynastryPerson,
  fromDate: string,
  toDate: string,
  limit = 12,
): CandidateDate[] {
  const from = parseDate(fromDate);
  const to = parseDate(toDate);
  if (!from || !to || !a.bazi || !b.bazi) return [];
  const start = Date.UTC(from.y, from.m - 1, from.d);
  const end = Date.UTC(to.y, to.m - 1, to.d);
  if (end < start) return [];
  const maxDays = Math.min(180, Math.floor((end - start) / 86400_000) + 1);
  const useful = new Set<string>([
    ...(a.bazi.usefulElements as string[]),
    ...(b.bazi.usefulElements as string[]),
  ]);
  const aYear = a.bazi.pillars[0].branch;
  const aDay = a.bazi.pillars[2].branch;
  const bYear = b.bazi.pillars[0].branch;
  const bDay = b.bazi.pillars[2].branch;
  const rows: CandidateDate[] = [];
  for (let i = 0; i < maxDays; i++) {
    const ts = start + i * 86400_000;
    const d = new Date(ts);
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + 1;
    const day = d.getUTCDate();
    let snap;
    try {
      snap = getCalendarSnapshot({ year: y, month: m, day, hour: 12, minute: 0, second: 0 });
    } catch {
      continue;
    }
    const dayGz = snap.daySixtyCycle;
    const dayBranch = dayGz.slice(-1);
    const dayStemEl = BRANCH_EL[dayBranch] ?? '';
    const flags: string[] = [];
    let score = 60;
    const reasons: string[] = [];
    for (const [label, target] of [['A年支', aYear], ['A日支', aDay], ['B年支', bYear], ['B日支', bDay]] as const) {
      const rels = branchRelation(target, dayBranch);
      if (rels.includes('六冲')) { score -= 14; flags.push(`冲${label}`); }
      if (rels.includes('相害')) { score -= 6; flags.push(`害${label}`); }
      if (rels.includes('相破')) { score -= 4; flags.push(`破${label}`); }
      if (rels.includes('六合')) { score += 6; reasons.push(`日支与${label}六合`); }
      if (rels.includes('伏吟')) { score -= 5; flags.push(`伏吟${label}`); }
    }
    if (useful.has(BRANCH_EL[dayBranch] ?? '')) { score += 7; reasons.push(`日支五行${BRANCH_EL[dayBranch]}契合双方喜用`); }
    const weekday = WEEKDAYS[d.getUTCDay()];
    if (d.getUTCDay() === 0 || d.getUTCDay() === 6) { score += 3; reasons.push('周末便于亲友出席'); }
    if (flags.some(f => f.startsWith('冲'))) { score -= 4; }
    rows.push({
      date: `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      weekday,
      dayGanzhi: dayGz,
      score: Math.max(5, Math.min(95, Math.round(score))),
      reasons: reasons.length ? reasons : ['无显著冲克，可按双方日程安排'],
      flags,
      disclaimer: '民俗参考，非确定吉凶；请结合双方家庭安排与现实条件决定。',
    });
  }
  rows.sort((x, y) => y.score - x.score || x.date.localeCompare(y.date));
  return rows.slice(0, limit);
}
