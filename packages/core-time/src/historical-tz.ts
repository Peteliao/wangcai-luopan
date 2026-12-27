import {
  asUtcInstant, CivilDateTime, civilToPseudoUtcMs,
  TimeLocation, TzCandidate, TzResolution,
} from './types';
import { REGIONAL_TRANSITIONS } from './generated/regional-transitions';

interface TzTransition {
  atUtcMs: number;
  offsetMinutes: number;          // appliedOffset = wallClock - UTC
  standardOffsetMinutes: number;  // 该时段标准偏移（不含 DST）
  dstOffsetMinutes: number;       // DST 增量
  label: string;
  note?: string;
}

const fromLocal = (y: number, m: number, d: number, h: number, min: number, prevOffsetMin: number) =>
  Date.UTC(y, m - 1, d, h, min, 0) - prevOffsetMin * 60_000;

/**
 * 华语核心区历史时区/DST 覆写表。
 * • Asia/Shanghai：1986–1991 全国夏令时（国务院公告 / IANA tzdb 完全一致）
 * • Asia/Taipei：含 1937–1945 日治标准时 JST(+9, dst=0) 及公报考据版战后 DST（含 1946-05-15）
 * • Asia/Hong_Kong：含 1941 HKST/HKWT(+8:30)/日占期 JST(+9) 示例；
 *   生产构建请由锁定版 IANA tzdata `asia` 生成完整 1946–1979 逐年记录并入此表。
 */
