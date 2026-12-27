import { describe, expect, it } from 'vitest';
import { computeZwds, resolveZwdsInput } from '../src/index';

const birth = (hour: number, minute = 0, day = 15) => ({ year: 1990, month: 6, day, hour, minute, second: 0 });

describe('紫微 lunarOrigin / ziHourRule 三态（架构方案 §三）', () => {
  it('SPLIT_23_00 与 WHOLE_AT_00：23:00 归晚子时（timeIndex=12），日期不变', () => {
    for (const rule of ['SPLIT_23_00', 'WHOLE_AT_00'] as const) {
      const r = resolveZwdsInput(birth(23, 30), { ziHourRule: rule });
      expect(r.timeIndex).toBe(12);
      expect(r.dateShifted).toBe(false);
      expect(r.effective.day).toBe(15);
    }
  });

  it('WHOLE_AT_23：23:00 换日，顺延次日并取早子时（timeIndex=0）', () => {
    const r = resolveZwdsInput(birth(23, 30), { ziHourRule: 'WHOLE_AT_23' });
    expect(r.timeIndex).toBe(0);
    expect(r.dateShifted).toBe(true);
    expect(r.effective.day).toBe(16);
    const chart = computeZwds(birth(23, 30), 'FEMALE', 2026, { ziHourRule: 'WHOLE_AT_23' });
    expect(chart.effectiveSolarDate).toBe('1990-06-16');
    expect(chart.dateShiftedByZiHour).toBe(true);
    expect(chart.ziHourRule).toBe('WHOLE_AT_23');
  });

  it('lunarOrigin：LOCAL_CIVIL 取当地墙上钟，TST_DATE 取真太阳时日期，BEIJING_UTC8 取有效日期', () => {
    const effective = birth(0, 30, 16); // 真太阳时已跨日到 6-16
    const civilWallClock = birth(23, 50, 15); // 当地民用 6-15 23:50
    const trueSolarCivil = birth(0, 20, 16);
    const local = resolveZwdsInput(effective, { lunarOrigin: 'LOCAL_CIVIL', civilWallClock, trueSolarCivil });
    expect(local.effective.day).toBe(15);
    const tst = resolveZwdsInput(effective, { lunarOrigin: 'TST_DATE', civilWallClock, trueSolarCivil });
    expect(tst.effective.day).toBe(16);
    const bj = resolveZwdsInput(effective, { lunarOrigin: 'BEIJING_UTC8', civilWallClock, trueSolarCivil });
    expect(bj.effective.day).toBe(16);
    const chart = computeZwds(effective, 'MALE', 2026, { lunarOrigin: 'LOCAL_CIVIL', civilWallClock, trueSolarCivil });
    expect(chart.effectiveSolarDate).toBe('1990-06-15');
    expect(chart.lunarOrigin).toBe('LOCAL_CIVIL');
  });

  it('默认参数保持旧行为（BEIJING_UTC8 + SPLIT_23_00）', () => {
    const chart = computeZwds(birth(8, 30), 'FEMALE', 2026);
    expect(chart.lunarOrigin).toBe('BEIJING_UTC8');
    expect(chart.ziHourRule).toBe('SPLIT_23_00');
    expect(chart.effectiveSolarDate).toBe('1990-06-15');
  });
});
