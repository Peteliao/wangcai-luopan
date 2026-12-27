import lzString from 'lz-string';
import type { AdviceCard, ReportIR } from '../../core-report/src/schema';
import {
  checkUserQueryCrisis, findForbiddenHits, hasTemplateArtifact, safeCompileRegex, verifyAiOutput,
} from '../../core-report/src/safety';
import { binaryStringToBytes, bytesToBinaryString, cborDecode, cborEncode } from './cbor';

export * from './cbor';

export function collectEvidenceRefIds(ir: ReportIR): Set<string> {
  const ids = new Set<string>();
  for (const sec of ir.domainSections) {
    for (const card of sec.cards) for (const e of card.evidenceRefs) ids.add(e.refId);
  }
  for (const card of ir.actionChecklist) for (const e of card.evidenceRefs) ids.add(e.refId);
  for (const slip of ir.slips ?? []) {
    for (const e of slip.evidenceRefs) ids.add(e.refId);
    for (const line of slip.poemLines) for (const e of line.evidenceRefs) ids.add(e.refId);
  }
  return ids;
}

export function buildAiPrompt(ir: ReportIR, userContext: string): string {
  const allowed = [...collectEvidenceRefIds(ir)].join(', ');
  return [
    '你是旺财小罗盘的个性化解读润色助手。只能基于以下 ReportIR 展开，不得虚构任何星曜、神煞、年份或格局。',
    '每条个性化建议必须使用 [ref:refId] 标注依据，且只能使用给定 refId。',
    '禁止输出宿命论、医疗诊断、投资荐股、法律胜负保证与任何改运商品诱导。',
    `允许的 refId：${allowed}`,
    `用户补充背景：${userContext || '（未提供）'}`,
    'ReportIR：',
    JSON.stringify(ir),
  ].join('\n');
}

export interface AiOutputCheck {
  ok: boolean;
  hallucinatedRefs: string[];
  forbiddenHits: string[];
  citedCount: number;
}

export function validateAiOutput(aiText: string, allowedRefIds: Set<string>, forbiddenRegexes: RegExp[]): AiOutputCheck {
  return verifyAiOutput(aiText, allowedRefIds, forbiddenRegexes);
}

/** 脱敏分享结构：只保留结构字段，去除出生信息、个人备注与证据细节 */
function desensitizeReport(ir: ReportIR) {
  return {
    contentPackVersion: ir.contentPackVersion,
    style: ir.style,
    executiveSummary: ir.executiveSummary,
    domainSections: ir.domainSections.map(s => ({
      domain: s.domain,
      title: s.title,
      posture: s.posture,
      crossSystemStatus: s.crossSystemStatus,
      narrative: s.narrative,
      cards: s.cards.map(c => ({ id: c.id, headline: c.headline, actionsDo: c.actionsDo, actionsAvoid: c.actionsAvoid })),
    })),
    actionChecklist: ir.actionChecklist.map((c: AdviceCard) => ({ id: c.id, headline: c.headline, actionsDo: c.actionsDo })),
    safetyDisclaimer: ir.safetyDisclaimer,
  };
}

/**
 * 脱敏分享编码（v2）：JSON → CBOR → lz-string。
 * 前缀 'c1.' 标识 CBOR 载荷；decodeShare 同时兼容旧版纯 JSON 令牌。
 */
export function encodeShare(ir: ReportIR): string {
  const bytes = cborEncode(desensitizeReport(ir));
  return `c1.${lzString.compressToEncodedURIComponent(bytesToBinaryString(bytes))}`;
}

export function decodeShare(token: string): unknown {
  if (token.startsWith('c1.')) {
    const raw = lzString.decompressFromEncodedURIComponent(token.slice(3));
    if (!raw) throw new Error('INVALID_SHARE_TOKEN');
    return cborDecode(binaryStringToBytes(raw));
  }
  const raw = lzString.decompressFromEncodedURIComponent(token);
  if (!raw) throw new Error('INVALID_SHARE_TOKEN');
  return JSON.parse(raw);
}

/* ===================== BYOK AI 个性化润色（架构方案 §六.4 / §七） ===================== */

