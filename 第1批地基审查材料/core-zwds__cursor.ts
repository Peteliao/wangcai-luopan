import type { ZwdsChart } from './chart';

/**
 * 双盘共享时间游标（UTC）。
 * 紫微用虚岁大限轴，八字用周岁起运轴，二者在此并列映射。
 */
export interface ActiveTimeCursor {
  /** UTC epoch 毫秒 */
  utcInstant: number;
  /** 虚岁 */
  suiAge: number;
  /** 八字周岁起运轴参考（起运虚岁） */
  baziStartAge: number;
  /** 紫微大限区间（虚岁） */
  decadalRange: [number, number];
  decadalName: string;
}

/**
 * 依据虚岁在紫微大限轴上定位当前大限，并与八字周岁起运轴并列。
 * 大限数据缺失时退化为 chart.horoscopeDecadal（再退化为 [0,0]），不抛错。
 */
export function buildActiveTimeCursor(
  chart: ZwdsChart,
  opts: { utcInstant: number; suiAge: number; baziStartAge: number },
): ActiveTimeCursor {
  const decadal = (chart.decadalList ?? []).find(d => opts.suiAge >= d.range[0] && opts.suiAge <= d.range[1]);
  const decadalRange: [number, number] = decadal
    ? [decadal.range[0], decadal.range[1]]
    : (chart.horoscopeDecadal?.range ?? [0, 0]);
  const decadalName = decadal
    ? decadal.palaceName
    : (chart.horoscopeDecadal?.name ?? '大限');

  return {
    utcInstant: opts.utcInstant,
    suiAge: opts.suiAge,
    baziStartAge: opts.baziStartAge,
    decadalRange,
    decadalName,
  };
}
