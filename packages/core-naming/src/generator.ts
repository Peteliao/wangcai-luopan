import { calculateWuGe } from './kangxi-wuge';
import { analyzePhonetics, parsePinyinSyllable } from './phonetics';
import { HOMOPHONE_WORDS, PINYIN_DICT, STROKE_DICT } from './data';
import { CHARACTER_POOL, describeChar } from './pool';
import {
  DICT_VERSION, ELEGANT_IMAGERY, ELEMENT_CN, GENERATION_CHARS,
  HIGH_FREQUENCY_NAME_WARNLIST, POEM_INDEX,
} from './dict-data';
import type {
  Element, FiveGridItem, LuckLevel, PhoneticAnalysisResult, PinyinSyllable, WuGeResult,
} from './types';

/** 六维评分维度 */
export type NameDimension = 'wuge' | 'phonetics' | 'element' | 'meaning' | 'common' | 'imagery';

export interface NameCharacter {
  char: string;
  strokesModern: number;
  strokesKangxi: number;
  /** 不带声调的规范小写拼音，ü 统一写作 v */
  pinyin: string;
  tone: 0 | 1 | 2 | 3 | 4;
  /** 三分法五行：偏旁五行 / 字义五行 / 音律五行 */
  radicalElement: Element;
  meaningElement: Element;
  soundElement: Element;
  gender: 'MALE' | 'FEMALE' | 'NEUTRAL';
  /** 常用度 0..100 */
  commonality: number;
  /** 字义意象标签，如 ['光明','志向'] */
  imagery: string[];
  /** 诗词出处（可选） */
  poem?: string;
  /** 生肖部首（可选） */
  zodiacRadical?: string;
}

export interface NameCandidate {
  /** 完整名（不含姓） */
  name: string;
  chars: string[];
  /** 0..100 综合分 */
  score: number;
  /** 六维分项 0..100 */
  dimensions: Record<NameDimension, number>;
  wuge: WuGeResult;
  phonetics: PhoneticAnalysisResult;
  /** 命中的喜用神与理由 */
  reasons: string[];
  /** 使用的字库版本 */
  dictVersion: string;
}

export interface GenerateNamesOptions {
  surname: string;
  gender: 'MALE' | 'FEMALE' | 'NEUTRAL';
  /** 来自 core-bazi 的喜用神（不可为空；为空时不得执行“缺什么补什么”） */
  usefulElements: Element[];
  /** 用户偏好的字义/意象标签 */
  preferredImagery?: string[];
  /** 必须包含的固定辈分字（如 '思'） */
  fixedChars?: string[];
  /** 禁止使用的字（长辈名讳） */
  bannedChars?: string[];
  /** 候选数量 */
  count?: number;
  /** 单字候选池上限（预剪枝） */
  maxPerCharPool?: number;
  /** 六维自定义权重（未给出的用默认值） */
  weights?: Partial<Record<NameDimension, number>>;
  /** MMR 多样性系数 0..1，越大越分散 */
  mmrLambda?: number;
  /** 固定辈分字位置（默认 ANY，兼容旧行为） */
  fixedPosition?: 'FIRST' | 'SECOND' | 'ANY';
  /** 来自 core-bazi 的忌神（仅作扣分或过滤，绝不臆造“补缺”） */
  unfavorableElements?: Element[];
  /** true=硬过滤忌神字；false/undefined=软扣分 */
  avoidUnfavorable?: boolean;
  /** 五行取用口径：RADICAL 偏旁 / MEANING 字义 / SOUND 音律 / STRICT_ALL 三者皆合；省略时按优先级综合 */
  elementMode?: 'RADICAL' | 'MEANING' | 'SOUND' | 'STRICT_ALL';
}

/** 六个维度的固定顺序（便于前端雷达图与权重表展示） */
export const NAME_DIMENSIONS: readonly NameDimension[] = [
  'wuge', 'phonetics', 'element', 'meaning', 'common', 'imagery',
];

/** 六维默认权重（自定义权重会被归一化到总和为 1） */
export const DEFAULT_WEIGHTS: Record<NameDimension, number> = {
  wuge: 0.25,
  phonetics: 0.2,
  element: 0.25,
  meaning: 0.1,
  common: 0.1,
  imagery: 0.1,
};

