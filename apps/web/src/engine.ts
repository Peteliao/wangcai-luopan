import { computeTrueSolarTime, appendSolarTermWarning } from '../../../packages/core-time/src/true-solar';
import { pseudoUtcMsToCivil, type CivilDateTime, type TimeLocation, type TrueSolarResult } from '../../../packages/core-time/src/types';
import { ensureTzShard } from '../../../packages/core-time/src/tz-shards';
import {
  getCalendarSnapshot, lunarToSolar, getSolarTermBoundary, SOLAR_TERM_THRESHOLD_MINUTES,
  type CalendarSnapshot,
} from '../../../packages/core-calendar/src';
import {
  computeBazi, buildBaziSignals,
  type BaziChart, type BaziOptions, type ZiHourRule, type LateZiStemRule,
  type LuckStartMethod, type YearDivide,
} from '../../../packages/core-bazi/src';
import {
  computeZwds, buildZwdsSignals, buildOverlayLayer, buildFlyState, overlayToSignals, buildActiveTimeCursor,
  type ZwdsChart, type OverlayLayer, type FlyState, type ActiveTimeCursor, type ZwdsLunarOrigin,
} from '../../../packages/core-zwds/src';
import { generateReport, checkUserQueryCrisis, verifyPackChecksum, type NormalizedSignal, type ReportIR, type ReportStyle, type ContentPack } from '../../../packages/core-report/src';
import { ContentPackSchema } from '../../../packages/core-report/src/schema';
import {
  calculateWuGe, analyzePhonetics, parsePinyinSyllable, generateNames, compareNames, generateBrandNames,
  NAME_WEIGHT_PRESETS,
  STROKE_DICT, PINYIN_DICT, HOMOPHONE_WORDS,
  type WuGeResult, type PhoneticAnalysisResult, type PinyinSyllable, type Element, type NameCandidate,
  type NameWeightPreset, type BrandNameCandidate, type BrandNameMode,
} from '../../../packages/core-naming/src';
import { parseRulePack, applyRulePack, collectAllFacts, type RulePack, type FiredRule } from '../../../packages/core-rules/src';
import rawPackText from '../../../packages/core-report/data/sample-content-pack.json?raw';
import rawHantPackText from '../../../packages/core-report/data/sample-content-pack-hant.json?raw';
import seedRulesText from '../../../packages/core-rules/data/seed-rules.json?raw';

function loadPack(text: string): ContentPack {
  const parsed = JSON.parse(text) as unknown;
  verifyPackChecksum(parsed);
  return ContentPackSchema.parse(parsed);
}

/** 简体语料包：加载即校验 SHA-256 内容校验和，校验失败直接拒绝启动（fail-fast） */
export const contentPack: ContentPack = loadPack(rawPackText);
/** 繁体语料包（zh-Hant） */
export const contentPackHant: ContentPack = loadPack(rawHantPackText);

/** 规则包：版本迁移 → 校验和验证 → Zod 强校验，全部通过才进入求值链路 */
export const rulePack: RulePack = parseRulePack(seedRulesText);

export interface CityPreset {
  id: string;
  name: string;
  region: string;
  lat: number;
  lon: number;
  ianaTz: string;
}

