import { HUA_TYPES, mutagenTargets, type HuaType, type ZwdsChart, type ZwdsPalace } from '../../core-zwds/src/index';
import type {
  PersonParty, ZwdsCrossAspect, ZwdsFlyEdge, ZwdsPalaceMirror, ZwdsSynastry,
} from './types';

const STAR_GROUPS: Record<string, string[]> = {
  leadership: ['紫微', '天府', '武曲', '太阳', '天梁'],
  insight: ['太阴', '天同', '天机', '巨门'],
  action: ['七杀', '破军', '贪狼', '廉贞'],
  helper: ['左辅', '右弼', '文昌', '文曲', '天魁', '天钺'],
  sha: ['擎羊', '陀罗', '火星', '铃星', '地空', '地劫'],
};

const MIRROR_STARS = ['红鸾', '天喜', '咸池', '禄存', '天魁', '天钺', '文昌', '文曲'];

function palaceByName(chart: ZwdsChart, name: string): ZwdsPalace | undefined {
  return chart.palaces.find(p => p.name === name);
}
function palaceByBranch(chart: ZwdsChart, branch: string): ZwdsPalace | undefined {
  return chart.palaces.find(p => p.earthlyBranch === branch);
}
function bodyPalace(chart: ZwdsChart): ZwdsPalace | undefined {
  return chart.palaces.find(p => p.isBodyPalace);
}
function allStarNames(p: ZwdsPalace | undefined): string[] {
  if (!p) return [];
  return [...p.majorStars.map(s => s.name), ...p.minorStars.map(s => s.name), ...p.adjectiveStars];
}
function groupsOf(stars: string[]): Set<string> {
  const out = new Set<string>();
  for (const [g, list] of Object.entries(STAR_GROUPS)) {
    if (stars.some(s => list.includes(s))) out.add(g);
  }
  return out;
}

function resonanceOf(fromStars: string[], toStars: string[], fromLabel: string, toLabel: string): { resonance: ZwdsCrossAspect['resonance']; score: number; note: string } {
  if (fromStars.length === 0 || toStars.length === 0) {
    return { resonance: 'NEUTRAL', score: 0, note: `${fromLabel}或${toLabel}为空宫，互动以对宫借星与现实相处为主。` };
  }
  const g1 = groupsOf(fromStars);
  const g2 = groupsOf(toStars);
  let score = 0;
  const same = [...g1].filter(g => g2.has(g) && g !== 'sha');
  if (same.length > 0) score += 6 * same.length;
  if ((g1.has('leadership') && g2.has('helper')) || (g2.has('leadership') && g1.has('helper'))) score += 6;
  if ((g1.has('insight') && g2.has('action')) || (g2.has('insight') && g1.has('action'))) score += 5;
  // 煞曜扣分对双方对称，保证交换 A/B 后分值不变
  if (g1.has('sha')) score -= 4;
  if (g2.has('sha')) score -= 4;
  score = Math.max(-20, Math.min(20, score));
  const resonance: ZwdsCrossAspect['resonance'] =
    score >= 8 ? 'RESONANCE' : score >= 3 ? 'COMPLEMENT' : score <= -5 ? 'TENSION' : 'NEUTRAL';
  const note = resonance === 'RESONANCE'
    ? `${fromLabel}与${toLabel}主星气质同频，容易理解彼此的处事方式与情感需求。`
    : resonance === 'COMPLEMENT'
      ? `${fromLabel}与${toLabel}星曜形成互补：一方提供方向与支撑，另一方带来灵动与执行。`
      : resonance === 'TENSION'
        ? `${fromLabel}与${toLabel}见煞曜或气质差异较大，压力期容易放大情绪反应，适合提前约定沟通与冷静机制。`
        : `${fromLabel}与${toLabel}互动中性，更多取决于现实相处与沟通质量。`;
  return { resonance, score, note };
}

