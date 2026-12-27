import { withIztroOptions } from './iztro-config';
import type { ZwdsChart, ZwdsPalace } from './chart';
import { EARTHLY_BRANCHES, HUA_TYPES, branchIndex, isHuaType, mutagenTargets } from './chart';
import type { HuaType, OverlayLayerId } from './chart';

/** 本层四化落宫：星名 + 宫分支 + 宫名 + 四化类型 */
export interface OverlayMutagenStar {
  star: string;
  branch: string;
  palaceName: string;
  hua: HuaType;
}

/** 本层飞入的星曜（运限星） */
export interface OverlayTransitStar {
  star: string;
  branch: string;
  palaceName: string;
}

/**
 * 宫干飞化落点：源宫的宫干所化之四化，落到哪一宫。
 * 本命层为生年四化之外的「宫干飞化」，运限层同理。
 */
export interface OverlayFlyTarget {
  /** 发出四化的源宫（其宫干起四化） */
  sourceBranch: string;
  sourcePalaceName: string;
  /** 受化星名 */
  star: string;
  /** 落宫分支 */
  branch: string;
  /** 落宫在本层的宫名 */
  palaceName: string;
  hua: HuaType;
}

export interface OverlayLayer {
  layerId: OverlayLayerId;
  /** 该层十二宫分支索引（0=子, 11=亥） */
  branchOrder: string[];
  /** 本层命宫所在分支的子基索引 */
  mingBranchIndex: number;
  /** 分支 → 宫名（含大限宫名，如 '大限' / '命宫'） */
  palaceNameByBranch: Record<string, string>;
  /** 分支 → 宫干来源：本命宫干 还是 本层重遁 */
  palaceStemSource: Record<string, 'NATAL' | 'LAYER_REDERIVED'>;
  /** 本层四化起点天干（宫干） */
  siHuaStem: string;
  /** 本层四化落宫：星名 + 宫分支 + 四化类型 */
  mutagenStars: OverlayMutagenStar[];
  /** 本层飞入的星曜（流曜/运限星） */
  transitStars: OverlayTransitStar[];
  /** 该层的四化起点宫（宫干所在宫） */
  siHuaSourceBranch: string;
  /** 本层各宫宫干（分支 → 天干） */
  palaceStemByBranch: Record<string, string>;
  /** 本层全量宫干飞化落点（源宫 → 落宫） */
  flyTargets: OverlayFlyTarget[];
  /** 本命身宫所在分支 */
  bodyBranch: string;
}

/** 层的中文名，用于信号文案 */
export const LAYER_LABELS: Record<OverlayLayerId, string> = {
  NATAL: '本命',
  DECADAL: '大限',
  ANNUAL: '流年',
};

interface ScopeSnapshot {
  index: number;
  name: string;
  heavenlyStem: string;
  earthlyBranch: string;
  palaceNames: string[];
  stars: Array<Array<{ name: string }>>;
}

/** iztro 的时辰名（0=早子时 … 12=晚子时），用于从 chart.time 反推时辰索引 */
const CHINESE_TIME_NAMES = [
  '早子时', '丑时', '寅时', '卯时', '辰时', '巳时', '午时', '未时', '申时', '酉时', '戌时', '亥时', '晚子时',
];

function timeIndexOfChart(chart: ZwdsChart): number | undefined {
  if (typeof chart.timeIndex === 'number') return chart.timeIndex;
  const idx = CHINESE_TIME_NAMES.indexOf(chart.time);
  return idx >= 0 ? idx : undefined;
}

/**
 * 取运限（大限/流年）快照。
 * 任何异常都不向外抛，改为返回 null 由上层降级，保证界面不崩。
 */
