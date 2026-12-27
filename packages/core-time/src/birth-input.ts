import type { CivilDateTime, LocationPrecision } from './types';

/**
 * 统一命例输入类型（架构方案 §三 / 剩余清单 #9）。
 * 应用层 BirthForm 与 core-storage 的 SavedProfile['input'] 共用本类型，
 * 避免表单字段与持久化字段各自漂移。
 */
export interface BirthInput {
  calendar: 'GREGORIAN' | 'LUNAR';
  /** 公历或农历的当地墙上时钟（农历时按 UTC+8 标准农历解释） */
  localDateTime: CivilDateTime;
  lunarLeap?: boolean;
  gender: 'MALE' | 'FEMALE';
  location: {
    lat: number;
    lon: number;
    ianaTz: string;
    precision: LocationPrecision;
    tzOverrideOffsetMinutes?: number;
  };
}

/** 跨系统通用排盘配置快照（各流派开关独立，见架构方案 §三） */
export interface UniversalConfig {
  useTrueSolar: boolean;
  trueSolarAffectsDate: boolean;
  dstFold?: 0 | 1;
  yearDivide?: 'LI_CHUN' | 'LUNAR_NEW_YEAR';
  ziHourRule?: 'SPLIT_23_00' | 'WHOLE_AT_23' | 'WHOLE_AT_00';
  lateZiStemRule?: 'EARLY_STEM' | 'LATE_STEM';
  luckStartMethod?: '3D_1Y' | '365.2422';
  zwdsLunarOrigin?: 'BEIJING_UTC8' | 'LOCAL_CIVIL' | 'TST_DATE';
  zwdsZiHourRule?: 'SPLIT_23_00' | 'WHOLE_AT_23' | 'WHOLE_AT_00';
  style?: string;
  locale?: 'zh-Hans' | 'zh-Hant';
}