function buildAspects(a: ZwdsChart, b: ZwdsChart): ZwdsCrossAspect[] {
  const out: ZwdsCrossAspect[] = [];
  const aMing = palaceByName(a, '命宫');
  const aShen = bodyPalace(a);
  const aSpouse = palaceByName(a, '夫妻');
  const bMing = palaceByName(b, '命宫');
  const bShen = bodyPalace(b);
  const bSpouse = palaceByName(b, '夫妻');

  const push = (direction: ZwdsCrossAspect['direction'], aspect: ZwdsCrossAspect['aspect'], from: ZwdsPalace | undefined, to: ZwdsPalace | undefined, fromLabel: string, toLabel: string) => {
    const r = resonanceOf(allStarNames(from), allStarNames(to), fromLabel, toLabel);
    out.push({ direction, aspect, resonance: r.resonance, score: r.score, fromStars: allStarNames(from), toStars: allStarNames(to), note: r.note });
  };
  push('A_TO_B', 'MING_SPOUSE', aMing, bSpouse, 'A 命宫', 'B 伴侣宫');
  push('B_TO_A', 'MING_SPOUSE', bMing, aSpouse, 'B 命宫', 'A 伴侣宫');
  push('A_TO_B', 'SHEN_SPOUSE', aShen, bSpouse, 'A 身宫', 'B 伴侣宫');
  push('B_TO_A', 'SHEN_SPOUSE', bShen, aSpouse, 'B 身宫', 'A 伴侣宫');
  push('BOTH', 'SPOUSE_SPOUSE', aSpouse, bSpouse, 'A 伴侣宫', 'B 伴侣宫');
  return out;
}

function buildMirrors(own: ZwdsChart, partner: ZwdsChart, ownerParty: PersonParty): ZwdsPalaceMirror[] {
  const keyNames = ['命宫', '福德', '财帛', '田宅', '仆役', '交友'];
  const partnerPalaces: ZwdsPalace[] = [];
  const ming = palaceByName(partner, '命宫');
  const shen = bodyPalace(partner);
  if (ming) partnerPalaces.push(ming);
  if (shen && shen !== ming) partnerPalaces.push(shen);
  for (const n of keyNames) {
    const p = palaceByName(partner, n);
    if (p && !partnerPalaces.includes(p)) partnerPalaces.push(p);
  }
  const out: ZwdsPalaceMirror[] = [];
  for (const pp of partnerPalaces) {
    const op = palaceByBranch(own, pp.earthlyBranch);
    if (!op) continue;
    out.push({
      party: ownerParty,
      partnerPalace: pp === shen ? '身宫' : pp.name,
      partnerBranch: pp.earthlyBranch,
      ownPalaceName: op.name,
      ownBranch: op.earthlyBranch,
      stars: allStarNames(op).slice(0, 6),
    });
  }
  return out;
}

