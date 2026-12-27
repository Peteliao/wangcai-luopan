import rawCorpus from '../data/slip-corpus.json';
import {
  SlipCorpusSchema, type SlipCorpus, type SlipLine, type SlipRole, type SlipScope, type SlipVerse,
  type VerdictSlip, type PersonalSlipContext, type CoupleSlipContext,
} from './slip-schema';
import type { EvidenceRef, NormalizedSignal, ReportIR } from './schema';
import type { CoupleReportIR } from './synastry-schema';
import { verifyPackChecksum } from './checksum';
import { findForbiddenHits, hasTemplateArtifact, safeCompileRegex } from './safety';

/** 加载即校验 SHA-256 与 Zod，拒绝被篡改的句库 */
export type { PersonalSlipContext, CoupleSlipContext } from './slip-schema';

export const slipCorpus: SlipCorpus = (() => {
  verifyPackChecksum(rawCorpus);
  return SlipCorpusSchema.parse(rawCorpus);
})();

const EXTRA_FORBIDDEN = [
  '下下签', '大凶', '上上大吉必发', '必离', '破产注定', '买符化解', '改运法事', '烂签', '凶签', '一签定生死',
];

/** 内置安全兜底签诗（2/4 同 ang 韵、第 3 句仄收），不依赖句库查找，绝不崩溃 */
const SAFE_FALLBACK_VERSES: Record<'hans' | 'hant', Record<SlipRole, string>> = {
  hans: { QI: '稳步开局守本长', CHENG: '细水长流意自扬', ZHUAN: '先核边界再落子', HE: '从容推进自安常' },
  hant: { QI: '穩步開局守本長', CHENG: '細水長流意自揚', ZHUAN: '先核邊界再落子', HE: '從容推進自安常' },
};

