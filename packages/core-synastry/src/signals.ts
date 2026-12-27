import type { NormalizedSignal, EvidenceRef } from '../../core-report/src/schema';
import type {
  BaziSynastry, RelationshipMode, SynastryParty, SyncWindowKind, ZwdsSynastry, PeriodSyncResult,
} from './types';

function ev(refId: string, label: string, party: SynastryParty, kind: EvidenceRef['kind'] = 'RULE', confidence: EvidenceRef['confidence'] = 'CONSENSUS'): EvidenceRef {
  return { refId, system: 'SYNASTRY', kind, label, confidence, party };
}

function sig(
  id: string,
  domain: NormalizedSignal['domain'],
  horizon: NormalizedSignal['horizon'],
  polarity: NormalizedSignal['polarity'],
  weight: number,
  tags: string[],
  evidence: EvidenceRef[],
  extra?: Partial<NormalizedSignal>,
): NormalizedSignal {
  return {
    id,
    domain,
    horizon,
    system: 'SYNASTRY',
    polarity,
    weight,
    tags,
    conflictsWithTags: [],
    slots: {},
    evidenceRefs: evidence,
    ...extra,
  };
}

export function buildSynastrySignals(
  bazi: BaziSynastry,
  zwds: ZwdsSynastry,
  sync: PeriodSyncResult,
  mode: RelationshipMode,
): NormalizedSignal[] {
  const out: NormalizedSignal[] = [];

  // 喜用支持模式
  if (bazi.supportPattern === 'BIDIRECTIONAL') {
    out.push(sig('synastry.useful.bidirectional', 'RELATIONSHIP', 'LIFELONG', 'OPPORTUNITY', 72, ['synastry.useful_bidirectional'], [
      ev('synastry.support.a2b', `A→B 喜用支持 ${bazi.supportAtoB.score}`, 'A', 'USEFUL_ELEMENT'),
      ev('synastry.support.b2a', `B→A 喜用支持 ${bazi.supportBtoA.score}`, 'B', 'USEFUL_ELEMENT'),
    ], { tensionGroup: 'synastry.useful' }));
  } else if (bazi.supportPattern === 'ONE_WAY') {
    out.push(sig('synastry.useful.one_way', 'RELATIONSHIP', 'LIFELONG', 'NEUTRAL', 50, ['synastry.useful_one_way'], [
      ev('synastry.support.a2b', `A→B 喜用支持 ${bazi.supportAtoB.score}`, 'A', 'USEFUL_ELEMENT'),
      ev('synastry.support.b2a', `B→A 喜用支持 ${bazi.supportBtoA.score}`, 'B', 'USEFUL_ELEMENT'),
    ], { tensionGroup: 'synastry.useful' }));
  } else if (bazi.supportPattern === 'MUTUAL_DRAIN') {
    out.push(sig('synastry.useful.mutual_drain', 'RELATIONSHIP', 'LIFELONG', 'RISK', 62, ['synastry.useful_mutual_drain'], [
      ev('synastry.support.a2b', `A→B 喜用支持 ${bazi.supportAtoB.score}`, 'A', 'USEFUL_ELEMENT'),
      ev('synastry.support.b2a', `B→A 喜用支持 ${bazi.supportBtoA.score}`, 'B', 'USEFUL_ELEMENT'),
    ], { tensionGroup: 'synastry.useful' }));
  } else {
    out.push(sig('synastry.useful.neutral', 'RELATIONSHIP', 'LIFELONG', 'NEUTRAL', 35, ['synastry.useful_neutral'], [
      ev('synastry.support.a2b', `A→B 喜用支持 ${bazi.supportAtoB.score}`, 'A', 'USEFUL_ELEMENT'),
    ], { tensionGroup: 'synastry.useful' }));
  }

  // 日支关系
  const br = bazi.dayBranch.relation;
  if (br === '六合' || br === '三合') {
    out.push(sig(`synastry.day_branch.${br}`, 'RELATIONSHIP', 'LIFELONG', 'OPPORTUNITY', br === '六合' ? 68 : 58, [`synastry.day_branch_${br === '六合' ? 'liuhe' : 'sanhe'}`], [
      ev('synastry.day_branch', `日支${br}`, 'CROSS', 'PILLAR_REL'),
    ]));
  } else if (br === '六冲') {
    out.push(sig('synastry.day_branch.liuchong', 'RELATIONSHIP', 'LIFELONG', 'RISK', 66, ['synastry.day_branch_liuchong'], [
      ev('synastry.day_branch', '日支六冲', 'CROSS', 'PILLAR_REL'),
    ], { tensionGroup: 'synastry.day_branch' }));
  } else if (br === '相刑' || br === '相害' || br === '相破') {
    out.push(sig(`synastry.day_branch.${br}`, 'RELATIONSHIP', 'LIFELONG', 'RISK', 52, [`synastry.day_branch_${br === '相刑' ? 'xing' : br === '相害' ? 'hai' : 'po'}`], [
      ev('synastry.day_branch', `日支${br}`, 'CROSS', 'PILLAR_REL'),
    ], { tensionGroup: 'synastry.day_branch' }));
  }

  // 日主关系
  if (bazi.dayStem.relation === '天干五合') {
    out.push(sig('synastry.day_stem.combine', 'RELATIONSHIP', 'LIFELONG', bazi.dayStem.combineStatus === 'SUCCESS' ? 'OPPORTUNITY' : 'NEUTRAL', bazi.dayStem.combineStatus === 'SUCCESS' ? 66 : 46, [`synastry.stem_combine_${(bazi.dayStem.combineStatus ?? 'FAILED').toLowerCase()}`], [
      ev('synastry.day_stem', `日主天干五合（${bazi.dayStem.combineStatus}）`, 'CROSS', 'PILLAR_REL'),
    ], { tensionGroup: 'synastry.day_stem' }));
  } else {
    out.push(sig('synastry.day_stem.relation', 'RELATIONSHIP', 'LIFELONG', bazi.dayStem.relation === '相克' ? 'RISK' : 'NEUTRAL', bazi.dayStem.relation === '相克' ? 44 : 40, ['synastry.day_stem_relation'], [
      ev('synastry.day_stem', `日主${bazi.dayStem.relation}`, 'CROSS', 'PILLAR_REL'),
    ], { tensionGroup: 'synastry.day_stem' }));
  }

  // 紫微互映
  const mingSpouse = zwds.crossAspects.filter(a => a.aspect === 'MING_SPOUSE' || a.aspect === 'SHEN_SPOUSE');
  const resonanceHit = mingSpouse.some(a => a.resonance === 'RESONANCE' || a.resonance === 'COMPLEMENT');
  const tensionHit = mingSpouse.some(a => a.resonance === 'TENSION');
  if (resonanceHit) {
    out.push(sig('synastry.zwds.resonance', 'RELATIONSHIP', 'LIFELONG', 'OPPORTUNITY', 58, ['synastry.zwds_ming_spouse_resonance'], [
      ev('synastry.zwds.ming_spouse', '命/身宫与伴侣宫互映同频或互补', 'CROSS', 'PALACE_STAR'),
    ]));
  }
  if (tensionHit) {
    out.push(sig('synastry.zwds.tension', 'RELATIONSHIP', 'LIFELONG', 'RISK', 54, ['synastry.zwds_ming_spouse_tension'], [
      ev('synastry.zwds.ming_spouse', '命/身宫与伴侣宫见煞或气质差异', 'CROSS', 'PALACE_STAR'),
    ]));
  }

  // 飞星互化
  const flyJi = zwds.flyEdges.filter(e => e.huaType === '忌');
  const flyLu = zwds.flyEdges.filter(e => e.huaType === '禄');
  if (flyJi.length > 0) {
    out.push(sig('synastry.zwds.fly_ji', 'RELATIONSHIP', 'LIFELONG', 'RISK', Math.min(60, 34 + flyJi.length * 4), ['synastry.zwds_fly_ji_cross'], [
      ev('synastry.fly.ji', `跨盘化忌 ${flyJi.length} 条（有向）`, 'CROSS', 'SIHUA', 'DEBATED'),
    ]));
  }
  if (flyLu.length > 0) {
    out.push(sig('synastry.zwds.fly_lu', 'RELATIONSHIP', 'LIFELONG', 'OPPORTUNITY', Math.min(58, 34 + flyLu.length * 4), ['synastry.zwds_fly_lu_cross'], [
      ev('synastry.fly.lu', `跨盘化禄 ${flyLu.length} 条（有向）`, 'CROSS', 'SIHUA', 'DEBATED'),
    ]));
  }

  // 模式信号（中性模式用于文案去性别化）
  out.push(sig(`synastry.mode.${mode.toLowerCase()}`, 'RELATIONSHIP', 'LIFELONG', 'NEUTRAL', 30, [`synastry.mode_${mode.toLowerCase()}`], [
    ev('synastry.mode', `关系模式：${mode}`, 'CROSS', 'RULE'),
  ]));

  // 周期窗口
  const kinds = new Set<SyncWindowKind>(sync.years.map(y => y.window));
  if (kinds.has('SYNC_HIGH')) {
    out.push(sig('synastry.timing.high', 'TIMING_YEAR', 'ANNUAL', 'OPPORTUNITY', 56, ['synastry.timing_sync_high'], [
      ev('synastry.timing.high', '未来存在同频高光窗口', 'CROSS', 'RULE'),
    ]));
  }
  if (kinds.has('MUTUAL_PRESSURE')) {
    out.push(sig('synastry.timing.pressure', 'TIMING_YEAR', 'ANNUAL', 'RISK', 56, ['synastry.timing_mutual_pressure'], [
      ev('synastry.timing.pressure', '未来存在共同承压窗口', 'CROSS', 'RULE'),
    ]));
  }
  if (kinds.has('RELATIONSHIP_FOCUS')) {
    out.push(sig('synastry.timing.focus', 'RELATIONSHIP', 'ANNUAL', 'NEUTRAL', 46, ['synastry.timing_relationship_focus'], [
      ev('synastry.timing.focus', '流年引动关系宫位', 'CROSS', 'RULE'),
    ]));
  }

  return out;
}

