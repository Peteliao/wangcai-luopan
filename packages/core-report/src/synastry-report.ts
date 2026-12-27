import type { NormalizedSignal, ReportStyle } from './schema';
import type {
  CoupleContentPack, CoupleAdviceCard, CoupleAdviceCardTemplate, CoupleReportIR,
  CoupleEvidenceRef,
} from './synastry-schema';
import { findForbiddenHits, hasTemplateArtifact, safeCompileRegex, softenAbsoluteTone } from './safety';
import { generateCoupleSlips } from './slip-engine';
import type { CoupleSlipContext } from './slip-schema';

export interface GenerateCoupleReportOptions {
  style?: ReportStyle;
  boundaryNotice?: string;
  maxCards?: number;
  maxChecklist?: number;
  /** 双人批签上下文（省略时按当前年份生成） */
  slipContext?: CoupleSlipContext;
}

function interpolate(template: string, slots: Record<string, string | number>): { text: string; missing: string[] } {
  const missing: string[] = [];
  const text = template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key: string) => {
    if (Object.prototype.hasOwnProperty.call(slots, key) && slots[key] !== '' && slots[key] !== undefined) return String(slots[key]);
    missing.push(key);
    return `{{${key}}}`;
  });
  return { text, missing };
}

function dedupeEvidence(refs: CoupleEvidenceRef[]): CoupleEvidenceRef[] {
  const seen = new Set<string>();
  return refs.filter(r => {
    const key = `${r.refId}|${r.party}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** 双人报告生成：信号 → 双视角忠告卡（含矛盾融合 / 禁词滤网 / 证据溯源） */
export function generateCoupleReport(
  signals: NormalizedSignal[],
  pack: CoupleContentPack,
  options: GenerateCoupleReportOptions = {},
): CoupleReportIR {
  const style = options.style ?? 'MODERN_PLAIN';
  const maxCards = options.maxCards ?? 8;
  const maxChecklist = options.maxChecklist ?? 5;
  const forbiddenRegexes = pack.forbiddenPatterns.map(safeCompileRegex);
  const tagSet = new Set<string>();
  const slots: Record<string, string | number> = {};
  const opportunityWeight = signals.filter(s => s.polarity === 'OPPORTUNITY').reduce((a, b) => a + b.weight, 0);
  const riskWeight = signals.filter(s => s.polarity === 'RISK').reduce((a, b) => a + b.weight, 0);
  for (const s of signals) {
    for (const t of s.tags) tagSet.add(t);
    for (const [k, v] of Object.entries(s.slots)) if (!(k in slots)) slots[k] = v;
  }

  const skippedCards: Array<{ cardId: string; reason: string }> = [];
  const cards: CoupleAdviceCard[] = [];

  for (const tpl of pack.cards) {
    const matched = signals.filter(s => s.tags.some(t => tpl.trigger.requiredTags.includes(t) || tpl.trigger.tensionTags.includes(t)));
    const totalWeight = matched.reduce((a, b) => a + b.weight, 0);
    if (!tpl.trigger.requiredTags.every(t => tagSet.has(t)) || totalWeight < tpl.trigger.minTotalWeight) continue;
    const hasOpp = matched.some(s => s.polarity === 'OPPORTUNITY');
    const hasRisk = matched.some(s => s.polarity === 'RISK');
    const tensionActive =
      tpl.trigger.tensionTags.some(t => tagSet.has(t)) && (tpl.trigger.requirePolarityTension ? hasOpp && hasRisk : true);
    if (tpl.trigger.requirePolarityTension && !tensionActive) continue;

    const missingSlot = tpl.requiredSlots.find(req => !(req in slots));
    if (missingSlot) { skippedCards.push({ cardId: tpl.id, reason: `MISSING_SLOT:${missingSlot}` }); continue; }
    const copy = tpl.styleVariants[style] ?? tpl.styleVariants.MODERN_PLAIN;
    const h = interpolate(copy.headline, slots);
    const o = interpolate(copy.observation, slots);
    const t = tensionActive && copy.tensionTemplate ? interpolate(copy.tensionTemplate, slots) : undefined;
    if (h.missing.length || o.missing.length || (t?.missing.length ?? 0) > 0) {
      skippedCards.push({ cardId: tpl.id, reason: 'UNFILLED_SLOT' });
      continue;
    }
    const headline = softenAbsoluteTone(h.text, pack.softeningRules);
    const observation = softenAbsoluteTone(o.text, pack.softeningRules);
    const tensionNote = t ? softenAbsoluteTone(t.text, pack.softeningRules) : undefined;
    const actionsForA = tpl.actionsForA.map(a => softenAbsoluteTone(interpolate(a, slots).text, pack.softeningRules));
    const actionsForB = tpl.actionsForB.map(a => softenAbsoluteTone(interpolate(a, slots).text, pack.softeningRules));
    const actionsTogether = tpl.actionsTogether.map(a => softenAbsoluteTone(interpolate(a, slots).text, pack.softeningRules));
    const actionsAvoid = tpl.actionsAvoid.map(a => softenAbsoluteTone(interpolate(a, slots).text, pack.softeningRules));
    const fullText = [headline, observation, tensionNote ?? '', ...actionsForA, ...actionsForB, ...actionsTogether, ...actionsAvoid].join('\n');
    if (hasTemplateArtifact(fullText)) { skippedCards.push({ cardId: tpl.id, reason: 'TEMPLATE_ARTIFACT' }); continue; }
    const hits = findForbiddenHits(fullText, forbiddenRegexes);
    if (hits.length > 0) { skippedCards.push({ cardId: tpl.id, reason: `FORBIDDEN_HIT:${hits.join(',')}` }); continue; }

    const evidenceRefs = dedupeEvidence(
      matched.flatMap(s => s.evidenceRefs).map(e => ({ ...e, party: e.party ?? 'CROSS' as const })) as CoupleEvidenceRef[],
    );
    if (evidenceRefs.length === 0) { skippedCards.push({ cardId: tpl.id, reason: 'EMPTY_EVIDENCE' }); continue; }

    const tensionBoost = tensionActive ? 1.2 : 1.0;
    cards.push({
      id: tpl.id,
      domain: tpl.domain,
      horizon: tpl.horizon,
      posture: tensionActive ? 'CONSOLIDATE' : tpl.defaultPosture,
      headline,
      observation,
      tensionNote,
      actionsForA,
      actionsForB,
      actionsTogether,
      actionsAvoid,
      score: Math.round((tpl.priority + totalWeight) * tensionBoost),
      evidenceRefs,
    });
  }

  cards.sort((a, b) => b.score - a.score);
  const chosen = cards.slice(0, maxCards);
  const actionChecklist = chosen.slice(0, maxChecklist);

  const overallPosture =
    riskWeight > opportunityWeight * 1.2 ? '宜审慎磨合' : opportunityWeight >= 90 ? '宜稳步推进' : '宜平衡经营';
  const executiveSummary =
    `本次双人合盘共归一化 ${signals.length} 项跨盘信号（机会权重 ${Math.round(opportunityWeight)} / 摩擦权重 ${Math.round(riskWeight)}），整体倾向「${overallPosture}」。` +
    `重点围绕：${[...new Set(chosen.map(c => c.domain))].slice(0, 4).join('、') || '关系互动'}。` +
    '每条忠告均区分 A / B / 共同行动并挂载证据引用；六维画像与周期窗口均为倾向参考，不是「合婚总分」或宿命判断。';

  const ir: CoupleReportIR = {
    contentPackVersion: `${pack.packId}@${pack.version}`,
    style,
    boundaryNotice: options.boundaryNotice,
    executiveSummary,
    cards: chosen,
    actionChecklist,
    skippedCards,
    safetyDisclaimer:
      '本合盘报告属于传统文化符号解析与关系沟通辅助工具，所有表述均为倾向性参考而非确定预测，不构成医疗、心理、财务或法律建议；关系的决定权始终在于双方现实沟通与意愿。',
    heuristicNote: '启发式参考，非确定预测',
  };
  ir.slips = generateCoupleSlips(ir, signals, {
    boundaryNote: options.boundaryNotice,
    currentYear: new Date().getFullYear(),
    ...options.slipContext,
  });
  return ir;
}