export interface ByokConfig {
  /** OpenAI 兼容的 chat completions 端点，如 https://api.openai.com/v1/chat/completions */
  endpoint: string;
  apiKey: string;
  model: string;
}

export interface ByokResult {
  ok: boolean;
  text: string;
  check?: AiOutputCheck;
  error?: string;
}

/** 仅允许 HTTPS 端点；本地调试放行 http://localhost 与 http://127.0.0.1 */
export function assertSafeAiEndpoint(endpoint: string): void {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    throw new Error('UNSAFE_AI_ENDPOINT');
  }
  const isHttps = url.protocol === 'https:';
  const isLocal = url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
  if (!isHttps && !isLocal) throw new Error('UNSAFE_AI_ENDPOINT');
  if (url.username || url.password) throw new Error('UNSAFE_AI_ENDPOINT');
}

/** 防御性危机拦截：即使调用方漏检，也不把高危文本发往外部 LLM */
function blockedByCrisis(userContext: string): boolean {
  return checkUserQueryCrisis(userContext).triggered;
}

/** 双人 AI 引用的 party 一致性核验：明确指向单方的行，不得只引用另一方的证据 */
export function checkCouplePartyCitations(aiText: string, ir: CoupleReportIR): string[] {
  const parties = collectCoupleEvidenceParties(ir);
  const mismatches: string[] = [];
  for (const rawLine of aiText.split(/\r?\n/)) {
    const cited = [...rawLine.matchAll(/\[ref:([a-zA-Z0-9_.:-]+)\]/g)].map(m => m[1]);
    if (cited.length === 0) continue;
    const padded = ` ${rawLine} `;
    const hasA = /[^A-Za-z]A[^A-Za-z]/.test(padded);
    const hasB = /[^A-Za-z]B[^A-Za-z]/.test(padded);
    if (hasA === hasB) continue; // 同时提及双方或未明确指向单方
    const target = hasA ? 'A' : 'B';
    const other = hasA ? 'B' : 'A';
    for (const refId of cited) {
      const owners = parties[refId];
      if (!owners || owners.length === 0) continue; // refId 幻觉由 verifyAiOutput 拦截
      if (!owners.includes(target) && !owners.includes('CROSS') && owners.length === 1 && owners.includes(other)) {
        mismatches.push(`${refId}:${target}`);
      }
    }
  }
  return [...new Set(mismatches)];
}

const SYSTEM_PROMPT =
  '你是旺财小罗盘的个性化解读润色助手。只能基于用户提供的 ReportIR 展开情境化建议，不得虚构星曜、神煞、年份或格局。' +
  '每条建议必须使用 [ref:refId] 标注依据且只能引用给定 refId；禁止宿命论、医疗诊断、投资荐股、法律胜负保证、改运商品诱导。';

/**
 * 真实 BYOK 调用：仅将 ReportIR 与用户主动填写的背景发送到用户指定的端点。
 * 返回文本会经过引用校验器与禁词滤网；未通过时自动降级为离线安全文本。
 */
export async function callByokAi(
  config: ByokConfig,
  ir: ReportIR,
  userContext: string,
  forbiddenPatterns: string[],
  fallbackText: string,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<ByokResult> {
  const allowed = collectEvidenceRefIds(ir);
  try {
    assertSafeAiEndpoint(config.endpoint);
    if (blockedByCrisis(userContext)) return { ok: false, text: fallbackText, error: 'AI_CRISIS_BLOCKED' };
    const res = await fetchImpl(config.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        temperature: 0.4,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: buildAiPrompt(ir, userContext) },
        ],
      }),
      signal,
    });
    if (!res.ok) {
      return { ok: false, text: fallbackText, error: `AI_HTTP_${res.status}` };
    }
    const data = await res.json() as { choices?: Array<{ message?: { content?: string } }> };
    const text = data.choices?.[0]?.message?.content?.trim() ?? '';
    if (!text) return { ok: false, text: fallbackText, error: 'AI_EMPTY_RESPONSE' };
    if (blockedByCrisis(text)) return { ok: false, text: fallbackText, error: 'AI_CRISIS_BLOCKED' };
    const regexes = forbiddenPatterns.map(safeCompileRegex);
    const check = validateAiOutput(text, allowed, regexes);
    if (!check.ok) {
      return { ok: false, text: fallbackText, check, error: 'AI_OUTPUT_REJECTED' };
    }
    return { ok: true, text, check };
  } catch (e) {
    return { ok: false, text: fallbackText, error: e instanceof Error ? e.message : 'AI_REQUEST_FAILED' };
  }
}