/** 国内主要城市 + 港澳台 + 海外常用城市（按大区分组，供下拉选择） */
export const CITIES: CityPreset[] = [
  // 直辖市
  { id: 'beijing', name: '北京', region: '直辖市', lat: 39.9042, lon: 116.4074, ianaTz: 'Asia/Shanghai' },
  { id: 'shanghai', name: '上海', region: '直辖市', lat: 31.2304, lon: 121.4737, ianaTz: 'Asia/Shanghai' },
  { id: 'tianjin', name: '天津', region: '直辖市', lat: 39.0842, lon: 117.2009, ianaTz: 'Asia/Shanghai' },
  { id: 'chongqing', name: '重庆', region: '直辖市', lat: 29.563, lon: 106.5516, ianaTz: 'Asia/Shanghai' },
  // 华北
  { id: 'shijiazhuang', name: '石家庄', region: '华北', lat: 38.0428, lon: 114.5149, ianaTz: 'Asia/Shanghai' },
  { id: 'taiyuan', name: '太原', region: '华北', lat: 37.8706, lon: 112.5489, ianaTz: 'Asia/Shanghai' },
  { id: 'hohhot', name: '呼和浩特', region: '华北', lat: 40.8424, lon: 111.749, ianaTz: 'Asia/Shanghai' },
  // 东北
  { id: 'shenyang', name: '沈阳', region: '东北', lat: 41.8057, lon: 123.4315, ianaTz: 'Asia/Shanghai' },
  { id: 'dalian', name: '大连', region: '东北', lat: 38.914, lon: 121.6147, ianaTz: 'Asia/Shanghai' },
  { id: 'changchun', name: '长春', region: '东北', lat: 43.8171, lon: 125.3235, ianaTz: 'Asia/Shanghai' },
  { id: 'harbin', name: '哈尔滨', region: '东北', lat: 45.8038, lon: 126.5349, ianaTz: 'Asia/Shanghai' },
  // 华东
  { id: 'nanjing', name: '南京', region: '华东', lat: 32.0603, lon: 118.7969, ianaTz: 'Asia/Shanghai' },
  { id: 'suzhou', name: '苏州', region: '华东', lat: 31.2989, lon: 120.5853, ianaTz: 'Asia/Shanghai' },
  { id: 'wuxi', name: '无锡', region: '华东', lat: 31.4912, lon: 120.3119, ianaTz: 'Asia/Shanghai' },
  { id: 'hangzhou', name: '杭州', region: '华东', lat: 30.2741, lon: 120.1551, ianaTz: 'Asia/Shanghai' },
  { id: 'ningbo', name: '宁波', region: '华东', lat: 29.8683, lon: 121.544, ianaTz: 'Asia/Shanghai' },
  { id: 'hefei', name: '合肥', region: '华东', lat: 31.8206, lon: 117.2272, ianaTz: 'Asia/Shanghai' },
  { id: 'fuzhou', name: '福州', region: '华东', lat: 26.0745, lon: 119.2965, ianaTz: 'Asia/Shanghai' },
  { id: 'xiamen', name: '厦门', region: '华东', lat: 24.4798, lon: 118.0894, ianaTz: 'Asia/Shanghai' },
  { id: 'nanchang', name: '南昌', region: '华东', lat: 28.682, lon: 115.8579, ianaTz: 'Asia/Shanghai' },
  { id: 'jinan', name: '济南', region: '华东', lat: 36.6512, lon: 117.1201, ianaTz: 'Asia/Shanghai' },
  { id: 'qingdao', name: '青岛', region: '华东', lat: 36.0671, lon: 120.3826, ianaTz: 'Asia/Shanghai' },
  // 华中
  { id: 'zhengzhou', name: '郑州', region: '华中', lat: 34.7466, lon: 113.6254, ianaTz: 'Asia/Shanghai' },
  { id: 'wuhan', name: '武汉', region: '华中', lat: 30.5928, lon: 114.3055, ianaTz: 'Asia/Shanghai' },
  { id: 'changsha', name: '长沙', region: '华中', lat: 28.2282, lon: 112.9388, ianaTz: 'Asia/Shanghai' },
  // 华南
  { id: 'guangzhou', name: '广州', region: '华南', lat: 23.1291, lon: 113.2644, ianaTz: 'Asia/Shanghai' },
  { id: 'shenzhen', name: '深圳', region: '华南', lat: 22.5431, lon: 114.0579, ianaTz: 'Asia/Shanghai' },
  { id: 'zhuhai', name: '珠海', region: '华南', lat: 22.271, lon: 113.5767, ianaTz: 'Asia/Shanghai' },
  { id: 'foshan', name: '佛山', region: '华南', lat: 23.0218, lon: 113.1219, ianaTz: 'Asia/Shanghai' },
  { id: 'dongguan', name: '东莞', region: '华南', lat: 23.0207, lon: 113.7518, ianaTz: 'Asia/Shanghai' },
  { id: 'nanning', name: '南宁', region: '华南', lat: 22.817, lon: 108.3665, ianaTz: 'Asia/Shanghai' },
  { id: 'haikou', name: '海口', region: '华南', lat: 20.044, lon: 110.1999, ianaTz: 'Asia/Shanghai' },
  // 西南
  { id: 'chengdu', name: '成都', region: '西南', lat: 30.5728, lon: 104.0668, ianaTz: 'Asia/Shanghai' },
  { id: 'guiyang', name: '贵阳', region: '西南', lat: 26.647, lon: 106.6302, ianaTz: 'Asia/Shanghai' },
  { id: 'kunming', name: '昆明', region: '西南', lat: 25.0389, lon: 102.7183, ianaTz: 'Asia/Shanghai' },
  { id: 'lhasa', name: '拉萨', region: '西南', lat: 29.652, lon: 91.1721, ianaTz: 'Asia/Shanghai' },
  // 西北
  { id: 'xian', name: '西安', region: '西北', lat: 34.3416, lon: 108.9398, ianaTz: 'Asia/Shanghai' },
  { id: 'lanzhou', name: '兰州', region: '西北', lat: 36.0611, lon: 103.8343, ianaTz: 'Asia/Shanghai' },
  { id: 'xining', name: '西宁', region: '西北', lat: 36.6171, lon: 101.7782, ianaTz: 'Asia/Shanghai' },
  { id: 'yinchuan', name: '银川', region: '西北', lat: 38.4872, lon: 106.2309, ianaTz: 'Asia/Shanghai' },
  { id: 'urumqi', name: '乌鲁木齐', region: '西北', lat: 43.8256, lon: 87.6168, ianaTz: 'Asia/Shanghai' },
  { id: 'kashgar', name: '喀什', region: '西北', lat: 39.4704, lon: 75.9898, ianaTz: 'Asia/Shanghai' },
  // 港澳台
  { id: 'hongkong', name: '香港', region: '港澳台', lat: 22.3193, lon: 114.1694, ianaTz: 'Asia/Hong_Kong' },
  { id: 'macau', name: '澳门', region: '港澳台', lat: 22.1987, lon: 113.5439, ianaTz: 'Asia/Macau' },
  { id: 'taipei', name: '台北', region: '港澳台', lat: 25.033, lon: 121.5654, ianaTz: 'Asia/Taipei' },
  // 海外
  { id: 'newyork', name: '纽约', region: '海外', lat: 40.7128, lon: -74.006, ianaTz: 'America/New_York' },
  { id: 'tokyo', name: '东京', region: '海外', lat: 35.6762, lon: 139.6503, ianaTz: 'Asia/Tokyo' },
  { id: 'london', name: '伦敦', region: '海外', lat: 51.5074, lon: -0.1278, ianaTz: 'Europe/London' },
  { id: 'sydney', name: '悉尼（南半球）', region: '海外', lat: -33.8688, lon: 151.2093, ianaTz: 'Australia/Sydney' },
];