function fetchScope(
  chart: ZwdsChart,
  layer: OverlayLayerId,
  options?: { currentYear?: number; gender?: 'MALE' | 'FEMALE'; date?: { year: number; month: number; day: number }; targetDate?: { year: number; month: number; day: number }; ziHourRule?: import('../../core-bazi/src/types').ZiHourRule },
): ScopeSnapshot | null {
  const gender = options?.gender ?? chart.gender;
  if (!gender) return null;
  const timeIndex = timeIndexOfChart(chart);
  if (timeIndex === undefined) return null;
  try {
    // 单盘配置（不再污染全局单例），并传入完整出生日期而非写死 -6-1
    const dateStr = options?.date
      ? `${options.date.year}-${String(options.date.month).padStart(2, '0')}-${String(options.date.day).padStart(2, '0')}`
      : chart.solarDate;
    const astrolabe = withIztroOptions({
      type: 'solar',
      dateStr,
      timeIndex,
      gender: gender === 'MALE' ? '男' : '女',
      fixLeap: true,
      language: 'zh-CN',
      ziHourRule: options?.ziHourRule,
    });
    const year = options?.currentYear;
    const dateObj = options?.date ?? (() => {
      const [y, m, d] = chart.solarDate.split('-').map(Number);
      return { year: y, month: m, day: d };
    })();
    // horoscope() 需要「当前目标公历年月日」（如 2026-12-27），不是出生日期；
    // targetDate 缺省时退化为「目标年 + 出生月日」的生日对齐口径。
    const td = options?.targetDate;
    const horoscopeDate = td
      ? `${td.year}-${String(td.month).padStart(2, '0')}-${String(td.day).padStart(2, '0')}`
      : year !== undefined
        ? `${year}-${String(dateObj.month).padStart(2, '0')}-${String(dateObj.day).padStart(2, '0')}`
        : undefined;
    const hs = astrolabe.horoscope(horoscopeDate);
    const scope = layer === 'DECADAL' ? hs.decadal : hs.yearly;
    // index < 0 表示运限未定位（如童限），此时降级
    if (!scope || scope.index < 0) return null;
    return {
      index: scope.index,
      name: String(scope.name),
      heavenlyStem: String(scope.heavenlyStem),
      earthlyBranch: String(scope.earthlyBranch),
      palaceNames: scope.palaceNames.map(p => String(p)),
      stars: (scope.stars ?? []).map(arr => arr.map(s => ({ name: String(s.name) }))),
    };
  } catch {
    return null;
  }
}

/** 星名 → 所在分支（同名星取宫序靠前者，保证确定性） */
function buildStarLocations(palaces: ZwdsPalace[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const p of palaces) {
    for (const s of [...p.majorStars, ...p.minorStars]) {
      if (!map.has(s.name)) map.set(s.name, p.earthlyBranch);
    }
  }
  return map;
}

/** 生年四化：取本命盘中带 mutagen 标记的星 */
function buildNatalMutagenStars(chart: ZwdsChart): OverlayMutagenStar[] {
  const out: OverlayMutagenStar[] = [];
  for (const p of chart.palaces) {
    for (const s of [...p.majorStars, ...p.minorStars]) {
      if (s.mutagen && isHuaType(s.mutagen)) {
        out.push({ star: s.name, branch: p.earthlyBranch, palaceName: p.name, hua: s.mutagen });
      }
    }
  }
  return out;
}

/**
 * 宫干飞化：每宫的宫干起四化，四化飞到受化星所在之宫。
 * 与 iztro 的飞化口径一致——宫干固定在地支上，落宫由受化星的地支索引决定。
 */
function buildFlyTargets(
  branches: string[],
  stemByBranch: Record<string, string>,
  nameByBranch: Record<string, string>,
  starLocation: Map<string, string>,
): OverlayFlyTarget[] {
  const out: OverlayFlyTarget[] = [];
  for (const sourceBranch of branches) {
    const stem = stemByBranch[sourceBranch];
    if (!stem) continue;
    const targets = mutagenTargets(stem);
    targets.forEach((star, i) => {
      const hua = HUA_TYPES[i];
      if (!hua) return;
      const landing = starLocation.get(star);
      // 受化星不在盘中（未安星）时该四化不落宫
      if (!landing) return;
      out.push({
        sourceBranch,
        sourcePalaceName: nameByBranch[sourceBranch] ?? sourceBranch,
        star,
        branch: landing,
        palaceName: nameByBranch[landing] ?? landing,
        hua,
      });
    });
  }
  return out;
}

function resolveMingBranch(chart: ZwdsChart, nameByBranch: Record<string, string>): string {
  if (chart.soulBranch && nameByBranch[chart.soulBranch]) return chart.soulBranch;
  const ming = chart.palaces.find(p => p.name === '命宫');
  return ming?.earthlyBranch ?? chart.palaces[0]?.earthlyBranch ?? '子';
}

/**
 * 构建某一叠加层（本命 / 大限 / 流年）。
 * 运限数据不可用时降级：沿用本命宫名与本命宫干，四化与运曜留空数组，不抛错。
 */
