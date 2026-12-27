import { astro } from 'iztro';
import { SolarTerm } from 'tyme4ts';
import { computeBazi } from '../../packages/core-bazi/src';
import { lunarToSolar, solarToLunar, getLunarYearInfo } from '../../packages/core-calendar/src';
import type { CivilDateTime } from '../../packages/core-time/src/types';
import { KnownDiffsFileSchema, type KnownDiff } from './known-diffs.schema';
import knownDiffsRaw from './known-diffs.json';

/* ────────────────────────── 类型契约 ────────────────────────── */

export type CrossCheckSeverity = 'CRITICAL' | 'MAJOR' | 'MINOR';

export interface CrossCheckMismatch {
  date: string;
  field: string;
  expected: string;
  actual: string;
  severity: CrossCheckSeverity;
}

export interface CrossCheckStats {
  /** 对拍覆盖的总天数 */
  days: number;
  /** 覆盖的年份数 */
  years: number;
  /** 总比较点数量（字段级比较次数） */
  compared: number;
  mismatches: CrossCheckMismatch[];
  stats: {
    baziPillarChecks: number;
    lunarChecks: number;
    solarTermChecks: number;
    /* 以下为超出最小契约的补充统计，用于解释采样口径 */
    /** 完整四柱（年月日时）对比次数 */
    fullPillarChecks: number;
    /** 完整四柱的采样步长（每 N 天一次） */
    fullPillarSampleEvery: number;
    /** 参与对拍的节气瞬时数量 */
    termInstantCount: number;
    /** iztro 本命盘结构校验次数 */
    iztroPalaceChecks: number;
    /** iztro 校验采样步长 */
    iztroSampleEvery: number;
    /** 晚子时（23 点）归次日的天数 */
    lateZiDays: number;
  };
}

export interface RunCrossCheckOptions {
  /** 起始年（含），默认 1900 */
  from?: number;
  /** 结束年（含），默认 2100 */
  to?: number;
}

/* ────────────────────────── 干支常量 ────────────────────────── */

const STEMS = '甲乙丙丁戊己庚辛壬癸';
const BRANCHES = '子丑寅卯辰巳午未申酉戌亥';

const GANZHI: string[] = Array.from({ length: 60 }, (_, i) => STEMS[i % 10] + BRANCHES[i % 12]);

const mod60 = (n: number): number => ((n % 60) + 60) % 60;
const mod10 = (n: number): number => ((n % 10) + 10) % 10;

/**
 * 儒略日序数（整数 JDN，正午计），经典 Gregorian 公式。
 * 日柱干支序号 = (JDN + 49) mod 60（0=甲子）。
 */
function julianDayNumber(year: number, month: number, day: number): number {
  const a = Math.floor((14 - month) / 12);
  const y = year + 4800 - a;
  const m = month + 12 * a - 3;
  return day + Math.floor((153 * m + 2) / 5) + 365 * y + Math.floor(y / 4)
    - Math.floor(y / 100) + Math.floor(y / 400) - 32045;
}

/* ────────────────────────── 节气表 ────────────────────────── */

/** 十二「节」：每个节开启一个新的月建（正建寅月） */
const JIE_SEQUENCE = [
  { name: '立春', branch: 2 },
  { name: '惊蛰', branch: 3 },
  { name: '清明', branch: 4 },
  { name: '立夏', branch: 5 },
  { name: '芒种', branch: 6 },
  { name: '小暑', branch: 7 },
  { name: '立秋', branch: 8 },
  { name: '白露', branch: 9 },
  { name: '寒露', branch: 10 },
  { name: '立冬', branch: 11 },
  { name: '大雪', branch: 0 },
  { name: '小寒', branch: 1 },
] as const;

/**
 * tyme4ts 的 SolarTerm 年份口径：SolarTerm.fromName(Y, '冬至') 给出的是 Y-1 年 12 月的冬至
 * （冬至开子月，库把子月归到次年）。其余节气名与自然年一一对应。
 */
function termIndexYear(name: string, year: number): number {
  return name === '冬至' ? year + 1 : year;
}

