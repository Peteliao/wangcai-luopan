import type { EvidenceRef } from '../../core-report/src/schema';
import type { BaziSynastry, DimensionScore, PeriodSyncResult, SynastryDimension, ZwdsSynastry } from './types';

const clamp = (n: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, Math.round(n)));

const LABELS: Record<SynastryDimension, string> = {
  COMPLEMENTARITY: '能量与优势互补',
  COMMUNICATION: '表达与沟通节奏',
  EMOTION_SUPPORT: '情绪安抚与依恋差异',
  FINANCE_SYNERGY: '财务观念与协作协同',
  FAMILY_BOUNDARY: '原生家庭与责任界限',
  TIMING_SYNC: '大运流年节奏同步',
};

function ref(refId: string, label: string, party: EvidenceRef['party'], kind: EvidenceRef['kind'] = 'RULE'): EvidenceRef {
  return { refId, system: 'SYNASTRY', kind, label, confidence: 'CONSENSUS', party };
}

/** 六维关系画像：全部为无向对称指标，交换 A/B 后分数与摘要保持一致 */
export function buildDimensions(
  bazi: BaziSynastry,
  zwds: ZwdsSynastry,
  sync: PeriodSyncResult,
): DimensionScore[] {
  const supportAvg = (bazi.supportAtoB.score + bazi.supportBtoA.score) / 2;
  const mingSpouseAspects = zwds.crossAspects.filter(a => a.aspect === 'MING_SPOUSE' || a.aspect === 'SHEN_SPOUSE');
  const aspectAvg = mingSpouseAspects.length > 0
    ? mingSpouseAspects.reduce((s, a) => s + a.score, 0) / mingSpouseAspects.length
    : 0;
  const spouseAspect = zwds.crossAspects.find(a => a.aspect === 'SPOUSE_SPOUSE');
  const flyJi = zwds.flyEdges.filter(e => e.huaType === '忌').length;
  const flyLu = zwds.flyEdges.filter(e => e.huaType === '禄').length;

  // 1) 互补：喜用双向支持 + 日支正向关系
  const complementarity = clamp(52 + supportAvg * 0.45 + bazi.dayBranch.score * 0.8);
  // 2) 沟通：日主关系 + 日支互动 + 紫微命/身↔伴侣宫互映
  const communication = clamp(56 + bazi.dayStem.score * 1.6 + bazi.dayBranch.score * 0.9 + aspectAvg * 1.1);
  // 3) 情绪支持：双向滋养 + 伴侣宫气质 + 紫微互映
  const emotionSupport = clamp(54 + supportAvg * 0.4 + (spouseAspect?.score ?? 0) * 1.2 + aspectAvg * 0.6);
  // 4) 财务协同：日支合作 + 喜用支持 + 财星结构（用双方共同信息，保持对称）
  const financeSynergy = clamp(55 + supportAvg * 0.25 + bazi.dayBranch.score * 0.8 + (bazi.dayStem.combineStatus === 'SUCCESS' ? 8 : 0));
  // 5) 家庭边界：年柱/日支关系 + 伴侣宫煞曜张力 + 飞忌
  const yearRels = bazi.crossRelations.filter(r => r.kind === 'BRANCH_RELATION' && r.ends.some(e => e.slot === '年柱'));
  const yearScore = yearRels.reduce((s, r) => s + r.weight, 0);
  const familyBoundary = clamp(58 + yearScore * 0.8 + bazi.dayBranch.score * 0.5 - flyJi * 1.2);
  // 6) 节奏同步：未来年份双方平均节奏与压力年占比
  const avgSync = sync.years.length > 0
    ? sync.years.reduce((s, y) => s + (y.scoreA + y.scoreB) / 2, 0) / sync.years.length
    : 55;
  const pressureCount = sync.years.filter(y => y.window === 'MUTUAL_PRESSURE').length;
  const highCount = sync.years.filter(y => y.window === 'SYNC_HIGH').length;
  const timingSync = clamp(avgSync + highCount * 0.8 - pressureCount * 1.5);

  const summarize = (score: number, high: string, mid: string, low: string) =>
    score >= 68 ? high : score >= 48 ? mid : low;

  return [
    {
      key: 'COMPLEMENTARITY', label: LABELS.COMPLEMENTARITY, score: complementarity,
      summary: summarize(complementarity,
        `双方五行结构对彼此喜用形成较好呼应（双向支持均值 ${Math.round(supportAvg)}），优势互补是这段关系的加分项。`,
        bazi.supportPatternNote,
        '双方偏旺五行较容易触碰彼此忌神，摩擦时需要更多空间与规则化沟通；互补度偏低不等于关系不好。'),
      evidence: [
        ref('synastry.support.a2b', `A→B 喜用支持 ${bazi.supportAtoB.score}`, 'A', 'USEFUL_ELEMENT'),
        ref('synastry.support.b2a', `B→A 喜用支持 ${bazi.supportBtoA.score}`, 'B', 'USEFUL_ELEMENT'),
      ],
    },
    {
      key: 'COMMUNICATION', label: LABELS.COMMUNICATION, score: communication,
      summary: summarize(communication,
        `日主关系为${bazi.dayStem.relation}、日支${bazi.dayBranch.relation}，沟通节奏较容易对齐，适合把重要分歧当面说清。`,
        `日主关系为${bazi.dayStem.relation}、日支${bazi.dayBranch.relation}，沟通有默契也有差异，关键在于把需求说具体、避免猜测。`,
        `日主与日支互动存在张力（${bazi.dayStem.relation}/${bazi.dayBranch.relation}），压力期容易情绪化表达，建议约定冷静期与复盘机制。`),
      evidence: [
        ref('synastry.day_stem', `日主关系：${bazi.dayStem.relation}`, 'CROSS', 'PILLAR_REL'),
        ref('synastry.day_branch', `日支关系：${bazi.dayBranch.relation}`, 'CROSS', 'PILLAR_REL'),
      ],
    },
    {
      key: 'EMOTION_SUPPORT', label: LABELS.EMOTION_SUPPORT, score: emotionSupport,
      summary: summarize(emotionSupport,
        '情绪支持与安抚资源较充足，一方承压时另一方较容易接住，适合建立固定的倾诉与恢复仪式。',
        '情绪支持总体平稳：双方表达关心的方式不同，直接说出“我需要怎样的回应”比让对方猜更有效。',
        '情绪需求与安抚方式差异较明显，压力叠加时容易彼此消耗；建议各自保留恢复空间并明确求助信号。'),
      evidence: [
        ref('synastry.emotion.spouse', `伴侣宫互映：${spouseAspect?.resonance ?? 'NEUTRAL'}`, 'CROSS', 'PALACE_STAR'),
        ref('synastry.support.b2a', `B→A 支持 ${bazi.supportBtoA.score}`, 'B', 'USEFUL_ELEMENT'),
      ],
    },
    {
      key: 'FINANCE_SYNERGY', label: LABELS.FINANCE_SYNERGY, score: financeSynergy,
      summary: summarize(financeSynergy,
        '财务观念与协作节奏较易形成合力，适合共同制定预算、储蓄与置业计划，并保持定期对账。',
        '财务协同中性偏稳：建议把共同开支、个人支配额度与重大支出决策流程提前写清。',
        '财务观念与风险偏好差异较明显，建议设立共同账户与个人账户边界，避免口头约定与替对方担保。'),
      evidence: [
        ref('synastry.finance.day_branch', `日支协作：${bazi.dayBranch.relation}`, 'CROSS', 'PILLAR_REL'),
        ref('synastry.finance.support', `喜用支持均值 ${Math.round(supportAvg)}`, 'CROSS', 'USEFUL_ELEMENT'),
      ],
    },
    {
      key: 'FAMILY_BOUNDARY', label: LABELS.FAMILY_BOUNDARY, score: familyBoundary,
      summary: summarize(familyBoundary,
        '双方在原生家庭与责任边界上较容易达成一致，适合提前约定节日安排、赡养与居住边界。',
        '家庭与责任边界需要持续协商：把“各自家庭的期待”与“小家庭的规则”分开讨论，能减少很多误会。',
        '原生家庭议题与责任分配容易成为摩擦点，建议明确各自可承担的范围，避免用牺牲换认可。'),
      evidence: [
        ref('synastry.family.year', `年柱交叉权重 ${yearScore}`, 'CROSS', 'PILLAR_REL'),
        ref('synastry.fly.ji', `跨盘化忌边 ${flyJi} 条`, 'CROSS', 'SIHUA'),
      ],
    },
    {
      key: 'TIMING_SYNC', label: LABELS.TIMING_SYNC, score: timingSync,
      summary: summarize(timingSync,
        '未来阶段节奏同步度较高，存在较多可共同推进的窗口；仍建议重大决定留出冷静期。',
        '未来节奏有高光也有承压窗口，适合同步安排重要计划，压力期减少同时变动。',
        '未来阶段双方节奏差异或同步承压较多，建议错峰推进重大变动，并保留各自恢复空间。'),
      evidence: [
        ref('synastry.timing.sync', `未来 ${sync.years.length} 年节奏同步 ${Math.round(avgSync)}`, 'CROSS', 'RULE'),
      ],
    },
  ];
}
