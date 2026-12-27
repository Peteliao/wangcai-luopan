export type Element = 'WOOD' | 'FIRE' | 'EARTH' | 'METAL' | 'WATER';
export type LuckLevel = 'DA_JI' | 'JI' | 'BAN_JI' | 'XIONG'; // 大吉 / 吉 / 半吉 / 凶

export interface TraditionalVariant {
  trad: string;
  strokesKangxi: number;
  meaningHint: string; // 如 "發财、出發" vs "頭髮"
}

export interface HanziStrokeEntry {
  char: string;
  strokesModern: number;
  strokesKangxi: number;
  /** 康熙笔画是否经权威《康熙字典》逐字校准（false 表示演示字库待校准） */
  kangxiVerified?: boolean;
  /** 若存在繁简一对多映射（如 发→發/髮，里→里/裏），必须显式列出供用户确认字形 */
  tradVariants?: TraditionalVariant[];
}

export type Mod80Rule = 'SUBTRACT_80' | 'DIRECT_MOD_80';

export interface FiveGridItem {
  name: '天格' | '人格' | '地格' | '外格' | '总格';
  raw: number;          // 原始康熙笔画数
  normalized: number;   // 折算进 1..81 后的数理
  element: Element;     // 尾数五行（1-2木 3-4火 5-6土 7-8金 9-0水）
  luck: LuckLevel;
  title?: string;
}

export interface WuGeResult {
  surnameChars: string[];
  givenChars: string[];
  surnameStrokes: number[];
  givenStrokes: number[];
  grids: {
    tian: FiveGridItem;
    ren: FiveGridItem;
    di: FiveGridItem;
    wai: FiveGridItem;
    zong: FiveGridItem;
  };
  sanCai: {
    elements: [Element, Element, Element]; // [天, 人, 地]
    code: string;                          // 如 "木火土"
    tianToRen: 'GENERATE' | 'SAME' | 'OVERCOME' | 'DRAINED' | 'OVERCOMED';
    renToDi: 'GENERATE' | 'SAME' | 'OVERCOME' | 'DRAINED' | 'OVERCOMED';
    harmonyScore: number;                  // 0..100
  };
  pendingVariantConfirm: Array<{ char: string; variants: TraditionalVariant[] }>;
  totalScore: number;                      // 0..100
}

export interface PinyinSyllable {
  char: string;
  /** 不带声调的规范小写拼音，如 "ming"、"lv"（内部统一 ü 用 v） */
  base: string;
  tone: 0 | 1 | 2 | 3 | 4; // 0=轻声
  initial: string;         // 声母（零声母为 ""）
  final: string;           // 归一韵母（含 iu→iou / ui→uei / un→uen / 舌尖 -i 区分）
  pingZe: 'P' | 'Z' | 'N'; // 平(1/2) / 仄(3/4) / 轻(0)
}

export interface HomophoneEntry {
  pinyin: string;          // 以空格分隔的无调拼音，如 "du zi teng"
  word: string;            // 如 "肚子疼"
  severity: 'BLOCK' | 'WARN';
  toneSensitive?: boolean; // 若 true，需连声调也匹配
  tones?: number[];        // 对应 toneSensitive 的声调序列
  note?: string;
}

export interface HomophoneHit {
  matchedChars: string;
  matchedPinyin: string;
  word: string;
  severity: 'BLOCK' | 'WARN';
  matchMode: 'EXACT_TONE' | 'TONELESS' | 'FUZZY_ACCENT';
  startIndex: number;
  endIndex: number;
  note?: string;
}

export interface PhoneticAnalysisResult {
  syllables: PinyinSyllable[];
  pingZePattern: string;           // 如 "P-Z-P"
  toneSequence: number[];          // 如 [1, 3, 2]
  issues: Array<{
    kind: 'ALL_ZE' | 'ALL_PING' | 'TRIPLE_TONE_3' | 'SAME_INITIAL' | 'SAME_FINAL' | 'CONFUSING_PAIR';
    positions: number[];
    penalty: number;
    description: string;
  }>;
  homophones: HomophoneHit[];
  score: number;                   // 0..100
}