/** 默认候选数量 */
export const DEFAULT_CANDIDATE_COUNT = 12;
/** 默认单字候选池上限（预剪枝） */
export const DEFAULT_MAX_PER_CHAR_POOL = 40;
/** 生僻字阈值：常用度低于该值的字不进入候选池 */
export const MIN_COMMONALITY = 35;
/** 默认 MMR 系数 */
export const DEFAULT_MMR_LAMBDA = 0.75;
/** MMR 多样性重排的高分短名单上限（超出部分只按分数排序，不再做多样性取舍） */
export const MMR_SHORTLIST_MAX = 120;
/** 拗口硬过滤的惩罚阈值（penalty 累加达到该值即淘汰） */
export const SEVERE_TONGUE_TWIST_PENALTY = 20;

const LUCK_CN: Record<LuckLevel, string> = {
  DA_JI: '大吉', JI: '吉', BAN_JI: '半吉', XIONG: '凶',
};

const clamp = (v: number, lo = 0, hi = 100): number => Math.max(lo, Math.min(hi, v));

/** 归一化权重：未给出的维度用默认值，最终总和为 1 */
export function normalizeWeights(
  weights?: Partial<Record<NameDimension, number>>,
): Record<NameDimension, number> {
  const merged: Record<NameDimension, number> = { ...DEFAULT_WEIGHTS };
  if (weights) {
    for (const d of NAME_DIMENSIONS) {
      const v = weights[d];
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0) merged[d] = v;
    }
  }
  const sum = NAME_DIMENSIONS.reduce((s, d) => s + merged[d], 0);
  if (sum <= 0) return { ...DEFAULT_WEIGHTS };
  for (const d of NAME_DIMENSIONS) merged[d] = merged[d] / sum;
  return merged;
}

/** 字库外的字无法测算五格时的占位结果 */
function blankWuGe(surname: string, givenName: string): WuGeResult {
  const mk = (name: FiveGridItem['name']): FiveGridItem => ({
    name, raw: 0, normalized: 1, element: 'EARTH', luck: 'BAN_JI', title: '字库缺失，待补算',
  });
  return {
    surnameChars: [...surname],
    givenChars: [...givenName],
    surnameStrokes: [],
    givenStrokes: [],
    grids: {
      tian: mk('天格'), ren: mk('人格'), di: mk('地格'), wai: mk('外格'), zong: mk('总格'),
    },
    sanCai: {
      elements: ['EARTH', 'EARTH', 'EARTH'],
      code: '土土土',
      tianToRen: 'SAME',
      renToDi: 'SAME',
      harmonyScore: 50,
    },
    pendingVariantConfirm: [],
    totalScore: 50,
  };
}

function emptyPhonetics(): PhoneticAnalysisResult {
  return {
    syllables: [],
    pingZePattern: '',
    toneSequence: [],
    issues: [],
    homophones: [],
    score: 50,
  };
}

/** 拼出全名音节序列（姓氏缺失时只分析名） */
function buildSyllables(surname: string, chars: NameCharacter[]): PinyinSyllable[] {
  const out: PinyinSyllable[] = [];
  for (const ch of [...surname]) {
    const py = PINYIN_DICT[ch];
    if (py) out.push(parsePinyinSyllable(ch, py.pinyin, py.tone));
  }
  for (const c of chars) out.push(parsePinyinSyllable(c.char, c.pinyin, c.tone));
  return out;
}

interface ElementScore {
  score: number;
  reasons: string[];
}

/**
 * 五行维度：只奖励与喜用神一致的用字，绝不因为“五行缺失”而扣分。
 * 严禁“缺什么补什么”——没有命中喜用神时保持中性基线 60 分。
 */
