/**
 * 干支整数编码与基础运算（O(1) 模运算）。
 * 天干 0..9：甲乙丙丁戊己庚辛壬癸；地支 0..11：子丑寅卯辰巳午未申酉戌亥；六十甲子 0..59。
 */
import type { FiveElement } from './types';

export const STEMS = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'] as const;
export const BRANCHES = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'] as const;

export const STEM_ELEMENT: readonly FiveElement[] = ['木', '木', '火', '火', '土', '土', '金', '金', '水', '水'];
export const BRANCH_ELEMENT: readonly FiveElement[] = ['水', '土', '木', '木', '土', '火', '火', '土', '金', '金', '土', '水'];

export const STEM_INDEX: ReadonlyMap<string, number> = new Map(STEMS.map((s, i) => [s, i]));
export const BRANCH_INDEX: ReadonlyMap<string, number> = new Map(BRANCHES.map((b, i) => [b, i]));

/** 六十甲子：索引 -> 干支；干支 -> 索引 */
const SIXTY_BY_PAIR: ReadonlyMap<string, number> = (() => {
  const m = new Map<string, number>();
  for (let i = 0; i < 60; i++) m.set(`${STEMS[i % 10]}${BRANCHES[i % 12]}`, i);
  return m;
})();

export function stemIndexOf(name: string): number {
  const i = STEM_INDEX.get(name);
  if (i === undefined) throw new Error(`未知天干：${name}`);
  return i;
}

export function branchIndexOf(name: string): number {
  const i = BRANCH_INDEX.get(name);
  if (i === undefined) throw new Error(`未知地支：${name}`);
  return i;
}

/** 由天干、地支索引取六十甲子索引 */
export function sixtyIndexOf(stemIdx: number, branchIdx: number): number {
  const idx = SIXTY_BY_PAIR.get(`${STEMS[stemIdx % 10]}${BRANCHES[branchIdx % 12]}`);
  if (idx === undefined) throw new Error(`天干地支阴阳不配：${STEMS[stemIdx % 10]}${BRANCHES[branchIdx % 12]}`);
  return idx;
}

/** 阳干为偶数索引（甲丙戊庚壬） */
export function isYangStem(stemIdx: number): boolean {
  return stemIdx % 2 === 0;
}

/** 五鼠遁：由日干推子时天干（甲己起甲子、乙庚起丙子、丙辛起戊子、丁壬起庚子、戊癸起壬子） */
export function ratHourStem(dayStemIdx: number): number {
  return ((dayStemIdx % 5) * 2) % 10;
}

/** 五虎遁：由年干推寅宫天干（甲己丙寅、乙庚戊寅、丙辛庚寅、丁壬壬寅、戊癸甲寅） */
export function tigerMonthStem(yearStemIdx: number): number {
  return (yearStemIdx * 2 + 2) % 10;
}

export function elementOfStem(stemIdx: number): FiveElement {
  return STEM_ELEMENT[stemIdx % 10];
}

export function elementOfBranch(branchIdx: number): FiveElement {
  return BRANCH_ELEMENT[branchIdx % 12];
}

/** 地支藏干（本气、中气、余气） */
export const HIDDEN_STEMS: readonly (readonly string[])[] = [
  ['癸'],           // 子
  ['己', '癸', '辛'], // 丑
  ['甲', '丙', '戊'], // 寅
  ['乙'],           // 卯
  ['戊', '乙', '癸'], // 辰
  ['丙', '戊', '庚'], // 巳
  ['丁', '己'],      // 午
  ['己', '丁', '乙'], // 未
  ['庚', '壬', '戊'], // 申
  ['辛'],           // 酉
  ['戊', '辛', '丁'], // 戌
  ['壬', '甲'],      // 亥
];

/** 月支所属季节（用于调候与气候判断） */
export type Season = '春' | '夏' | '秋' | '冬';
export function seasonOfBranch(branchIdx: number): Season {
  if (branchIdx >= 2 && branchIdx <= 4) return '春';
  if (branchIdx >= 5 && branchIdx <= 7) return '夏';
  if (branchIdx >= 8 && branchIdx <= 10) return '秋';
  return '冬';
}

/** 天干五合：甲己合土、乙庚合金、丙辛合水、丁壬合木、戊癸合火；leader 为主化之干（定化神阴阳） */
export interface CombinePair {
  stems: [string, string];
  element: FiveElement;
  leader: string;
}
export const COMBINE_PAIRS: readonly CombinePair[] = [
  { stems: ['甲', '己'], element: '土', leader: '甲' },
  { stems: ['乙', '庚'], element: '金', leader: '庚' },
  { stems: ['丙', '辛'], element: '水', leader: '丙' },
  { stems: ['丁', '壬'], element: '木', leader: '壬' },
  { stems: ['戊', '癸'], element: '火', leader: '戊' },
];