function buildFlyEdges(
  a: ZwdsChart, b: ZwdsChart,
  opts: { natalMutagenCross: boolean; palaceStemFly: boolean },
): ZwdsFlyEdge[] {
  const out: ZwdsFlyEdge[] = [];
  const pair = (fromChart: ZwdsChart, toChart: ZwdsChart, fromParty: PersonParty, toParty: PersonParty) => {
    if (opts.natalMutagenCross) {
      for (const p of fromChart.palaces) {
        for (const s of [...p.majorStars, ...p.minorStars]) {
          if (!s.mutagen) continue;
          const hua = s.mutagen as HuaType;
          if (!HUA_TYPES.includes(hua)) continue;
          const target = palaceByBranch(toChart, p.earthlyBranch);
          if (!target) continue;
          out.push({
            id: `${fromParty}->${toParty}:natal:${p.name}:${s.name}:${hua}`,
            fromParty, toParty,
            sourcePalace: p.name, sourceStem: p.heavenlyStem, huaType: hua, star: s.name,
            targetPalace: target.name, targetBranch: target.earthlyBranch,
            layer: 'NATAL_MUTAGEN', confidence: 'DEBATED',
            note: `${fromParty} 生年 ${s.name}化${hua} 落入 ${toParty} 的 ${target.name} 宫（${target.earthlyBranch}），为该宫位带来${hua === '忌' ? '压力与课题' : hua === '禄' ? '资源与助力' : hua === '权' ? '掌控与责任' : '名声与缓冲'}主题。`,
          });
        }
      }
    }
    if (opts.palaceStemFly) {
      for (const palaceName of ['命宫', '夫妻']) {
        const p = palaceByName(fromChart, palaceName);
        if (!p) continue;
        const targets = mutagenTargets(p.heavenlyStem);
        targets.forEach((star, idx) => {
          const hua = HUA_TYPES[idx];
          const target = toChart.palaces.find(tp => allStarNames(tp).includes(star));
          if (!target) return;
          out.push({
            id: `${fromParty}->${toParty}:fly:${palaceName}:${star}:${hua}`,
            fromParty, toParty,
            sourcePalace: palaceName, sourceStem: p.heavenlyStem, huaType: hua, star,
            targetPalace: target.name, targetBranch: target.earthlyBranch,
            layer: 'PALACE_FLY', confidence: 'DEBATED',
            note: `${fromParty} ${palaceName}宫干（${p.heavenlyStem}）使 ${star}化${hua}，飞入 ${toParty} 的 ${target.name} 宫；此为有向作用（${fromParty}→${toParty}），不同流派定义有分歧。`,
          });
        });
      }
    }
  };
  pair(a, b, 'A', 'B');
  pair(b, a, 'B', 'A');
  return out;
}

function buildStarMirror(a: ZwdsChart, b: ZwdsChart): ZwdsSynastry['starMirror'] {
  const out: ZwdsSynastry['starMirror'] = [];
  const scan = (chart: ZwdsChart, party: PersonParty) => {
    for (const palaceName of ['命宫', '夫妻', '福德']) {
      const p = palaceByName(chart, palaceName);
      if (!p) continue;
      const names = allStarNames(p);
      for (const star of MIRROR_STARS) {
        if (names.includes(star)) {
          out.push({
            star, party, palace: palaceName,
            note: `${party} 的 ${palaceName} 宫见 ${star}（${['红鸾', '天喜'].includes(star) ? '婚恋喜庆气质' : star === '咸池' ? '桃花人缘气质' : star === '禄存' ? '资源与稳健' : '贵人/才华辅助'}），仅作辅助参考。`,
          });
        }
      }
    }
  };
  scan(a, 'A');
  scan(b, 'B');
  return out;
}

export function buildZwdsSynastry(
  a: ZwdsChart | undefined,
  b: ZwdsChart | undefined,
  options?: { natalMutagenCross?: boolean; palaceStemFly?: boolean; starMirror?: boolean },
): ZwdsSynastry {
  if (!a || !b) {
    return {
      crossAspects: [], palaceMirrors: [], flyEdges: [], starMirror: [],
      keyPalaceSummary: { aMingStars: [], aSpouseStars: [], bMingStars: [], bSpouseStars: [] },
    };
  }
  const aMing = palaceByName(a, '命宫');
  const aSpouse = palaceByName(a, '夫妻');
  const bMing = palaceByName(b, '命宫');
  const bSpouse = palaceByName(b, '夫妻');
  return {
    crossAspects: buildAspects(a, b),
    palaceMirrors: [...buildMirrors(a, b, 'A'), ...buildMirrors(b, a, 'B')],
    flyEdges: buildFlyEdges(a, b, {
      natalMutagenCross: options?.natalMutagenCross ?? true,
      palaceStemFly: options?.palaceStemFly ?? false,
    }),
    starMirror: options?.starMirror === false ? [] : buildStarMirror(a, b),
    keyPalaceSummary: {
      aMingStars: allStarNames(aMing).slice(0, 6),
      aSpouseStars: allStarNames(aSpouse).slice(0, 6),
      bMingStars: allStarNames(bMing).slice(0, 6),
      bSpouseStars: allStarNames(bSpouse).slice(0, 6),
    },
  };
}
