import {
  STEMS, BRANCHES, COMBINE_PAIRS, analyzeTransforms,
  type BaziChart, type BaziPillar, type FiveElement,
} from '../../core-bazi/src/index';
import type { RelationshipMode } from './types';
import type {
  BaziSynastry, CrossPillarRelation, DayBranchRelation, DayStemRelation, UsefulSupport,
} from './types';

const ELEMENTS: FiveElement[] = ['木', '火', '土', '金', '水'];
const GENERATES: Record<FiveElement, FiveElement> = { 木: '火', 火: '土', 土: '金', 金: '水', 水: '木' };
const OVERCOMES: Record<FiveElement, FiveElement> = { 木: '土', 土: '水', 水: '火', 火: '金', 金: '木' };

const LIU_HE: Array<[string, string]> = [['子', '丑'], ['寅', '亥'], ['卯', '戌'], ['辰', '酉'], ['巳', '申'], ['午', '未']];
const LIU_CHONG: Array<[string, string]> = [['子', '午'], ['丑', '未'], ['寅', '申'], ['卯', '酉'], ['辰', '戌'], ['巳', '亥']];
const LIU_HAI: Array<[string, string]> = [['子', '未'], ['丑', '午'], ['寅', '巳'], ['卯', '辰'], ['申', '亥'], ['酉', '戌']];
const LIU_PO: Array<[string, string]> = [['子', '酉'], ['卯', '午'], ['辰', '丑'], ['未', '戌'], ['寅', '亥'], ['巳', '申']];
const SAN_HE_GROUPS: string[][] = [['申', '子', '辰'], ['亥', '卯', '未'], ['寅', '午', '戌'], ['巳', '酉', '丑']];
const SAN_XING_PAIRS: Array<[string, string]> = [
  ['寅', '巳'], ['巳', '申'], ['申', '寅'],
  ['丑', '戌'], ['戌', '未'], ['未', '丑'],
  ['子', '卯'], ['卯', '子'],
];
const SELF_XING = ['辰', '午', '酉', '亥'];
const AN_HE_PAIRS: Array<[string, string]> = [['寅', '丑'], ['午', '亥'], ['卯', '申'], ['子', '巳']];

const pairMatch = (pairs: Array<[string, string]>, a: string, b: string): boolean =>
  pairs.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

/** 地支关系（无向、对称） */
export function branchRelations(a: string, b: string): string[] {
  const out: string[] = [];
  if (a === b) {
    out.push('伏吟');
    if (SELF_XING.includes(a)) out.push('相刑');
    return out;
  }
  if (pairMatch(LIU_HE, a, b)) out.push('六合');
  if (SAN_HE_GROUPS.some(g => g.includes(a) && g.includes(b))) out.push('三合');
  if (pairMatch(LIU_CHONG, a, b)) out.push('六冲');
  if (pairMatch(SAN_XING_PAIRS, a, b)) out.push('相刑');
  if (pairMatch(LIU_HAI, a, b)) out.push('相害');
  if (pairMatch(LIU_PO, a, b)) out.push('相破');
  if (pairMatch(AN_HE_PAIRS, a, b)) out.push('暗合');
  return out;
}

const BRANCH_WEIGHT: Record<string, number> = {
  六合: 12, 三合: 9, 暗合: 6, 六冲: -12, 相刑: -8, 相害: -7, 相破: -5, 伏吟: -4,
};
const BRANCH_NOTE: Record<string, string> = {
  六合: '日支六合：日常相处容易形成默契与互补，适合共同经营生活节奏。',
  三合: '日支三合：价值观与长期目标较容易形成合力，适合一起做长期规划。',
  暗合: '日支暗合：存在不易言明的吸引与默契，也需要把潜在期待说出口。',
  六冲: '日支六冲：生活节奏、作息或对亲密距离的需求容易不同步，分歧出现频率可能偏高，关键在于把规则与边界提前约定。',
  相刑: '日支相刑：容易在细节与原则问题上反复拉扯，适合建立冷静期与复盘机制。',
  相害: '日支相害：日常小事容易积累成隐性不满，建议及时表达具体需求而非猜测。',
  相破: '日支相破：计划与安排容易被临时变化打乱，重要决定宜留缓冲时间。',
  伏吟: '日支相同：相似带来理解，也容易在相同盲点上互相放大，宜引入外部视角。',
};

