import { sha256Hex } from '../../core-report/src/checksum';
import type { Element, HanziStrokeEntry } from './types';
import { PINYIN_DICT, STROKE_DICT } from './data';
import { CHAR_POEM, DEMO_META, DICT_DATA, setRadicalElementLookup, type CharMeta } from './dict-data';
import { rebuildCharacterPool, setCharMeta } from './pool';

/**
 * 懒加载权威汉字字典 v2（离线构建产物，不含于首屏 bundle）。
 * 加载顺序：IndexedDB（按 dictVersion 失效）→ fetch 静态 JSON → 校验 SHA-256 → 写回 IndexedDB → 注入运行时字典。
 */
export const HANZI_DICT_V2_URL = '/data/hanzi-dict-v2.json';

export type CommonLevel = 'CORE' | 'COMMON' | 'RARE' | 'UNSUITABLE';

export interface HanziDictV2Raw {
  dictVersion: string;
  checksumSha256: string;
  generatedAt?: string;
  sources?: string[];
  radicalElements: string;
  /** [字, 康熙笔画, 现代笔画, 拼音+调, radIdx, levelCode, radicalElementCode, genderCode, meaningElementCode] */
  entries: Array<[string, number, number, string, number, number, string, number, string]>;
  /** 字 → [[繁体, 康熙笔画, 字义提示], ...] */
  tradVariants: Record<string, Array<[string, number, string]>>;
  /** 字 → 多音字读音列表 */
  polyphonic: Record<string, string[]>;
}

export interface HanziDictStats {
  dictVersion: string;
  count: number;
  variantCount: number;
  polyphonicCount: number;
}

const LEVEL_BY_CODE: CommonLevel[] = ['CORE', 'COMMON', 'RARE', 'UNSUITABLE'];
const CODE_TO_ELEMENT: Record<string, Element> = { O: 'WOOD', F: 'FIRE', E: 'EARTH', M: 'METAL', W: 'WATER' };
const GENDER_BY_CODE = ['NEUTRAL', 'MALE', 'FEMALE'] as const;

/** 意象标签池：仅用于无 curated 元数据的普通字，保持中性单标签避免全员虚高 */
const GENERIC_IMAGERY = ['端庄'];

const IDB_NAME = 'armiloom-hanzi-dict';
const IDB_STORE = 'dicts';
let active: HanziDictV2Raw | null = null;
const RADICAL_TO_ELEMENT = new Map<string, Element>();
const RADICAL_INDEX_BY_CHAR = new Map<string, number>();
const COMMON_LEVEL_BY_CHAR = new Map<string, CommonLevel>();
const POLYPHONIC_BY_CHAR = new Map<string, string[]>();

export function isHanziDictV2Loaded(): boolean { return active !== null; }
export function getActiveDictVersion(): string { return active?.dictVersion ?? 'dict-demo-2'; }
export function getHanziDictStats(): HanziDictStats {
  return {
    dictVersion: getActiveDictVersion(),
    count: active?.entries.length ?? 0,
    variantCount: active ? Object.keys(active.tradVariants).length : 0,
    polyphonicCount: active ? Object.keys(active.polyphonic).length : 0,
  };
}
export function getRadicalIndex(char: string): number | undefined { return RADICAL_INDEX_BY_CHAR.get(char); }
export function getRadicalElementByIndex(radIdx: number): Element | undefined {
  return CODE_TO_ELEMENT[active?.radicalElements[radIdx - 1] ?? ''];
}
export function getCommonLevel(char: string): CommonLevel | undefined { return COMMON_LEVEL_BY_CHAR.get(char); }
export function getPolyphonicReadings(char: string): string[] { return [...(POLYPHONIC_BY_CHAR.get(char) ?? [])]; }

function openIdb(idbFactory?: IDBFactory): Promise<IDBDatabase | null> {
  const factory = idbFactory ?? (typeof indexedDB !== 'undefined' ? indexedDB : undefined);
  if (!factory) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = factory.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE, { keyPath: 'dictVersion' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
}

async function idbGetLatest(minVersion: string | undefined, idbFactory?: IDBFactory): Promise<HanziDictV2Raw | null> {
  const db = await openIdb(idbFactory);
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = (req.result as HanziDictV2Raw[]).filter(r => !minVersion || r.dictVersion >= minVersion);
        rows.sort((a, b) => b.dictVersion.localeCompare(a.dictVersion));
        resolve(rows[0] ?? null);
      };
      req.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
}

async function idbPut(data: HanziDictV2Raw, idbFactory?: IDBFactory): Promise<void> {
  const db = await openIdb(idbFactory);
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(data);
      // 按 dictVersion 失效旧版本缓存
      const keys = store.getAllKeys();
      keys.onsuccess = () => {
        for (const k of keys.result) if (k !== data.dictVersion) store.delete(k);
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch { resolve(); }
  });
  db.close();
}

function verifyChecksum(data: HanziDictV2Raw): void {
  const { checksumSha256, ...rest } = data;
  const actual = sha256Hex(JSON.stringify({ ...rest, checksumSha256: '' }));
  if (actual.toLowerCase() !== checksumSha256.toLowerCase()) {
    throw new Error(`HANZI_DICT_CHECKSUM_MISMATCH: expected=${checksumSha256} actual=${actual}`);
  }
}