/** 确定性 FNV-1a（32 位，返回 8 位十六进制），严禁 Math.random() */
export function fnv1aHex(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** 规范化特征键：去重、字典序归并，不依赖 A/B 输入顺序 */
export function canonicalFeatureKey(parts: string[]): string {
  return [...new Set(parts.map(p => p.trim()).filter(Boolean))].sort().join('|');
}

function hashRank(seed: string, key: string): number {
  return parseInt(fnv1aHex(`${seed}::${key}`), 16);
}

const TAG_MAP: Record<string, string[]> = {
  'bazi.resource_heavy': ['BUILD', 'CONSOLIDATE'],
  'bazi.output_weak': ['BUILD'],
  'self.strong_resource_low_output': ['BUILD'],
  'bazi.shang_guan_pei_yin': ['ADVANCE', 'GROWTH'],
  'learning.literary_strength': ['ADVANCE', 'GROWTH'],
  'wealth.opportunity': ['ADVANCE'],
  'social.helper_present': ['ADVANCE'],
  'bazi.pattern.strong_day_master': ['ADVANCE'],
  'core_self.zwds_ming_leadership': ['ADVANCE'],
  'bazi.partner_leak': ['CAUTION', 'TENSION'],
  'bazi.pressure': ['PRESSURE', 'CAUTION'],
  'wellness.high_pressure_signal': ['PRESSURE', 'CAUTION'],
  'bazi.pattern.flow_year_conflict': ['TENSION', 'CAUTION'],
  'timing.flow_change_active': ['CONSOLIDATE', 'TENSION'],
  'zwds.decadal_fly.ji': ['TENSION', 'CAUTION'],
  'zwds.ji_to_ji': ['TENSION', 'CAUTION'],
  'zwds.spouse_clash_or_ji': ['TENSION'],
  'zwds.pattern.wealth_lu_sha_tension': ['TENSION'],
  'zwds.zwds_ming_self_hua_ji': ['TENSION'],
  'core_self.zwds_ming_self_hua_ji': ['TENSION'],
  'synastry.useful_bidirectional': ['HARMONY', 'ADVANCE'],
  'synastry.day_branch_liuhe': ['HARMONY', 'ADVANCE'],
  'synastry.day_branch_sanhe': ['HARMONY', 'ADVANCE'],
  'synastry.zwds_ming_spouse_resonance': ['HARMONY'],
  'synastry.timing_sync_high': ['HARMONY', 'ADVANCE', 'SYNC_HIGH'],
  'synastry.useful_mutual_drain': ['TENSION', 'MUTUAL_PRESSURE', 'CAUTION'],
  'synastry.day_branch_liuchong': ['TENSION', 'RELATIONSHIP_FOCUS'],
  'synastry.day_branch_xing': ['TENSION', 'CAUTION'],
  'synastry.day_branch_hai': ['TENSION', 'CAUTION'],
  'synastry.zwds_ming_spouse_tension': ['TENSION'],
  'synastry.zwds_fly_ji_cross': ['TENSION', 'MUTUAL_PRESSURE'],
  'synastry.useful_one_way': ['ONE_SUPPORT', 'CONSOLIDATE'],
  'synastry.timing_mutual_pressure': ['MUTUAL_PRESSURE', 'CAUTION'],
  'synastry.timing_relationship_focus': ['RELATIONSHIP_FOCUS', 'TENSION'],
  'synastry.mode_general_partner': ['CONSOLIDATE'],
  'synastry.mode_collaboration': ['CONSOLIDATE'],
};

const POSTURE_MAP: Record<string, string[]> = {
  ADVANCE: ['ADVANCE'],
  BUILD: ['BUILD'],
  CONSOLIDATE: ['CONSOLIDATE'],
  CAUTION: ['CAUTION'],
};

interface SlipInput {
  contentPackVersion: string;
  boundaryNotice?: string;
  actionChecklist: Array<{ headline?: string; actionsDo?: string[]; actionsTogether?: string[]; posture?: string }>;
  domainSections?: Array<{ posture?: string }>;
}

function deriveTags(scope: SlipScope, ir: SlipInput, signals: NormalizedSignal[], ctx: PersonalSlipContext & CoupleSlipContext): string[] {
  const tags = new Set<string>();
  const opp = signals.filter(s => s.polarity === 'OPPORTUNITY').reduce((a, s) => a + s.weight, 0);
  const risk = signals.filter(s => s.polarity === 'RISK').reduce((a, s) => a + s.weight, 0);
  // 跨信号张力必须基于全局标签集合，而非要求单个信号同时携带两个标签
  const allTags = new Set(signals.flatMap(s => s.tags));
  const tension = signals.some(s => s.tensionGroup && s.conflictsWithTags.length > 0) ||
    (allTags.has('synastry.day_branch_liuchong') && allTags.has('synastry.useful_bidirectional'));

  for (const s of signals) {
    for (const t of s.tags) for (const mapped of TAG_MAP[t] ?? []) tags.add(mapped);
  }
  const posture = ir.domainSections?.[0]?.posture ?? ir.actionChecklist[0]?.posture;
  if (posture && POSTURE_MAP[posture]) for (const m of POSTURE_MAP[posture]) tags.add(m);

  // 当前年份窗口（COUPLE_ANNUAL 直接由双人周期窗口决定，保证对称性）
  if (scope === 'COUPLE_ANNUAL') {
    const w = (ctx.window ?? '').toUpperCase();
    if (w === 'SYNC_HIGH') { tags.add('SYNC_HIGH'); tags.add('ADVANCE'); }
    if (w === 'ONE_SUPPORT') tags.add('ONE_SUPPORT');
    if (w === 'MUTUAL_PRESSURE') { tags.add('MUTUAL_PRESSURE'); tags.add('CAUTION'); }
    if (w === 'RELATIONSHIP_FOCUS') { tags.add('RELATIONSHIP_FOCUS'); tags.add('TENSION'); }
    // 年度签只保留年度语义，避免侧重关系总签的长期互补标签
    for (const k of ['HARMONY', 'BUILD', 'GROWTH']) tags.delete(k);
  }
  if (scope === 'RELATIONSHIP') {
    if (ctx.dimensions && ctx.dimensions.length > 0) {
      const avg = ctx.dimensions.reduce((a, d) => a + d.score, 0) / ctx.dimensions.length;
      const min = Math.min(...ctx.dimensions.map(d => d.score));
      if (avg >= 68 && min >= 55) tags.add('HARMONY');
      if (min <= 48) tags.add('TENSION');
    }
    if (risk > opp * 1.1 && scope === 'RELATIONSHIP') tags.add('CAUTION');
    else if (opp > risk * 1.1 && scope === 'RELATIONSHIP') tags.add('HARMONY');
    for (const k of ['SYNC_HIGH', 'ONE_SUPPORT', 'MUTUAL_PRESSURE', 'RELATIONSHIP_FOCUS']) tags.delete(k);
  }
  if (tension) tags.add('TENSION');
  if (risk > opp * 1.2 && scope !== 'RELATIONSHIP') { tags.add('CAUTION'); tags.add('PRESSURE'); }
  if (tags.size === 0) tags.add('BUILD');
  return [...tags];
}

function scoreByTags(active: Set<string>, verseTags: string[]): number {
  return verseTags.reduce((n, t) => n + (active.has(t) ? 10 : 0), 0);
}

function pickVerse(
  scope: SlipScope, role: SlipRole, rhymeGroup: string | undefined,
  active: Set<string>, seed: string, corpus: SlipCorpus,
): SlipVerse {
  const pool = corpus.verses.filter(v =>
    v.scope === scope && v.role === role && (role === 'ZHUAN' || v.rhymeGroup === rhymeGroup),
  );
  if (pool.length === 0) throw new Error(`SLIP_CORPUS_GAP:${scope}:${role}:${rhymeGroup ?? ''}`);
  const scored = pool.map(v => ({ v, score: scoreByTags(active, v.semanticTags) }));
  const best = Math.max(...scored.map(x => x.score));
  const top = scored.filter(x => x.score === best).map(x => x.v);
  top.sort((a, b) => hashRank(seed, a.id) - hashRank(seed, b.id));
  return top[0];
}

function pickRhymeGroup(scope: SlipScope, active: Set<string>, seed: string, corpus: SlipCorpus): string {
  const cheng = corpus.verses.filter(v => v.scope === scope && v.role === 'CHENG' && v.rhymeGroup);
  const he = corpus.verses.filter(v => v.scope === scope && v.role === 'HE' && v.rhymeGroup);
  const groups = [...new Set(cheng.map(v => v.rhymeGroup!))].filter(g => he.some(v => v.rhymeGroup === g));
  const scored = groups.map(g => {
    const roles: SlipRole[] = ['QI', 'CHENG', 'ZHUAN', 'HE'];
    const score = roles.reduce((sum, r) => {
      const v = pickVerse(scope, r, g, active, seed, corpus);
      return sum + scoreByTags(active, v.semanticTags);
    }, 0);
    return { g, score };
  });
  const best = Math.max(...scored.map(x => x.score));
  const top = scored.filter(x => x.score === best).map(x => x.g);
  top.sort((a, b) => hashRank(seed, `rhyme:${a}`) - hashRank(seed, `rhyme:${b}`));
  return top[0];
}

function pickRule<T extends { id: string; scopes: string[]; semanticTags: string[]; priority: number }>(
  items: T[], scope: SlipScope, active: Set<string>, seed: string,
): T | undefined {
  const hit = items.filter(r => r.scopes.includes(scope) && r.semanticTags.some(t => active.has(t)));
  if (hit.length === 0) return undefined;
  const scored = hit.map(r => ({
    r,
    score: r.priority + scoreByTags(active, r.semanticTags),
  }));
  const best = Math.max(...scored.map(x => x.score));
  const top = scored.filter(x => x.score === best).map(x => x.r);
  top.sort((a, b) => hashRank(seed, `rule:${a.id}`) - hashRank(seed, `rule:${b.id}`));
  return top[0];
}

function evidenceForLine(active: Set<string>, verse: SlipVerse, signals: NormalizedSignal[], seed: string): EvidenceRef[] {
  const matched = signals
    .filter(s => s.tags.some(t => (TAG_MAP[t] ?? []).some(m => active.has(m) && verse.semanticTags.includes(m))))
    .flatMap(s => s.evidenceRefs);
  const pool = matched.length > 0 ? matched : signals.flatMap(s => s.evidenceRefs);
  const seen = new Set<string>();
  const uniq = pool.filter(e => {
    const key = `${e.refId}|${e.party ?? ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  for (const e of uniq) void seed;
  // 先整体排序再截断，消除 A/B 信号输入顺序差异
  return uniq.sort((a, b) => a.refId.localeCompare(b.refId) || (a.party ?? '').localeCompare(b.party ?? '')).slice(0, 2);
}

function interpolateStrict(template: string, slots: Record<string, string | number>): string | null {
  let ok = true;
  const out = template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key: string) => {
    if (key in slots && slots[key] !== '' && slots[key] !== undefined) return String(slots[key]);
    ok = false;
    return `{{${key}}}`;
  });
  return ok ? out : null;
}

function normalizeAdvice(text: string, fallback: string): string {
  const clean = text.replace(/[。；;，,、\s]+$/g, '').trim();
  if ([...clean].length >= 10 && [...clean].length <= 24) return clean;
  if ([...clean].length > 24) return [...clean].slice(0, 24).join('').replace(/[，,、；;]+$/g, '');
  return fallback;
}

function toHant(text: string): string {
  for (const pair of slipCorpus.verses) {
    if (pair.text === text && pair.hant) return pair.hant;
  }
  return text;
}

interface BuildOptions {
  scope: SlipScope;
  ir: SlipInput;
  signals: NormalizedSignal[];
  ctx: PersonalSlipContext & CoupleSlipContext;
  seed: string;
  extraForbidden: RegExp[];
  isCouple: boolean;
}

/** 本命总签 / 关系总签只看长期信号，切换流年（ANNUAL/MONTHLY）不得改变总签 */
function signalsForScope(scope: SlipScope, signals: NormalizedSignal[]): NormalizedSignal[] {
  return scope === 'NATAL' || scope === 'RELATIONSHIP'
    ? signals.filter(s => s.horizon !== 'ANNUAL' && s.horizon !== 'MONTHLY')
    : signals;
}

function buildSlip(opts: BuildOptions): VerdictSlip {
  const { scope, ir, ctx, seed, extraForbidden, isCouple } = opts;
  const signals = signalsForScope(scope, opts.signals);
  const hant = ctx.locale === 'zh-Hant';
  const active = new Set(deriveTags(scope, ir, signals, ctx));
  const rhymeGroup = pickRhymeGroup(scope, active, seed, slipCorpus);
  const roles: SlipRole[] = ['QI', 'CHENG', 'ZHUAN', 'HE'];
  const poemLines = roles.map(role => {
    const v = pickVerse(scope, role, rhymeGroup, active, seed, slipCorpus);
    const text = hant ? (v.hant ?? toHant(v.text)) : v.text;
    const line: SlipLine = {
      role,
      text,
      ...(role === 'ZHUAN' ? {} : { rhymeGroup }),
      evidenceRefs: evidenceForLine(active, v, signals, seed),
    };
    return line;
  }) as [SlipLine, SlipLine, SlipLine, SlipLine];

  const titleRule = pickRule(slipCorpus.titleRules, scope, active, seed);
  const signTitle = hant ? (titleRule?.hantTitle ?? toHant(titleRule?.signTitle ?? '顺势而行')) : (titleRule?.signTitle ?? '顺势而行');
  const toneTag = hant ? (titleRule?.hantToneTag ?? toHant(titleRule?.toneTag ?? '蓄势之象')) : (titleRule?.toneTag ?? '蓄势之象');
  const classicGrade = ctx.showClassicGrade ? titleRule?.classicGrade : undefined;

  const year = ctx.currentYear ?? new Date().getFullYear();
  const plainRules = slipCorpus.plainTemplates.map((t, i) => ({ ...t, scopes: [t.scope], id: `plain.${i}` }));
  const plainTpl = pickRule(plainRules, scope, active, seed);
  const tplText = hant ? (plainTpl?.hant ?? (plainTpl ? toHant(plainTpl.template) : '')) : (plainTpl?.template ?? '');
  const plainSummary = interpolateStrict(tplText, { year }) ??
    (hant ? '象意詩簽描述階段傾向與經營重心，具體走向仍取決於現實溝通與行動。' : '象意诗签描述阶段倾向与经营重心，具体走向仍取决于现实沟通与行动。');

  const adviceRules = slipCorpus.adviceTemplates.map((t, i) => ({ ...t, scopes: [t.scope], id: `advice.${i}` }));
  const adviceTpl = pickRule(adviceRules, scope, active, seed);
  const adviceTplText = hant ? (adviceTpl?.hant ?? (adviceTpl ? toHant(adviceTpl.template) : '')) : (adviceTpl?.template ?? '');
  const firstAction = ir.actionChecklist[0]?.actionsDo?.[0] ?? ir.actionChecklist[0]?.actionsTogether?.[0] ?? ir.actionChecklist[0]?.headline ?? '';
  // 优先使用与 posture/核心忠告同义的精炼总诀，避免截断长句造成半截表达
  const goldenAdvice = isCouple
    ? normalizeAdvice(adviceTplText || firstAction, hant ? '先把分歧規則化，再穩步推進' : '先把分歧规则化，再稳步推进')
    : normalizeAdvice(adviceTplText || firstAction, hant ? '先做小閉環，再逐步擴張' : '先做小闭环，再逐步扩张');

  const evidenceRefs = [...new Map(poemLines.flatMap(l => l.evidenceRefs).map(e => [`${e.refId}|${e.party ?? ''}`, e])).values()]
    .sort((a, b) => a.refId.localeCompare(b.refId));
  if (evidenceRefs.length === 0 && signals.length > 0) evidenceRefs.push(...signals[0].evidenceRefs.slice(0, 1));

  const boundaryNote = ctx.boundaryNote ?? ir.boundaryNotice;
  const disclaimer = hant ? (slipCorpus.hantDisclaimer ?? slipCorpus.disclaimer) : slipCorpus.disclaimer;

  const slip: VerdictSlip = {
    id: `slip.${scope.toLowerCase()}.${seed}`,
    scope,
    signTitle,
    toneTag,
    ...(classicGrade ? { classicGrade } : {}),
    poemLines,
    rhymeGroup,
    plainSummary,
    goldenAdvice,
    deterministicSeed: seed,
    ...(boundaryNote ? { boundaryNote } : {}),
    evidenceRefs,
    disclaimer,
  };

  // 安全终审：仅检查可见展示文案，避免把 deterministicSeed / refId / source 等内部字段误判为禁词
  const visibleText = [
    slip.signTitle, slip.toneTag, slip.classicGrade ?? '', slip.rhymeGroup,
    ...slip.poemLines.map(l => l.text),
    slip.plainSummary, slip.goldenAdvice, slip.boundaryNote ?? '', slip.disclaimer,
  ].join('\n');
  if (hasTemplateArtifact(visibleText) || findForbiddenHits(visibleText, extraForbidden).length > 0) {
    const safeTexts = SAFE_FALLBACK_VERSES[hant ? 'hant' : 'hans'];
    const fallbackLines = roles.map(r => ({
      role: r,
      text: safeTexts[r],
      ...(r === 'ZHUAN' ? {} : { rhymeGroup: 'ang' }),
      evidenceRefs: evidenceRefs.length ? evidenceRefs.slice(0, 1) : signals[0]?.evidenceRefs.slice(0, 1) ?? [],
    })) as [SlipLine, SlipLine, SlipLine, SlipLine];
    return {
      ...slip,
      signTitle: hant ? '穩步守心' : '稳步守心',
      toneTag: hant ? '蓄勢之象' : '蓄势之象',
      classicGrade: undefined,
      poemLines: fallbackLines,
      rhymeGroup: 'ang',
      plainSummary: hant ? '象意詩簽僅作階段傾向參考，具體走向取決於現實溝通與行動。' : '象意诗签仅作阶段倾向参考，具体走向取决于现实沟通与行动。',
      goldenAdvice: hant ? '先做小閉環，再逐步擴張' : '先做小闭环，再逐步扩张',
    };
  }
  return slip;
}

function makeSeed(scope: SlipScope, ir: SlipInput, rawSignals: NormalizedSignal[], ctx: PersonalSlipContext & CoupleSlipContext, isCouple: boolean): string {
  const signals = signalsForScope(scope, rawSignals);
  const canonical = canonicalFeatureKey([
    `scope:${scope}`,
    ...signals.map(s => s.tags.join(',')).filter(Boolean),
    ...signals.flatMap(s => s.evidenceRefs.map(e => e.refId)),
    ...(ctx.window ? [`window:${ctx.window}`] : []),
    ...(ctx.dimensions ? ctx.dimensions.map(d => `${d.key}:${Math.round(d.score / 5)}`) : []),
    ...(scope === 'ANNUAL' || scope === 'COUPLE_ANNUAL' ? [`year:${ctx.currentYear ?? new Date().getFullYear()}`] : []),
    ...(ir.domainSections ?? []).map(s => `posture:${s.posture ?? ''}`),
  ]);
  void isCouple;
  return fnv1aHex(canonical);
}

/** 单签生成入口（个人端 / 夫妻端通用；ANNUAL 与 COUPLE_ANNUAL 跟随时间游标） */
export function generateVerdictSlip(
  scope: SlipScope,
  ir: ReportIR | CoupleReportIR,
  signals: NormalizedSignal[],
  ctx: PersonalSlipContext & CoupleSlipContext = {},
): VerdictSlip {
  const isCouple = scope === 'RELATIONSHIP' || scope === 'COUPLE_ANNUAL';
  const seed = makeSeed(scope, ir, signals, ctx, isCouple);
  const extraForbidden = [
    ...EXTRA_FORBIDDEN,
    ...(ctx.locale === 'zh-Hant'
      ? ['克夫', '克妻', '必離', '下下簽', '大凶', '買符化解', '凶簽', '一簽定生死'] : []),
  ].map(safeCompileRegex);
  return buildSlip({ scope, ir, signals, ctx, seed, extraForbidden, isCouple });
}

/** 个人端：本命总批签 + 流年运势签 */
export function generatePersonalSlips(
  ir: ReportIR,
  signals: NormalizedSignal[],
  ctx: PersonalSlipContext = {},
): VerdictSlip[] {
  return [
    generateVerdictSlip('NATAL', ir, signals, ctx),
    generateVerdictSlip('ANNUAL', ir, signals, ctx),
  ];
}

/** 夫妻/伴侣端：关系总批签 + 年度相处签（A/B 交换后文本 100% 相同） */
export function generateCoupleSlips(
  ir: CoupleReportIR,
  signals: NormalizedSignal[],
  ctx: CoupleSlipContext = {},
): VerdictSlip[] {
  return [
    generateVerdictSlip('RELATIONSHIP', ir, signals, ctx),
    generateVerdictSlip('COUPLE_ANNUAL', ir, signals, ctx),
  ];
}