function primaryBranchRelation(rels: string[]): DayBranchRelation['relation'] {
  // 同支（伏吟 / 自刑）单独保留，不再抹平为「无」
  if (rels.includes('伏吟')) return '伏吟';
  const priority: DayBranchRelation['relation'][] = ['六合', '三合', '六冲', '相刑', '相害', '相破', '暗合'];
  for (const p of priority) if (rels.includes(p)) return p;
  return '无';
}

function combineOneWay(base: BaziChart, otherStem: string): 'SUCCESS' | 'BOUND' | 'FAILED' {
  try {
    // 追加外来干而非替换时柱干，避免误删原局时干影响争合/妒合判定
    const extraPillar: BaziPillar = { ...base.pillars[3], stem: otherStem, hiddenStems: [] };
    const synthetic: BaziChart = { ...base, pillars: [...base.pillars, extraPillar] };
    const transforms = analyzeTransforms(synthetic);
    const hit = transforms.find(t => (t.pair[0] === base.dayMaster.stem && t.pair[1] === otherStem) || (t.pair[0] === otherStem && t.pair[1] === base.dayMaster.stem));
    return hit?.status ?? 'FAILED';
  } catch {
    return 'FAILED';
  }
}

function stemCombineStatus(a: BaziChart, b: BaziChart): 'SUCCESS' | 'BOUND' | 'FAILED' | undefined {
  const aStem = a.dayMaster.stem;
  const bStem = b.dayMaster.stem;
  const isCombine = COMBINE_PAIRS.some(p => (p.stems[0] === aStem && p.stems[1] === bStem) || (p.stems[1] === aStem && p.stems[0] === bStem));
  if (!isCombine) return undefined;
  // 复用现有独立合化判定器：双向各判定一次，取对称结果（保证交换 A/B 后一致）
  const s1 = combineOneWay(a, bStem);
  const s2 = combineOneWay(b, aStem);
  if (s1 === 'SUCCESS' && s2 === 'SUCCESS') return 'SUCCESS';
  if (s1 === 'FAILED' && s2 === 'FAILED') return 'FAILED';
  return 'BOUND';
}

function stemElementRelation(a: string, b: string): { relation: DayStemRelation['relation']; score: number; note: string } {
  const ea = STEMS.includes(a as never) ? elementOfStem(a) : undefined;
  const eb = STEMS.includes(b as never) ? elementOfStem(b) : undefined;
  if (!ea || !eb) return { relation: '比和', score: 0, note: '' };
  if (ea === eb) return { relation: '比和', score: 4, note: '日主五行相同：价值观与节奏相近，理解成本低，也需避免在同一盲点上互相强化。' };
  if (GENERATES[ea] === eb) return { relation: '相生', score: 7, note: '日主五行相生：一方倾向给予支持，另一方容易获得滋养，注意保持双向流动。' };
  if (GENERATES[eb] === ea) return { relation: '相生', score: 7, note: '日主五行相生：一方倾向给予支持，另一方容易获得滋养，注意保持双向流动。' };
  return { relation: '相克', score: -3, note: '日主五行相克：做事方式与决策节奏存在差异，适合把分工与决策边界说清楚。' };
}

const stemElement = (stem: string): FiveElement | undefined =>
  STEMS.includes(stem as never) ? elementOfStem(stem) : undefined;
const branchElement = (branch: string): FiveElement | undefined =>
  BRANCHES.includes(branch as never) ? elementOfBranch(branch) : undefined;

