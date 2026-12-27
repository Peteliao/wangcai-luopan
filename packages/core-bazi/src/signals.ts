/**
 * 八字信号归一化（既有标签保持不变，不得改名或删除）。
 */
import type { NormalizedSignal } from '../../core-report/src/schema';
import type { BaziChart } from './types';

function signal(
  id: string,
  domain: NormalizedSignal['domain'],
  horizon: NormalizedSignal['horizon'],
  polarity: NormalizedSignal['polarity'],
  weight: number,
  tags: string[],
  evidence: { refId: string; label: string; kind?: NormalizedSignal['evidenceRefs'][number]['kind'] },
  extra?: Partial<NormalizedSignal>,
): NormalizedSignal {
  return {
    id,
    domain,
    horizon,
    system: 'BAZI',
    polarity,
    weight,
    tags,
    conflictsWithTags: [],
    slots: {},
    evidenceRefs: [
      {
        refId: evidence.refId,
        system: 'BAZI',
        kind: evidence.kind ?? 'RULE',
        label: evidence.label,
        confidence: 'CONSENSUS',
      },
    ],
    ...extra,
  };
}

export function buildBaziSignals(chart: BaziChart, currentYear: number): NormalizedSignal[] {
  const out: NormalizedSignal[] = [];
  const c = chart.tenGodCounts;
  const resource = (c['正印'] ?? 0) + (c['偏印'] ?? 0);
  const output = (c['食神'] ?? 0) + (c['伤官'] ?? 0);
  const wealth = (c['正财'] ?? 0) + (c['偏财'] ?? 0);
  const peer = (c['比肩'] ?? 0) + (c['劫财'] ?? 0);
  const officer = (c['正官'] ?? 0) + (c['七杀'] ?? 0);
  const dayPillar = chart.pillars[2];
  const yearPillar = chart.pillars[0];

  if (resource >= 1.5) {
    out.push(signal('bazi.resource', 'CORE_SELF', 'LIFELONG', 'NEUTRAL', Math.min(80, 35 + resource * 10), ['bazi.resource_heavy'], { refId: `bazi.resource.${resource.toFixed(1)}`, label: `八字·印星偏旺（${resource.toFixed(1)}）`, kind: 'PILLAR_REL' }));
  }
  if (output <= 1) {
    out.push(signal('bazi.output_weak', 'CORE_SELF', 'LIFELONG', 'NEUTRAL', 30, ['bazi.output_weak'], { refId: 'bazi.output_weak', label: '八字·食伤偏弱', kind: 'PILLAR_REL' }));
  }
  if (resource >= 1 && output >= 0.5) {
    out.push(signal('bazi.shang_guan_pei_yin', 'CAREER', 'LIFELONG', 'OPPORTUNITY', 55, ['bazi.shang_guan_pei_yin'], { refId: 'bazi.shang_guan_pei_yin', label: '八字·伤官配印', kind: 'RULE' }, { tensionGroup: 'bazi.career_seal' }));
  }
  if (wealth >= 1 && resource >= 1 && output >= 0.5) {
    out.push(signal('bazi.wealth_harm_seal', 'CAREER', 'LIFELONG', 'RISK', 35, ['bazi.wealth_harm_seal'], { refId: 'bazi.wealth_harm_seal', label: '八字·财星坏印倾向', kind: 'RULE' }, { tensionGroup: 'bazi.career_seal' }));
  }
  if (wealth >= 1.5) {
    out.push(signal('bazi.wealth_opportunity', 'WEALTH', 'DECADE', 'OPPORTUNITY', Math.min(85, 40 + wealth * 10), ['wealth.opportunity'], { refId: 'bazi.wealth.opportunity', label: '八字·财星透显', kind: 'PILLAR_REL' }, { tensionGroup: 'wealth.partner', slots: {} }));
  }
  if (peer >= 1.5) {
    out.push(signal('bazi.partner_leak', 'WEALTH', 'DECADE', 'RISK', Math.min(80, 30 + peer * 10), ['wealth.partner_leak'], { refId: 'bazi.peer.partner_leak', label: '八字·比劫争财', kind: 'PILLAR_REL' }, { tensionGroup: 'wealth.partner' }));
  }
  if (resource + output >= 2) {
    out.push(signal('bazi.literary', 'LEARNING', 'DECADE', 'OPPORTUNITY', Math.min(75, 35 + (resource + output) * 8), ['learning.literary_strength'], { refId: 'bazi.literary', label: '八字·印食相生', kind: 'PILLAR_REL' }));
  }
  if (officer >= 1.5 || (chart.dayMasterStrength === 'WEAK' && officer >= 1)) {
    out.push(signal('bazi.pressure', 'WELLNESS_HABIT', 'IMMEDIATE', 'RISK', Math.min(75, 30 + officer * 12), ['wellness.high_pressure_signal'], { refId: 'bazi.officer.pressure', label: '八字·官杀压力信号', kind: 'PILLAR_REL' }));
  }

  const curBranchIndex = (currentYear - 4) % 12;
  const dayBranchIndex = '子丑寅卯辰巳午未申酉戌亥'.indexOf(dayPillar.branch);
  if (Math.abs(dayBranchIndex - curBranchIndex) === 6 || Math.abs(dayBranchIndex - curBranchIndex) === 0) {
    out.push(signal('bazi.timing_year', 'TIMING_YEAR', 'ANNUAL', 'NEUTRAL', 45, ['timing.flow_change_active'], { refId: `bazi.timing.${currentYear}`, label: `八字·${currentYear}流年冲动日支`, kind: 'RULE' }, { slots: { yearLabel: `${currentYear}年` } }));
  }

  // 姓名/喜用信号在 naming 模块中统一追加
  void yearPillar;
  return out;
}
