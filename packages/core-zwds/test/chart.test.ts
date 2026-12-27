import { describe, it, expect } from 'vitest';
import { computeZwds, buildZwdsSignals, timeIndexFromHour } from '../src/index';

const BIRTH = { year: 1990, month: 7, day: 15, hour: 8, minute: 0, second: 0 };

/** 既有标签：内容包与规则包依赖，禁止改名或删除 */
const LEGACY_TAGS = [
  'zwds.spouse_clash_or_ji',
  'zwds.home_or_parent_self_hua',
  'zwds.ming_stars',
  'zwds.leadership',
  'zwds.insight',
  'wealth.opportunity',
  'wealth.partner_leak',
  'bazi.shang_guan_pei_yin',
  'social.helper_present',
  'social.drain_risk',
  'wellness.high_pressure_signal',
];

describe('computeZwds', () => {
  const chart = computeZwds(BIRTH, 'MALE', 2026);

  it('排出十二宫且地支不重复', () => {
    expect(chart.palaces).toHaveLength(12);
    expect(new Set(chart.palaces.map(p => p.earthlyBranch)).size).toBe(12);
  });

  it('恰有一个命宫与一个身宫', () => {
    expect(chart.palaces.filter(p => p.name === '命宫')).toHaveLength(1);
    expect(chart.palaces.filter(p => p.isBodyPalace)).toHaveLength(1);
    expect(chart.palaces.find(p => p.isBodyPalace)?.earthlyBranch).toBe(chart.bodyBranch);
  });

  it('命主/身主稳定可复现', () => {
    const again = computeZwds(BIRTH, 'MALE', 2026);
    expect(again.soul).toBe(chart.soul);
    expect(again.body).toBe(chart.body);
    expect(chart.soul).not.toBe('');
    expect(chart.body).not.toBe('');
    // iztro 2.7.1 的黄金值
    expect(chart.soul).toBe('文曲');
    expect(chart.body).toBe('火星');
  });

  it('时辰索引换算', () => {
    expect(timeIndexFromHour(23)).toBe(12);
    expect(timeIndexFromHour(0)).toBe(0);
    expect(timeIndexFromHour(8)).toBe(4);
  });

  it('buildZwdsSignals 只产出既有标签且集合稳定', () => {
    const signals = buildZwdsSignals(chart);
    expect(signals.length).toBeGreaterThan(0);
    const tags = new Set(signals.flatMap(s => s.tags));
    for (const t of tags) expect(LEGACY_TAGS).toContain(t);
    expect([...tags].sort()).toEqual([
      'bazi.shang_guan_pei_yin',
      'social.drain_risk',
      'social.helper_present',
      'wellness.high_pressure_signal',
      'zwds.home_or_parent_self_hua',
      'zwds.insight',
    ]);
  });

  it('buildZwdsSignals 不改变既有信号结构', () => {
    for (const s of buildZwdsSignals(chart)) {
      expect(s.system).toBe('ZWDS');
      expect(s.evidenceRefs.length).toBeGreaterThan(0);
      expect(s.weight).toBeGreaterThanOrEqual(0);
      expect(s.weight).toBeLessThanOrEqual(100);
    }
  });
});