// 与 core-bazi/ganzhi 保持一致的元素映射（避免重复推导出错）
function elementOfStem(stem: string): FiveElement | undefined {
  const map: Record<string, FiveElement> = { 甲: '木', 乙: '木', 丙: '火', 丁: '火', 戊: '土', 己: '土', 庚: '金', 辛: '金', 壬: '水', 癸: '水' };
  return map[stem];
}
function elementOfBranch(branch: string): FiveElement | undefined {
  const map: Record<string, FiveElement> = { 子: '水', 丑: '土', 寅: '木', 卯: '木', 辰: '土', 巳: '火', 午: '火', 未: '土', 申: '金', 酉: '金', 戌: '土', 亥: '水' };
  return map[branch];
}

/** 计算「施方(from) 对 受方(to) 喜用/忌神」的支持度 */
export function computeUsefulSupport(from: BaziChart, to: BaziChart, fromParty: 'A' | 'B', toParty: 'A' | 'B'): UsefulSupport {
  const useful = to.usefulElements;
  const unfavorable = to.unfavorableElements ?? [];
  const total = ELEMENTS.reduce((s, e) => s + (from.elementScores[e] ?? 0), 0) || 1;
  const matchedUseful: FiveElement[] = [];
  const matchedUnfavorable: FiveElement[] = [];
  let raw = 0;
  for (const e of ELEMENTS) {
    const w = from.elementScores[e] ?? 0;
    if (w <= 0) continue;
    if (useful.includes(e)) { raw += w; matchedUseful.push(e); }
    if (unfavorable.includes(e)) { raw -= w; matchedUnfavorable.push(e); }
  }
  let score = Math.round((raw / total) * 100);
  // 调候互补：施方日主五行恰好是受方调候用神
  const climateUseful = to.climateUseful;
  const climateBonus = climateUseful && from.dayMaster.element === climateUseful ? 8 : 0;
  score = Math.max(-100, Math.min(100, score + climateBonus));
  const level: UsefulSupport['level'] =
    score >= 25 ? 'STRONG_SUPPORT' : score >= 8 ? 'SUPPORT' : score <= -25 ? 'STRONG_FRICTION' : score <= -8 ? 'FRICTION' : 'NEUTRAL';
  // 说明文案保持 party 中立，交换 A/B 时方向性说明可精确互换
  const note =
    level === 'STRONG_SUPPORT' || level === 'SUPPORT'
      ? `施方五行结构对受方喜用（${useful.join('、')}）有支持：${matchedUseful.join('、') || '—'}${climateBonus ? '，且日主呼应调候需求' : ''}。`
      : level === 'FRICTION' || level === 'STRONG_FRICTION'
        ? `施方五行中 ${matchedUnfavorable.join('、') || '偏旺元素'} 与受方忌神重叠，容易在节奏与情绪上形成摩擦，需要更多沟通与空间。`
        : '施方对受方的喜用/忌神无显著偏向，更多取决于具体相处方式。';
  return {
    from: fromParty, to: toParty, score, level, matchedUseful, matchedUnfavorable, climateBonus, note,
  };
}

function supportPattern(a: UsefulSupport, b: UsefulSupport): { pattern: BaziSynastry['supportPattern']; note: string } {
  const aPos = a.score >= 8;
  const bPos = b.score >= 8;
  const aNeg = a.score <= -8;
  const bNeg = b.score <= -8;
  if (aPos && bPos) return { pattern: 'BIDIRECTIONAL', note: '双向互补：双方五行结构都能滋养对方的喜用取向，是长期相处与合作的加分项。' };
  if ((aPos && bNeg) || (bPos && aNeg)) return { pattern: 'ONE_WAY', note: '单向滋养：一方对另一方支持更明显，同时另一方可能带来消耗；需要留意付出与回馈是否平衡。' };
  if (aNeg && bNeg) return { pattern: 'MUTUAL_DRAIN', note: '相互消耗：双方偏旺的五行都容易触碰对方忌神，摩擦时更需要冷静期与规则化沟通。' };
  if (aPos || bPos) return { pattern: 'ONE_WAY', note: '单向滋养：一方对另一方有较明显支持，另一方偏中性；可通过具体行动把支持变成双向。' };
  return { pattern: 'NEUTRAL', note: '无显著偏向：五行互补不是这段关系的主要变量，重心可放在沟通与共同目标上。' };
}

