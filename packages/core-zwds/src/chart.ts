import { util } from 'iztro';
import type { CivilDateTime } from '../../core-time/src/types';
import { withIztroOptions } from './iztro-config';

export interface ZwdsStar {
  name: string;
  brightness?: string;
  mutagen?: string;
}

export interface ZwdsPalace {
  index: number;
  name: string;
  heavenlyStem: string;
  earthlyBranch: string;
  isBodyPalace: boolean;
  majorStars: ZwdsStar[];
  minorStars: ZwdsStar[];
  adjectiveStars: string[];
}

/** 大限摘要（虚岁轴），供 ActiveTimeCursor 定位当前大限 */
export interface ZwdsDecadalSummary {
  name: string;
  palaceName: string;
  range: [number, number];
  yearRange: [number, number];
  heavenlyStem: string;
  earthlyBranch: string;
}

export interface ZwdsChart {
  solarDate: string;
  lunarDate: string;
  chineseDate: string;
  time: string;
  fiveElementsClass: string;
  soul: string;
  body: string;
  soulBranch: string;
  bodyBranch: string;
  palaces: ZwdsPalace[];
  horoscopeDecadal?: { name: string; range: [number, number]; stem: string; branch: string };
  /** 性别（新增字段，便于下游重建 astrolabe 以计算运限层） */
  gender?: 'MALE' | 'FEMALE';
  /** 出生时辰索引 0..12（新增字段） */
  timeIndex?: number;
  /** 大限列表，按起运先后排列（新增字段） */
  decadalList?: ZwdsDecadalSummary[];
  /** 实际用于排盘的公历日期（YYYY-MM-DD，新增字段） */
  effectiveSolarDate?: string;
  /** 采用的农历取用口径（新增字段） */
  lunarOrigin?: ZwdsLunarOrigin;
  /** 采用的子时口径（新增字段） */
  ziHourRule?: ZwdsZiHourRule;
  /** 是否因 23:00 换日口径被顺延至次日（新增字段） */
  dateShiftedByZiHour?: boolean;
}

/** 地支顺序（子基）：0=子 … 11=亥 */
export const EARTHLY_BRANCHES = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'] as const;
/** 十天干 */
export const HEAVENLY_STEMS = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'] as const;
/** 四化类型，顺序固定为【禄、权、科、忌】 */
export const HUA_TYPES = ['禄', '权', '科', '忌'] as const;

export type EarthlyBranchChar = (typeof EARTHLY_BRANCHES)[number];
export type HeavenlyStemChar = (typeof HEAVENLY_STEMS)[number];
export type HuaType = (typeof HUA_TYPES)[number];

/** 叠加层标识：本命 / 大限 / 流年 */
export type OverlayLayerId = 'NATAL' | 'DECADAL' | 'ANNUAL';

/** 十二宫宫名（与 iztro 的 PALACES 顺序一致） */
export const PALACE_NAMES = [
  '命宫', '兄弟', '夫妻', '子女', '财帛', '疾厄', '迁移', '仆役', '官禄', '田宅', '福德', '父母',
] as const;

/** 地支 → 子基索引；未知地支返回 -1 */
export function branchIndex(branch: string): number {
  return (EARTHLY_BRANCHES as readonly string[]).indexOf(branch);
}

export function isHeavenlyStem(value: string): value is HeavenlyStemChar {
  return (HEAVENLY_STEMS as readonly string[]).includes(value);
}

export function isHuaType(value: string): value is HuaType {
  return (HUA_TYPES as readonly string[]).includes(value);
}

/**
 * 取某天干的四化目标星，顺序固定为【禄、权、科、忌】。
 * 数据源为 iztro 的四化表（util.getMutagensByHeavenlyStem）。
 */
export function mutagenTargets(stem: string): string[] {
  if (!isHeavenlyStem(stem)) return [];
  return util.getMutagensByHeavenlyStem(stem).slice(0, 4);
}

export function timeIndexFromHour(hour: number): number {
  if (hour === 23) return 12;
  return Math.floor((hour + 1) / 2) % 12;
}

/** 紫微农历取用口径（架构方案 §三 分系统独立开关） */
export type ZwdsLunarOrigin = 'BEIJING_UTC8' | 'LOCAL_CIVIL' | 'TST_DATE';

/** 紫微子时三态（与八字共用枚举，避免两套口径漂移） */
export type ZwdsZiHourRule = 'SPLIT_23_00' | 'WHOLE_AT_23' | 'WHOLE_AT_00';

export interface ComputeZwdsOptions {
  /** 默认 'BEIJING_UTC8'（使用调用方传入的 effectiveCivil） */
  lunarOrigin?: ZwdsLunarOrigin;
  /** 默认 'SPLIT_23_00' */
  ziHourRule?: ZwdsZiHourRule;
  /** 当地民用墙上钟（LOCAL_CIVIL 口径使用：直接取当地年月日，不叠加时区） */
  civilWallClock?: CivilDateTime;
  /** 真太阳时墙上钟（TST_DATE 实验性口径使用） */
  trueSolarCivil?: CivilDateTime;
  /** 轨 A（UTC+8 绝对时刻墙上钟）：BEIJING_UTC8 口径的唯一输入 */
  astroUtc8?: CivilDateTime;
}