const HISTORICAL_TRANSITIONS: Record<string, TzTransition[]> = {
  'Asia/Shanghai': [
    { atUtcMs: -Infinity, offsetMinutes: 480, standardOffsetMinutes: 480, dstOffsetMinutes: 0, label: 'CST' },
    // 1986: 首年 5/4 02:00 → 03:00，9/14 02:00 → 01:00
    { atUtcMs: fromLocal(1986, 5, 4, 2, 0, 480), offsetMinutes: 540, standardOffsetMinutes: 480, dstOffsetMinutes: 60, label: 'CDT' },
    { atUtcMs: fromLocal(1986, 9, 14, 2, 0, 540), offsetMinutes: 480, standardOffsetMinutes: 480, dstOffsetMinutes: 0, label: 'CST' },
    // 1987–1991: 4月中旬首周日 02:00 → 9月中旬首周日 02:00
    { atUtcMs: fromLocal(1987, 4, 12, 2, 0, 480), offsetMinutes: 540, standardOffsetMinutes: 480, dstOffsetMinutes: 60, label: 'CDT' },
    { atUtcMs: fromLocal(1987, 9, 13, 2, 0, 540), offsetMinutes: 480, standardOffsetMinutes: 480, dstOffsetMinutes: 0, label: 'CST' },
    { atUtcMs: fromLocal(1988, 4, 17, 2, 0, 480), offsetMinutes: 540, standardOffsetMinutes: 480, dstOffsetMinutes: 60, label: 'CDT' },
    { atUtcMs: fromLocal(1988, 9, 11, 2, 0, 540), offsetMinutes: 480, standardOffsetMinutes: 480, dstOffsetMinutes: 0, label: 'CST' },
    { atUtcMs: fromLocal(1989, 4, 16, 2, 0, 480), offsetMinutes: 540, standardOffsetMinutes: 480, dstOffsetMinutes: 60, label: 'CDT' },
    { atUtcMs: fromLocal(1989, 9, 17, 2, 0, 540), offsetMinutes: 480, standardOffsetMinutes: 480, dstOffsetMinutes: 0, label: 'CST' },
    { atUtcMs: fromLocal(1990, 4, 15, 2, 0, 480), offsetMinutes: 540, standardOffsetMinutes: 480, dstOffsetMinutes: 60, label: 'CDT' },
    { atUtcMs: fromLocal(1990, 9, 16, 2, 0, 540), offsetMinutes: 480, standardOffsetMinutes: 480, dstOffsetMinutes: 0, label: 'CST' },
    { atUtcMs: fromLocal(1991, 4, 14, 2, 0, 480), offsetMinutes: 540, standardOffsetMinutes: 480, dstOffsetMinutes: 60, label: 'CDT' },
    { atUtcMs: fromLocal(1991, 9, 15, 2, 0, 540), offsetMinutes: 480, standardOffsetMinutes: 480, dstOffsetMinutes: 0, label: 'CST' },
  ],

  'Asia/Taipei': [
    { atUtcMs: -Infinity, offsetMinutes: 480, standardOffsetMinutes: 480, dstOffsetMinutes: 0, label: 'CST' },
    // 日治中央标准时（标准时 UTC+9，非夏令时！）
    { atUtcMs: fromLocal(1937, 10, 1, 0, 0, 480), offsetMinutes: 540, standardOffsetMinutes: 540, dstOffsetMinutes: 0, label: 'JST' },
    { atUtcMs: fromLocal(1945, 9, 21, 1, 0, 540), offsetMinutes: 480, standardOffsetMinutes: 480, dstOffsetMinutes: 0, label: 'CST' },
    // 1946–1961、1974–1975、1979 战后 DST（依政府公报；注：1946 公文未载具体钟点，按 IANA 惯例取 00:00）
    { atUtcMs: fromLocal(1946, 5, 15, 0, 0, 480), offsetMinutes: 540, standardOffsetMinutes: 480, dstOffsetMinutes: 60, label: 'CDT', note: '1946 公报未载具体时刻，按 00:00 起算' },
    { atUtcMs: fromLocal(1946, 10, 1, 0, 0, 540), offsetMinutes: 480, standardOffsetMinutes: 480, dstOffsetMinutes: 0, label: 'CST' },
    { atUtcMs: fromLocal(1947, 4, 15, 0, 0, 480), offsetMinutes: 540, standardOffsetMinutes: 480, dstOffsetMinutes: 60, label: 'CDT' },
    { atUtcMs: fromLocal(1947, 11, 1, 0, 0, 540), offsetMinutes: 480, standardOffsetMinutes: 480, dstOffsetMinutes: 0, label: 'CST' },
    ...expandSimpleAnnualDst(1948, 1951, 5, 1, 10, 1),
    ...expandSimpleAnnualDst(1952, 1952, 3, 1, 11, 1),
    ...expandSimpleAnnualDst(1953, 1954, 4, 1, 11, 1),
    ...expandSimpleAnnualDst(1955, 1959, 4, 1, 10, 1),
    ...expandSimpleAnnualDst(1960, 1961, 6, 1, 10, 1),
    ...expandSimpleAnnualDst(1974, 1975, 4, 1, 10, 1),
    ...expandSimpleAnnualDst(1979, 1979, 7, 1, 10, 1),
  ],

  'Asia/Hong_Kong': [
    { atUtcMs: -Infinity, offsetMinutes: 480, standardOffsetMinutes: 480, dstOffsetMinutes: 0, label: 'HKT' },
    { atUtcMs: fromLocal(1941, 6, 15, 3, 0, 480), offsetMinutes: 540, standardOffsetMinutes: 480, dstOffsetMinutes: 60, label: 'HKST' },
    { atUtcMs: fromLocal(1941, 10, 1, 4, 0, 540), offsetMinutes: 510, standardOffsetMinutes: 480, dstOffsetMinutes: 30, label: 'HKWT', note: '香港冬令时 +8:30' },
    // 不同史料对 1941-12-25 具体切换时刻略有出入；IANA 记 09:00 UTC（约午后 17:30），当日出生应标预警
    { atUtcMs: Date.UTC(1941, 11, 25, 9, 0, 0), offsetMinutes: 540, standardOffsetMinutes: 540, dstOffsetMinutes: 0, label: 'JST', note: '1941-12-25 切换具体钟点史料存微差' },
    { atUtcMs: fromLocal(1945, 11, 18, 2, 0, 540), offsetMinutes: 480, standardOffsetMinutes: 480, dstOffsetMinutes: 0, label: 'HKT' },
    // 1946–1979 逐年记录：由 scripts/gen-regional-tz.mjs 从 ICU/tzdata 生成后并入（见 generated/regional-transitions.ts）
  ],
};