function buildCrossRelations(a: BaziChart, b: BaziChart): CrossPillarRelation[] {
  const out: CrossPillarRelation[] = [];
  const slotsOf = (chart: BaziChart) => [
    ...chart.pillars.map(p => ({ slot: p.name, role: 'NATAL' as const, stem: p.stem, branch: p.branch, pillar: `${p.stem}${p.branch}` })),
    ...(chart.auxiliary
      ? [
          { slot: '胎元', role: 'AUX' as const, stem: chart.auxiliary.taiyuan.stem, branch: chart.auxiliary.taiyuan.branch, pillar: `${chart.auxiliary.taiyuan.stem}${chart.auxiliary.taiyuan.branch}` },
          { slot: '命宫', role: 'AUX' as const, stem: chart.auxiliary.minggong.stem, branch: chart.auxiliary.minggong.branch, pillar: `${chart.auxiliary.minggong.stem}${chart.auxiliary.minggong.branch}` },
          { slot: '身宫', role: 'AUX' as const, stem: chart.auxiliary.shengong.stem, branch: chart.auxiliary.shengong.branch, pillar: `${chart.auxiliary.shengong.stem}${chart.auxiliary.shengong.branch}` },
        ]
      : []),
  ];
  const slotsA = slotsOf(a);
  const slotsB = slotsOf(b);
  const canonicalId = (ends: CrossPillarRelation['ends'], relation: string) =>
    `${ends.map(e => `${e.party}:${e.slot}`).join('~')}::${relation}`;
  for (const sa of slotsA) {
    for (const sb of slotsB) {
      const ends: CrossPillarRelation['ends'] = [
        { party: 'A', slot: sa.slot, role: sa.role, pillar: sa.pillar },
        { party: 'B', slot: sb.slot, role: sb.role, pillar: sb.pillar },
      ].sort((x, y) => `${x.party}:${x.slot}`.localeCompare(`${y.party}:${y.slot}`)) as CrossPillarRelation['ends'];
      const isAux = sa.role === 'AUX' || sb.role === 'AUX';
      const weightFactor = isAux ? 0.4 : 1;
      const isCombine = COMBINE_PAIRS.some(p =>
        (p.stems[0] === sa.stem && p.stems[1] === sb.stem) || (p.stems[1] === sa.stem && p.stems[0] === sb.stem));
      if (isCombine) {
        out.push({
          id: canonicalId(ends, '天干五合'), kind: 'STEM_COMBINE', ends, isCrossChart: true, owners: ['A', 'B'], relation: '天干五合',
          weight: Math.round(6 * weightFactor), confidence: 'CONSENSUS',
          note: `${sa.slot}与${sb.slot}天干相合，代表价值观或做事方式存在天然吸引力。`,
        });
      } else if (!isAux) {
        const ea = elementOfStem(sa.stem);
        const eb = elementOfStem(sb.stem);
        if (ea && eb) {
          const rel = ea === eb ? '比和' : GENERATES[ea] === eb || GENERATES[eb] === ea ? '相生' : '相克';
          out.push({
            id: canonicalId(ends, `天干${rel}`), kind: 'STEM_RELATION', ends, isCrossChart: true, owners: ['A', 'B'], relation: `天干${rel}`,
            weight: rel === '相生' ? 2 : rel === '比和' ? 1 : -2, confidence: 'CONSENSUS',
            note: `${sa.slot}天干与${sb.slot}天干呈${rel}关系。`,
          });
        }
      }
      const rels = branchRelations(sa.branch, sb.branch);
      for (const rel of rels) {
        if (isAux && !['六合', '六冲', '三合'].includes(rel)) continue;
        out.push({
          id: canonicalId(ends, `地支${rel}`), kind: 'BRANCH_RELATION', ends, isCrossChart: true, owners: ['A', 'B'], relation: `地支${rel}`,
          weight: Math.round((BRANCH_WEIGHT[rel] ?? 0) * weightFactor), confidence: rel === '暗合' ? 'DEBATED' : 'CONSENSUS',
          note: `${sa.slot}与${sb.slot}地支${rel}${isAux ? '（辅助柱，权重折减）' : ''}。`,
        });
      }
    }
  }
  return out.sort((x, y) => x.id.localeCompare(y.id));
}