/** 取节气的「北京墙上钟」瞬时（UTC+8 框架下的 epoch 毫秒） */
function termInstantMs(name: string, indexYear: number): number {
  const st = SolarTerm.fromName(indexYear, name).getJulianDay().getSolarTime();
  return Date.UTC(st.getYear(), st.getMonth() - 1, st.getDay(), st.getHour(), st.getMinute(), st.getSecond());
}

/** 取节气的真实 UTC epoch 毫秒（tyme4ts 返回北京墙上钟帧，需减 8 小时） */
function termInstantUtcMs(name: string, indexYear: number): number {
  return termInstantMs(name, indexYear) - 8 * 3600_000;
}

interface TermTables {
  /** 升序排列的节瞬时（北京时间框架 epoch ms） */
  instants: number[];
  /** 与 instants 等长的月序（0=寅月 … 11=丑月） */
  monthOrder: number[];
  /** 立春瞬时表：公历年 → epoch ms */
  lichunByYear: Map<number, number>;
}

function buildTermTables(fromYear: number, toYear: number): TermTables {
  const instants: number[] = [];
  const monthOrder: number[] = [];
  const lichunByYear = new Map<number, number>();

  for (let y = fromYear - 1; y <= toYear + 1; y++) {
    JIE_SEQUENCE.forEach((jie, order) => {
      const idx = termIndexYear(jie.name, y);
      const ms = termInstantMs(jie.name, idx);
      instants.push(ms);
      monthOrder.push(order);
      if (jie.name === '立春') lichunByYear.set(y, ms);
    });
  }

  // 按时间排序（不同年份的节交错）
  const paired = instants.map((ms, i) => ({ ms, order: monthOrder[i] }))
    .sort((a, b) => a.ms - b.ms);

  return {
    instants: paired.map(p => p.ms),
    monthOrder: paired.map(p => p.order),
    lichunByYear,
  };
}

/** 找到最后一个 <= value 的下标；找不到返回 -1 */
function lastIndexAtOrBefore(sorted: readonly number[], value: number): number {
  let lo = 0;
  let hi = sorted.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] <= value) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

/* ────────────────────────── 独立四柱推算 ────────────────────────── */

export interface IndependentPillars {
  year: string;
  month: string;
  day: string;
  hour: string;
}

/**
 * 完全独立于 packages/core-bazi 的四柱推算（经典干支法）：
 * • 日柱：儒略日序数 (JDN + 49) mod 60；默认 SPLIT_23_00 晚子时（23 点）日柱留当日
 * • 时柱：五鼠遁（23 点默认 LATE_STEM 取次日日干）+ 时支
 * • 年柱：立春边界，(立春年 - 1984) mod 60（1984 = 甲子年）
 * • 月柱：十二节边界定月支 + 五虎遁（年干 → 寅月天干）推月干
 *
 * 节气瞬时取自唯一历法真源 tyme4ts（core-calendar），其精度由本文件的
 * 天文台公布值校验（solarTermChecks）独立背书；干支推导规则本身是 from-scratch 实现。
 */
export function computeIndependentPillars(civil: CivilDateTime, tables: TermTables): IndependentPillars {
  const civilMs = Date.UTC(civil.year, civil.month - 1, civil.day, civil.hour, civil.minute, civil.second);

  // 日柱
  const jdn = julianDayNumber(civil.year, civil.month, civil.day);
  const dayIndex = mod60(jdn + 49); // SPLIT_23_00：日柱留当日
  const hourStemBase = civil.hour === 23 ? mod60(jdn + 1 + 49) % 10 : dayIndex % 10;

  // 时柱：五鼠遁（晚子时默认次日日干）
  const hourBranch = Math.floor(((civil.hour + 1) % 24) / 2);
  const hourStem = mod10((hourStemBase % 5) * 2 + hourBranch);

  // 年柱：立春边界
  const lichun = tables.lichunByYear.get(civil.year);
  if (lichun === undefined) throw new Error(`MISSING_LICHUN:${civil.year}`);
  const ganzhiYear = civilMs >= lichun ? civil.year : civil.year - 1;
  const yearIndex = mod60(ganzhiYear - 1984);

  // 月柱：节边界 + 五虎遁
  const jieIndex = lastIndexAtOrBefore(tables.instants, civilMs);
  if (jieIndex < 0) throw new Error(`NO_JIE_BEFORE:${civil.year}`);
  const monthOrder = tables.monthOrder[jieIndex]; // 0=寅月 … 11=丑月
  const monthBranch = (monthOrder + 2) % 12;
  const yinMonthStem = mod10(((yearIndex % 10) % 5) * 2 + 2);
  const monthStem = mod10(yinMonthStem + monthOrder);

  return {
    year: GANZHI[yearIndex],
    month: STEMS[monthStem] + BRANCHES[monthBranch],
    day: GANZHI[dayIndex],
    hour: STEMS[hourStem] + BRANCHES[hourBranch],
  };
}