function scoreElement(
  chars: NameCharacter[],
  usefulElements: Element[],
  opts?: { unfavorableElements?: Element[]; elementMode?: GenerateNamesOptions['elementMode'] },
): ElementScore {
  const useful = new Set(usefulElements);
  const unfavorable = new Set(opts?.unfavorableElements ?? []);
  const mode = opts?.elementMode;
  if (useful.size === 0 && unfavorable.size === 0) return { score: 60, reasons: [] };
  let total = 0;
  const reasons: string[] = [];
  for (const c of chars) {
    let s = 60;
    let kind = '';
    let matched: Element | null = null;
    const hitRad = useful.has(c.radicalElement);
    const hitMean = useful.has(c.meaningElement);
    const hitSound = useful.has(c.soundElement);
    if (mode === 'RADICAL') { if (hitRad) { s = 100; kind = '偏旁五行'; matched = c.radicalElement; } }
    else if (mode === 'MEANING') { if (hitMean) { s = 100; kind = '字义五行'; matched = c.meaningElement; } }
    else if (mode === 'SOUND') { if (hitSound) { s = 100; kind = '音律五行'; matched = c.soundElement; } }
    else if (mode === 'STRICT_ALL') {
      if (hitRad && hitMean && hitSound) { s = 100; kind = '偏旁/字义/音律'; matched = c.radicalElement; }
    } else if (hitRad) { s = 100; kind = '偏旁五行'; matched = c.radicalElement; }
    else if (hitMean) { s = 85; kind = '字义五行'; matched = c.meaningElement; }
    else if (hitSound) { s = 72; kind = '音律五行'; matched = c.soundElement; }
    if (kind && matched) reasons.push(`喜用神${ELEMENT_CN[matched]}：${kind}匹配`);
    // 忌神软扣分（每命中一维扣 8 分，最多 24 分）
    const badHits = [unfavorable.has(c.radicalElement), unfavorable.has(c.meaningElement), unfavorable.has(c.soundElement)].filter(Boolean).length;
    if (badHits > 0) s -= badHits * 8;
    total += clamp(s);
  }
  return { score: chars.length ? total / chars.length : 60, reasons };
}

/** 含义维度：常用度 + 意象与用户偏好标签的匹配 */
function scoreMeaning(chars: NameCharacter[], preferredImagery: string[]): number {
  if (!chars.length) return 0;
  const avgCommon = chars.reduce((s, c) => s + c.commonality, 0) / chars.length;
  // 无偏好意象时取中性基线，避免与 scoreCommon 重复计入同一 avgCommon
  if (!preferredImagery.length) return 50;
  const matched = chars.filter((c) => c.imagery.some((t) => preferredImagery.includes(t))).length;
  const ratio = matched / chars.length;
  return 0.55 * avgCommon + 0.45 * (50 + 50 * ratio);
}

/** 辨识度维度：常用度 + 高频重名预警降权 */
function scoreCommon(
  chars: NameCharacter[],
  surname: string,
  givenName: string,
): { score: number; reasons: string[] } {
  if (!chars.length) return { score: 0, reasons: [] };
  const avgCommon = chars.reduce((s, c) => s + c.commonality, 0) / chars.length;
  let penalty = 0;
  const reasons: string[] = [];
  const full = surname + givenName;
  if (HIGH_FREQUENCY_NAME_WARNLIST.some((w) => w.name === givenName)) {
    penalty += 25;
    reasons.push(`“${givenName}”属高频重名组合，已降权`);
  } else if (HIGH_FREQUENCY_NAME_WARNLIST.some((w) => w.name === full)) {
    penalty += 20;
    reasons.push(`全名“${full}”重名风险偏高，已降权`);
  }
  if (chars.length >= 2 && chars.every((c) => c.commonality >= 70)) penalty += 8;
  return { score: clamp(avgCommon - penalty), reasons };
}

/** 意象维度：标签丰富度与文雅度 */
function scoreImagery(chars: NameCharacter[]): { score: number; tags: string[] } {
  const tags = Array.from(new Set(chars.flatMap((c) => c.imagery)));
  if (!tags.length) return { score: 40, tags };
  let s = 40 + Math.min(30, tags.length * 6);
  for (const t of tags) if (ELEGANT_IMAGERY.has(t)) s += 4;
  return { score: clamp(s), tags };
}

interface EvalContext {
  surname: string;
  weights: Record<NameDimension, number>;
  usefulElements: Element[];
  preferredImagery: string[];
  bannedChars: Set<string>;
  fixedChars: string[];
  fixedPosition: 'FIRST' | 'SECOND' | 'ANY';
  unfavorableElements: Element[];
  avoidUnfavorable: boolean;
  elementMode?: GenerateNamesOptions['elementMode'];
}