function addDays(dt: CivilDateTime, delta: number): CivilDateTime {
  const d = new Date(Date.UTC(dt.year, dt.month - 1, dt.day + delta));
  return { ...dt, year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

/** 解析紫微排盘采用的公历日期与时辰索引（含 lunarOrigin / ziHourRule 三态） */
export function resolveZwdsInput(
  solarCivil: CivilDateTime,
  options: ComputeZwdsOptions = {},
): { effective: CivilDateTime; timeIndex: number; dateShifted: boolean } {
  const origin = options.lunarOrigin ?? 'BEIJING_UTC8';
  const ziRule = options.ziHourRule ?? 'SPLIT_23_00';
  let base = solarCivil;
  if (origin === 'BEIJING_UTC8' && options.astroUtc8) base = options.astroUtc8;
  else if (origin === 'LOCAL_CIVIL' && options.civilWallClock) base = options.civilWallClock;
  else if (origin === 'TST_DATE' && options.trueSolarCivil) base = options.trueSolarCivil;

  // WHOLE_AT_23：23:00 换日柱 → 23:00–23:59 归次日早子时
  if (ziRule === 'WHOLE_AT_23' && base.hour === 23) {
    const next = addDays(base, 1);
    return { effective: next, timeIndex: 0, dateShifted: true };
  }
  // SPLIT_23_00 / WHOLE_AT_00：00:00 换日，23:00 为晚子时（timeIndex=12）
  return { effective: base, timeIndex: timeIndexFromHour(base.hour), dateShifted: false };
}

export function computeZwds(
  solarCivil: CivilDateTime,
  gender: 'MALE' | 'FEMALE',
  currentYear?: number,
  options: ComputeZwdsOptions = {},
): ZwdsChart {
  const resolved = resolveZwdsInput(solarCivil, options);
  const effective = resolved.effective;
  const dateStr = `${effective.year}-${String(effective.month).padStart(2, '0')}-${String(effective.day).padStart(2, '0')}`;
  const timeIndex = resolved.timeIndex;
  // 单盘配置：年界立春、运限立春、dayDivide 与子时三态严格同步（不污染全局单例）
  const astrolabe = withIztroOptions({
    type: 'solar',
    dateStr,
    timeIndex,
    gender: gender === 'MALE' ? '男' : '女',
    fixLeap: true,
    language: 'zh-CN',
    ziHourRule: options.ziHourRule,
  });

  const palaces: ZwdsPalace[] = astrolabe.palaces.map((p) => ({
    index: p.index,
    name: String(p.name),
    heavenlyStem: String(p.heavenlyStem),
    earthlyBranch: String(p.earthlyBranch),
    isBodyPalace: p.isBodyPalace,
    majorStars: p.majorStars.map(s => ({ name: String(s.name), brightness: s.brightness ? String(s.brightness) : undefined, mutagen: s.mutagen ? String(s.mutagen) : undefined })),
    minorStars: p.minorStars.map(s => ({ name: String(s.name), brightness: s.brightness ? String(s.brightness) : undefined, mutagen: s.mutagen ? String(s.mutagen) : undefined })),
    adjectiveStars: p.adjectiveStars.map(s => String(s.name)),
  }));

  // 大限列表：虚岁轴，供 ActiveTimeCursor 定位当前大限
  let decadalList: ZwdsDecadalSummary[] | undefined;
  try {
    decadalList = astrolabe.decadalList().map(d => ({
      name: String(d.name),
      palaceName: String(d.palaceName),
      range: [Number(d.ageRange[0]), Number(d.ageRange[1])],
      yearRange: [Number(d.yearRange[0]), Number(d.yearRange[1])],
      heavenlyStem: String(d.heavenlyStem),
      earthlyBranch: String(d.earthlyBranch),
    }));
  } catch {
    // 大限列表缺失时，时间游标退化为使用 horoscopeDecadal
  }

  let horoscopeDecadal: ZwdsChart['horoscopeDecadal'];
  try {
    const hs = astrolabe.horoscope(currentYear ? `${currentYear}-6-1` : undefined);
    const dec = hs.decadal as unknown as { name?: string; heavenlyStem?: string; earthlyBranch?: string };
    if (dec) {
      horoscopeDecadal = {
        name: String(dec.name ?? ''),
        range: [0, 0],
        stem: String(dec.heavenlyStem ?? ''),
        branch: String(dec.earthlyBranch ?? ''),
      };
    }
  } catch {
    // 运限计算失败不影响本命盘展示
  }

  // iztro 的 horoscope scope 没有 range 字段（真实大限虚岁区间只在 decadalList 中），
  // 因此这里用「当前虚岁落在哪个大限区间」反查，覆盖掉占位的 [0, 0]。
  if (decadalList && decadalList.length > 0) {
    const nominalAge = (currentYear ?? new Date().getFullYear()) - effective.year + 1;
    const hit = decadalList.find(d => nominalAge >= d.range[0] && nominalAge <= d.range[1]);
    if (hit) {
      horoscopeDecadal = {
        name: hit.palaceName || hit.name,
        range: hit.range,
        stem: hit.heavenlyStem,
        branch: hit.earthlyBranch,
      };
    }
  }

  return {
    solarDate: String(astrolabe.solarDate),
    lunarDate: String(astrolabe.lunarDate),
    chineseDate: String(astrolabe.chineseDate),
    time: String(astrolabe.time),
    fiveElementsClass: String(astrolabe.fiveElementsClass),
    soul: String(astrolabe.soul),
    body: String(astrolabe.body),
    soulBranch: String(astrolabe.earthlyBranchOfSoulPalace),
    bodyBranch: String(astrolabe.earthlyBranchOfBodyPalace),
    palaces,
    horoscopeDecadal,
    gender,
    timeIndex,
    decadalList,
    effectiveSolarDate: dateStr,
    lunarOrigin: options.lunarOrigin ?? 'BEIJING_UTC8',
    ziHourRule: options.ziHourRule ?? 'SPLIT_23_00',
    dateShiftedByZiHour: resolved.dateShifted,
  };
}
