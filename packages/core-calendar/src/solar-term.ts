/**
 * 节气临界判定。
 *
 * 规范要求：出生时刻距交节（节气边界）不足 30 分钟时必须预警，
 * 因为此时年柱/月柱的归属可能因取整方向不同而改变（iron rule：节气比较器绝不接收真太阳时）。
 */
import { SolarDay, SolarTime } from 'tyme4ts';
import type { CivilDateTime } from '../../core-time/src/types';

export interface SolarTermBoundary {
  /** 当前所处的节气名（即最近一个已经生效的节气） */
  termName: string;
  /** 距离最近的交节所属节气名（临界预警应报这个名字，而不是当前节气） */
  nearestTermName: string;
  /** 该节气是否为"节"（气节月令的分界，节会影响月柱） */
  isJie: boolean;
  /** 距上一个交节的分钟数 */
  minutesFromPrevious: number;
  /** 距下一个交节的分钟数 */
  minutesToNext: number;
  /** 与最近交节的绝对分钟距离 */
  minutesToNearest: number;
  /** 最近交节的方向 */
  nearestDirection: 'previous' | 'next';
}

/**
 * tyme4ts 的 SolarTime.subtract 返回「秒」，此处换算为分钟。
 */
function diffMinutes(a: SolarTime, b: SolarTime): number {
  return Math.round(a.subtract(b) / 60);
}

/**
 * 以民用时刻（轨 A 的当地墙上钟）判定节气临界。
 * 注意：此处必须传入当地标准时间，不得传入真太阳时。
 */
export function getSolarTermBoundary(dt: CivilDateTime): SolarTermBoundary {
  const solarTime = SolarTime.fromYmdHms(dt.year, dt.month, dt.day, dt.hour, dt.minute, dt.second);
  const current = solarTime.getTerm();
  const previousTerm = current;
  const nextTerm = current.next(1);
  const previous = previousTerm.getJulianDay().getSolarTime();
  const next = nextTerm.getJulianDay().getSolarTime();

  const minutesFromPrevious = diffMinutes(solarTime, previous);
  const minutesToNext = diffMinutes(next, solarTime);
  const nearestDirection: 'previous' | 'next' = minutesFromPrevious <= minutesToNext ? 'previous' : 'next';
  const minutesToNearest = Math.min(minutesFromPrevious, minutesToNext);

  return {
    termName: current.getName(),
    nearestTermName: nearestDirection === 'previous' ? previousTerm.getName() : nextTerm.getName(),
    isJie: (nearestDirection === 'previous' ? previousTerm : nextTerm).isJie(),
    minutesFromPrevious,
    minutesToNext,
    minutesToNearest,
    nearestDirection,
  };
}

/** 节气临界阈值（分钟），规范固定为 30 */
export const SOLAR_TERM_THRESHOLD_MINUTES = 30;