/* ────────────────────────── 节气基准（天文台公布值） ────────────────────────── */

/** 紫金山/天文台公布的节气时刻（UTC+8 墙上钟） */
const PUBLISHED_TERMS: Array<{ year: number; name: string; utc8: string }> = [
  { year: 2024, name: '立春', utc8: '2024-02-04 16:26:53' },
  { year: 2024, name: '春分', utc8: '2024-03-20 11:06:12' },
  { year: 2024, name: '夏至', utc8: '2024-06-21 04:50:46' },
  { year: 2024, name: '秋分', utc8: '2024-09-22 20:43:27' },
  { year: 2024, name: '冬至', utc8: '2024-12-21 17:20:20' },
  { year: 2025, name: '立春', utc8: '2025-02-03 22:10:13' },
  { year: 2025, name: '冬至', utc8: '2025-12-21 23:03:05' },
  { year: 2026, name: '立春', utc8: '2026-02-04 04:02:00' },
  { year: 2026, name: '春分', utc8: '2026-03-20 22:46:00' },
  { year: 2026, name: '夏至', utc8: '2026-06-21 16:25:00' },
  { year: 2026, name: '秋分', utc8: '2026-09-23 08:05:00' },
  { year: 2026, name: '冬至', utc8: '2026-12-22 04:50:00' },
];

/** 把 "YYYY-MM-DD HH:mm:ss"（UTC+8）转成 UTC epoch 毫秒 */
function parseUtc8ToUtcMs(text: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(text);
  if (!m) throw new Error(`BAD_PUBLISHED_TERM:${text}`);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6])) - 8 * 3600_000;
}

/** 把 UTC epoch 毫秒格式化成 UTC+8 墙上钟字符串 */
function formatUtc8(utcMs: number): string {
  return new Date(utcMs + 8 * 3600_000).toISOString().slice(0, 19).replace('T', ' ');
}

/* ────────────────────────── iztro 对拍（宫干连续性） ────────────────────────── */

const PALACE_BRANCHES = '子丑寅卯辰巳午未申酉戌亥';

/**
 * iztro 本命盘结构校验：
 * • 十二宫齐备、地支不重不漏
 * • 宫干自寅宫起连续十干，且寅宫天干 = 五虎遁(年干)
 * 这同时验证了 iztro 的年干取用（立春 vs 正月初一分界）。
 */