/** 生成表 → 覆写表条目（去重相邻同偏移段） */
function fromGenerated(rows: typeof REGIONAL_TRANSITIONS[string], prependInfinity = true): TzTransition[] {
  const out: TzTransition[] = rows.map(r => ({
    atUtcMs: r.atUtcMs,
    offsetMinutes: r.offsetMinutes,
    standardOffsetMinutes: r.standardOffsetMinutes,
    dstOffsetMinutes: r.dstOffsetMinutes,
    label: r.label,
    note: 'ICU/tzdata 生成段',
  }));
  if (prependInfinity && out.length > 0 && out[0].atUtcMs !== -Infinity) {
    out.unshift({ ...out[0], atUtcMs: -Infinity, note: '1900 前按首段偏移外推' });
  }
  return out.filter((tr, i) => i === 0 || tr.offsetMinutes !== out[i - 1].offsetMinutes);
}

// 合并生成段：香港 1946–1979、上海 1919/1940s、澳门/新马 1900–1990s
const hkBase = HISTORICAL_TRANSITIONS['Asia/Hong_Kong'];
const hkGenerated = fromGenerated(REGIONAL_TRANSITIONS['Asia/Hong_Kong'] ?? [], false)
  .filter(tr => tr.atUtcMs > Date.UTC(1945, 10, 18));
HISTORICAL_TRANSITIONS['Asia/Hong_Kong'] = [...hkBase, ...hkGenerated];

const shBase = HISTORICAL_TRANSITIONS['Asia/Shanghai'];
const shGenerated = fromGenerated(REGIONAL_TRANSITIONS['Asia/Shanghai'] ?? [], false)
  .filter(tr => tr.atUtcMs < Date.UTC(1986, 0, 1));
HISTORICAL_TRANSITIONS['Asia/Shanghai'] = [
  { ...shBase[0], atUtcMs: -Infinity }, // 保留 -Infinity 首条哨兵，1899 年及以前不报 NON_EXISTENT_DST_TIME
  ...shGenerated,
  ...shBase.slice(1),
];

for (const zone of ['Asia/Macau', 'Asia/Singapore', 'Asia/Kuala_Lumpur']) {
  const rows = REGIONAL_TRANSITIONS[zone];
  if (rows && rows.length > 0) {
    HISTORICAL_TRANSITIONS[zone] = fromGenerated(rows, true);
  }
}

/** 已加载的海外 tzdata 分片（由 tz-shards.ts 懒加载后注册） */
const SHARD_TRANSITIONS: Record<string, TzTransition[]> = {};

export function registerTzShard(zone: string, rows: Array<{ atUtcMs: number; offsetMinutes: number; standardOffsetMinutes: number; dstOffsetMinutes: number; label: string }>): void {
  SHARD_TRANSITIONS[zone] = fromGenerated(rows, true);
}

export function hasBuiltinTz(zone: string): boolean {
  return zone in HISTORICAL_TRANSITIONS || zone in SHARD_TRANSITIONS;
}

function expandSimpleAnnualDst(
  startYear: number, endYear: number,
  startM: number, startD: number,
  endNextDayM: number, endNextDayD: number, // 例如 9/30 24:00 写作 10/1 00:00
): TzTransition[] {
  const out: TzTransition[] = [];
  for (let y = startYear; y <= endYear; y++) {
    out.push({
      atUtcMs: fromLocal(y, startM, startD, 0, 0, 480),
      offsetMinutes: 540, standardOffsetMinutes: 480, dstOffsetMinutes: 60, label: 'CDT',
    });
    out.push({
      atUtcMs: fromLocal(y, endNextDayM, endNextDayD, 0, 0, 540),
      offsetMinutes: 480, standardOffsetMinutes: 480, dstOffsetMinutes: 0, label: 'CST',
    });
  }
  return out;
}

