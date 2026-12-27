import type { NormalizedSignal } from '../../core-report/src/schema';
import type { ZwdsChart, ZwdsPalace } from './chart';

export * from './chart';
export * from './iztro-config';
export * from './overlay';
export * from './fly';
export * from './cursor';
export * from './signals';

const SHA_STARS = ['擎羊', '陀罗', '火星', '铃星', '地空', '地劫'];
const HELPER_STARS = ['天魁', '天钺', '左辅', '右弼', '文昌', '文曲'];

function zwdsSignal(
  id: string,
  domain: NormalizedSignal['domain'],
  horizon: NormalizedSignal['horizon'],
  polarity: NormalizedSignal['polarity'],
  weight: number,
  tags: string[],
  refId: string,
  label: string,
  kind: NormalizedSignal['evidenceRefs'][number]['kind'] = 'PALACE_STAR',
  extra?: Partial<NormalizedSignal>,
): NormalizedSignal {
  return {
    id,
    domain,
    horizon,
    system: 'ZWDS',
    polarity,
    weight,
    tags,
    conflictsWithTags: [],
    slots: {},
    evidenceRefs: [{ refId, system: 'ZWDS', kind, label, confidence: 'CONSENSUS' }],
    ...extra,
  };
}

const hasStar = (p: ZwdsPalace | undefined, names: string[]): boolean =>
  !!p && [...p.majorStars, ...p.minorStars].some(s => names.includes(s.name));

const starNames = (p: ZwdsPalace | undefined): string[] =>
  p ? [...p.majorStars.map(s => s.name), ...p.minorStars.map(s => s.name)] : [];

export function buildZwdsSignals(chart: ZwdsChart): NormalizedSignal[] {
  const out: NormalizedSignal[] = [];
  const byName = (n: string) => chart.palaces.find(p => p.name === n);
  const ming = byName('命宫');
  const spouse = byName('夫妻');
  const wealth = byName('财帛');
  const career = byName('官禄');
  const travel = byName('迁移');
  const home = byName('田宅');
  const parents = byName('父母');
  const health = byName('疾厄');
  const friends = byName('仆役') ?? byName('交友');

  const mingStars = starNames(ming);

  if (spouse && (spouse.majorStars.some(s => s.mutagen === '忌') || hasStar(spouse, ['贪狼', '廉贞', '七杀', '破军', ...SHA_STARS]) || spouse.majorStars.length === 0)) {
    out.push(zwdsSignal('zwds.spouse', 'RELATIONSHIP', 'LIFELONG', 'NEUTRAL', 45, ['zwds.spouse_clash_or_ji'], 'zwds.spouse', `紫微·夫妻宫 ${spouse.majorStars.map(s => s.name).join('、') || '空宫'}${spouse.majorStars.some(s => s.mutagen === '忌') ? '（化忌）' : ''}`));
  }
  if ((home && (hasStar(home, ['化忌']) || home.majorStars.some(s => s.mutagen === '忌') || home.minorStars.some(s => s.mutagen === '忌'))) || (parents && parents.majorStars.some(s => s.mutagen === '忌'))) {
    out.push(zwdsSignal('zwds.home', 'FAMILY', 'LIFELONG', 'NEUTRAL', 40, ['zwds.home_or_parent_self_hua'], 'zwds.home_parent', '紫微·田宅/父母宫见忌或自化'));
  } else if (home || parents) {
    // 田宅/父母宫有主星即作为家庭议题的温和提示
    const target = home && home.majorStars.length > 0 ? home : parents;
    if (target && target.majorStars.length > 0) {
      out.push(zwdsSignal('zwds.home', 'FAMILY', 'LIFELONG', 'NEUTRAL', 30, ['zwds.home_or_parent_self_hua'], 'zwds.home_parent', `紫微·${target.name} ${target.majorStars.map(s => s.name).join('、')}`));
    }
  }

  if (ming && (hasStar(ming, ['紫微', '天府', '武曲', '太阳', '天梁']) || mingStars.length > 0)) {
    const tags: string[] = [];
    if (hasStar(ming, ['紫微', '天府', '武曲', '太阳'])) tags.push('zwds.leadership');
    if (hasStar(ming, ['太阴', '天同', '天机', '巨门'])) tags.push('zwds.insight');
    out.push(zwdsSignal('zwds.ming', 'CORE_SELF', 'LIFELONG', 'NEUTRAL', 40, tags.length ? tags : ['zwds.ming_stars'], 'zwds.ming', `紫微·命宫 ${ming.majorStars.map(s => s.name).join('、') || '借对宫'}`, 'PALACE_STAR'));
  }

  if (wealth && (hasStar(wealth, ['禄存', '化禄', '武曲', '太阴', '天府']) || wealth.majorStars.some(s => s.mutagen === '禄'))) {
    out.push(zwdsSignal('zwds.wealth_opp', 'WEALTH', 'DECADE', 'OPPORTUNITY', 50, ['wealth.opportunity'], 'zwds.wealth', `紫微·财帛宫 ${wealth.majorStars.map(s => s.name).join('、') || '见禄'}`, 'SIHUA'));
  }
  if (wealth && (hasStar(wealth, ['地空', '地劫', '陀罗', '擎羊']) || wealth.majorStars.some(s => s.mutagen === '忌'))) {
    out.push(zwdsSignal('zwds.wealth_risk', 'WEALTH', 'DECADE', 'RISK', 45, ['wealth.partner_leak'], 'zwds.wealth_risk', `紫微·财帛宫见${starNames(wealth).filter(n => [...SHA_STARS, '忌'].some(k => n.includes(k))).join('、') || '煞忌'}`));
  }
  if (career && career.majorStars.length > 0) {
    out.push(zwdsSignal('zwds.career', 'CAREER', 'LIFELONG', 'OPPORTUNITY', 40, ['bazi.shang_guan_pei_yin'], 'zwds.career', `紫微·官禄宫 ${career.majorStars.map(s => s.name).join('、')}`));
  }

  const helperHit = [ming, travel, friends].some(p => hasStar(p, HELPER_STARS));
  const drainHit = [ming, travel, friends].some(p => hasStar(p, ['地空', '地劫', '陀罗', '擎羊', '火星', '铃星']));
  if (helperHit) {
    out.push(zwdsSignal('zwds.helper', 'SOCIAL', 'ANNUAL', 'OPPORTUNITY', 40, ['social.helper_present'], 'zwds.helper', '紫微·命迁/交友宫见贵人辅曜'));
  }
  if (drainHit) {
    out.push(zwdsSignal('zwds.drain', 'SOCIAL', 'ANNUAL', 'RISK', 35, ['social.drain_risk'], 'zwds.drain', '紫微·命迁/交友宫见煞曜耗星'));
  }
  if (health && hasStar(health, ['七杀', '破军', '廉贞', '贪狼', ...SHA_STARS])) {
    out.push(zwdsSignal('zwds.health', 'WELLNESS_HABIT', 'IMMEDIATE', 'RISK', 40, ['wellness.high_pressure_signal'], 'zwds.health', `紫微·疾厄宫 ${starNames(health).filter(n => ['七杀', '破军', '廉贞', '贪狼', ...SHA_STARS].includes(n)).join('、')}`));
  }

  return out;
}