/* ===================== 双人合盘分享与 AI 引用校验（区分 party A/B/CROSS） ===================== */

import type { CoupleReportIR, CoupleAdviceCard } from '../../core-report/src/synastry-schema';

export function collectCoupleEvidenceRefIds(ir: CoupleReportIR): Set<string> {
  const ids = new Set<string>();
  for (const card of ir.cards) for (const e of card.evidenceRefs) ids.add(e.refId);
  for (const card of ir.actionChecklist) for (const e of card.evidenceRefs) ids.add(e.refId);
  return ids;
}

export function collectCoupleEvidenceParties(ir: CoupleReportIR): Record<string, Array<'A' | 'B' | 'CROSS'>> {
  const map: Record<string, Array<'A' | 'B' | 'CROSS'>> = {};
  for (const card of [...ir.cards, ...ir.actionChecklist]) {
    for (const e of card.evidenceRefs) {
      const arr = map[e.refId] ?? [];
      if (!arr.includes(e.party)) arr.push(e.party);
      map[e.refId] = arr;
    }
  }
  return map;
}

export function buildCoupleAiPrompt(ir: CoupleReportIR, userContext: string): string {
  const allowed = [...collectCoupleEvidenceRefIds(ir)].join(', ');
  const parties = JSON.stringify(collectCoupleEvidenceParties(ir));
  return [
    '你是旺财小罗盘的双人合盘解读润色助手。只能基于以下双人 ReportIR 展开，不得虚构任何星曜、神煞、年份、格局或现实事件。',
    '每条个性化建议必须使用 [ref:refId] 标注依据，且只能使用给定 refId；引用归属方以 party 映射为准（A / B / CROSS）。',
    '必须分别给出对 A 与对 B 的建议以及双方共同行动；禁止宿命论、禁止挑拨或劝分、禁止性别刻板印象、禁止医疗/心理诊断、投资荐股、法律胜负保证与改运商品诱导。',
    '如用户背景涉及家暴、人身威胁、强制控制或自伤，不得用合盘结果劝其忍耐，必须优先建议寻求专业机构与紧急求助渠道。',
    `允许的 refId 与 party 映射：${parties}`,
    `允许的 refId：${allowed}`,
    `用户补充背景：${userContext || '（未提供）'}`,
    '双人 ReportIR：',
    JSON.stringify(ir),
  ].join('\n');
}

function desensitizeCoupleReport(ir: CoupleReportIR) {
  const stripCard = (c: CoupleAdviceCard) => ({
    id: c.id,
    domain: c.domain,
    horizon: c.horizon,
    posture: c.posture,
    headline: c.headline,
    observation: c.observation,
    tensionNote: c.tensionNote,
    actionsForA: c.actionsForA,
    actionsForB: c.actionsForB,
    actionsTogether: c.actionsTogether,
    actionsAvoid: c.actionsAvoid,
    evidence: c.evidenceRefs.map(e => ({ party: e.party, label: e.label })),
  });
  return {
    contentPackVersion: ir.contentPackVersion,
    style: ir.style,
    executiveSummary: ir.executiveSummary,
    cards: ir.cards.map(stripCard),
    actionChecklist: ir.actionChecklist.map(stripCard),
    safetyDisclaimer: ir.safetyDisclaimer,
    heuristicNote: ir.heuristicNote,
  };
}

/** 双人脱敏分享（v1 CBOR）：隐去双方姓名、精确出生日期/时间与医院经纬度，仅保留忠告结构 */
export function encodeCoupleShare(ir: CoupleReportIR): string {
  const bytes = cborEncode(desensitizeCoupleReport(ir));
  return `cp1.${lzString.compressToEncodedURIComponent(bytesToBinaryString(bytes))}`;
}

