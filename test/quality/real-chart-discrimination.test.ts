import { describe, expect, it } from 'vitest';
import { computeAll, type BirthForm } from '../../apps/web/src/engine';

/** 20 份典型真实命盘（不同年代/地域/时辰/性别），用于盲测区分度门禁 */
const CASES: Array<Pick<BirthForm, 'date' | 'time' | 'gender' | 'cityId' | 'lat' | 'lon' | 'ianaTz'>> = [
  { date: '1955-03-12', time: '07:20', gender: 'MALE', cityId: 'beijing', lat: 39.9042, lon: 116.4074, ianaTz: 'Asia/Shanghai' },
  { date: '1968-11-03', time: '23:40', gender: 'FEMALE', cityId: 'shanghai', lat: 31.2304, lon: 121.4737, ianaTz: 'Asia/Shanghai' },
  { date: '1972-07-19', time: '05:10', gender: 'MALE', cityId: 'guangzhou', lat: 23.1291, lon: 113.2644, ianaTz: 'Asia/Shanghai' },
  { date: '1976-02-04', time: '13:45', gender: 'FEMALE', cityId: 'beijing', lat: 39.9042, lon: 116.4074, ianaTz: 'Asia/Shanghai' },
  { date: '1980-09-28', time: '18:05', gender: 'MALE', cityId: 'hongkong', lat: 22.3193, lon: 114.1694, ianaTz: 'Asia/Hong_Kong' },
  { date: '1984-12-01', time: '00:30', gender: 'FEMALE', cityId: 'shanghai', lat: 31.2304, lon: 121.4737, ianaTz: 'Asia/Shanghai' },
  { date: '1986-05-04', time: '03:30', gender: 'MALE', cityId: 'shanghai', lat: 31.2304, lon: 121.4737, ianaTz: 'Asia/Shanghai' },
  { date: '1988-08-08', time: '08:08', gender: 'FEMALE', cityId: 'taipei', lat: 25.033, lon: 121.5654, ianaTz: 'Asia/Taipei' },
  { date: '1990-06-15', time: '08:30', gender: 'FEMALE', cityId: 'shanghai', lat: 31.2304, lon: 121.4737, ianaTz: 'Asia/Shanghai' },
  { date: '1992-01-25', time: '16:20', gender: 'MALE', cityId: 'kashgar', lat: 39.4704, lon: 75.9898, ianaTz: 'Asia/Shanghai' },
  { date: '1995-05-20', time: '22:10', gender: 'FEMALE', cityId: 'newyork', lat: 40.7128, lon: -74.006, ianaTz: 'America/New_York' },
  { date: '1998-10-01', time: '11:00', gender: 'MALE', cityId: 'tokyo', lat: 35.6762, lon: 139.6503, ianaTz: 'Asia/Tokyo' },
  { date: '2000-01-01', time: '00:05', gender: 'FEMALE', cityId: 'london', lat: 51.5074, lon: -0.1278, ianaTz: 'Europe/London' },
  { date: '2003-04-16', time: '14:50', gender: 'MALE', cityId: 'beijing', lat: 39.9042, lon: 116.4074, ianaTz: 'Asia/Shanghai' },
  { date: '2006-06-06', time: '06:06', gender: 'FEMALE', cityId: 'guangzhou', lat: 23.1291, lon: 113.2644, ianaTz: 'Asia/Shanghai' },
  { date: '2010-09-10', time: '09:30', gender: 'MALE', cityId: 'sydney', lat: -33.8688, lon: 151.2093, ianaTz: 'Australia/Sydney' },
  { date: '2013-02-10', time: '20:00', gender: 'FEMALE', cityId: 'beijing', lat: 39.9042, lon: 116.4074, ianaTz: 'Asia/Shanghai' },
  { date: '2016-07-07', time: '23:59', gender: 'MALE', cityId: 'shanghai', lat: 31.2304, lon: 121.4737, ianaTz: 'Asia/Shanghai' },
  { date: '2019-11-11', time: '10:10', gender: 'FEMALE', cityId: 'taipei', lat: 25.033, lon: 121.5654, ianaTz: 'Asia/Taipei' },
  { date: '2024-03-20', time: '15:30', gender: 'MALE', cityId: 'hongkong', lat: 22.3193, lon: 114.1694, ianaTz: 'Asia/Hong_Kong' },
];

const BASE: BirthForm = {
  calendar: 'GREGORIAN', date: '1990-06-15', time: '08:30', lunarLeap: false, gender: 'FEMALE',
  cityId: 'shanghai', lat: 31.2304, lon: 121.4737, ianaTz: 'Asia/Shanghai', precision: 'CITY',
  useTrueSolar: true, trueSolarAffectsDate: true, dstFold: 0,
  ziHourRule: 'SPLIT_23_00', lateZiStemRule: 'LATE_STEM', luckStartMethod: '3D_1Y', yearDivide: 'LI_CHUN',
  style: 'MODERN_PLAIN', locale: 'zh-Hans', zwdsLunarOrigin: 'BEIJING_UTC8', zwdsZiHourRule: 'SPLIT_23_00',
  surname: '张', givenName: '子涵', generationChar: '', avoidChars: '', namingMode: 'PERSONAL', brandPrefix: '朔',
};

describe('盲测 20 份真实命盘 · 报告区分度（防巴纳姆空话）', () => {
  it('Top 5 行动清单不得大面积雷同，且每份报告均有可追溯证据', () => {
    const checklistHeads: string[][] = [];
    const signatures = new Set<string>();
    for (const c of CASES) {
      const res = computeAll({ ...BASE, ...c });
      expect(res.error).toBeUndefined();
      const report = res.report!;
      expect(report).toBeTruthy();
      const heads = report.actionChecklist.map(card => card.headline);
      checklistHeads.push(heads);
      for (const card of report.actionChecklist) {
        expect(card.evidenceRefs.length).toBeGreaterThan(0);
      }
      signatures.add(heads.join('|'));
    }
    const flat = checklistHeads.flat();
    expect(flat.length).toBeGreaterThan(20);
    const counts = new Map<string, number>();
    for (const h of flat) counts.set(h, (counts.get(h) ?? 0) + 1);
    const worstShare = Math.max(...counts.values()) / flat.length;
    // 单一标题在全部 Top5 中占比不得超过 35%
    expect(worstShare).toBeLessThan(0.35);
    // 20 份命盘的清单签名至少 12 种不同
    expect(signatures.size).toBeGreaterThanOrEqual(12);
  }, 120_000);
});
