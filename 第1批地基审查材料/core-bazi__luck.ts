/**
 * 起运双口径与大运序列。
 *
 * - '3D_1Y'：传统折算法（tyme4ts ChildLimit），三天折一年、一日折四月、一时折五日。
 * - '365.2422'：按真实时间流逝折算——取出生到交节（节气边界）的精确天数差，
 *   以 365.2422 天/年 分解为年/月/日，起运日即交节日；与三天一岁折算差异显著，属另一口径的参考值。
 */
import { ChildLimit, Gender, HeavenStem, SixtyCycle, SolarTime } from 'tyme4ts';
import { branchIndexOf, sixtyIndexOf, stemIndexOf } from './ganzhi';
import type { BaziChart, LuckPillar, LuckStartInfo, LuckStartMethod } from './types';

export const DEFAULT_LUCK_START_METHOD: LuckStartMethod = '3D_1Y';
const TROPICAL_YEAR_DAYS = 365.2422;

function fmtSolar(t: SolarTime): string {
  return `${t.getYear()}-${String(t.getMonth()).padStart(2, '0')}-${String(t.getDay()).padStart(2, '0')}`;
}

/** 顺逆：阳年男 / 阴年女顺行，阴年男 / 阳年女逆行 */
export function isForwardLuck(yearStem: string, gender: 'MALE' | 'FEMALE'): boolean {
  const yang = stemIndexOf(yearStem) % 2 === 0;
  return gender === 'MALE' ? yang : !yang;
}

/** 取交节（节）边界：顺行取下一个节，逆行取上一个节 */
function boundaryTerm(solarTime: SolarTime, forward: boolean) {
  let term = solarTime.getTerm();
  if (!term.isJie()) term = term.next(-1);
  if (forward) term = term.next(2);
  return term;
}

export function computeLuckStart(
  solarTime: SolarTime,
  gender: 'MALE' | 'FEMALE',
  method: LuckStartMethod = DEFAULT_LUCK_START_METHOD,
): LuckStartInfo {
  if (method === '3D_1Y') {
    const child = ChildLimit.fromSolarTime(solarTime, gender === 'MALE' ? Gender.MAN : Gender.WOMAN);
    // 注：tyme4ts 1.5.7 的 ChildLimitInfo 构造参数顺序颠倒，getStartTime() 返回出生时刻，
    // 真正的起运时刻在 getEndTime()，此处取后者作为 startSolar。
    const startTime = child.getEndTime();
    return {
      years: child.getYearCount(),
      months: child.getMonthCount(),
      days: child.getDayCount(),
      startSolar: fmtSolar(startTime),
      forward: child.isForward(),
    };
  }

  // 365.2422 口径：真实时间流逝折算
  const forward = isForwardLuck(
    solarTime.getLunarHour().getEightChar().getYear().getHeavenStem().getName(),
    gender,
  );
  const term = boundaryTerm(solarTime, forward);
  const termTime = term.getJulianDay().getSolarTime();
  const seconds = Math.abs(termTime.subtract(solarTime));
  const totalDays = seconds / 86400;
  const years = Math.floor(totalDays / TROPICAL_YEAR_DAYS);
  const rest1 = totalDays - years * TROPICAL_YEAR_DAYS;
  const monthDays = TROPICAL_YEAR_DAYS / 12;
  const months = Math.floor(rest1 / monthDays);
  const rest2 = rest1 - months * monthDays;
  const days = Math.floor(rest2);
  return {
    years,
    months,
    days,
    startSolar: fmtSolar(termTime),
    forward,
  };
}

/** 日期加年（2 月 29 日落到 2 月 28 日） */
export function addYearsToSolarDate(date: string, years: number): string {
  const [y, m, d] = date.split('-').map((v) => Number.parseInt(v, 10));
  const target = new Date(Date.UTC(y + years, m - 1, d));
  if (d === 29 && m === 2 && target.getUTCDate() !== 29) {
    return `${target.getUTCFullYear()}-${String(target.getUTCMonth() + 1).padStart(2, '0')}-28`;
  }
  return `${target.getUTCFullYear()}-${String(target.getUTCMonth() + 1).padStart(2, '0')}-${String(target.getUTCDate()).padStart(2, '0')}`;
}

/**
 * 大运序列：自月柱起，顺逆依 luckStart.forward，每步一位干支，十年一步。
 */
export function buildLuckPillars(chart: BaziChart, count = 8): LuckPillar[] {
  const monthIndex = sixtyIndexOf(
    stemIndexOf(chart.pillars[1].stem),
    branchIndexOf(chart.pillars[1].branch),
  );
  const dir = chart.luckStart.forward ? 1 : -1;
  const dayStem = HeavenStem.fromName(chart.dayMaster.stem);
  const baseAge = chart.luckStart.years;
  const out: LuckPillar[] = [];
  for (let i = 1; i <= count; i++) {
    const idx = (monthIndex + dir * i + 1200) % 60;
    const cycle = SixtyCycle.fromIndex(idx);
    const stem = cycle.getHeavenStem();
    out.push({
      index: i,
      role: 'LUCK_DECADE',
      stem: stem.getName(),
      branch: cycle.getEarthBranch().getName(),
      tenGod: stem.getTenStar(dayStem).getName(),
      startAge: baseAge + 10 * (i - 1),
      endAge: baseAge + 10 * i,
      startSolar: addYearsToSolarDate(chart.luckStart.startSolar, 10 * (i - 1)),
    });
  }
  return out;
}