interface EvaluatedName {
  candidate: NameCandidate;
  /** 是否触发硬过滤（硬过滤候选不进入最终结果） */
  blocked: boolean;
  blockReasons: string[];
}

/** 评估一个具体名字（起名与改名对比共用的核心） */
function evaluateName(givenName: string, ctx: EvalContext): EvaluatedName {
  const blockReasons: string[] = [];
  /** 软提示：不影响入选，只作说明 */
  const notes: string[] = [];
  const chars: NameCharacter[] = [];

  for (const ch of givenName) {
    const desc = describeChar(ch);
    if (!desc) {
      blockReasons.push(`“${ch}”不在字库，属生僻字`);
      continue;
    }
    chars.push(desc);
  }

  // 硬过滤 1：长辈名讳字
  for (const ch of givenName) {
    if (ctx.bannedChars.has(ch)) blockReasons.push(`含长辈名讳字“${ch}”`);
  }

  // 硬过滤 2：固定辈分字位置校验（不再自动误杀 GENERATION_CHARS 中其他字）
  const nameChars = [...givenName];
  if (ctx.fixedChars.length > 0) {
    for (const f of ctx.fixedChars) {
      if (ctx.fixedPosition === 'FIRST' && nameChars[0] !== f) blockReasons.push(`固定字“${f}”须位于首位`);
      else if (ctx.fixedPosition === 'SECOND' && nameChars[1] !== f) blockReasons.push(`固定字“${f}”须位于第二位`);
      else if (ctx.fixedPosition === 'ANY' && !nameChars.includes(f)) blockReasons.push(`缺少固定辈分字“${f}”`);
    }
  }
  // 硬过滤 2b：忌神过滤开关（仅对显式传入的 unfavorableElements 生效）
  if (ctx.avoidUnfavorable && ctx.unfavorableElements.length > 0) {
    const bad = new Set(ctx.unfavorableElements);
    for (const c of chars) {
      if (bad.has(c.radicalElement) || bad.has(c.meaningElement)) {
        blockReasons.push(`“${c.char}”命中忌神，已按开关避让`);
      }
    }
  }

  // 五格测算
  const allKnown = chars.length === [...givenName].length;
  let wuge: WuGeResult;
  if (allKnown && givenName.length > 0) {
    try {
      wuge = calculateWuGe(ctx.surname, givenName, { strokeDict: STROKE_DICT });
    } catch {
      // 姓氏不在字库（如复姓/生僻姓）时降级测算，但不应淘汰候选
      wuge = blankWuGe(ctx.surname, givenName);
      notes.push('姓氏缺笔画数据，五格仅作参考');
    }
  } else {
    wuge = blankWuGe(ctx.surname, givenName);
  }

  // 音律与谐音
  const syllables = buildSyllables(ctx.surname, chars);
  const phonetics = syllables.length
    ? analyzePhonetics(syllables, HOMOPHONE_WORDS)
    : emptyPhonetics();

  // 硬过滤 3：BLOCK 级谐音
  const blockHits = phonetics.homophones.filter((h) => h.severity === 'BLOCK');
  if (blockHits.length > 0) {
    blockReasons.push(`谐音命中“${blockHits.map((h) => h.word).join('、')}”`);
  }

  // 硬过滤 4：严重拗口（全名平仄单一 / 声母韵母重复度过高，penalty 累加 ≥ 20）
  const zePingPenalty = phonetics.issues
    .filter((i) => i.kind === 'ALL_ZE' || i.kind === 'ALL_PING')
    .reduce((s, i) => s + i.penalty, 0);
  const samePenalty = phonetics.issues
    .filter((i) => i.kind === 'SAME_INITIAL' || i.kind === 'SAME_FINAL')
    .reduce((s, i) => s + i.penalty, 0);
  if (zePingPenalty >= SEVERE_TONGUE_TWIST_PENALTY) blockReasons.push('全名平仄过于单一，朗读拗口');
  if (samePenalty >= SEVERE_TONGUE_TWIST_PENALTY) blockReasons.push('声母韵母重复度过高，朗读拗口');

  // 六维打分
  const element = scoreElement(chars, ctx.usefulElements, { unfavorableElements: ctx.unfavorableElements, elementMode: ctx.elementMode });
  const meaning = scoreMeaning(chars, ctx.preferredImagery);
  const common = scoreCommon(chars, ctx.surname, givenName);
  const imagery = scoreImagery(chars);

  const dimensions: Record<NameDimension, number> = {
    wuge: clamp(wuge.totalScore),
    phonetics: clamp(phonetics.score),
    element: clamp(element.score),
    meaning: clamp(meaning),
    common: common.score,
    imagery: imagery.score,
  };

  let score = 0;
  for (const d of NAME_DIMENSIONS) score += ctx.weights[d] * dimensions[d];
  score = clamp(Math.round(score));

  // 理由
  const reasons: string[] = [];
  if (ctx.usefulElements.length > 0) {
    // 同一匹配理由只保留一次，避免两个用字都命中时出现重复文案
    reasons.push(...Array.from(new Set(element.reasons)));
    if (element.reasons.length === 0) {
      const cn = ctx.usefulElements.map((e) => ELEMENT_CN[e]).join('、');
      reasons.push(`用字五行未直接命中喜用神（${cn}），仅作中性计分`);
    }
  } else {
    reasons.push('喜用神未提供，仅按音律与五格排序');
  }
  if (allKnown) {
    const sc = wuge.sanCai;
    if (sc.tianToRen === 'GENERATE' && sc.renToDi === 'GENERATE') {
      reasons.push(`三才配置“${sc.code}”相生`);
    } else if (sc.harmonyScore >= 80) {
      reasons.push(`三才配置“${sc.code}”和谐`);
    } else {
      reasons.push(`三才配置“${sc.code}”需留意`);
    }
    reasons.push(`人格数理 ${wuge.grids.ren.normalized} 为${LUCK_CN[wuge.grids.ren.luck]}`);
  }
  const pz = phonetics.pingZePattern;
  if (pz.includes('P') && pz.includes('Z')) reasons.push('平仄相间，朗朗上口');
  else if (phonetics.issues.length === 0) reasons.push('音律协调，无拗口之嫌');
  else reasons.push('声调起伏欠佳，朗读需确认');
  const warnHits = phonetics.homophones.filter((h) => h.severity === 'WARN');
  if (warnHits.length > 0) reasons.push(`需留意近似谐音“${warnHits.map((h) => h.word).join('、')}”`);
  else reasons.push('无谐音歧义');
  const avgCommon = chars.length
    ? chars.reduce((s, c) => s + c.commonality, 0) / chars.length
    : 0;
  reasons.push(avgCommon >= 65 ? '常用度高，书写辨识度好' : '常用度中等，易认易写');
  if (imagery.tags.length > 0) reasons.push(`意象：${imagery.tags.slice(0, 3).join('、')}`);
  const poem = POEM_INDEX[givenName];
  if (poem) reasons.push(`取意“${poem.poem}”（${poem.author}）`);
  reasons.push(...common.reasons);
  reasons.push(...notes);
  if (reasons.length < 2) reasons.push('五格与音律表现均衡');

  return {
    candidate: {
      name: givenName,
      chars: [...givenName],
      score,
      dimensions,
      wuge,
      phonetics,
      reasons,
      dictVersion: DICT_VERSION,
    },
    blocked: blockReasons.length > 0,
    blockReasons,
  };
}

