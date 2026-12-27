/**
 * 反推公历：按已知年月日时干支，在给定年份区间内枚举候选公历时刻。
 * 说明：日柱按六十甲子连续推算（O(1) 步进），命中日柱后再验算四柱，避免全量排盘开销。
 */
import { SolarDay } from 'tyme4ts';
import { branchIndexOf, sixtyIndexOf, stemIndexOf } from './ganzhi';
import { computeBazi } from './chart';
import type { BaziOptions, ReverseCandidate } from './types';

interface DateCursor {
  year: number;
  month: number;
  day: number;
}

function advance(cursor: DateCursor, days: number): DateCursor {
  const d = new Date(Date.UTC(cursor.year, cursor.month - 1, cursor.day + days));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

function dayCycleIndexOf(cursor: DateCursor): number {
  const day = SolarDay.fromYmd(cursor.year, cursor.month, cursor.day);
  const name = day.getSixtyCycleDay().getSixtyCycle().getName();
  return sixtyIndexOf(stemIndexOf(name[0]), branchIndexOf(name[1]));
}

/** 时辰支 -> 该时辰的起始小时（子时含 23 与 0 两态） */
function hourCandidatesOfBranch(branchIdx: number): { hour: number; minute: number }[] {
  if (branchIdx === 0) return [{ hour: 0, minute: 0 }, { hour: 23, minute: 30 }];
  return [{ hour: (branchIdx - 1) * 2 + 1, minute: 0 }];
}

export function reverseInferSolarDate(target: {
  pillars: string[];
  yearFrom: number;
  yearTo: number;
  options?: BaziOptions;
}): ReverseCandidate[] {
  const [yearPillar, monthPillar, dayPillar, hourPillar] = target.pillars;
  if (!yearPillar || !monthPillar || !dayPillar || !hourPillar) return [];
  const dayCycleIndex = sixtyIndexOf(stemIndexOf(dayPillar[0]), branchIndexOf(dayPillar[1]));
  const hourBranchIdx = branchIndexOf(hourPillar[1]);

  const span = target.yearTo - target.yearFrom + 1;
  const wideScan = span > 20;

  const out: ReverseCandidate[] = [];
  const start: DateCursor = { year: target.yearFrom, month: 1, day: 1 };
  const end: DateCursor = { year: target.yearTo, month: 12, day: 31 };
  const totalDays = Math.round(
    (Date.UTC(end.year, end.month - 1, end.day) - Date.UTC(start.year, start.month - 1, start.day)) / 86400000,
  );
  const refIndex = dayCycleIndexOf(start);
  // 仅 WHOLE_AT_23 晚子时换日柱；SPLIT_23_00 / WHOLE_AT_00 日柱留当日
  const rollsAt23 = (target.options?.ziHourRule ?? 'SPLIT_23_00') === 'WHOLE_AT_23';

  for (let i = 0; i <= totalDays; i++) {
    const cursor = advance(start, i);
    const idx = (refIndex + i) % 60;
    for (const inst of hourCandidatesOfBranch(hourBranchIdx)) {
      const effectiveDayIndex = inst.hour === 23 && rollsAt23 ? (idx + 1) % 60 : idx;
      if (effectiveDayIndex !== dayCycleIndex) continue;
      const chart = computeBazi(
        { year: cursor.year, month: cursor.month, day: cursor.day, hour: inst.hour, minute: inst.minute, second: 0 },
        'MALE',
        target.options,
      );
      const [y, m, d, h] = chart.pillars;
      const got = [
        `${y.stem}${y.branch}`,
        `${m.stem}${m.branch}`,
        `${d.stem}${d.branch}`,
        `${h.stem}${h.branch}`,
      ];
      if (got[0] !== yearPillar || got[1] !== monthPillar || got[2] !== dayPillar || got[3] !== hourPillar) continue;
      const ziHour = hourBranchIdx === 0;
      const notes: string[] = [
        ziHour
          ? '时柱为子时，早晚子时两态并存，候选置信度下调'
          : '时柱仅能定位到时辰区间（±1 小时），未定位到具体分钟',
      ];
      if (wideScan) notes.push(`反推跨度 ${span} 年（超过 20 年），扫描范围受限，可能存在遗漏候选`);
      out.push({
        solar: { year: cursor.year, month: cursor.month, day: cursor.day, hour: inst.hour, minute: inst.minute },
        pillars: got,
        confidence: ziHour ? 0.8 : 0.9,
        note: notes.join('；'),
      });
    }
  }

  out.sort((a, b) => b.confidence - a.confidence || a.solar.year - b.solar.year || a.solar.month - b.solar.month || a.solar.day - b.solar.day);
  return out;
}