function checkIztroPalace(dateStr: string, timeIndex: number, yearGanIndex: number): string | undefined {
  let chart: ReturnType<typeof astro.withOptions>;
  try {
    // 关键：iztro 默认 yearDivide='normal'（正月初一分界），必须显式改为 'exact'（立春分割）
    // 才能与 core-bazi 的立春年柱口径一致；horoscopeDivide 同理。
    chart = astro.withOptions({
      type: 'solar',
      dateStr,
      timeIndex,
      gender: '男',
      fixLeap: true,
      language: 'zh-CN',
      config: { yearDivide: 'exact', horoscopeDivide: 'exact' },
    });
  } catch (e) {
    return `IZTRO_THROW:${e instanceof Error ? e.message : String(e)}`;
  }

  const palaces = chart.palaces;
  if (palaces.length !== 12) return `IZTRO_PALACE_COUNT:${palaces.length}`;

  const branches = palaces.map(p => p.earthlyBranch);
  if (new Set(branches).size !== 12) return 'IZTRO_PALACE_BRANCH_DUP';
  for (const b of branches) {
    if (!PALACE_BRANCHES.includes(b)) return `IZTRO_PALACE_BRANCH_INVALID:${b}`;
  }
  if (!palaces.some(p => p.name === '命宫')) return 'IZTRO_NO_SOUL_PALACE';
  if (!palaces.some(p => p.isBodyPalace)) return 'IZTRO_NO_BODY_PALACE';

  // 寅宫（地支为寅）的宫干应为 五虎遁(年干)
  const yinPalace = palaces.find(p => p.earthlyBranch === '寅');
  if (!yinPalace) return 'IZTRO_NO_YIN_PALACE';
  const expectedYinStem = STEMS[mod10(((yearGanIndex % 10) % 5) * 2 + 2)];
  if (yinPalace.heavenlyStem !== expectedYinStem) {
    return `IZTRO_PALACE_STEM:${yinPalace.heavenlyStem}!=${expectedYinStem}`;
  }

  // 宫干自寅宫起连续十干
  const ordered = [...palaces].sort(
    (a, b) => PALACE_BRANCHES.indexOf(a.earthlyBranch) - PALACE_BRANCHES.indexOf(b.earthlyBranch),
  );
  const yinIdx = ordered.findIndex(p => p.earthlyBranch === '寅');
  for (let i = 0; i < 12; i++) {
    const expected = STEMS[mod10(STEMS.indexOf(ordered[yinIdx].heavenlyStem) + i)];
    if (ordered[(yinIdx + i) % 12].heavenlyStem !== expected) {
      return `IZTRO_PALACE_STEM_SEQUENCE:${ordered[(yinIdx + i) % 12].heavenlyStem}!=${expected}`;
    }
  }

  return undefined;
}

/* ────────────────────────── 主流程 ────────────────────────── */

