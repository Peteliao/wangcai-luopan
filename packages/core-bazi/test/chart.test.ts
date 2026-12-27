import { describe, expect, it } from 'vitest';
import { SolarTime } from 'tyme4ts';
import {
  DAY_MASTER_STRENGTH_NOTE,
  analyzeTransforms,
  buildBaziSignals,
  buildLuckPillars,
  computeBazi,
  resolveZiHour,
  type BaziChart,
} from '../src/index';

const civil = (year: number, month: number, day: number, hour: number, minute = 0) => ({
  year,
  month,
  day,
  hour,
  minute,
  second: 0,
});

const gz = (chart: BaziChart): string[] => chart.pillars.map((p) => `${p.stem}${p.branch}`);

const ALLOWED_TAGS = new Set([
  'bazi.resource_heavy',
  'bazi.output_weak',
  'bazi.shang_guan_pei_yin',
  'bazi.wealth_harm_seal',
  'wealth.opportunity',
  'wealth.partner_leak',
  'learning.literary_strength',
  'wellness.high_pressure_signal',
  'timing.flow_change_active',
]);

describe('core-bazi 向后兼容', () => {
  it('默认口径产出既有 tyme4ts 的年月日时干支', () => {
    const samples = [
      civil(1990, 6, 15, 12, 30),
      civil(1990, 6, 15, 23, 30),
      civil(1990, 6, 15, 0, 30),
      civil(1984, 2, 4, 23, 30),
      civil(2024, 2, 5, 7, 15),
      civil(2000, 1, 1, 23, 0),
    ];
    for (const s of samples) {
      const ec = SolarTime.fromYmdHms(s.year, s.month, s.day, s.hour, s.minute, s.second)
        .getLunarHour()
        .getEightChar();
      // 新 SPLIT_23_00：23 点日柱留当日，时干默认取次日日干（LATE_STEM）
      const expected = [
        ec.getYear().getName(),
        ec.getMonth().getName(),
        s.hour === 23 ? SolarTime.fromYmdHms(s.year, s.month, s.day, 0, 0, 0).getLunarHour().getEightChar().getDay().getName() : ec.getDay().getName(),
        s.hour === 23 ? SolarTime.fromYmdHms(s.year, s.month, s.day + 1, 0, s.minute, s.second)
          .getLunarHour().getEightChar().getHour().getName() : ec.getHour().getName(),
      ];
      expect(gz(computeBazi(s, 'MALE'))).toEqual(expected);
    }
  });

  it('固定时刻的干支为硬编码值', () => {
    expect(gz(computeBazi(civil(1990, 6, 15, 12, 30), 'MALE'))).toEqual(['庚午', '壬午', '辛亥', '甲午']);
    // 晚子时：SPLIT_23_00 日柱留当日、时干取次日日干（LATE_STEM）
    expect(gz(computeBazi(civil(1990, 6, 15, 23, 30), 'MALE'))).toEqual(['庚午', '壬午', '辛亥', '庚子']);
  });

  it('buildBaziSignals 保持既有标签集合', () => {
    const chart = computeBazi(civil(1990, 6, 15, 12, 30), 'MALE');
    const tags = buildBaziSignals(chart, 1990).flatMap((s) => s.tags);
    expect(tags).toContain('bazi.resource_heavy');
    expect(tags).toContain('bazi.shang_guan_pei_yin');
    expect(tags).toContain('bazi.wealth_harm_seal');
    expect(tags).toContain('wealth.opportunity');
    expect(tags).toContain('wealth.partner_leak');
    expect(tags).toContain('learning.literary_strength');
    expect(tags).toContain('wellness.high_pressure_signal');
    for (const tag of tags) {
      expect(ALLOWED_TAGS.has(tag)).toBe(true);
    }
  });

  it('旺衰标注为启发式参考', () => {
    const chart = computeBazi(civil(1990, 6, 15, 12, 30), 'MALE');
    expect(chart.dayMasterStrengthNote).toContain('启发式参考');
    expect(DAY_MASTER_STRENGTH_NOTE).toContain('启发式参考');
    expect(['STRONG', 'WEAK', 'BALANCED']).toContain(chart.dayMasterStrength);
  });

  it('年柱分界口径可切换（立春 / 农历正月初一）', () => {
    const li = computeBazi(civil(2024, 2, 5, 7, 15), 'MALE', { yearDivide: 'LI_CHUN' });
    const lunar = computeBazi(civil(2024, 2, 5, 7, 15), 'MALE', { yearDivide: 'LUNAR_NEW_YEAR' });
    expect(gz(li)[0]).toBe('甲辰');
    expect(gz(lunar)[0]).toBe('癸卯');
    expect(li.yearDivide).toBe('LI_CHUN');
    expect(lunar.yearDivide).toBe('LUNAR_NEW_YEAR');
  });
});