/**
 * 智能起名：预剪枝 → 组合硬过滤 → 六维加权评分 → MMR 多样性重排。
 * 全过程确定性输出，不使用随机数。
 */
export function generateNames(opts: GenerateNamesOptions): NameCandidate[] {
  const surname = (opts.surname ?? '').trim();
  if (!surname) return [];
  const count = Math.max(0, opts.count ?? DEFAULT_CANDIDATE_COUNT);
  if (count === 0) return [];

  const fixedChars = (opts.fixedChars ?? []).map((c) => c.trim()).filter(Boolean);
  if (fixedChars.length > 2) return [];
  const bannedChars = new Set((opts.bannedChars ?? []).map((c) => c.trim()).filter(Boolean));

  // ── 阶段一：单字预剪枝（性别倾向 / 生僻 / 名讳字音避讳 / 辈分字） ──
  const bannedPinyin = new Set<string>();
  for (const c of bannedChars) {
    const py = PINYIN_DICT[c];
    if (py) bannedPinyin.add(py.pinyin);
  }
  const fixedSet = new Set(fixedChars);
  const useful = new Set(opts.usefulElements ?? []);
  const unfavorable = new Set(opts.unfavorableElements ?? []);
  const imagery = new Set(opts.preferredImagery ?? []);
  // 预排综合分：喜用 + 意象偏好 + 常用度，再截取候选池，避免扩展好字被纯常用度截断饿死
  const preRank = (c: NameCharacter): number => {
    const usefulHit = useful.has(c.radicalElement) ? 28 : useful.has(c.meaningElement) ? 22 : useful.has(c.soundElement) ? 16 : 0;
    const imageryHit = c.imagery.filter(t => imagery.has(t)).length * 12;
    const badHit = (unfavorable.has(c.radicalElement) || unfavorable.has(c.meaningElement)) ? -24 : 0;
    return usefulHit + imageryHit + badHit + c.commonality * 0.4;
  };
  const pool = CHARACTER_POOL
    .filter((c) => {
      if (c.gender !== 'NEUTRAL' && c.gender !== opts.gender) return false;
      if (bannedChars.has(c.char)) return false;
      if (bannedPinyin.has(c.pinyin)) return false; // 长辈名讳字音避讳
      if (c.commonality < MIN_COMMONALITY) return false; // 生僻字
      if (fixedSet.has(c.char)) return false; // 辈分字单独占位
      return true;
    })
    .sort((a, b) => preRank(b) - preRank(a) || (a.char < b.char ? -1 : a.char > b.char ? 1 : 0))
    .slice(0, Math.max(2, opts.maxPerCharPool ?? DEFAULT_MAX_PER_CHAR_POOL));

  const fixedPosition = opts.fixedPosition ?? 'ANY';
  // ── 阶段二：组合（尊重 fixedPosition） ──
  const combos: string[][] = [];
  if (fixedChars.length === 1) {
    for (const c of pool) {
      if (fixedPosition === 'FIRST') combos.push([fixedChars[0], c.char]);
      else if (fixedPosition === 'SECOND') combos.push([c.char, fixedChars[0]]);
      else combos.push([fixedChars[0], c.char], [c.char, fixedChars[0]]);
    }
  } else if (fixedChars.length === 2) {
    combos.push(fixedPosition === 'SECOND' ? [fixedChars[1], fixedChars[0]] : [fixedChars[0], fixedChars[1]]);
  } else {
    for (const a of pool) {
      for (const b of pool) {
        if (a.char !== b.char) combos.push([a.char, b.char]);
      }
    }
  }

  const ctx: EvalContext = {
    surname,
    weights: normalizeWeights(opts.weights),
    usefulElements: opts.usefulElements ?? [],
    preferredImagery: opts.preferredImagery ?? [],
    bannedChars,
    fixedChars,
    fixedPosition,
    unfavorableElements: opts.unfavorableElements ?? [],
    avoidUnfavorable: opts.avoidUnfavorable === true,
    elementMode: opts.elementMode,
  };

  // ── 阶段三：硬过滤 + 六维评分 ──
  const scored: NameCandidate[] = [];
  for (const combo of combos) {
    const ev = evaluateName(combo.join(''), ctx);
    if (ev.blocked) continue;
    scored.push(ev.candidate);
  }
  scored.sort((a, b) => b.score - a.score || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  // ── 阶段四：MMR 多样性重排 ──
  return rerankMMR(scored, opts.mmrLambda ?? DEFAULT_MMR_LAMBDA, count);
}

/** 两个候选的相似度：六维向量距离 + 用字重合度 */
function similarity(a: NameCandidate, b: NameCandidate): number {
  const setA = new Set(a.chars);
  const setB = new Set(b.chars);
  const shared = a.chars.filter((c) => setB.has(c)).length;
  const union = new Set([...setA, ...setB]).size;
  const charSim = union === 0 ? 0 : shared / union;
  let dist = 0;
  for (const d of NAME_DIMENSIONS) {
    const diff = a.dimensions[d] - b.dimensions[d];
    dist += diff * diff;
  }
  // 六维取值域均为 0..100，最大欧氏距离为 100 * sqrt(维度数)，归一化后落在 0..1
  const maxDist = 100 * Math.sqrt(NAME_DIMENSIONS.length);
  const dimSim = 1 - Math.min(1, Math.sqrt(dist) / maxDist);
  return 0.6 * charSim + 0.4 * dimSim;
}

/**
 * MMR 重排：lambda=1 纯按分数，lambda=0 纯按多样性。
 * 确定性：同分时保持输入顺序。
 */
export function rerankMMR(
  candidates: NameCandidate[],
  lambda: number,
  limit?: number,
): NameCandidate[] {
  const l = clamp(Number.isFinite(lambda) ? lambda : 1, 0, 1);
  const max = Math.max(0, limit ?? candidates.length);
  if (max === 0) return [];
  // 多样性重排只在高分短名单内进行；名单过大时直接按分数取前 N（避免 O(k^2 n) 爆炸）
  const ranked = candidates
    .map((cand, idx) => ({ cand, idx }))
    .sort((a, b) => b.cand.score - a.cand.score || a.idx - b.idx)
    .map((x) => x.cand);
  if (max > MMR_SHORTLIST_MAX) return ranked.slice(0, max);
  const remaining = ranked.slice(0, Math.max(MMR_SHORTLIST_MAX, max));
  const selected: NameCandidate[] = [];
  while (selected.length < max && remaining.length > 0) {
    let bestIdx = 0;
    let bestValue = -Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const cand = remaining[i];
      const relevance = cand.score / 100;
      let maxSim = 0;
      for (const s of selected) {
        const sim = similarity(cand, s);
        if (sim > maxSim) maxSim = sim;
      }
      const mmr = l * relevance - (1 - l) * maxSim;
      if (mmr > bestValue + 1e-9) {
        bestValue = mmr;
        bestIdx = i;
      }
    }
    selected.push(remaining.splice(bestIdx, 1)[0]);
  }
  return selected;
}