export async function runCrossCheck(options?: RunCrossCheckOptions): Promise<CrossCheckStats> {
  const fromYear = options?.from ?? 1900;
  const toYear = options?.to ?? 2100;

  const FULL_PILLAR_SAMPLE_EVERY = 7;
  const IZTRO_SAMPLE_EVERY = 1000;

  const mismatches: CrossCheckMismatch[] = [];
  let compared = 0;
  let baziPillarChecks = 0;
  let lunarChecks = 0;
  let solarTermChecks = 0;
  let fullPillarChecks = 0;
  let iztroPalaceChecks = 0;
  let lateZiDays = 0;

  const push = (date: string, field: string, expected: string, actual: string, severity: CrossCheckSeverity) => {
    mismatches.push({ date, field, expected, actual, severity });
  };

  /* 1) 节气表 + 天文台公布值校验 */
  const tables = buildTermTables(fromYear, toYear);

  for (const item of PUBLISHED_TERMS) {
    solarTermChecks += 1;
    const expectedMs = parseUtc8ToUtcMs(item.utc8);
    const actualMs = termInstantUtcMs(item.name, termIndexYear(item.name, item.year));
    const deltaMinutes = (actualMs - expectedMs) / 60_000;
    const abs = Math.abs(deltaMinutes);
    if (abs > 30) {
      push(item.utc8.slice(0, 10), `solarTerm:${item.name}`, item.utc8, formatUtc8(actualMs), 'CRITICAL');
    } else if (abs > 5) {
      push(item.utc8.slice(0, 10), `solarTerm:${item.name}`, item.utc8, formatUtc8(actualMs), 'MAJOR');
    }
  }

  /* 2) 全量逐日对拍 */
  const startMs = Date.UTC(fromYear, 0, 1);
  const endMs = Date.UTC(toYear, 11, 31);
  // 历法真源（iztro/lunar-lite 口径）自 1900-01-31 起
  const calendarStartMs = Date.UTC(fromYear, 0, 31);

  let dayIndex = 0;
  for (let ms = Math.max(startMs, calendarStartMs); ms <= endMs; ms += 86_400_000) {
    const d = new Date(ms);
    const year = d.getUTCFullYear();
    const month = d.getUTCMonth() + 1;
    const day = d.getUTCDate();

    // 逐日轮转小时，覆盖 24 个时辰（23 点为晚子时，归次日）
    const hour = dayIndex % 24;
    const minute = 30;
    const civil: CivilDateTime = { year, month, day, hour, minute, second: 0 };
    if (hour === 23) lateZiDays += 1;

    const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

    const chart = computeBazi(civil, 'MALE');

    // --- 日柱 ---
    compared += 1;
    baziPillarChecks += 1;
    const actualDay = chart.pillars[2].stem + chart.pillars[2].branch;
    const expectedDay = GANZHI[mod60(julianDayNumber(year, month, day) + 49)];
    if (actualDay !== expectedDay) {
      push(dateStr, 'dayPillar', expectedDay, actualDay, 'CRITICAL');
    }

    // --- 时柱 ---
    compared += 1;
    baziPillarChecks += 1;
    const actualHour = chart.pillars[3].stem + chart.pillars[3].branch;
    const effJdn = julianDayNumber(year, month, day) + (hour === 23 ? 1 : 0);
    const dayStem = mod60(effJdn + 49) % 10; // 23 点默认 LATE_STEM 取次日日干
    const hourBranch = Math.floor(((hour + 1) % 24) / 2);
    const expectedHour = STEMS[mod10((dayStem % 5) * 2 + hourBranch)] + BRANCHES[hourBranch];
    if (actualHour !== expectedHour) {
      push(dateStr, 'hourPillar', expectedHour, actualHour, 'CRITICAL');
    }

    // --- 农历往返（唯一历法真源自洽性） ---
    compared += 1;
    lunarChecks += 1;
    try {
      const lunar = solarToLunar(year, month, day);
      const back = lunarToSolar(lunar.year, lunar.month, lunar.day, lunar.isLeap);
      if (back.year !== year || back.month !== month || back.day !== day) {
        push(dateStr, 'lunarRoundTrip', `${year}-${month}-${day}`, `${back.year}-${back.month}-${back.day}`, 'MAJOR');
      }
    } catch (e) {
      push(dateStr, 'lunarRoundTrip', `${year}-${month}-${day}`, `THROW:${e instanceof Error ? e.message : String(e)}`, 'MAJOR');
    }

    // --- 完整四柱（采样） ---
    if (dayIndex % FULL_PILLAR_SAMPLE_EVERY === 0) {
      const indep = computeIndependentPillars(civil, tables);
      const pairs: Array<[string, string, string]> = [
        ['yearPillar', indep.year, chart.pillars[0].stem + chart.pillars[0].branch],
        ['monthPillar', indep.month, chart.pillars[1].stem + chart.pillars[1].branch],
        ['dayPillar', indep.day, chart.pillars[2].stem + chart.pillars[2].branch],
        ['hourPillar', indep.hour, chart.pillars[3].stem + chart.pillars[3].branch],
      ];
      for (const [field, expected, actual] of pairs) {
        compared += 1;
        baziPillarChecks += 1;
        fullPillarChecks += 1;
        if (expected !== actual) {
          push(dateStr, field, expected, actual, field === 'dayPillar' || field === 'hourPillar' ? 'CRITICAL' : 'MAJOR');
        }
      }
    }

    // --- iztro 本命盘结构校验（采样） ---
    if (dayIndex % IZTRO_SAMPLE_EVERY === 0) {
      compared += 1;
      iztroPalaceChecks += 1;
      const timeIndex = hour === 23 ? 12 : Math.floor(hour / 2);
      const yearGan = mod60(ganzhiYearOf(civil, tables) - 1984) % 10;
      const problem = checkIztroPalace(dateStr, timeIndex, yearGan);
      if (problem) {
        push(dateStr, 'iztroPalace', 'OK', problem, 'MAJOR');
      }
    }

    dayIndex += 1;
  }

  /* 3) 定向抽样：23:30 晚子时、闰月 1/14/15/16/29 日、节气日 ±1 天 */
  const verifyCivil = (c: CivilDateTime, label: string) => {
    const ch = computeBazi(c, 'MALE');
    const indep = computeIndependentPillars(c, tables);
    const pairs: Array<[string, string, string]> = [
      ['yearPillar', indep.year, ch.pillars[0].stem + ch.pillars[0].branch],
      ['monthPillar', indep.month, ch.pillars[1].stem + ch.pillars[1].branch],
      ['dayPillar', indep.day, ch.pillars[2].stem + ch.pillars[2].branch],
      ['hourPillar', indep.hour, ch.pillars[3].stem + ch.pillars[3].branch],
    ];
    for (const [field, expected, actual] of pairs) {
      compared += 1;
      baziPillarChecks += 1;
      if (expected !== actual) push(`${label}:${c.year}-${c.month}-${c.day} ${c.hour}:${c.minute}`, `${field}[${label}]`, expected, actual, 'CRITICAL');
    }
    compared += 1;
    lunarChecks += 1;
    const lunar = solarToLunar(c.year, c.month, c.day);
    const back = lunarToSolar(lunar.year, lunar.month, lunar.day, lunar.isLeap);
    if (back.year !== c.year || back.month !== c.month || back.day !== c.day) {
      push(`${label}`, 'lunarRoundTrip', `${c.year}-${c.month}-${c.day}`, `${back.year}-${back.month}-${back.day}`, 'MAJOR');
    }
  };

  // 3a) 每年 23:30 晚子时 + 节气日 ±1 天（抽样的节气瞬时）
  for (let y = fromYear + 1; y <= toYear - 1; y++) {
    verifyCivil({ year: y, month: 6, day: 15, hour: 23, minute: 30, second: 0 }, 'lateZi23:30');
    if (y % 5 === 0) {
      const idx = tables.instants.findIndex(ms => new Date(ms + 8 * 3600_000).getUTCFullYear() === y);
      if (idx >= 0) {
        for (const delta of [-86_400_000, 0, 86_400_000]) {
          const d = new Date(tables.instants[idx] + 8 * 3600_000 + delta);
          verifyCivil({ year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), hour: 23, minute: 30, second: 0 }, 'term±1d');
        }
      }
    }
  }
  // 3b) 闰月 1/14/15/16/29 日
  for (let y = fromYear; y <= toYear; y++) {
    let leapMonth = 0;
    try { leapMonth = getLunarYearInfo(y).leapMonth; } catch { continue; }
    if (leapMonth <= 0) continue;
    for (const ld of [1, 14, 15, 16, 29]) {
      try {
        const solar = lunarToSolar(y, leapMonth, ld, true);
        verifyCivil({ ...solar, hour: 23, minute: 30, second: 0 }, `leapM${leapMonth}D${ld}`);
      } catch { /* 个别闰月无廿九，跳过 */ }
    }
  }

  const days = dayIndex;
  if (days < 73_000) {
    throw new Error(`CROSS_CHECK_COVERAGE_TOO_SMALL:${days}`);
  }

  return {
    days,
    years: toYear - fromYear + 1,
    compared,
    mismatches,
    stats: {
      baziPillarChecks,
      lunarChecks,
      solarTermChecks,
      fullPillarChecks,
      fullPillarSampleEvery: FULL_PILLAR_SAMPLE_EVERY,
      termInstantCount: tables.instants.length,
      iztroPalaceChecks,
      iztroSampleEvery: IZTRO_SAMPLE_EVERY,
      lateZiDays,
    },
  };
}

/** 立春年（供 iztro 宫干校验使用） */
function ganzhiYearOf(civil: CivilDateTime, tables: TermTables): number {
  const civilMs = Date.UTC(civil.year, civil.month - 1, civil.day, civil.hour, civil.minute, civil.second);
  const lichun = tables.lichunByYear.get(civil.year);
  if (lichun === undefined) return civil.year;
  return civilMs >= lichun ? civil.year : civil.year - 1;
}

/** 已登记差异表（受 Zod 门禁管控） */
export function loadKnownDiffs(): KnownDiff[] {
  const parsed = KnownDiffsFileSchema.parse(knownDiffsRaw);
  return parsed.diffs;
}