export interface BirthForm {
  calendar: 'GREGORIAN' | 'LUNAR';
  date: string;
  time: string;
  lunarLeap: boolean;
  gender: 'MALE' | 'FEMALE';
  cityId: string;
  lat: number;
  lon: number;
  ianaTz: string;
  precision: TimeLocation['precision'];
  useTrueSolar: boolean;
  trueSolarAffectsDate: boolean;
  dstFold: 0 | 1;
  /** 子时三态 */
  ziHourRule: ZiHourRule;
  /** 晚子时时干两态 */
  lateZiStemRule: LateZiStemRule;
  /** 起运折算口径 */
  luckStartMethod: LuckStartMethod;
  /** 年柱分界 */
  yearDivide: YearDivide;
  style: ReportStyle;
  /** 输出语种 / 语料包：简体或繁体 */
  locale: 'zh-Hans' | 'zh-Hant';
  /** 紫微农历取用口径 */
  zwdsLunarOrigin: ZwdsLunarOrigin;
  /** 紫微子时三态（与八字独立） */
  zwdsZiHourRule: ZiHourRule;
  surname: string;
  givenName: string;
  /** 固定辈分字（二胎/族谱联动） */
  generationChar: string;
  /** 长辈名讳或需避讳的字（含二胎已用字） */
  avoidChars: string;
  /** 取名模式：个人 / 公司名 / 笔名 */
  namingMode: 'PERSONAL' | 'COMPANY' | 'PEN_NAME';
  /** 五行取用口径 */
  namingElementMode?: 'RADICAL' | 'MEANING' | 'SOUND' | 'STRICT_ALL';
  /** 是否硬过滤忌神字 */
  namingAvoidUnfavorable?: boolean;
  /** 名字字数：单字 + 双字 / 仅双字 / 仅单字 */
  namingNameLength?: 'SINGLE' | 'DOUBLE' | 'BOTH';
  /** 六维权重预设（UI 一键切换） */
  namingWeightPreset?: NameWeightPreset;
  /** 公司名/笔名前缀 */
  brandPrefix: string;
}