export function decodeCoupleShare(token: string): unknown {
  if (!token.startsWith('cp1.')) throw new Error('INVALID_COUPLE_SHARE_TOKEN');
  const raw = lzString.decompressFromEncodedURIComponent(token.slice(4));
  if (!raw) throw new Error('INVALID_COUPLE_SHARE_TOKEN');
  return cborDecode(binaryStringToBytes(raw));
}

/** 双人 AI 输出校验：伪造 refId、禁词、空槽位与挑拨/劝分词均拦截 */
export async function callCoupleByokAi(
  config: ByokConfig,
  ir: CoupleReportIR,
  userContext: string,
  forbiddenPatterns: string[],
  fallbackText: string,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<ByokResult> {
  const allowed = collectCoupleEvidenceRefIds(ir);
  try {
    assertSafeAiEndpoint(config.endpoint);
    if (blockedByCrisis(userContext)) return { ok: false, text: fallbackText, error: 'AI_CRISIS_BLOCKED' };
    const res = await fetchImpl(config.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.apiKey}` },
      body: JSON.stringify({
        model: config.model,
        temperature: 0.4,
        messages: [
          { role: 'system', content: '你是旺财小罗盘的双人合盘解读润色助手。只能基于 ReportIR 展开，必须用 [ref:refId] 引用且不得虚构；禁止挑拨、劝分、宿命论与恐吓。' },
          { role: 'user', content: buildCoupleAiPrompt(ir, userContext) },
        ],
      }),
      signal,
    });
    if (!res.ok) return { ok: false, text: fallbackText, error: `AI_HTTP_${res.status}` };
    const data = await res.json() as { choices?: Array<{ message?: { content?: string } }> };
    const text = data.choices?.[0]?.message?.content?.trim() ?? '';
    if (!text) return { ok: false, text: fallbackText, error: 'AI_EMPTY_RESPONSE' };
    if (blockedByCrisis(text)) return { ok: false, text: fallbackText, error: 'AI_CRISIS_BLOCKED' };
    const regexes = forbiddenPatterns.map(safeCompileRegex);
    const check = validateAiOutput(text, allowed, regexes);
    if (!check.ok) return { ok: false, text: fallbackText, check, error: 'AI_OUTPUT_REJECTED' };
    const partyMismatches = checkCouplePartyCitations(text, ir);
    if (partyMismatches.length > 0) return { ok: false, text: fallbackText, check, error: 'AI_PARTY_MISMATCH' };
    return { ok: true, text, check };
  } catch (e) {
    return { ok: false, text: fallbackText, error: e instanceof Error ? e.message : 'AI_REQUEST_FAILED' };
  }
}

/* ===================== 批签 AI 润色后置校验（严格 4 句 / 同字数 / 引用合法） ===================== */

import type { SlipLine, VerdictSlip } from '../../core-report/src/slip-schema';

export interface SlipPolishCheck {
  ok: boolean;
  lines?: string[];
  error?: string;
  forbiddenHits: string[];
  hallucinatedRefs: string[];
}

/** 校验 AI 润色签诗：严格 4 句、每句 5 或 7 字且字数一致、禁词 0 命中、[ref:...] 合法 */
export function validatePolishedSlip(
  aiText: string,
  slip: VerdictSlip,
  forbiddenRegexes: RegExp[],
): SlipPolishCheck {
  const allowed = new Set(slip.evidenceRefs.map(e => e.refId));
  for (const line of slip.poemLines) for (const e of line.evidenceRefs) allowed.add(e.refId);
  const forbiddenHits = findForbiddenHits(aiText, forbiddenRegexes);
  const cited = [...aiText.matchAll(/\[ref:([a-zA-Z0-9_.:-]+)\]/g)].map(m => m[1]);
  const hallucinatedRefs = [...new Set(cited.filter(id => !allowed.has(id)))];
  const rawLines = aiText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (rawLines.length !== 4) return { ok: false, error: 'AI_SLIP_NOT_FOUR_LINES', forbiddenHits, hallucinatedRefs };
  if (forbiddenHits.length > 0) return { ok: false, error: 'AI_SLIP_FORBIDDEN', forbiddenHits, hallucinatedRefs };
  if (hallucinatedRefs.length > 0) return { ok: false, error: 'AI_SLIP_BAD_REF', forbiddenHits, hallucinatedRefs };
  if (hasTemplateArtifact(aiText)) return { ok: false, error: 'AI_SLIP_ARTIFACT', forbiddenHits, hallucinatedRefs };
  const texts = rawLines.map(l => l.replace(/\[ref:[a-zA-Z0-9_.:-]+\]/g, '').replace(/[。！？，、；：""''「」『』\s]/g, ''));
  const lengths = texts.map(t => [...t].filter(c => /[\u4e00-\u9fff]/.test(c)).length);
  if (!lengths.every(n => n === 5 || n === 7) || new Set(lengths).size !== 1) {
    return { ok: false, error: 'AI_SLIP_LENGTH_MISMATCH', forbiddenHits, hallucinatedRefs };
  }
  return { ok: true, lines: texts, forbiddenHits, hallucinatedRefs };
}

export interface SlipPolishResult {
  ok: boolean;
  slip: VerdictSlip;
  check: SlipPolishCheck;
  error?: string;
}

/** 可选 BYOK AI 签诗润色：校验失败自动回退离线确定性签文 */
export async function polishVerdictSlipWithAi(
  config: ByokConfig,
  slip: VerdictSlip,
  forbiddenPatterns: string[],
  signal?: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<SlipPolishResult> {
  const allowed = [...new Set(slip.evidenceRefs.map(e => e.refId))].join(', ');
  const prompt = [
    '你是旺财小罗盘签诗润色助手。仅基于给定 VerdictSlip 改写四句签诗，不得虚构星曜、神煞、年份或吉凶断言。',
    `严格输出 4 行，每行 7 个汉字（不带句末标点），并在句末附一个 [ref:refId]；只能使用给定 refId：${allowed}。`,
    '第 2、4 句须押同一韵（ rhymeGroup=' + slip.rhymeGroup + '），第 3 句以仄声收束；语气克制，不含恐吓、宿命论与吉凶定论。',
    '禁止出现：下下签、大凶、上上大吉必发、克夫克妻、必离、短命、破产注定、买符化解、改运法事。',
    '原文：' + JSON.stringify(slip),
  ].join('\n');
  try {
    assertSafeAiEndpoint(config.endpoint);
    const res = await fetchImpl(config.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.apiKey}` },
      body: JSON.stringify({
        model: config.model,
        temperature: 0.3,
        messages: [
          { role: 'system', content: '你是克制、可溯源的签诗润色助手，只输出 4 行诗与 [ref:refId]。' },
          { role: 'user', content: prompt },
        ],
      }),
      signal,
    });
    if (!res.ok) return { ok: false, slip, check: { ok: false, forbiddenHits: [], hallucinatedRefs: [], error: `AI_HTTP_${res.status}` }, error: `AI_HTTP_${res.status}` };
    const data = await res.json() as { choices?: Array<{ message?: { content?: string } }> };
    const text = data.choices?.[0]?.message?.content?.trim() ?? '';
    const check = validatePolishedSlip(text, slip, forbiddenPatterns.map(safeCompileRegex));
    if (!check.ok || !check.lines) {
      return { ok: false, slip, check, error: check.error ?? 'AI_SLIP_REJECTED' };
    }
    const poemLines = slip.poemLines.map((line, i): SlipLine => ({ ...line, text: check.lines![i] })) as [SlipLine, SlipLine, SlipLine, SlipLine];
    return { ok: true, slip: { ...slip, poemLines }, check };
  } catch (e) {
    return {
      ok: false, slip,
      check: { ok: false, forbiddenHits: [], hallucinatedRefs: [], error: 'AI_REQUEST_FAILED' },
      error: e instanceof Error ? e.message : 'AI_REQUEST_FAILED',
    };
  }
}
