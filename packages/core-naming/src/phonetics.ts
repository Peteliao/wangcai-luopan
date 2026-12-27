import {
  HomophoneEntry, HomophoneHit, PhoneticAnalysisResult, PinyinSyllable,
} from './types';

const INITIALS = [
  'zh', 'ch', 'sh',
  'b', 'p', 'm', 'f', 'd', 't', 'n', 'l',
  'g', 'k', 'h', 'j', 'q', 'x', 'r', 'z', 'c', 's', 'y', 'w',
];

const RETROFLEX_SIBILANTS = new Set(['zh', 'ch', 'sh', 'r']);
const DENTAL_SIBILANTS = new Set(['z', 'c', 's']);

/** 拆解单字拼音，完整处理 jqx+u→ü、iu/ui/un 简写还原与舌尖元音区分 */
export function parsePinyinSyllable(char: string, rawPinyin: string, tone: 0 | 1 | 2 | 3 | 4): PinyinSyllable {
  const base = rawPinyin.trim().toLowerCase().replace(/ü/g, 'v').replace(/[^a-z]/g, '');
  let initial = '';
  for (const ini of INITIALS) {
    if (base.startsWith(ini)) {
      initial = ini;
      break;
    }
  }
  let rawFinal = base.slice(initial.length);

  // 零声母 y/w 正字法还原
  if (initial === 'y') {
    if (rawFinal === 'u') rawFinal = 'v';
    else if (rawFinal === 'ue') rawFinal = 've';
    else if (rawFinal === 'uan') rawFinal = 'van';
    else if (rawFinal === 'un') rawFinal = 'vn';
    else if (!rawFinal.startsWith('i')) rawFinal = 'i' + rawFinal;
    initial = '';
  } else if (initial === 'w') {
    if (!rawFinal.startsWith('u')) rawFinal = 'u' + rawFinal;
    initial = '';
  }

  // j/q/x 后的 u 实际为 ü
  if ((initial === 'j' || initial === 'q' || initial === 'x') && rawFinal.startsWith('u')) {
    rawFinal = 'v' + rawFinal.slice(1);
  }

  // 简写韵母还原
  if (rawFinal === 'iu') rawFinal = 'iou';
  else if (rawFinal === 'ui') rawFinal = 'uei';
  else if (rawFinal === 'un') rawFinal = 'uen';
  else if (rawFinal === 'vn') rawFinal = 'ven';

  // 区分舌尖元音（避免 "施 shi" 与 "李 li" 误报叠韵）
  if (rawFinal === 'i') {
    if (RETROFLEX_SIBILANTS.has(initial)) rawFinal = 'i_retro';
    else if (DENTAL_SIBILANTS.has(initial)) rawFinal = 'i_dental';
  }

  const pingZe: 'P' | 'Z' | 'N' =
    tone === 1 || tone === 2 ? 'P' : tone === 3 || tone === 4 ? 'Z' : 'N';

  return { char, base, tone, initial, final: rawFinal, pingZe };
}

/** 常见口音/方言模糊归一（仅用于可选谐音加强检测） */
function accentNormalize(sylBase: string): string {
  return sylBase
    .replace(/^zh/, 'z').replace(/^ch/, 'c').replace(/^sh/, 's')
    .replace(/^l/, 'n')
    .replace(/ing$/, 'in').replace(/eng$/, 'en').replace(/ang$/, 'an');
}

/** 常见声母/韵母绕口混淆组 */
const CONFUSING_INITIAL_GROUPS = [
  new Set(['z', 'zh']), new Set(['c', 'ch']), new Set(['s', 'sh']),
  new Set(['n', 'l']), new Set(['f', 'h']),
];

function isConfusingInitialPair(a: string, b: string): boolean {
  if (!a || !b || a === b) return false;
  return CONFUSING_INITIAL_GROUPS.some(g => g.has(a) && g.has(b));
}

export interface HomophoneOptions {
  enableAccentFuzzy?: boolean; // 默认 true（对“WARN”级提示有用）
}