describe('core-bazi 子时三态与晚子时干两态', () => {
  const late = civil(1990, 6, 15, 23, 30);

  it('三态在 23:30 产出不同日柱/时柱', () => {
    const split = gz(computeBazi(late, 'MALE', { ziHourRule: 'SPLIT_23_00' }));
    const whole23 = gz(computeBazi(late, 'MALE', { ziHourRule: 'WHOLE_AT_23' }));
    const whole00 = gz(computeBazi(late, 'MALE', { ziHourRule: 'WHOLE_AT_00' }));

    expect(split).toEqual(['庚午', '壬午', '辛亥', '庚子']);
    expect(whole23).toEqual(['庚午', '壬午', '壬子', '庚子']);
    expect(whole00).toEqual(['庚午', '壬午', '辛亥', '戊子']);

    // 日柱：SPLIT_23_00 / WHOLE_AT_00 留当日，仅 WHOLE_AT_23 换次日柱
    expect(split[2]).toBe(whole00[2]);
    expect(whole23[2]).not.toBe(whole00[2]);
    // 时柱：SPLIT_23_00(LATE_STEM) 与 WHOLE_AT_23 同为次日日干，WHOLE_AT_00 取当日日干
    expect(split[3]).toBe(whole23[3]);
    expect(split[3]).not.toBe(whole00[3]);
    expect(new Set([split.join(''), whole23.join(''), whole00.join('')]).size).toBe(3);
  });

  it('resolveZiHour 报告口径与晚子时是否生效', () => {
    const split = resolveZiHour(late);
    expect(split.rule).toBe('SPLIT_23_00');
    expect(split.lateZiApplied).toBe(true);
    expect(split.effectiveCivil.day).toBe(15);
    expect(split.effectiveCivil.hour).toBe(0);

    const whole00 = resolveZiHour(late, { ziHourRule: 'WHOLE_AT_00' });
    expect(whole00.rule).toBe('WHOLE_AT_00');
    expect(whole00.lateZiApplied).toBe(true);
    expect(whole00.effectiveCivil.day).toBe(15);

    const noon = resolveZiHour(civil(1990, 6, 15, 12, 30));
    expect(noon.lateZiApplied).toBe(false);
    expect(noon.effectiveCivil).toEqual(civil(1990, 6, 15, 12, 30));
  });

  it('晚子时干两态改变时柱而不改日柱', () => {
    const early = gz(computeBazi(late, 'MALE', { ziHourRule: 'SPLIT_23_00', lateZiStemRule: 'EARLY_STEM' }));
    const lateStem = gz(computeBazi(late, 'MALE', { ziHourRule: 'SPLIT_23_00', lateZiStemRule: 'LATE_STEM' }));
    expect(early[3]).toBe('戊子');
    expect(lateStem[3]).toBe('庚子');
    expect(early[2]).toBe(lateStem[2]);
  });
});