/** 改名对比：在同一姓氏、同一权重下对多个名字排序 */
export function compareNames(
  surname: string,
  givenNames: string[],
  opts: {
    usefulElements: Element[];
    weights?: Partial<Record<NameDimension, number>>;
    /** 复用 generateNames 已算好的候选，避免重复评估 */
    candidatePool?: NameCandidate[];
  },
): Array<{ name: string; candidate: NameCandidate; rank: number; deltaToBest: number }> {
  const pool = new Map((opts.candidatePool ?? []).map(c => [c.name, c]));
  const ctx: EvalContext = {
    surname: (surname ?? '').trim(),
    weights: normalizeWeights(opts.weights),
    usefulElements: opts.usefulElements ?? [],
    preferredImagery: [],
    bannedChars: new Set(),
    fixedChars: [],
    fixedPosition: 'ANY',
    unfavorableElements: [],
    avoidUnfavorable: false,
  };
  const rows = givenNames.map((g) => {
    const given = g.trim();
    const cached = pool.get(given);
    const ev = cached ? { candidate: cached, blocked: false, blockReasons: [] } : evaluateName(given, ctx);
    const candidate = ev.candidate;
    if (ev.blocked) {
      // 字库数据缺口（字不在字库）与真正的硬性风险（谐音/名讳/辈分）区别对待
      const onlyDataGap = ev.blockReasons.every((r) => r.includes('不在字库'));
      candidate.score = clamp(candidate.score - (onlyDataGap ? 15 : 30));
      candidate.reasons = [
        ...candidate.reasons,
        `存在硬性风险：${ev.blockReasons.join('；')}`,
      ];
    }
    return { name: ctx.surname + given, candidate };
  });
  rows.sort(
    (a, b) => b.candidate.score - a.candidate.score
      || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
  );
  const best = rows.length ? rows[0].candidate.score : 0;
  return rows.map((r, i) => ({
    ...r,
    rank: i + 1,
    deltaToBest: Math.round((best - r.candidate.score) * 10) / 10,
  }));
}