/** 拼音滑窗谐音扫描（支持全名及所有长度 >=2 的连续子串） */
export function detectHomophones(
  syllables: PinyinSyllable[],
  dict: HomophoneEntry[],
  opts: HomophoneOptions = {},
): HomophoneHit[] {
  const enableFuzzy = opts.enableAccentFuzzy ?? true;

  // 构建哈希索引，时间复杂度 O(n^2) 而非 O(n^2 * dict.length)
  const exactIndex = new Map<string, HomophoneEntry[]>();
  const fuzzyIndex = new Map<string, HomophoneEntry[]>();
  for (const entry of dict) {
    const key = entry.pinyin.trim().toLowerCase().replace(/ü/g, 'v').replace(/\s+/g, ' ');
    exactIndex.set(key, [...(exactIndex.get(key) ?? []), entry]);
    if (enableFuzzy) {
      const fKey = key.split(' ').map(accentNormalize).join(' ');
      fuzzyIndex.set(fKey, [...(fuzzyIndex.get(fKey) ?? []), entry]);
    }
  }

  const hits: HomophoneHit[] = [];
  const dedup = new Set<string>();
  const n = syllables.length;

  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j <= n; j++) {
      const window = syllables.slice(i, j);
      const joinedBase = window.map(s => s.base).join(' ');
      const joinedChars = window.map(s => s.char).join('');
      const tones = window.map(s => s.tone);

      const exactMatches = exactIndex.get(joinedBase) ?? [];
      for (const entry of exactMatches) {
        const toneOk = entry.toneSensitive && entry.tones
          ? entry.tones.length === tones.length && entry.tones.every((t, k) => t === tones[k])
          : true;
        if (!toneOk) continue;
        const dKey = `${i}:${j}:${entry.word}`;
        if (dedup.has(dKey)) continue;
        dedup.add(dKey);
        hits.push({
          matchedChars: joinedChars,
          matchedPinyin: joinedBase,
          word: entry.word,
          severity: entry.severity,
          matchMode: entry.toneSensitive ? 'EXACT_TONE' : 'TONELESS',
          startIndex: i,
          endIndex: j,
          note: entry.note,
        });
      }

      if (enableFuzzy) {
        const fuzzyKey = window.map(s => accentNormalize(s.base)).join(' ');
        const fuzzyMatches = fuzzyIndex.get(fuzzyKey) ?? [];
        for (const entry of fuzzyMatches) {
          if (entry.toneSensitive) continue; // 带调词不走模糊口音误报
          const dKey = `${i}:${j}:${entry.word}`;
          if (dedup.has(dKey)) continue;
          dedup.add(dKey);
          hits.push({
            matchedChars: joinedChars,
            matchedPinyin: joinedBase,
            word: entry.word,
            // 模糊口音匹配统一降级为 WARN，避免过度误杀好名字
            severity: 'WARN',
            matchMode: 'FUZZY_ACCENT',
            startIndex: i,
            endIndex: j,
            note: entry.note ? `${entry.note}（平翘/前后鼻音或 n/l 近似）` : '存在方言/近似音联想，建议口头连读确认',
          });
        }
      }
    }
  }
  return hits;
}

/** 示例黑名单（生产环境从懒加载词库 JSON 传入数千条） */
export const SAMPLE_HOMOPHONE_DICT: HomophoneEntry[] = [
  { pinyin: 'du zi teng', word: '肚子疼', severity: 'BLOCK' },
  { pinyin: 'fan tong', word: '饭桶', severity: 'BLOCK' },
  { pinyin: 'shi zhen', word: '湿疹/失真', severity: 'WARN' },
  { pinyin: 'wu yong', word: '无用', severity: 'WARN', toneSensitive: true, tones: [2, 4] },
  { pinyin: 'wei suo', word: '猥琐', severity: 'BLOCK' },
  { pinyin: 'sha bi', word: '不雅粗口', severity: 'BLOCK' },
  { pinyin: 'ma bi', word: '麻痹', severity: 'WARN' },
];

export function analyzePhonetics(
  syllables: PinyinSyllable[],
  homophoneDict: HomophoneEntry[] = SAMPLE_HOMOPHONE_DICT,
  homophoneOpts?: HomophoneOptions,
): PhoneticAnalysisResult {
  const issues: PhoneticAnalysisResult['issues'] = [];
  let score = 100;

  const pzArr = syllables.map(s => s.pingZe);
  const pingZePattern = pzArr.join('-');
  const toneSequence = syllables.map(s => s.tone);

  // 1. 声调起伏检查
  if (syllables.length >= 3 && pzArr.every(x => x === 'Z')) {
    issues.push({ kind: 'ALL_ZE', positions: syllables.map((_, i) => i), penalty: 16, description: '全名皆仄声，连读略显急促僵硬' });
    score -= 16;
  } else if (syllables.length >= 3 && pzArr.every(x => x === 'P')) {
    issues.push({ kind: 'ALL_PING', positions: syllables.map((_, i) => i), penalty: 10, description: '全名皆平声，起伏感偏弱' });
    score -= 10;
  }

  // 三连三声变调绕口
  for (let i = 0; i <= toneSequence.length - 3; i++) {
    if (toneSequence[i] === 3 && toneSequence[i + 1] === 3 && toneSequence[i + 2] === 3) {
      issues.push({ kind: 'TRIPLE_TONE_3', positions: [i, i + 1, i + 2], penalty: 18, description: '连续三声引发多重变调，朗读较拗口' });
      score -= 18;
    }
  }

  // 2. 相邻双声 / 叠韵 / 混淆音检查
  for (let i = 0; i < syllables.length - 1; i++) {
    const a = syllables[i];
    const b = syllables[i + 1];
    if (a.initial && a.initial === b.initial) {
      issues.push({ kind: 'SAME_INITIAL', positions: [i, i + 1], penalty: 10, description: `“${a.char}${b.char}”同声母（${a.initial}），连续呼唤易绕口` });
      score -= 10;
    } else if (isConfusingInitialPair(a.initial, b.initial)) {
      issues.push({ kind: 'CONFUSING_PAIR', positions: [i, i + 1], penalty: 6, description: `“${a.char}${b.char}”声母相近（${a.initial}/${b.initial}），部分口音易混淆` });
      score -= 6;
    }
    if (a.final && a.final === b.final) {
      issues.push({ kind: 'SAME_FINAL', positions: [i, i + 1], penalty: 8, description: `“${a.char}${b.char}”叠韵（${a.final}），收音略显重复` });
      score -= 8;
    }
  }

  // 3. 谐音滑窗检测
  const homophones = detectHomophones(syllables, homophoneDict, homophoneOpts);
  for (const h of homophones) {
    score -= h.severity === 'BLOCK' ? 45 : 15;
  }

  return {
    syllables,
    pingZePattern,
    toneSequence,
    issues,
    homophones,
    score: Math.max(0, Math.min(100, Math.round(score))),
  };
}