function spouseStarNotes(a: BaziChart, b: BaziChart, mode: RelationshipMode): string[] {
  const notes: string[] = [];
  if (mode === 'MALE_FEMALE') {
    const aWealth = (a.tenGodCounts['正财'] ?? 0) + (a.tenGodCounts['偏财'] ?? 0);
    const aOfficer = (a.tenGodCounts['正官'] ?? 0) + (a.tenGodCounts['七杀'] ?? 0);
    const bWealth = (b.tenGodCounts['正财'] ?? 0) + (b.tenGodCounts['偏财'] ?? 0);
    const bOfficer = (b.tenGodCounts['正官'] ?? 0) + (b.tenGodCounts['七杀'] ?? 0);
    notes.push(`传统男命以财星参照伴侣星：A 财星 ${aWealth.toFixed(1)} 分、B 财星 ${bWealth.toFixed(1)} 分（仅作传统参照，不作吉凶断定）。`);
    notes.push(`传统女命以官杀参照伴侣星：A 官杀 ${aOfficer.toFixed(1)} 分、B 官杀 ${bOfficer.toFixed(1)} 分（仅作传统参照，不作吉凶断定）。`);
    return notes;
  }
  const summarize = (chart: BaziChart, label: string) => {
    const support = (chart.tenGodCounts['正印'] ?? 0) + (chart.tenGodCounts['偏印'] ?? 0);
    const express = (chart.tenGodCounts['食神'] ?? 0) + (chart.tenGodCounts['伤官'] ?? 0);
    const duty = (chart.tenGodCounts['正官'] ?? 0) + (chart.tenGodCounts['七杀'] ?? 0);
    const resource = (chart.tenGodCounts['正财'] ?? 0) + (chart.tenGodCounts['偏财'] ?? 0);
    const peer = (chart.tenGodCounts['比肩'] ?? 0) + (chart.tenGodCounts['劫财'] ?? 0);
    notes.push(`${label} 十神结构：支持/照顾 ${support.toFixed(1)}、表达/创造 ${express.toFixed(1)}、责任/规则 ${duty.toFixed(1)}、经营/资源 ${resource.toFixed(1)}、自主/竞争 ${peer.toFixed(1)}——中性描述，不套用性别角色。`);
  };
  summarize(a, 'A');
  summarize(b, 'B');
  return notes;
}

function nayinElement(nayin: string): string {
  const last = nayin.slice(-1);
  return ['木', '火', '土', '金', '水'].includes(last) ? last : '';
}

function buildZodiacAuxiliary(a: BaziChart, b: BaziChart): BaziSynastry['zodiacAuxiliary'] {
  const ay = a.pillars[0].branch;
  const by = b.pillars[0].branch;
  const rels = branchRelations(ay, by).filter(r => ['六合', '六冲', '相害', '相破', '三合', '暗合'].includes(r));
  const yearBranchRelation = rels.length ? rels.join('、') : '无特殊关系';
  const ea = nayinElement(a.pillars[0].nayin);
  const eb = nayinElement(b.pillars[0].nayin);
  let nayinRelation = '无特殊关系';
  if (ea && eb) {
    if (ea === eb) nayinRelation = '纳音同五行';
    else if (GENERATES[ea as FiveElement] === eb || GENERATES[eb as FiveElement] === ea) nayinRelation = '纳音相生';
    else nayinRelation = '纳音相克';
  }
  return {
    weight: 'WEAK',
    yearBranchRelation,
    nayinRelation,
    note: `年支/纳音/生肖仅作弱权重传统辅助参考：年支${yearBranchRelation}、${nayinRelation}。不可仅凭生肖或纳音判断关系好坏。`,
  };
}

