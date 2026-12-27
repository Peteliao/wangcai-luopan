import { describe, expect, it } from 'vitest';
import { computeAll, type BirthForm } from '../src/engine';
import { computeLifeTimeline } from '../src/timeline';

const form: BirthForm = {
  calendar: 'GREGORIAN', date: '1990-06-15', time: '08:30', lunarLeap: false, gender: 'FEMALE',
  cityId: 'shanghai', lat: 31.2304, lon: 121.4737, ianaTz: 'Asia/Shanghai', precision: 'CITY',
  useTrueSolar: true, trueSolarAffectsDate: true, dstFold: 0,
  ziHourRule: 'SPLIT_23_00', lateZiStemRule: 'LATE_STEM', luckStartMethod: '3D_1Y', yearDivide: 'LI_CHUN',
  style: 'MODERN_PLAIN', locale: 'zh-Hans', zwdsLunarOrigin: 'BEIJING_UTC8', zwdsZiHourRule: 'SPLIT_23_00',
  surname: '张', givenName: '子涵', generationChar: '', avoidChars: '', namingMode: 'PERSONAL', brandPrefix: '朔',
};

describe('一生运势时间轴', () => {
  it('按大运 × 大限 × 流年生成阶段与逐年曲线，且包含当前年份', () => {
    const result = computeAll(form);
    const tl = computeLifeTimeline(result);
    expect(tl).not.toBeNull();
    expect(tl!.birthYear).toBe(1990);
    expect(tl!.decades.length).toBeGreaterThanOrEqual(8);
    expect(tl!.curve).toHaveLength(90);
    const years = tl!.decades.flatMap(d => d.years);
    expect(years.some(y => y.year === tl!.currentYear && y.tags.includes('当前年份'))).toBe(true);
    // 每个阶段有可执行建议与紫微对照（童限可能无）
    for (const d of tl!.decades) {
      expect(d.opportunities.length + d.cautions.length).toBeGreaterThan(0);
      expect(d.years.length).toBeGreaterThan(0);
    }
    expect(tl!.peakYears).toHaveLength(5);
    expect(tl!.cautionYears).toHaveLength(5);
    // 反宿命论：只描述倾向，不做宿命判断
    expect(tl!.disclaimer).toContain('不是「注定发生的大事」');
    expect(tl!.overallSummary).not.toMatch(/死期|阳寿|能活到/);
  });

  it('不同命盘的阶段节奏与高光年份不同（区分度）', () => {
    const a = computeLifeTimeline(computeAll(form))!;
    const b = computeLifeTimeline(computeAll({ ...form, date: '1972-07-19', time: '05:10', gender: 'MALE', cityId: 'guangzhou', lat: 23.1291, lon: 113.2644 }))!;
    expect(a.decades.map(d => d.pillar).join('|')).not.toBe(b.decades.map(d => d.pillar).join('|'));
    expect(a.curve.map(p => p.score).join(',')).not.toBe(b.curve.map(p => p.score).join(','));
  });
});
