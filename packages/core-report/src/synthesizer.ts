import {
  AdviceCard, AdviceCardTemplate, ContentPack, EvidenceRef,
  LifeDomain, NormalizedSignal, Posture, ReportIR, ReportStyle,
} from './schema';
import {
  findForbiddenHits, hasTemplateArtifact, safeCompileRegex, softenAbsoluteTone,
} from './safety';
import { generatePersonalSlips, type PersonalSlipContext } from './slip-engine';

export interface GenerateReportOptions {
  style?: ReportStyle;
  boundaryNotice?: string;
  maxCardsPerDomain?: number;  // 默认 2
  maxChecklistItems?: number;  // 默认 5
  /** 批签上下文（省略时按当前年份生成） */
  slipContext?: PersonalSlipContext;
}

interface DomainBucket {
  domain: LifeDomain;
  signals: NormalizedSignal[];
  opportunityScore: number;
  riskScore: number;
  crossSystemStatus: 'CONVERGENT' | 'DIVERGENT' | 'SINGLE';
  hasTension: boolean;
  posture: Posture;
  tagSet: Set<string>;
  mergedSlots: Record<string, string | number>;
}

const POSTURE_LABEL: Record<Posture, string> = {
  ADVANCE: '宜稳步进取',
  BUILD: '宜蓄力打磨',
  CONSOLIDATE: '宜守成理顺',
  CAUTION: '宜审慎风控',
};

function interpolate(template: string, slots: Record<string, string | number>): { text: string; missing: string[] } {
  const missing: string[] = [];
  const text = template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key: string) => {
    if (Object.prototype.hasOwnProperty.call(slots, key) && slots[key] !== '' && slots[key] !== undefined) {
      return String(slots[key]);
    }
    missing.push(key);
    return `{{${key}}}`;
  });
  return { text, missing };
}

function dedupeEvidence(refs: EvidenceRef[]): EvidenceRef[] {
  const seen = new Set<string>();
  return refs.filter(r => (seen.has(r.refId) ? false : (seen.add(r.refId), true)));
}

function computeCrossSystemStatus(signals: NormalizedSignal[]): 'CONVERGENT' | 'DIVERGENT' | 'SINGLE' {
  const bazi = signals.filter(s => s.system === 'BAZI');
  const zwds = signals.filter(s => s.system === 'ZWDS');
  if (bazi.length === 0 || zwds.length === 0) return 'SINGLE';

  const net = (arr: NormalizedSignal[]) =>
    arr.reduce((sum, s) => sum + (s.polarity === 'OPPORTUNITY' ? s.weight : s.polarity === 'RISK' ? -s.weight : 0), 0);
  const bNet = net(bazi);
  const zNet = net(zwds);
  if (Math.abs(bNet) < 10 || Math.abs(zNet) < 10) return 'CONVERGENT';
  return (bNet > 0 && zNet > 0) || (bNet < 0 && zNet < 0) ? 'CONVERGENT' : 'DIVERGENT';
}

function computePosture(opp: number, risk: number, hasTension: boolean): Posture {
  if (risk >= 60 && risk > opp * 1.15) return 'CAUTION';
  if (hasTension || (opp >= 40 && risk >= 40)) return 'CONSOLIDATE';
  if (opp >= 55 && risk < 35) return 'ADVANCE';
  return 'BUILD';
}

function buildDomainBuckets(signals: NormalizedSignal[]): DomainBucket[] {
  const byDomain = new Map<LifeDomain, NormalizedSignal[]>();
  for (const s of signals) {
    const arr = byDomain.get(s.domain) ?? [];
    arr.push(s);
    byDomain.set(s.domain, arr);
  }

  const buckets: DomainBucket[] = [];
  for (const [domain, list] of byDomain.entries()) {
    const sorted = [...list].sort((a, b) => b.weight - a.weight);
    const opportunityScore = sorted.filter(s => s.polarity === 'OPPORTUNITY').reduce((a, b) => a + b.weight, 0);
    const riskScore = sorted.filter(s => s.polarity === 'RISK').reduce((a, b) => a + b.weight, 0);

    const tagSet = new Set<string>();
    const oppGroups = new Set<string>();
    const riskGroups = new Set<string>();
    const mergedSlots: Record<string, string | number> = {};

    for (const s of sorted) {
      for (const t of s.tags) tagSet.add(t);
      if (s.tensionGroup) {
        if (s.polarity === 'OPPORTUNITY') oppGroups.add(s.tensionGroup);
        if (s.polarity === 'RISK') riskGroups.add(s.tensionGroup);
      }
      // 高权重信号插槽优先
      for (const [k, v] of Object.entries(s.slots)) {
        if (!(k in mergedSlots)) mergedSlots[k] = v;
      }
    }

    const explicitTagConflict = sorted.some(s => s.conflictsWithTags.some(ct => tagSet.has(ct)));
    const groupTension = [...oppGroups].some(g => riskGroups.has(g));
    const hasTension = explicitTagConflict || groupTension;
    const crossSystemStatus = computeCrossSystemStatus(sorted);

    buckets.push({
      domain,
      signals: sorted,
      opportunityScore,
      riskScore,
      crossSystemStatus,
      hasTension,
      posture: computePosture(opportunityScore, riskScore, hasTension),
      tagSet,
      mergedSlots,
    });
  }
  return buckets;
}