/** 精确区间匹配求解器：天然识别正常、春季空洞与秋季回拨歧义 */
export function resolveHistoricalTz(
  civil: CivilDateTime,
  location: TimeLocation,
  dstFold?: 0 | 1,
): TzResolution {
  const pseudoUtc = civilToPseudoUtcMs(civil);

  if (location.tzOverrideOffsetMinutes !== undefined) {
    const off = location.tzOverrideOffsetMinutes;
    const cand: TzCandidate = {
      utcInstant: asUtcInstant(pseudoUtc - off * 60_000),
      appliedOffsetMinutes: off,
      standardOffsetMinutes: off,
      dstOffsetMinutes: 0,
      label: `UTC${off >= 0 ? '+' : ''}${off / 60}`,
      source: 'MANUAL_OVERRIDE',
    };
    return { status: 'OK', selected: cand, candidates: [cand] };
  }

  const table = HISTORICAL_TRANSITIONS[location.ianaTz] ?? SHARD_TRANSITIONS[location.ianaTz];
  if (table) {
    const hits: TzCandidate[] = [];
    for (let i = 0; i < table.length; i++) {
      const tr = table[i];
      const nextAt = i + 1 < table.length ? table[i + 1].atUtcMs : Infinity;
      const candUtc = pseudoUtc - tr.offsetMinutes * 60_000;
      if (candUtc >= tr.atUtcMs && candUtc < nextAt) {
        hits.push({
          utcInstant: asUtcInstant(candUtc),
          appliedOffsetMinutes: tr.offsetMinutes,
          standardOffsetMinutes: tr.standardOffsetMinutes,
          dstOffsetMinutes: tr.dstOffsetMinutes,
          label: tr.label,
          source: !HISTORICAL_TRANSITIONS[location.ianaTz] && !!SHARD_TRANSITIONS[location.ianaTz]
            ? 'TZDATA_SHARD' : 'BUILTIN_HISTORICAL',
          note: tr.note,
        });
      }
    }

    if (hits.length === 1) return { status: 'OK', selected: hits[0], candidates: hits };
    if (hits.length === 0) {
      return {
        status: 'NON_EXISTENT_DST_TIME',
        candidates: [],
        warning: '该时刻位于夏令时向前拨快的跳变空洞内，钟面理论上不存在此时间，请人工核对出生记录或填写覆盖偏移。',
      };
    }
    const chosen = dstFold === undefined ? undefined : hits[dstFold];
    return {
      status: 'AMBIGUOUS_DST_TIME',
      selected: chosen,
      candidates: hits,
      warning: '该时刻位于回拨重叠窗口内，曾出现两次；请通过 dstFold（0=首次夏令时，1=二次标准时）确认。',
    };
  }

  // 海外地区兜底：运行时 ICU（生产环境建议前置懒加载 tzdata 分片）
  const icuOffset = getIcuOffsetMinutes(pseudoUtc, location.ianaTz);
  const cand: TzCandidate = {
    utcInstant: asUtcInstant(pseudoUtc - icuOffset * 60_000),
    appliedOffsetMinutes: icuOffset,
    standardOffsetMinutes: icuOffset,
    dstOffsetMinutes: 0,
    label: location.ianaTz,
    source: 'ICU_FALLBACK',
    note: '使用浏览器 ICU 历史时区兜底，建议核对极端年份偏移',
  };
  return { status: 'OK', selected: cand, candidates: [cand] };
}

function getIcuOffsetMinutes(approxUtcMs: number, timeZone: string): number {
  const dtf = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  });
  // 二次迭代：用第一次求得的偏移修正 UTC 近似点，消除海外 DST 边界 1 小时误差
  let utc = approxUtcMs;
  let offset = 0;
  for (let i = 0; i < 2; i++) {
    const parts = Object.fromEntries(dtf.formatToParts(new Date(utc)).map(p => [p.type, p.value]));
    const renderedPseudoUtc = Date.UTC(
      Number(parts.year), Number(parts.month) - 1, Number(parts.day),
      Number(parts.hour), Number(parts.minute), Number(parts.second),
    );
    offset = Math.round((renderedPseudoUtc - utc) / 60_000);
    utc = approxUtcMs - offset * 60_000;
  }
  return offset;
}