export interface NamingResult {
  wuge?: WuGeResult;
  wugeError?: string;
  phonetics?: PhoneticAnalysisResult;
  missingPinyin: string[];
  missingStrokes: string[];
  /** 智能起名候选（离线确定性生成） */
  candidates?: NameCandidate[];
  /** 改名对比：当前名 vs 候选名 */
  comparison?: Array<{ name: string; rank: number; deltaToBest: number; score: number; isCurrent: boolean }>;
  /** 公司名 / 笔名扩展候选 */
  brands?: BrandNameCandidate[];
}

export interface ComputeResult {
  error?: string;
  civil: CivilDateTime;
  trueSolar?: TrueSolarResult;
  effectiveCivil: CivilDateTime;
  calendar?: CalendarSnapshot;
  bazi?: BaziChart;
  zwds?: ZwdsChart;
  zwdsError?: string;
  /** 大限叠加层（飞星起点与落宫） */
  zwdsDecadalLayer?: OverlayLayer;
  /** 飞星有向边状态机 */
  zwdsFly?: FlyState;
  /** 双盘共享时间游标：八字周岁起运轴 ↔ 紫微虚岁大限轴 */
  zwdsCursor?: ActiveTimeCursor;
  signals: NormalizedSignal[];
  report?: ReportIR;
  naming?: NamingResult;
  currentYear: number;
  /** 声明式规则引擎命中的格局 */
  ruleFired: FiredRule[];
  /** 被互斥压制掉的规则 id */
  ruleSuppressed: string[];
  /** 双盘日期不同步：八字与紫微实际取用的公历日期不一致时给出说明 */
  chartDateMismatch?: { baziDate: string; zwdsDate: string; reason: string };
  /** 是否南半球（实验性口径） */
  southernHemisphere: boolean;
}

const ELEMENT_KEY: Record<Element, string> = { WOOD: '木', FIRE: '火', EARTH: '土', METAL: '金', WATER: '水' };
/** 中文五行 → 枚举（core-bazi 用中文，core-naming 用枚举） */
const ELEMENT_FROM_CN: Record<string, Element> = {
  木: 'WOOD', 火: 'FIRE', 土: 'EARTH', 金: 'METAL', 水: 'WATER',
};

function parseDate(date: string): { year: number; month: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() + 1 !== mo || check.getUTCDate() !== d) return null;
  return { year: y, month: mo, day: d };
}

function parseTime(time: string): { hour: number; minute: number; second: number } | null {
  const m = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(time);
  if (!m) return null;
  const h = Number(m[1]), mi = Number(m[2]), se = Number(m[3] ?? 0);
  if (h > 23 || mi > 59 || se > 59) return null;
  return { hour: h, minute: mi, second: se };
}