function renderCard(
  tpl: AdviceCardTemplate,
  bucket: DomainBucket,
  style: ReportStyle,
  pack: ContentPack,
  forbiddenRegexes: RegExp[],
): { card?: AdviceCard; skipReason?: string } {
  const matchedSignals = bucket.signals.filter(
    s => s.tags.some(t => tpl.trigger.requiredTags.includes(t) || tpl.trigger.tensionTags.includes(t)),
  );
  const totalWeight = matchedSignals.reduce((sum, s) => sum + s.weight, 0);
  const hasAllRequired = tpl.trigger.requiredTags.every(t => bucket.tagSet.has(t));
  if (!hasAllRequired || totalWeight < tpl.trigger.minTotalWeight) return { skipReason: 'TRIGGER_NOT_MET' };

  const tensionActive =
    bucket.hasTension ||
    tpl.trigger.tensionTags.some(t => bucket.tagSet.has(t));
  if (tpl.trigger.requirePolarityTension && !tensionActive) {
    return { skipReason: 'NO_POLARITY_TENSION' };
  }

  // 检查 requiredSlots
  for (const req of tpl.requiredSlots) {
    if (!(req in bucket.mergedSlots)) return { skipReason: `MISSING_SLOT:${req}` };
  }

  const copy = tpl.styleVariants[style] ?? tpl.styleVariants.MODERN_PLAIN;
  const h = interpolate(copy.headline, bucket.mergedSlots);
  const o = interpolate(copy.observation, bucket.mergedSlots);
  const t = tensionActive && copy.tensionTemplate
    ? interpolate(copy.tensionTemplate, bucket.mergedSlots)
    : undefined;

  if (h.missing.length || o.missing.length || (t?.missing.length ?? 0) > 0) {
    return { skipReason: `UNFILLED_SLOT:${[...h.missing, ...o.missing, ...(t?.missing ?? [])].join(',')}` };
  }

  const headline = softenAbsoluteTone(h.text, pack.softeningRules);
  const observation = softenAbsoluteTone(o.text, pack.softeningRules);
  const tensionNote = t ? softenAbsoluteTone(t.text, pack.softeningRules) : undefined;
  const actionsDo = tpl.actionsDo.map(a => softenAbsoluteTone(interpolate(a, bucket.mergedSlots).text, pack.softeningRules));
  const actionsAvoid = tpl.actionsAvoid.map(a => softenAbsoluteTone(interpolate(a, bucket.mergedSlots).text, pack.softeningRules));

  // 安全滤网与无空槽终审
  const fullText = [headline, observation, tensionNote ?? '', ...actionsDo, ...actionsAvoid].join('\n');
  if (hasTemplateArtifact(fullText)) return { skipReason: 'TEMPLATE_ARTIFACT' };
  const badHits = findForbiddenHits(fullText, forbiddenRegexes);
  if (badHits.length > 0) return { skipReason: `FORBIDDEN_HIT:${badHits.join(',')}` };

  const evidenceRefs = dedupeEvidence(matchedSignals.flatMap(s => s.evidenceRefs));
  if (evidenceRefs.length === 0) return { skipReason: 'EMPTY_EVIDENCE' };

  const convergenceBoost = bucket.crossSystemStatus === 'CONVERGENT' ? 1.12 : 1.0;
  const tensionBoost = tensionActive && tpl.trigger.requirePolarityTension ? 1.2 : 1.0;

  return {
    card: {
      id: tpl.id,
      domain: tpl.domain,
      horizon: tpl.horizon,
      posture: bucket.hasTension ? 'CONSOLIDATE' : tpl.defaultPosture,
      headline,
      observation,
      tensionNote,
      actionsDo,
      actionsAvoid,
      crossSystemStatus: bucket.crossSystemStatus,
      score: Math.round((tpl.priority + totalWeight) * convergenceBoost * tensionBoost),
      evidenceRefs,
    },
  };
}

