/**
 * 运行示例：
 *   1. 从 https://www.iana.org/time-zones 下载并锁定 tzdataYYYYx 压缩包，解压得到 `asia` 文件
 *   2. tsx scripts/gen-hk-tz.ts --asia ./vendor/tzdata/asia --from 1946 --to 1979 \
 *        --out packages/core-time/src/generated/hk-transitions.ts
 *
 * 功能：
 *   - 完整解析 IANA `Rule HK`（支持 lastSun / lastSat / Sun>=N / Sat<=N / 固定日）
 *   - 完整处理 AT 后缀：`u`/`g`/`z`（UTC）、`s`（标准时）、`w`/无后缀（当前墙上钟）、24:00 跨日
 *   - 跨年延续 prevSave（正确处理 1973-12-30 开启、1974-10-20 结束等跨年夏令时）
 *   - 输出文件附带输入 `asia` 的 SHA-256 校验和与版本追溯注释
 */

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

interface IanaRule {
  name: string;
  from: number;
  to: number;
  month: number; // 1..12
  on: string;
  atMinutes: number;
  atType: 'w' | 's' | 'u';
  saveMinutes: number;
  letters: string;
  raw: string;
}

interface GeneratedTransition {
  atUtcMs: number;
  isoUtc: string;
  offsetMinutes: number;
  standardOffsetMinutes: number;
  dstOffsetMinutes: number;
  label: string;
  sourceLine: string;
}

const MONTH_MAP: Record<string, number> = {
  Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6,
  Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12,
};

// JS Date.getUTCDay(): Sun=0 .. Sat=6
const WDAY_MAP: Record<string, number> = {
  Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
};

function parseHm(token: string): number {
  const neg = token.startsWith('-');
  const clean = neg ? token.slice(1) : token;
  if (clean === '0') return 0;
  const parts = clean.split(':').map(Number);
  const total = (parts[0] ?? 0) * 60 + (parts[1] ?? 0) + (parts[2] ?? 0) / 60;
  return neg ? -total : total;
}

function parseAt(token: string): { atMinutes: number; atType: 'w' | 's' | 'u' } {
  const m = token.match(/^([0-9:-]+)([wsugz])?$/);
  if (!m) throw new Error(`INVALID_AT_TOKEN: ${token}`);
  const suffix = m[2];
  const atType: 'w' | 's' | 'u' =
    suffix === 's' ? 's' : suffix === 'u' || suffix === 'g' || suffix === 'z' ? 'u' : 'w';
  return { atMinutes: parseHm(m[1]), atType };
}

function resolveOnDay(year: number, month: number, on: string): number {
  if (/^\d+$/.test(on)) return Number(on);

  if (on.startsWith('last')) {
    const target = WDAY_MAP[on.slice(4, 7)];
    if (target === undefined) throw new Error(`INVALID_LAST_WDAY: ${on}`);
    // month 末日 = 下月 0 日
    const lastDayMs = Date.UTC(year, month, 0);
    const d = new Date(lastDayMs);
    const diff = (d.getUTCDay() - target + 7) % 7;
    return d.getUTCDate() - diff;
  }

  const m = on.match(/^(Sun|Mon|Tue|Wed|Thu|Fri|Sat)(>=|<=)(\d+)$/);
  if (!m) throw new Error(`INVALID_ON_EXPR: ${on}`);
  const target = WDAY_MAP[m[1]];
  const op = m[2];
  const ref = Number(m[3]);
  const d = new Date(Date.UTC(year, month - 1, ref));
  const wd = d.getUTCDay();
  const delta = op === '>=' ? (target - wd + 7) % 7 : -((wd - target + 7) % 7);
  return ref + delta;
}

function parseHkRules(asiaContent: string): IanaRule[] {
  const rules: IanaRule[] = [];
  for (const rawLine of asiaContent.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line.startsWith('Rule')) continue;
    const cols = line.split(/\s+/);
    // Format: Rule NAME FROM TO TYPE IN ON AT SAVE LETTER/S
    if (cols[1] !== 'HK') continue;
    if (cols.length < 10) throw new Error(`MALFORMED_RULE_LINE: ${rawLine}`);

    const from = Number(cols[2]);
    const to = cols[3] === 'only' ? from : cols[3] === 'max' ? 9999 : Number(cols[3]);
    const month = MONTH_MAP[cols[5].slice(0, 3)];
    if (!month) throw new Error(`INVALID_MONTH: ${cols[5]} in ${rawLine}`);
    const { atMinutes, atType } = parseAt(cols[7]);
    const saveMinutes = parseHm(cols[8]);
    const letters = cols[9] === '-' ? '' : cols[9];

    rules.push({
      name: cols[1], from, to, month, on: cols[6],
      atMinutes, atType, saveMinutes, letters, raw: line,
    });
  }
  return rules;
}

