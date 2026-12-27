import { PINYIN_DICT, STROKE_DICT } from './data';
import {
  CHAR_POEM, DICT_DATA, DEMO_META,
  type CharMeta, radicalElementOf, soundElementOf,
} from './dict-data';
// 仅类型引用，编译后会被擦除，避免 pool <-> generator 的运行时循环依赖
import type { NameCharacter } from './generator';

/** 未显式标注常用度时的兜底值（低于任何常用取名字，等价于“生僻”） */
const DEFAULT_COMMONALITY = 40;
/** 未显式标注意象时的兜底标签 */
const DEFAULT_IMAGERY: string[] = ['端庄'];

/** 字库元数据索引（扩展字库 + demo 常用字补充属性） */
const META_BY_CHAR: Map<string, CharMeta> = new Map();

for (const row of DICT_DATA) {
  const [char, , , , , radicalElement, meaningElement, gender, commonality, imagery] = row;
  META_BY_CHAR.set(char, {
    radicalElement,
    meaningElement,
    gender,
    commonality,
    imagery: imagery.split('|').filter(Boolean),
  });
}

for (const [char, meta] of Object.entries(DEMO_META)) {
  if (!META_BY_CHAR.has(char)) META_BY_CHAR.set(char, meta);
}

/**
 * 取得单字的完整描述（含三分法五行与常用度）。
 * 字库外的字返回 null（视为生僻字，由调用方硬过滤）。
 */
const DESC_CACHE: Map<string, NameCharacter | null> = new Map();

export function describeChar(char: string): NameCharacter | null {
  if (DESC_CACHE.has(char)) return DESC_CACHE.get(char) ?? null;
  const described = describeCharUncached(char);
  DESC_CACHE.set(char, described);
  return described;
}

function describeCharUncached(char: string): NameCharacter | null {
  const stroke = STROKE_DICT.get(char);
  const py = PINYIN_DICT[char];
  if (!stroke || !py) return null;
  const meta = META_BY_CHAR.get(char);
  const radicalElement = meta?.radicalElement ?? radicalElementOf(char);
  const meaningElement = meta?.meaningElement ?? radicalElement;
  return {
    char,
    strokesModern: stroke.strokesModern,
    strokesKangxi: stroke.strokesKangxi,
    pinyin: py.pinyin,
    tone: py.tone,
    radicalElement,
    meaningElement,
    soundElement: soundElementOf(py.pinyin),
    gender: meta?.gender ?? 'NEUTRAL',
    commonality: meta?.commonality ?? DEFAULT_COMMONALITY,
    imagery: meta?.imagery ?? DEFAULT_IMAGERY,
    poem: CHAR_POEM[char],
  };
}

/**
 * 全部可参与起名的单字池（按字典顺序，调用方自行排序与剪枝）。
 * 包含 demo 演示字库中的姓氏用字（常用度低，会被自然剪掉）。
 */
/** 注册/覆盖单字元数据（懒加载字库 v2 使用），并清掉描述缓存 */
export function setCharMeta(char: string, meta: CharMeta): void {
  META_BY_CHAR.set(char, meta);
  DESC_CACHE.delete(char);
}

/** 用当前 STROKE_DICT 重建 CHARACTER_POOL（保持数组引用不变，兼容既有 import） */
export function rebuildCharacterPool(): void {
  DESC_CACHE.clear();
  const next = Array.from(STROKE_DICT.keys())
    .map((ch) => describeChar(ch))
    .filter((c): c is NameCharacter => c !== null);
  CHARACTER_POOL.splice(0, CHARACTER_POOL.length, ...next);
}

export const CHARACTER_POOL: NameCharacter[] = Array.from(STROKE_DICT.keys())
  .map((ch) => describeChar(ch))
  .filter((c): c is NameCharacter => c !== null);
