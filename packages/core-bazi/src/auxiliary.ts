/**
 * 胎元 / 命宫 / 身宫（归 AUX 柱位）。
 *
 * - 胎元：月干进一位、月支进三位。
 * - 命宫：寅起正月顺数至生月得生月宫，再由生月宫起子时逆数至生时所在宫。
 * - 身宫：同生月宫，由子时顺数至生时所在宫。
 *   （身宫与命宫在子时、午时出生者同宫，为传统「命身同宫」。）
 * 宫干以五虎遁起寅宫干，随宫支顺推。
 */
import { branchIndexOf, sixtyIndexOf, stemIndexOf, tigerMonthStem } from './ganzhi';
import { BRANCHES, STEMS } from './ganzhi';
import type { AuxiliarySlots, BaziPillar } from './types';

function ganzhiOf(stemIdx: number, branchIdx: number): { stem: string; branch: string } {
  const idx = sixtyIndexOf(stemIdx, branchIdx);
  return { stem: STEMS[idx % 10], branch: BRANCHES[idx % 12] };
}

/** 宫干：寅宫干按五虎遁，支序每进一位干进一位 */
function palaceStem(yearStemIdx: number, branchIdx: number): string {
  const yinStem = tigerMonthStem(yearStemIdx);
  const offset = (branchIdx - 2 + 12) % 12;
  return STEMS[(yinStem + offset) % 10];
}

export function computeAuxiliary(pillars: BaziPillar[]): AuxiliarySlots {
  const yearPillar = pillars[0];
  const monthPillar = pillars[1];
  const hourPillar = pillars[3];

  const yearStemIdx = stemIndexOf(yearPillar.stem);
  const monthStemIdx = stemIndexOf(monthPillar.stem);
  const monthBranchIdx = branchIndexOf(monthPillar.branch);
  const hourBranchIdx = branchIndexOf(hourPillar.branch);

  // 胎元：月干进一位、月支进三位
  const taiyuan = ganzhiOf((monthStemIdx + 1) % 10, (monthBranchIdx + 3) % 12);

  // 生月宫即月支（寅起正月顺数至生月，落宫与月支同）
  const mingBranchIdx = (monthBranchIdx - hourBranchIdx + 12) % 12;
  const shengBranchIdx = (monthBranchIdx + hourBranchIdx) % 12;

  return {
    taiyuan: { ...taiyuan, role: 'AUX' },
    minggong: { stem: palaceStem(yearStemIdx, mingBranchIdx), branch: BRANCHES[mingBranchIdx], role: 'AUX' },
    shengong: { stem: palaceStem(yearStemIdx, shengBranchIdx), branch: BRANCHES[shengBranchIdx], role: 'AUX' },
  };
}