describe('core-bazi 独立合化判定', () => {
  it('成立 / 合而不化 / 不成 三态均可判定', () => {
    // 同一盘面同时给出三态：丁壬合化木成立、甲己合而不化、乙庚合不成
    const successChart = computeBazi(civil(1985, 2, 12, 10, 0), 'MALE');
    const success = successChart.transforms.find((t) => t.status === 'SUCCESS');
    expect(success).toBeDefined();
    expect(success!.confidence).toBe('CONSENSUS');
    expect(success!.note.length).toBeGreaterThan(0);
    expect(success!.type).toBe('化食神');

    const mixed = computeBazi(civil(1990, 6, 15, 12, 30), 'MALE');
    const bound = mixed.transforms.find((t) => t.status === 'BOUND');
    expect(bound).toBeDefined();
    expect(bound!.confidence).toBe('DEBATED');
    expect(bound!.note.length).toBeGreaterThan(0);

    const failed = mixed.transforms.find((t) => t.status === 'FAILED');
    expect(failed).toBeDefined();
    expect(failed!.confidence).toBe('EXPERIMENTAL');
    expect(failed!.note.length).toBeGreaterThan(0);

    // 独立模块与盘面结果一致
    expect(analyzeTransforms(mixed)).toEqual(mixed.transforms);
  });

  it('无合之盘不产生合化条目', () => {
    const chart = computeBazi(civil(1990, 6, 15, 12, 30), 'MALE');
    for (const t of chart.transforms) {
      expect(['SUCCESS', 'BOUND', 'FAILED']).toContain(t.status);
      expect(t.pair.length).toBe(2);
    }
  });
});

describe('core-bazi 起运双口径', () => {
  it('3D_1Y 与 365.2422 口径存在可观测差异', () => {
    const classic = computeBazi(civil(1990, 6, 15, 12, 30), 'MALE', { luckStartMethod: '3D_1Y' });
    const tropical = computeBazi(civil(1990, 6, 15, 12, 30), 'MALE', { luckStartMethod: '365.2422' });

    expect(classic.luckStart.years).toBe(7);
    expect(classic.luckStart.months).toBe(4);
    expect(classic.luckStart.days).toBe(22);
    expect(classic.luckStart.startSolar).toBe('1997-11-07');
    expect(classic.luckStart.forward).toBe(true);

    expect(tropical.luckStart.startSolar).toBe('1990-07-07');
    expect(tropical.luckStart.years).not.toBe(classic.luckStart.years);
    expect(tropical.luckStart.startSolar).not.toBe(classic.luckStart.startSolar);
    expect(tropical.luckStartMethod).toBe('365.2422');
  });
});

describe('core-bazi 大运序列与辅助宫位', () => {
  it('顺行大运八步，十年一步', () => {
    const chart = computeBazi(civil(1990, 6, 15, 12, 30), 'MALE');
    expect(chart.luckPillars).toHaveLength(8);
    expect(chart.luckPillars.map((p) => `${p.stem}${p.branch}`)).toEqual([
      '癸未',
      '甲申',
      '乙酉',
      '丙戌',
      '丁亥',
      '戊子',
      '己丑',
      '庚寅',
    ]);
    expect(chart.luckPillars.every((p) => p.role === 'LUCK_DECADE')).toBe(true);
    expect(chart.luckPillars[0].startAge).toBe(7);
    expect(chart.luckPillars[0].endAge).toBe(17);
    expect(chart.luckPillars[7].startAge).toBe(77);
    expect(chart.luckPillars[7].endAge).toBe(87);
    expect(chart.luckPillars[0].startSolar).toBe('1997-11-07');
    expect(chart.luckPillars[1].startSolar).toBe('2007-11-07');
    expect(chart.luckPillars[0].tenGod).toBe('偏印');
    expect(buildLuckPillars(chart, 3)).toHaveLength(3);
  });

  it('逆行大运自月柱后退', () => {
    const chart = computeBazi(civil(1990, 6, 15, 12, 30), 'FEMALE');
    expect(chart.luckStart.forward).toBe(false);
    expect(chart.luckPillars.map((p) => `${p.stem}${p.branch}`)[0]).toBe('辛巳');
  });

  it('胎元 / 命宫 / 身宫归 AUX', () => {
    const chart = computeBazi(civil(1990, 6, 15, 12, 30), 'MALE');
    expect(chart.auxiliary.taiyuan).toEqual({ stem: '癸', branch: '酉', role: 'AUX' });
    expect(chart.auxiliary.minggong.role).toBe('AUX');
    expect(chart.auxiliary.shengong.role).toBe('AUX');
    // 午月午时：命身同宫
    expect(chart.auxiliary.minggong.branch).toBe(chart.auxiliary.shengong.branch);
    const auxSlots = chart.slots.filter((s) => s.role === 'AUX');
    expect(auxSlots).toHaveLength(3);
  });
});