function expandHkTransitions(
  rules: IanaRule[],
  fromYear: number,
  toYear: number,
  zoneStdOffsetMinutes = 480, // Asia/Hong_Kong 在 1946–1979 期间 STDOFF 固定为 8:00 (+480m)
): GeneratedTransition[] {
  interface Event {
    year: number;
    month: number;
    day: number;
    atMinutes: number;
    atType: 'w' | 's' | 'u';
    saveMinutes: number;
    letters: string;
    raw: string;
  }

  const events: Event[] = [];
  for (let y = fromYear; y <= toYear; y++) {
    for (const r of rules) {
      if (y < r.from || y > r.to) continue;
      events.push({
        year: y,
        month: r.month,
        day: resolveOnDay(y, r.month, r.on),
        atMinutes: r.atMinutes,
        atType: r.atType,
        saveMinutes: r.saveMinutes,
        letters: r.letters,
        raw: r.raw,
      });
    }
  }

  // 先按名义日历时间排序，再顺序推进 prevSave（禁止先算 UTC！）
  events.sort((a, b) =>
    a.year - b.year || a.month - b.month || a.day - b.day || a.atMinutes - b.atMinutes,
  );

  // 依据 Zone Asia/Hong_Kong：1945-11-18 02:00 结束日占 JST 恢复为 HKT (STDOFF=+480, SAVE=0)
  let prevSave = 0;
  let prevOffset = zoneStdOffsetMinutes;
  const out: GeneratedTransition[] = [];

  for (const ev of events) {
    const nominalUtcBase = Date.UTC(ev.year, ev.month - 1, ev.day, 0, 0, 0) + ev.atMinutes * 60_000;
    const atUtcMs =
      ev.atType === 'u'
        ? nominalUtcBase
        : ev.atType === 's'
          ? nominalUtcBase - zoneStdOffsetMinutes * 60_000
          : nominalUtcBase - (zoneStdOffsetMinutes + prevSave) * 60_000;

    const newOffset = zoneStdOffsetMinutes + ev.saveMinutes;
    if (newOffset !== prevOffset) {
      out.push({
        atUtcMs,
        isoUtc: new Date(atUtcMs).toISOString(),
        offsetMinutes: newOffset,
        standardOffsetMinutes: zoneStdOffsetMinutes,
        dstOffsetMinutes: ev.saveMinutes,
        label: ev.saveMinutes > 0 ? 'HKST' : 'HKT',
        sourceLine: ev.raw,
      });
    }
    prevSave = ev.saveMinutes;
    prevOffset = newOffset;
  }

  // 交叉校验：确保输出严格按 atUtcMs 递增
  for (let i = 1; i < out.length; i++) {
    if (out[i].atUtcMs <= out[i - 1].atUtcMs) {
      throw new Error(`NON_MONOTONIC_TRANSITION: ${out[i - 1].isoUtc} >= ${out[i].isoUtc}`);
    }
  }
  return out;
}

function parseArgs() {
  const args = process.argv.slice(2);
  const get = (k: string, fallback?: string) => {
    const i = args.indexOf(k);
    if (i >= 0 && args[i + 1]) return args[i + 1];
    if (fallback !== undefined) return fallback;
    throw new Error(`MISSING_ARG: ${k}`);
  };
  return {
    asiaPath: get('--asia'),
    from: Number(get('--from', '1946')),
    to: Number(get('--to', '1979')),
    outPath: get('--out'),
  };
}

function main() {
  const { asiaPath, from, to, outPath } = parseArgs();
  if (from < 1946) {
    throw new Error('本脚本默认 STDOFF=+480m；1941–1945 含 HKWT(+8:30) 与日占 JST(+9:00)，请保持独立核验表');
  }
  const content = readFileSync(asiaPath, 'utf8');
  const sha256 = createHash('sha256').update(content).digest('hex');
  const rules = parseHkRules(content);
  if (rules.length === 0) throw new Error('NO_HK_RULES_FOUND_IN_ASIA_FILE');

  const transitions = expandHkTransitions(rules, from, to);

  // 基础完整性门禁：确认 1973-12-30 与 1979 存在
  const has1973 = transitions.some(t => t.isoUtc.startsWith('1973-12-29') || t.isoUtc.startsWith('1973-12-30'));
  const has1979 = transitions.some(t => t.isoUtc.startsWith('1979-'));
  if (!has1973 || !has1979) {
    throw new Error('SANITY_CHECK_FAILED: 缺少关键历史节点（1973 冬季或 1979 夏令时），请核对 asia 文件');
  }

  const lines = transitions.map(
    t => `  { atUtcMs: ${t.atUtcMs}, offsetMinutes: ${t.offsetMinutes}, standardOffsetMinutes: ${t.standardOffsetMinutes}, dstOffsetMinutes: ${t.dstOffsetMinutes}, label: '${t.label}' }, // ${t.isoUtc}`,
  );

  const output = `// AUTO-GENERATED by scripts/gen-hk-tz.ts — DO NOT EDIT MANUALLY
// Source SHA-256 (IANA tzdata asia): ${sha256}
// Range: ${from}–${to} (${transitions.length} transitions)

import type { TzTransition } from '../historical-tz';

export const HK_TRANSITIONS_${from}_${to}: TzTransition[] = [
${lines.join('\n')}
];
`;

  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, output, 'utf8');
  console.log(`[gen-hk-tz] OK: ${transitions.length} transitions written to ${outPath} (sha256=${sha256.slice(0, 12)}...)`);
}

main();
