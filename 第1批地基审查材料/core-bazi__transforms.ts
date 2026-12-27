/**
 * 独立合化判定模块。
 *
 * 判定依据：月令是否扶化神、相关天干是否透干、有无争合妒合、日主能否承载、日主强弱与季节气候。
 * 输出：SUCCESS（成立）/ BOUND（合而不化）/ FAILED（不成）。
 */
import {
  COMBINE_PAIRS,
  branchIndexOf,
  elementOfBranch,
  elementOfStem,
  isYangStem,
  seasonOfBranch,
  stemIndexOf,
} from './ganzhi';
import type { BaziChart, FiveElement, TransformResult } from './types';

const GENERATES: Record<FiveElement, FiveElement> = { 木: '火', 火: '土', 土: '金', 金: '水', 水: '木' };
const OVERCOMES: Record<FiveElement, FiveElement> = { 木: '土', 土: '水', 水: '火', 火: '金', 金: '木' };

type Relation = 'SAME' | 'GENERATED' | 'GENERATES' | 'OVERCOMES' | 'OVERCOME_BY';

function relationOf(dayElement: FiveElement, target: FiveElement): Relation {
  if (dayElement === target) return 'SAME';
  if (GENERATES[dayElement] === target) return 'GENERATED';
  if (GENERATES[target] === dayElement) return 'GENERATES';
  if (OVERCOMES[dayElement] === target) return 'OVERCOMES';
  return 'OVERCOME_BY';
}

/** 化神相对日主的十神族；同我（比劫）无格局可论，暂归食伤族 */
function transformType(
  dayElement: FiveElement,
  dayStemIdx: number,
  target: FiveElement,
  leaderStem: string,
): TransformResult['type'] {
  const relation = relationOf(dayElement, target);
  const leaderYang = isYangStem(stemIndexOf(leaderStem)); // 化神阴阳随主化之干
  switch (relation) {
    case 'GENERATES':
      return '化印';
    case 'OVERCOMES':
      return '化财';
    case 'OVERCOME_BY':
      return '化官';
    case 'GENERATED':
      return leaderYang === isYangStem(dayStemIdx) ? '化食神' : '化伤官';
    case 'SAME':
    default:
      return leaderYang === isYangStem(dayStemIdx) ? '化食神' : '化伤官';
  }
}

export function analyzeTransforms(chart: BaziChart): TransformResult[] {
  const stems = chart.pillars.map((p) => p.stem);
  const hidden = chart.pillars.flatMap((p) => p.hiddenStems);
  const dayElement = chart.dayMaster.element;
  const dayStemIdx = stemIndexOf(chart.dayMaster.stem);
  const monthBranchIdx = branchIndexOf(chart.pillars[1].branch);
  const monthHidden: readonly string[] = chart.pillars[1].hiddenStems;
  const season = seasonOfBranch(monthBranchIdx);

  const out: TransformResult[] = [];
  for (const pair of COMBINE_PAIRS) {
    const [a, b] = pair.stems;
    const aStem = stems.filter((s) => s === a).length;
    const bStem = stems.filter((s) => s === b).length;
    const aHidden = hidden.filter((s) => s === a).length;
    const bHidden = hidden.filter((s) => s === b).length;
    // 盘上无此合则不论
    if (aStem + aHidden === 0 || bStem + bHidden === 0) continue;

    const target = pair.element;
    const type = transformType(dayElement, dayStemIdx, target, pair.leader);

    let score = 0;
    const sameElement = dayElement === target;
    const positive: string[] = [];
    const negative: string[] = [];

    // 1) 透干基础
    if (aStem > 0 && bStem > 0) {
      score += 4;
      positive.push('两干皆透');
    } else if (aStem + aHidden > 0 && bStem + bHidden > 0) {
      score += 2;
      positive.push('一透一藏');
    } else {
      score += 1;
      positive.push('两干皆藏');
    }

    // 2) 月令是否扶化神（化神五行是否得月令之气）
    const monthElement = elementOfBranch(monthBranchIdx);
    const monthHasElement =
      monthElement === target || monthHidden.some((h) => elementOfStem(stemIndexOf(h)) === target);
    if (monthHasElement) {
      score += 3;
      positive.push('月令扶化');
    } else {
      negative.push('月令不透');
    }

    // 3) 日主能否承载
    if (chart.dayMasterStrength === 'STRONG') {
      score += 2;
      positive.push('日主能任');
    } else if (chart.dayMasterStrength === 'BALANCED') {
      score += 1;
    } else {
      score -= 2;
      negative.push('日主不扶');
    }

    // 4) 争合妒合：同一天干多头争合
    const competing = aStem + aHidden > 1 || bStem + bHidden > 1;
    if (competing) {
      score -= 2;
      negative.push('争合妒合');
    }

    // 5) 化神在盘中的根气
    const elementScore = chart.elementScores[target] ?? 0;
    if (elementScore >= 2) {
      score += 1;
      positive.push('化神得地');
    } else if (elementScore <= 0.5) {
      score -= 1;
      negative.push('化神无根');
    }

    // 6) 化神与日主同类则无格局可论，不作成立
    if (sameElement) {
      score -= 2;
      negative.push('化神同类');
    }

    // 7) 季节气候（调候）
    if ((season === '冬' && target === '水') || (season === '夏' && target === '火')) {
      score -= 1;
      negative.push('气候不合');
    }

    const status: TransformResult['status'] = score >= 6 ? 'SUCCESS' : score >= 3 ? 'BOUND' : 'FAILED';
    const confidence: TransformResult['confidence'] =
      status === 'SUCCESS' ? 'CONSENSUS' : status === 'BOUND' ? 'DEBATED' : 'EXPERIMENTAL';
    // 说明短句：成立取成由，未成先列不足之处
    const head = status === 'BOUND' ? '合而不化' : status === 'FAILED' ? '化不成' : '';
    const parts = status === 'SUCCESS' ? [...positive, ...negative] : [...negative, ...positive];
    const note = [head, ...parts].filter((p) => p.length > 0).slice(0, 4).join('、');

    out.push({ pair: [a, b], type, status, confidence, note });
  }
  return out;
}
