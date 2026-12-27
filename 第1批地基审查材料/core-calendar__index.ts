import { SolarDay, SolarTime, LunarDay, LunarMonth, LunarYear, LunarHour } from 'tyme4ts';
import type { CivilDateTime } from '../../core-time/src/types';
export * from './solar-term';

export const CALENDAR_VERSION = 'tyme4ts@1.5.7+cal-1';

export interface SolarDate {
  year: number;
  month: number;
  day: number;
}

export interface LunarDateInfo {
  year: number;
  month: number;
  day: number;
  isLeap: boolean;
  monthName: string;
  dayName: string;
}

export interface CalendarSnapshot {
  solar: SolarDate;
  lunar: LunarDateInfo;
  yearSixtyCycle: string;
  monthSixtyCycle: string;
  daySixtyCycle: string;
  hourSixtyCycle: string;
  currentTerm: string;
}

/** 农历 → 公历（严格校验；非法闰月抛错） */
export function lunarToSolar(year: number, month: number, day: number, isLeap = false): SolarDate {
  // 先自校验再交给 tyme4ts：否则非法闰月会先抛出 tyme4ts 的原始异常，
  // 丢失"哪一个农历年没有闰 X 月"这类可操作信息。
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error(`INVALID_LUNAR_MONTH:${year}-${month}`);
  }
  if (!Number.isInteger(day) || day < 1 || day > 30) {
    throw new Error(`INVALID_LUNAR_DAY:${year}-${month}-${day}`);
  }
  if (isLeap && LunarYear.fromYear(year).getLeapMonth() !== month) {
    throw new Error(`INVALID_LEAP_MONTH:${year}-${month}`);
  }
  const lunarMonth = LunarMonth.fromYm(year, isLeap ? -month : month);
  const lunarDay = LunarDay.fromYmd(year, isLeap ? -month : month, day);
  const solar = lunarDay.getSolarDay();
  return { year: solar.getYear(), month: solar.getMonth(), day: solar.getDay() };
}

/** 公历 → 农历 */
export function solarToLunar(year: number, month: number, day: number): LunarDateInfo {
  const lunarDay = SolarDay.fromYmd(year, month, day).getLunarDay();
  const lunarMonth = lunarDay.getLunarMonth();
  return {
    year: lunarMonth.getYear(),
    month: Math.abs(lunarMonth.getMonth()),
    day: lunarDay.getDay(),
    isLeap: lunarMonth.isLeap(),
    monthName: lunarMonth.getName(),
    dayName: lunarDay.getName(),
  };
}

/** 统一历法快照：唯一真源 tyme4ts */
export function getCalendarSnapshot(dt: CivilDateTime): CalendarSnapshot {
  const solarDay = SolarDay.fromYmd(dt.year, dt.month, dt.day);
  const lunar = solarToLunar(dt.year, dt.month, dt.day);
  const solarTime = SolarTime.fromYmdHms(dt.year, dt.month, dt.day, dt.hour, dt.minute, dt.second);
  const lunarHour = solarTime.getLunarHour();
  return {
    solar: { year: dt.year, month: dt.month, day: dt.day },
    lunar,
    yearSixtyCycle: lunarHour.getYearSixtyCycle().getName(),
    monthSixtyCycle: lunarHour.getMonthSixtyCycle().getName(),
    daySixtyCycle: lunarHour.getDaySixtyCycle().getName(),
    hourSixtyCycle: lunarHour.getSixtyCycle().getName(),
    currentTerm: solarDay.getTerm().getName(),
  };
}

/** 获取出生年有效立春/正月初一四柱口径用：返回指定日期的年柱（默认立春换年） */
export function getYearSixtyCycleAt(dt: CivilDateTime): string {
  const solarTime = SolarTime.fromYmdHms(dt.year, dt.month, dt.day, dt.hour, dt.minute, dt.second);
  return solarTime.getLunarHour().getYearSixtyCycle().getName();
}

export function getLunarYearInfo(year: number): { leapMonth: number; monthCount: number } {
  const ly = LunarYear.fromYear(year);
  return { leapMonth: ly.getLeapMonth(), monthCount: ly.getMonths().length };
}
