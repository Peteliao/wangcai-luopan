import { describe, expect, it } from 'vitest';
import {
  analyzeTransforms,
  buildLuckPillars,
  computeBazi,
  resolveZiHour,
  reverseInferSolarDate,
  type AuxiliarySlots,
  type BaziOptions,
  type LuckPillar,
  type ReverseCandidate,
  type SlotRole,
  type TransformResult,
  type ZiHourResolution,
} from '../src/index';

const civil = (year: number, month: number, day: number, hour: number, minute = 0) => ({
  year,
  month,
  day,
  hour,
  minute,
  second: 0,
});

describe('core-bazi 公开 API 契约', () => {
  it('类型与函数签名符合约定', () => {
    const options: BaziOptions = {
      yearDivide: 'LI_CHUN',
      ziHourRule: 'SPLIT_23_00',
      lateZiStemRule: 'EARLY_STEM',
      luckStartMethod: '3D_1Y',
    };
    const chart = computeBazi(civil(1990, 6, 15, 12, 30), 'MALE', options);

    const transforms: TransformResult[] = chart.transforms;
    const luck: LuckPillar[] = chart.luckPillars;
    const auxiliary: AuxiliarySlots = chart.auxiliary;
    const role: SlotRole = auxiliary.taiyuan.role ?? 'AUX';
    const resolved: ZiHourResolution = resolveZiHour(civil(1990, 6, 15, 23, 30), options);
    const candidates: ReverseCandidate[] = reverseInferSolarDate({
      pillars: ['庚午', '壬午', '辛亥', '甲午'],
      yearFrom: 1990,
      yearTo: 1991,
    });

    expect(transforms.length).toBeGreaterThan(0);
    expect(luck).toHaveLength(8);
    expect(auxiliary.taiyuan.stem).toHaveLength(1);
    expect(role).toBe('AUX');
    expect(resolved.rule).toBe('SPLIT_23_00');
    expect(candidates.length).toBeGreaterThan(0);
    expect(analyzeTransforms(chart)).toEqual(transforms);
    expect(buildLuckPillars(chart)).toEqual(luck);
  });
});
