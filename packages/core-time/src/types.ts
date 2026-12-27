export interface CivilDateTime {
  year: number;
  month: number;   // 1..12
  day: number;     // 1..31
  hour: number;    // 0..23
  minute: number;  // 0..59
  second: number;  // 0..59
}

export type UtcInstant = number & { readonly __brand: 'UtcInstant' };

export type LocationPrecision = 'CITY' | 'HOSPITAL' | 'MAP_PICK' | 'MANUAL';

export interface TimeLocation {
  lat: number;
  lon: number;
  ianaTz: string;
  tzOverrideOffsetMinutes?: number;
  precision: LocationPrecision;
}

export type TzSource = 'MANUAL_OVERRIDE' | 'BUILTIN_HISTORICAL' | 'TZDATA_SHARD' | 'ICU_FALLBACK';

export interface TzCandidate {
  utcInstant: UtcInstant;
  appliedOffsetMinutes: number;
  standardOffsetMinutes: number;
  dstOffsetMinutes: number;
  label: string;
  source: TzSource;
  note?: string;
}

export interface TzResolution {
  status: 'OK' | 'NON_EXISTENT_DST_TIME' | 'AMBIGUOUS_DST_TIME';
  selected?: TzCandidate;
  candidates: TzCandidate[];
  warning?: string;
}

export type BoundaryWarningKind =
  | 'HOUR_BRANCH'
  | 'DAY_ROLLOVER'
  | 'SOLAR_TERM'
  | 'NON_EXISTENT_DST_TIME'
  | 'AMBIGUOUS_DST_TIME'
  | 'SOUTHERN_HEMISPHERE';

export interface BoundaryWarning {
  kind: BoundaryWarningKind;
  deltaMinutes?: number;
  thresholdMinutes?: number;
  affectedSystems: ('BAZI' | 'ZWDS' | 'NAMING')[];
  suggestion: string;
}

export function asUtcInstant(ms: number): UtcInstant {
  return ms as UtcInstant;
}

/** 民用时刻 → 伪 UTC 毫秒（仅用于时区求解，不构成真实 epoch） */
export function civilToPseudoUtcMs(dt: CivilDateTime): number {
  return Date.UTC(dt.year, dt.month - 1, dt.day, dt.hour, dt.minute, dt.second);
}

/** 伪 UTC 毫秒 → 民用时刻 */
export function pseudoUtcMsToCivil(ms: number): CivilDateTime {
  const d = new Date(ms);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    second: d.getUTCSeconds(),
  };
}

export interface TrueSolarResult {
  utcInstant: UtcInstant;
  appliedOffsetMinutes: number;
  standardOffsetMinutes: number;
  dstOffsetMinutes: number;
  longitudeDeltaMinutes: number;
  eotMinutes: number;
  civilWallClock: CivilDateTime;
  standardWallClock: CivilDateTime;
  trueSolarWallClock: CivilDateTime;
  crossDayVsCivil: boolean;
  crossDayVsStandard: boolean;
  crossHourBranch: boolean;
  tzSource: TzSource;
  dstAnomaly?: 'NON_EXISTENT_DST_TIME' | 'AMBIGUOUS_DST_TIME';
  boundaryWarnings: BoundaryWarning[];
  precisionNote: string;
}