export function generateReport(
  signals: NormalizedSignal[],
  pack: ContentPack,
  options: GenerateReportOptions = {},
): ReportIR {
  const style = options.style ?? 'MODERN_PLAIN';
  const maxPerDomain = options.maxCardsPerDomain ?? 2;
  const maxChecklist = options.maxChecklistItems ?? 5;
  const forbiddenRegexes = pack.forbiddenPatterns.map(safeCompileRegex);

  const buckets = buildDomainBuckets(signals);
  const skippedCards: Array<{ cardId: string; reason: string }> = [];
  const domainSections: ReportIR['domainSections'] = [];

  for (const bucket of buckets) {
    const candidates: AdviceCard[] = [];
    const domainTpls = pack.cards.filter(c => c.domain === bucket.domain);
    for (const tpl of domainTpls) {
      const res = renderCard(tpl, bucket, style, pack, forbiddenRegexes);
      if (res.card) candidates.push(res.card);
      else if (res.skipReason && res.skipReason !== 'TRIGGER_NOT_MET' && res.skipReason !== 'NO_POLARITY_TENSION') {
        skippedCards.push({ cardId: tpl.id, reason: res.skipReason });
      }
    }
    if (candidates.length === 0) continue;

    candidates.sort((a, b) => b.score - a.score);
    const chosen = candidates.slice(0, maxPerDomain);

    const statusNote =
      bucket.crossSystemStatus === 'CONVERGENT'
        ? '（八字与紫微在此面向呈现同向印证，参考权重较高）'
        : bucket.crossSystemStatus === 'DIVERGENT'
          ? '（两套体系在此面向各有侧重，建议并列对照而非单一取舍）'
          : '';

    const narrative = [
      `本面向当前倾向：${POSTURE_LABEL[bucket.posture]}${statusNote}。`,
      ...chosen.map(c => c.tensionNote ? `${c.observation} ${c.tensionNote}` : c.observation),
    ].join('');

    domainSections.push({
      domain: bucket.domain,
      title: pack.domainTitles[bucket.domain] ?? bucket.domain,
      posture: bucket.posture,
      crossSystemStatus: bucket.crossSystemStatus,
      narrative,
      cards: chosen,
    });
  }

  // 多样性 Top-N 行动清单：优先每领域取最高分 1 条，防止单一领域霸屏
  const allTop = domainSections.map(sec => sec.cards[0]).sort((a, b) => b.score - a.score);
  const actionChecklist = allTop.slice(0, maxChecklist);

  const overallPosture =
    domainSections.filter(s => s.posture === 'CAUTION').length >= 2
      ? 'CAUTION'
      : domainSections.filter(s => s.posture === 'ADVANCE').length >= 2
        ? 'ADVANCE'
        : 'CONSOLIDATE';

  const executiveSummary =
    `本次报告基于 ${signals.length} 项盘面信号完成冲突融合，整体节奏${POSTURE_LABEL[overallPosture]}。` +
    `重点关注面向：${domainSections.slice(0, 3).map(s => s.title).join('、') || '暂无显著聚焦'}。` +
    `每条建议均已挂载依据引用，可点击卡片溯源查看。`;

  const ir: ReportIR = {
    contentPackVersion: `${pack.packId}@${pack.version}`,
    style,
    boundaryNotice: options.boundaryNotice,
    executiveSummary,
    domainSections,
    actionChecklist,
    skippedCards,
    safetyDisclaimer:
      '本报告属于传统文化符号解析与自我觉察辅助工具，所有表述均为倾向性参考而非确定预测，不构成医疗诊断、财务投资或法律决策建议。',
  };
  ir.slips = generatePersonalSlips(ir, signals, {
    boundaryNote: options.boundaryNotice,
    currentYear: new Date().getFullYear(),
    ...options.slipContext,
  });
  return ir;
}