export type BrandNameMode = 'COMPANY' | 'PEN_NAME';

export interface BrandNameOptions {
  /** 品牌前缀 / 姓氏（1–4 字） */
  prefix: string;
  mode: BrandNameMode;
  usefulElements: Element[];
  count?: number;
}

export interface BrandNameCandidate {
  name: string;
  chars: string[];
  score: number;
  reasons: string[];
  wugeScore: number;
  phoneticsScore: number;
}

/**
 * 公司名 / 笔名扩展（架构方案 §四.4.3）：
 * 复用单字池与六维评分中的字义/音律/喜用维度，不依赖姓氏五格完整性；
 * 结果确定性排序，同分按字典序，便于复现。
 */
export function generateBrandNames(opts: BrandNameOptions): BrandNameCandidate[] {
  const prefix = (opts.prefix ?? '').trim();
  if (!prefix) return [];
  const count = Math.max(1, opts.count ?? 8);
  const modeTags: Record<BrandNameMode, string[]> = {
    COMPANY: ['志向', '稳健', '创新', '光明', '诚信', '进取'],
    PEN_NAME: ['文雅', '意境', '诗意', '清雅', '才情', '灵动'],
  };
  const pool = CHARACTER_POOL
    .filter(c => c.commonality >= MIN_COMMONALITY)
    .sort((a, b) => b.commonality - a.commonality || (a.char < b.char ? -1 : a.char > b.char ? 1 : 0))
    .slice(0, 36);
  const wantTags = modeTags[opts.mode];
  const rows: BrandNameCandidate[] = [];
  for (const a of pool) {
    for (const b of pool) {
      if (a.char === b.char) continue;
      const chars = [a, b];
      let elementHits = 0;
      for (const c of chars) {
        if (opts.usefulElements.includes(c.radicalElement) || opts.usefulElements.includes(c.meaningElement)) elementHits++;
      }
      const tagHits = chars.reduce((n, c) => n + c.imagery.filter(t => wantTags.includes(t)).length, 0);
      const tonalContrast = a.tone !== b.tone ? 6 : 0;
      const common = (a.commonality + b.commonality) / 2;
      const score = Math.round(Math.min(100, 46 + elementHits * 12 + tagHits * 4 + tonalContrast + (common - 50) * 0.25));
      if (score < 62) continue;
      const syllables = [
        ...[...prefix].map(ch => {
          const py = PINYIN_DICT[ch];
          return py ? parsePinyinSyllable(ch, py.pinyin, py.tone) : null;
        }),
        ...chars.map(c => parsePinyinSyllable(c.char, c.pinyin, c.tone)),
      ].filter((x): x is ReturnType<typeof parsePinyinSyllable> => x !== null);
      const ph = syllables.length ? analyzePhonetics(syllables, HOMOPHONE_WORDS) : emptyPhonetics();
      if (ph.homophones.some(h => h.severity === 'BLOCK')) continue;
      const reasons: string[] = [];
      if (elementHits > 0) reasons.push(`字义/偏旁契合喜用（${opts.usefulElements.join('、')}）`);
      if (tagHits > 0) reasons.push(`意象标签命中：${chars.flatMap(c => c.imagery.filter(t => wantTags.includes(t))).slice(0, 2).join('、')}`);
      if (tonalContrast > 0) reasons.push('声调有起伏，朗朗上口');
      rows.push({
        name: prefix + a.char + b.char,
        chars: [a.char, b.char],
        score,
        reasons: reasons.length ? reasons : ['用字常用、读音清晰'],
        wugeScore: 0,
        phoneticsScore: ph.score,
      });
    }
  }
  rows.sort((x, y) => y.score - x.score || (x.name < y.name ? -1 : 1));
  // 简单去重：优先保留首字不同的候选，增强多样性
  const seenFirst = new Set<string>();
  const diverse: BrandNameCandidate[] = [];
  for (const r of rows) {
    if (seenFirst.has(r.chars[0])) continue;
    seenFirst.add(r.chars[0]);
    diverse.push(r);
    if (diverse.length >= count) break;
  }
  return diverse;
}