/** 双盘交叉事实标签（供 core-rules 的 SYNASTRY 规则求值） */
export function buildSynastryFacts(
  bazi: BaziSynastry,
  zwds: ZwdsSynastry,
  sync: PeriodSyncResult,
  mode: RelationshipMode,
): Set<string> {
  const f = new Set<string>();
  f.add(`cross.DAY_BRANCH=${bazi.dayBranch.relation}`);
  f.add(`cross.DAY_STEM=${bazi.dayStem.relation}`);
  if (bazi.dayStem.combineStatus) f.add(`cross.DAY_STEM=${bazi.dayStem.combineStatus}`);
  f.add(`cross.USEFUL_SUPPORT=${bazi.supportPattern}`);
  f.add(`cross.MODE=${mode}`);
  for (const a of zwds.crossAspects) f.add(`cross.PALACE_OVERLAP=${a.aspect}:${a.resonance}`);
  for (const e of zwds.flyEdges) f.add(`cross.FLY_HUA=${e.fromParty}->${e.toParty}:${e.huaType}:${e.layer}`);
  for (const y of sync.years) f.add(`cross.TIMING_WINDOW=${y.window}`);
  // 常规标签（供 hasTag 使用）
  f.add(`synastry.useful_${bazi.supportPattern.toLowerCase()}`);
  f.add(`synastry.day_branch_${bazi.dayBranch.relation}`);
  f.add(`synastry.day_stem_${bazi.dayStem.relation}`);
  if (bazi.dayStem.combineStatus) f.add(`synastry.stem_combine_${bazi.dayStem.combineStatus.toLowerCase()}`);
  if (zwds.crossAspects.some(a => a.resonance === 'RESONANCE' || a.resonance === 'COMPLEMENT')) f.add('synastry.zwds_ming_spouse_resonance');
  if (zwds.crossAspects.some(a => a.resonance === 'TENSION')) f.add('synastry.zwds_ming_spouse_tension');
  if (zwds.flyEdges.some(e => e.huaType === '忌')) f.add('synastry.zwds_fly_ji_cross');
  if (zwds.flyEdges.some(e => e.huaType === '禄')) f.add('synastry.zwds_fly_lu_cross');
  for (const y of sync.years) {
    if (y.window === 'SYNC_HIGH') f.add('synastry.timing_sync_high');
    if (y.window === 'MUTUAL_PRESSURE') f.add('synastry.timing_mutual_pressure');
    if (y.window === 'RELATIONSHIP_FOCUS') f.add('synastry.timing_relationship_focus');
  }
  f.add(`synastry.mode_${mode.toLowerCase()}`);
  return f;
}