/** 合并既有演示字库元数据（ DEMO_META / DICT_DATA 优先精修），其余按真实 radIdx 推导 */
function buildMeta(char: string, radIdx: number, level: CommonLevel, radicalElement: Element, meaningCode: string): CharMeta {
  const existing = DEMO_META[char] ?? metaFromDictData(char);
  const commonalityByLevel: Record<CommonLevel, number> = {
    CORE: 88, COMMON: 84, RARE: 56, UNSUITABLE: 30,
  };
  return {
    radicalElement,
    meaningElement: existing?.meaningElement ?? CODE_TO_ELEMENT[meaningCode] ?? radicalElement,
    gender: existing?.gender ?? 'NEUTRAL',
    commonality: existing ? Math.max(existing.commonality, commonalityByLevel[level] - 4) : commonalityByLevel[level],
    imagery: existing?.imagery ?? GENERIC_IMAGERY,
  };
}

const DICT_META_MAP = new Map<string, CharMeta>();
for (const row of DICT_DATA) {
  const [char, , , , , radicalElement, meaningElement, gender, commonality, imagery] = row;
  DICT_META_MAP.set(char, { radicalElement, meaningElement, gender, commonality, imagery: imagery.split('|').filter(Boolean) });
}
function metaFromDictData(char: string): CharMeta | undefined { return DICT_META_MAP.get(char); }

function applyDict(data: HanziDictV2Raw): void {
  verifyChecksum(data);
  if (data.radicalElements.length !== 214) throw new Error('HANZI_DICT_INVALID_RADICAL_TABLE');
  active = data;
  RADICAL_TO_ELEMENT.clear();
  RADICAL_INDEX_BY_CHAR.clear();
  COMMON_LEVEL_BY_CHAR.clear();
  POLYPHONIC_BY_CHAR.clear();
  for (let i = 0; i < 214; i++) {
    const el = CODE_TO_ELEMENT[data.radicalElements[i]];
    if (el) RADICAL_TO_ELEMENT.set(String(i + 1), el);
  }
  for (const [char, readings] of Object.entries(data.polyphonic)) POLYPHONIC_BY_CHAR.set(char, readings);
  for (const [char, variants] of Object.entries(data.tradVariants)) {
    const entry = STROKE_DICT.get(char);
    if (entry) {
      STROKE_DICT.set(char, {
        ...entry,
        tradVariants: variants.map(([trad, strokesKangxi, meaningHint]) => ({ trad, strokesKangxi, meaningHint })),
      });
    }
  }
  for (const [char, strokesKangxi, strokesModern, pyWithTone, radIdx, levelCode, radCode, genderCode, meaningCode] of data.entries) {
    const tone = Number(pyWithTone.slice(-1)) || 0;
    const pinyin = pyWithTone.slice(0, -1);
    const level = LEVEL_BY_CODE[levelCode] ?? 'RARE';
    const radicalElement = CODE_TO_ELEMENT[radCode] ?? 'EARTH';
    RADICAL_INDEX_BY_CHAR.set(char, radIdx);
    COMMON_LEVEL_BY_CHAR.set(char, level);
    const entry: HanziStrokeEntry = {
      char, strokesKangxi, strokesModern, kangxiVerified: true,
      ...(data.tradVariants[char] ? {
        tradVariants: data.tradVariants[char].map(([trad, sk, meaningHint]) => ({ trad, strokesKangxi: sk, meaningHint })),
      } : {}),
    };
    STROKE_DICT.set(char, entry);
    PINYIN_DICT[char] = { pinyin, tone: (tone >= 0 && tone <= 4 ? tone : 0) as 0 | 1 | 2 | 3 | 4 };
    setCharMeta(char, buildMeta(char, radIdx, level, radicalElement, meaningCode));
    void genderCode;
  }
  // 真实 radIdx → 五行查表注入（替代整字正则）
  setRadicalElementLookup((char) => {
    const idx = RADICAL_INDEX_BY_CHAR.get(char);
    return idx ? RADICAL_TO_ELEMENT.get(String(idx)) : undefined;
  });
  rebuildCharacterPool();
}

export interface LoadHanziDictV2Options {
  url?: string;
  fetchImpl?: typeof fetch;
  idbFactory?: IDBFactory;
  /** 仅接受不低于该版本的缓存 */
  minVersion?: string;
}

/**
 * 按需加载并注入权威字库：IndexedDB 命中即离线可用，未命中则 fetch 并校验写回。
 * 返回是否成功加载（失败时保留 RAW + DICT_DATA 最小兜底，不抛异常打断 UI）。
 */
export async function loadHanziDictV2(options: LoadHanziDictV2Options = {}): Promise<boolean> {
  try {
    if (active && (!options.minVersion || active.dictVersion >= options.minVersion)) return true;
    const cached = await idbGetLatest(options.minVersion, options.idbFactory);
    if (cached && (!options.minVersion || cached.dictVersion >= options.minVersion)) {
      applyDict(cached);
      return true;
    }
    const fetchImpl = options.fetchImpl ?? (typeof fetch !== 'undefined' ? fetch : undefined);
    if (!fetchImpl) return false;
    const res = await fetchImpl(options.url ?? HANZI_DICT_V2_URL);
    if (!res.ok) return false;
    const data = await res.json() as HanziDictV2Raw;
    applyDict(data);
    await idbPut(data, options.idbFactory);
    return true;
  } catch {
    return false;
  }
}

/** 供单测直接注入已构建 JSON（验证校验和与注入逻辑） */
export function loadHanziDictV2FromJson(json: string): boolean {
  applyDict(JSON.parse(json) as HanziDictV2Raw);
  return true;
}

/** 供测试重置状态 */
export function resetHanziDictV2State(): void {
  active = null;
  RADICAL_TO_ELEMENT.clear();
  RADICAL_INDEX_BY_CHAR.clear();
  COMMON_LEVEL_BY_CHAR.clear();
  POLYPHONIC_BY_CHAR.clear();
  setRadicalElementLookup(null);
}

void CHAR_POEM;