export function buildBaziSynastry(
  a: BaziChart,
  b: BaziChart,
  mode: RelationshipMode,
  options?: { zodiacAuxiliary?: boolean },
): BaziSynastry {
  const supportAtoB = computeUsefulSupport(a, b, 'A', 'B');
  const supportBtoA = computeUsefulSupport(b, a, 'B', 'A');
  const sp = supportPattern(supportAtoB, supportBtoA);

  const combineStatus = stemCombineStatus(a, b);
  const stemRel = stemElementRelation(a.dayMaster.stem, b.dayMaster.stem);
  const polarity: DayStemRelation['polarity'] =
    (STEMS.indexOf(a.dayMaster.stem as never) % 2) === (STEMS.indexOf(b.dayMaster.stem as never) % 2) ? '同阴阳' : '异阴阳';
  const dayStem: DayStemRelation = combineStatus
    ? {
        relation: '天干五合', combineStatus, polarity,
        score: combineStatus === 'SUCCESS' ? 12 : combineStatus === 'BOUND' ? 7 : 3,
        note: `日主天干五合（${a.dayMaster.stem}${b.dayMaster.stem}），合化判定为 ${combineStatus}：${combineStatus === 'SUCCESS' ? '吸引力与默契度较高' : combineStatus === 'BOUND' ? '有吸引但需要现实条件配合' : '有合意但化气条件不足，仍以各自节奏为主'}。`,
      }
    : { relation: stemRel.relation, polarity, score: stemRel.score, note: stemRel.note };

  const dayRels = branchRelations(a.pillars[2].branch, b.pillars[2].branch);
  const primary = primaryBranchRelation(dayRels);
  const dayBranch: DayBranchRelation = {
    relation: primary,
    relations: dayRels,
    score: dayRels.reduce((s, r) => s + (BRANCH_WEIGHT[r] ?? 0), 0),
    note: primary === '无'
      ? '日支无显著合冲刑害：夫妻宫互动平稳，关系质量更多取决于沟通与共同经营。'
      : primary === '伏吟' && dayRels.includes('相刑')
        ? '日支伏吟兼自刑：相似带来理解，也容易在相同盲点上反复拉扯与内耗，宜引入冷静期与外部视角。'
        : BRANCH_NOTE[primary] ?? '日支存在互动关系。',
  };

  const dominant = (chart: BaziChart): FiveElement[] =>
    [...ELEMENTS].sort((x, y) => (chart.elementScores[y] ?? 0) - (chart.elementScores[x] ?? 0)).slice(0, 2);

  const climateNote = `A 调候倾向 ${a.climateHint ?? 'NEUTRAL'}（调候用神 ${a.climateUseful ?? '—'}）；B 调候倾向 ${b.climateHint ?? 'NEUTRAL'}（调候用神 ${b.climateUseful ?? '—'}）。${
    a.climateUseful && b.dayMaster.element === a.climateUseful && b.climateUseful && a.dayMaster.element === b.climateUseful
      ? '双方日主恰好呼应彼此调候需求，寒暖燥湿上形成互补。'
      : '调候互补程度一般，可通过生活方式与环境调节补足。'
  }`;

  return {
    supportAtoB,
    supportBtoA,
    supportPattern: sp.pattern,
    supportPatternNote: sp.note,
    dayStem,
    dayBranch,
    crossRelations: buildCrossRelations(a, b),
    spouseStarNote: spouseStarNotes(a, b, mode),
    zodiacAuxiliary: options?.zodiacAuxiliary === false
      ? { weight: 'WEAK', yearBranchRelation: '已关闭', nayinRelation: '已关闭', note: '用户已关闭年柱/纳音/生肖弱权重参考。' }
      : buildZodiacAuxiliary(a, b),
    elementProfile: {
      aDominant: dominant(a),
      bDominant: dominant(b),
      aUseful: a.usefulElements,
      bUseful: b.usefulElements,
      aUnfavorable: a.unfavorableElements ?? [],
      bUnfavorable: b.unfavorableElements ?? [],
      climateNote,
    },
  };
}