export function computeAll(
  form: BirthForm,
  namingOverrides?: { confirmedTraditional?: Record<string, string>; skipCandidateSearch?: boolean },
): ComputeResult {
  const currentYear = new Date().getFullYear();
  const d = parseDate(form.date);
  const t = parseTime(form.time);
  if (!d || !t) {
    return {
      error: `出生日期或时间非法：${form.date} ${form.time}`,
      civil: { year: 2000, month: 1, day: 1, hour: 0, minute: 0, second: 0 },
      effectiveCivil: { year: 2000, month: 1, day: 1, hour: 0, minute: 0, second: 0 },
      signals: [], currentYear, ruleFired: [], ruleSuppressed: [], southernHemisphere: false,
    };
  }
  let solarDate = { year: d.year, month: d.month, day: d.day };
  if (form.calendar === 'LUNAR') {
    try {
      solarDate = lunarToSolar(d.year, d.month, d.day, form.lunarLeap);
    } catch (e) {
      return {
        error: `农历日期非法：${e instanceof Error ? e.message : String(e)}`,
        civil: { ...d, ...t },
        effectiveCivil: { ...d, ...t },
        signals: [],
        currentYear,
        ruleFired: [],
        ruleSuppressed: [],
        southernHemisphere: false,
      };
    }
  }
  const civil: CivilDateTime = { ...solarDate, ...t };
  const location: TimeLocation = {
    lat: form.lat,
    lon: form.lon,
    ianaTz: form.ianaTz,
    precision: form.precision,
  };

  const ts = computeTrueSolarTime(civil, location, form.dstFold);
  if (ts.resolutionError) {
    return {
      error: `${ts.resolutionError.status}：${ts.resolutionError.warning ?? '该时刻无法解析时区'}`,
      civil,
      effectiveCivil: civil,
      signals: [],
      currentYear,
      ruleFired: [],
      ruleSuppressed: [],
      southernHemisphere: false,
    };
  }
  const trueSolar = ts.result!;

  // 轨 A 唯一输入：由 UtcInstant + UTC+8 得到，绝不拼接真太阳时的时分到当地民用日期
  const utc8WallClock = pseudoUtcMsToCivil(trueSolar.utcInstant + 8 * 3_600_000);
  // useTrueSolar=true 且 trueSolarAffectsDate=false 时退回 civil：仅展示真太阳时双轨，
  // 不把真太阳时拼到民用日期上（避免「日不跨而时支变」的缝合口径）。
  const effectiveCivil: CivilDateTime = form.useTrueSolar && form.trueSolarAffectsDate
    ? trueSolar.trueSolarWallClock
    : civil;

  const calendar = getCalendarSnapshot(utc8WallClock);
  const warnings = trueSolar.boundaryWarnings;
  try {
    appendSolarTermWarning(warnings, getSolarTermBoundary(utc8WallClock), SOLAR_TERM_THRESHOLD_MINUTES);
  } catch {
    // 节气边界不可用时不影响其余排盘
  }
  const baziOptions: BaziOptions = {
    ziHourRule: form.ziHourRule,
    lateZiStemRule: form.lateZiStemRule,
    luckStartMethod: form.luckStartMethod,
    yearDivide: form.yearDivide,
    astroUtc8: utc8WallClock,
  };
  const bazi = computeBazi(effectiveCivil, form.gender, baziOptions);

  let zwds: ZwdsChart | undefined;
  let zwdsError: string | undefined;
  try {
    zwds = computeZwds(effectiveCivil, form.gender, currentYear, {
      lunarOrigin: form.zwdsLunarOrigin,
      ziHourRule: form.zwdsZiHourRule,
      civilWallClock: civil,
      trueSolarCivil: trueSolar.trueSolarWallClock,
      astroUtc8: utc8WallClock,
    });
  } catch (e) {
    zwdsError = e instanceof Error ? e.message : String(e);
  }

  const signals: NormalizedSignal[] = buildBaziSignals(bazi, currentYear);
  if (zwds) signals.push(...buildZwdsSignals(zwds));

  // 紫微叠加层与飞星状态机（本命 + 大限）
  let zwdsDecadalLayer: OverlayLayer | undefined;
  let zwdsFly: FlyState | undefined;
  let zwdsCursor: ActiveTimeCursor | undefined;
  if (zwds) {
    try {
      const targetNow = new Date(trueSolar.utcInstant + 8 * 3_600_000);
      const overlayOpts = {
        currentYear,
        gender: form.gender,
        ziHourRule: form.zwdsZiHourRule,
        // date：构建本命盘的出生日期；targetDate：ActiveTimeCursor 当前目标公历年月日
        date: { year: effectiveCivil.year, month: effectiveCivil.month, day: effectiveCivil.day },
        targetDate: {
          year: targetNow.getUTCFullYear(),
          month: targetNow.getUTCMonth() + 1,
          day: targetNow.getUTCDate(),
        },
      };
      const natalLayer = buildOverlayLayer(zwds, 'NATAL', overlayOpts);
      const decadalLayer = buildOverlayLayer(zwds, 'DECADAL', overlayOpts);
      zwdsDecadalLayer = decadalLayer;
      zwdsFly = buildFlyState([natalLayer, decadalLayer]);
      signals.push(...overlayToSignals(decadalLayer, zwds));
      const suiAge = currentYear - effectiveCivil.year + 1;
      zwdsCursor = buildActiveTimeCursor(zwds, {
        utcInstant: trueSolar.utcInstant,
        suiAge,
        baziStartAge: bazi.luckStart.years,
      });
    } catch {
      // 运限层不可用时降级为纯本命盘展示
    }
  }

  // 双盘日期不同步检测（架构方案 §三：显式挂徽章）
  let chartDateMismatch: ComputeResult['chartDateMismatch'];
  if (zwds?.effectiveSolarDate) {
    const baziDate = `${effectiveCivil.year}-${String(effectiveCivil.month).padStart(2, '0')}-${String(effectiveCivil.day).padStart(2, '0')}`;
    if (baziDate !== zwds.effectiveSolarDate) {
      chartDateMismatch = {
        baziDate,
        zwdsDate: zwds.effectiveSolarDate,
        reason: zwds.dateShiftedByZiHour
          ? '紫微采用 WHOLE_AT_23（23:00 换日）口径，已顺延至次日；八字按当前口径仍取原日。'
          : '紫微农历取用口径（lunarOrigin）与八字有效日期不同步。',
      };
    }
  }

  // 取名信号：喜用神对齐
  const targetElements = bazi.usefulElements.join('、');
  const naming: NamingResult = { missingPinyin: [], missingStrokes: [] };
  if (form.surname.trim() || form.givenName.trim()) {
    const allChars = [...form.surname.trim(), ...form.givenName.trim()];
    naming.missingStrokes = allChars.filter(c => !STROKE_DICT.has(c));
    naming.missingPinyin = allChars.filter(c => !PINYIN_DICT[c]);
    try {
      if (form.surname.trim() && form.givenName.trim() && naming.missingStrokes.length === 0) {
        naming.wuge = calculateWuGe(form.surname.trim(), form.givenName.trim(), {
          strokeDict: STROKE_DICT,
          confirmedTraditional: namingOverrides?.confirmedTraditional,
        });
      }
    } catch (e) {
      naming.wugeError = e instanceof Error ? e.message : String(e);
    }
    if (naming.missingPinyin.length === 0 && allChars.length > 0) {
      const syllables: PinyinSyllable[] = allChars.map(c => {
        const py = PINYIN_DICT[c];
        return parsePinyinSyllable(c, py.pinyin, py.tone);
      });
      naming.phonetics = analyzePhonetics(syllables, HOMOPHONE_WORDS);
    }
    // 智能起名：直接消费八字喜用神（严禁"缺什么补什么"）
    const surname = form.surname.trim();
    if (surname) {
      const usefulForNaming = bazi.usefulElements
        .map(e => ELEMENT_FROM_CN[e])
        .filter((e): e is Element => !!e);
      try {
        const generationChar = form.generationChar.trim();
        const avoidChars = [...form.avoidChars.trim()];
        // 主线程轻量化：候选搜索由取名 Worker 承担，此处仅在需要时执行（默认执行，保持对外语义）
        const candidates = namingOverrides?.skipCandidateSearch
          ? []
          : generateNames({
              surname,
              gender: form.gender,
              usefulElements: usefulForNaming,
              unfavorableElements: (bazi.unfavorableElements ?? [])
                .map(e => ELEMENT_FROM_CN[e])
                .filter((e): e is Element => !!e),
              avoidUnfavorable: form.namingAvoidUnfavorable ?? false,
              elementMode: form.namingElementMode,
              fixedChars: generationChar ? [generationChar] : undefined,
              bannedChars: avoidChars.length ? avoidChars : undefined,
              nameLength: form.namingNameLength,
              weights: form.namingWeightPreset ? NAME_WEIGHT_PRESETS[form.namingWeightPreset].weights : undefined,
              confirmedTraditional: namingOverrides?.confirmedTraditional,
              count: 12,
            });
        naming.candidates = candidates.length ? candidates : undefined;
        const currentName = form.givenName.trim();
        if (currentName && (candidates.length > 0 || namingOverrides?.skipCandidateSearch)) {
          const ranked = compareNames(surname, [currentName, ...candidates.map(c => c.name)], {
            usefulElements: usefulForNaming,
            candidatePool: candidates,
            confirmedTraditional: namingOverrides?.confirmedTraditional,
          });
          naming.comparison = ranked.map(r => ({
            name: r.name,
            rank: r.rank,
            deltaToBest: r.deltaToBest,
            score: r.candidate.score,
            isCurrent: r.name === surname + currentName,
          }));
        }
        if (form.namingMode !== 'PERSONAL' && form.brandPrefix.trim()) {
          naming.brands = generateBrandNames({
            prefix: form.brandPrefix.trim(),
            mode: form.namingMode as BrandNameMode,
            usefulElements: usefulForNaming,
            count: 8,
          });
        }
      } catch (e) {
        naming.wugeError = naming.wugeError ?? (e instanceof Error ? e.message : String(e));
      }
    }
    if (targetElements) {
      signals.push({
        id: 'naming.element_aligned',
        domain: 'NAMING',
        horizon: 'IMMEDIATE',
        system: 'NAMING',
        polarity: 'OPPORTUNITY',
        weight: 40,
        tags: ['naming.element_aligned'],
        conflictsWithTags: [],
        slots: { targetElements },
        evidenceRefs: [{
          refId: 'naming.useful_elements',
          system: 'NAMING',
          kind: 'USEFUL_ELEMENT',
          label: `喜用取向：${targetElements}`,
          confidence: 'CONSENSUS',
        }],
      });
    }
  }

  // 声明式规则引擎：facts → 格局判定 → 归一化信号（互斥压制已内置）
  const facts = collectAllFacts(bazi, currentYear, zwds, signals, zwdsFly);
  const ruleResult = applyRulePack(facts, rulePack);
  signals.push(...ruleResult.signals);

  const boundaryNotice = warnings.length > 0
    ? `定盘提示：${warnings.map(w => w.suggestion).join(' ')} 以下忠告仅供参考。`
    : undefined;

  const activePack = form.locale === 'zh-Hant' ? contentPackHant : contentPack;
  const report = generateReport(signals, activePack, {
    style: form.style,
    boundaryNotice,
    maxCardsPerDomain: 2,
    maxChecklistItems: 5,
    slipContext: {
      currentYear,
      boundaryNote: boundaryNotice,
      locale: form.locale,
    },
  });

  return {
    civil,
    trueSolar,
    effectiveCivil,
    calendar,
    bazi,
    zwds,
    zwdsError,
    zwdsDecadalLayer,
    zwdsFly,
    zwdsCursor,
    signals,
    report,
    naming,
    currentYear,
    ruleFired: ruleResult.fired,
    ruleSuppressed: ruleResult.suppressed,
    chartDateMismatch,
    southernHemisphere: form.lat < 0,
  };
}

/** 预加载海外时区分片（应用层在切换城市时调用，未完成前仍可走 ICU 兜底） */
export async function preloadTzShard(ianaTz: string): Promise<boolean> {
  return ensureTzShard(ianaTz);
}

export function checkCrisis(query: string) {
  return checkUserQueryCrisis(query, contentPack.crisisPatterns);
}

export { ELEMENT_KEY };