export function buildOverlayLayer(
  chart: ZwdsChart,
  layer: OverlayLayerId,
  options?: { currentYear?: number; gender?: 'MALE' | 'FEMALE'; date?: { year: number; month: number; day: number }; targetDate?: { year: number; month: number; day: number }; ziHourRule?: import('../../core-bazi/src/types').ZiHourRule },
): OverlayLayer {
  const branchOrder = [...EARTHLY_BRANCHES];
  const natalNameByBranch: Record<string, string> = {};
  const natalStemByBranch: Record<string, string> = {};
  for (const p of chart.palaces) {
    natalNameByBranch[p.earthlyBranch] = p.name;
    natalStemByBranch[p.earthlyBranch] = p.heavenlyStem;
  }
  const starLocation = buildStarLocations(chart.palaces);
  const mingBranch = resolveMingBranch(chart, natalNameByBranch);

  if (layer === 'NATAL') {
    // 本命层：宫干全部来自本命盘（年干五虎遁）
    const stemSource: Record<string, 'NATAL' | 'LAYER_REDERIVED'> = {};
    for (const b of branchOrder) stemSource[b] = 'NATAL';
    return {
      layerId: 'NATAL',
      branchOrder,
      mingBranchIndex: branchIndex(mingBranch),
      palaceNameByBranch: { ...natalNameByBranch },
      palaceStemSource: stemSource,
      siHuaStem: natalStemByBranch[mingBranch] ?? '',
      mutagenStars: buildNatalMutagenStars(chart),
      transitStars: [],
      siHuaSourceBranch: mingBranch,
      palaceStemByBranch: { ...natalStemByBranch },
      flyTargets: buildFlyTargets(branchOrder, natalStemByBranch, natalNameByBranch, starLocation),
      bodyBranch: chart.bodyBranch,
    };
  }

  const birthDate = options?.date ?? (() => {
    const [y, m, d] = chart.solarDate.split('-').map(Number);
    return { year: y, month: m, day: d };
  })();
  const scope = fetchScope(chart, layer, { ...options, date: birthDate });
  if (!scope) {
    // 降级层：宫名与宫干沿用本命，四化/运曜/飞化均为空数组
    const stemSource: Record<string, 'NATAL' | 'LAYER_REDERIVED'> = {};
    for (const b of branchOrder) stemSource[b] = 'NATAL';
    return {
      layerId: layer,
      branchOrder,
      mingBranchIndex: branchIndex(mingBranch),
      palaceNameByBranch: { ...natalNameByBranch },
      palaceStemSource: stemSource,
      siHuaStem: '',
      mutagenStars: [],
      transitStars: [],
      siHuaSourceBranch: mingBranch,
      palaceStemByBranch: { ...natalStemByBranch },
      flyTargets: [],
      bodyBranch: chart.bodyBranch,
    };
  }

  // 运限层：宫名随运限轮转（iztro 的 scope.palaceNames 按本命宫序排列）
  const nameByBranch: Record<string, string> = {};
  for (const p of chart.palaces) {
    nameByBranch[p.earthlyBranch] = scope.palaceNames[p.index] ?? p.name;
  }
  const scopeBranch = chart.palaces.find(p => p.index === scope.index)?.earthlyBranch ?? scope.earthlyBranch;

  // 宫干层：运限宫的宫干在层内重遁（以运限宫干为锚），其余宫沿用本命宫干
  const stemByBranch: Record<string, string> = { ...natalStemByBranch };
  const stemSource: Record<string, 'NATAL' | 'LAYER_REDERIVED'> = {};
  for (const b of branchOrder) stemSource[b] = 'NATAL';
  // ANNUAL 层不得把流年天干硬覆盖到单一宫的 palaceStemByBranch（仅大限层重遁）
  if (layer !== 'ANNUAL') {
    stemByBranch[scopeBranch] = scope.heavenlyStem;
    stemSource[scopeBranch] = 'LAYER_REDERIVED';
  }

  const siHuaStem = scope.heavenlyStem;
  const mutagenStars: OverlayMutagenStar[] = [];
  mutagenTargets(siHuaStem).forEach((star, i) => {
    const hua = HUA_TYPES[i];
    if (!hua) return;
    const landing = starLocation.get(star);
    if (!landing) return;
    mutagenStars.push({ star, branch: landing, palaceName: nameByBranch[landing] ?? landing, hua });
  });

  const transitStars: OverlayTransitStar[] = [];
  scope.stars.forEach((stars, index) => {
    const branch = chart.palaces.find(p => p.index === index)?.earthlyBranch;
    if (!branch) return;
    for (const s of stars) {
      transitStars.push({ star: s.name, branch, palaceName: nameByBranch[branch] ?? branch });
    }
  });

  return {
    layerId: layer,
    branchOrder,
    mingBranchIndex: branchIndex(scopeBranch),
    palaceNameByBranch: nameByBranch,
    palaceStemSource: stemSource,
    siHuaStem,
    mutagenStars,
    transitStars,
    siHuaSourceBranch: scopeBranch,
    palaceStemByBranch: stemByBranch,
    flyTargets: buildFlyTargets(branchOrder, stemByBranch, nameByBranch, starLocation),
    bodyBranch: chart.bodyBranch,
  };
}
