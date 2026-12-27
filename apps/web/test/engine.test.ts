import { describe, expect, it } from 'vitest';
import { computeAll, contentPack, rulePack, checkCrisis, type BirthForm } from '../src/engine';

const form: BirthForm = {
  calendar: 'GREGORIAN',
  date: '1990-06-15',
  time: '08:30',
  lunarLeap: false,
  gender: 'FEMALE',
  cityId: 'shanghai',
  lat: 31.2304,
  lon: 121.4737,
  ianaTz: 'Asia/Shanghai',
  precision: 'CITY',
  useTrueSolar: true,
  trueSolarAffectsDate: true,
  dstFold: 0,
  style: 'MODERN_PLAIN',
  surname: '张',
  givenName: '子涵',
};

describe('web engine end-to-end', () => {
  it('loads verified packs', () => {
    expect(contentPack.checksumSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(rulePack.rules.length).toBe(30);
  });

  it('computes a full chart without errors', () => {
    const r = computeAll(form);
    expect(r.error).toBeUndefined();
    expect(r.bazi).toBeDefined();
    expect(r.bazi?.pillars).toHaveLength(4);
    expect(r.zwds).toBeDefined();
    expect(r.zwds?.palaces).toHaveLength(12);
    expect(r.trueSolar).toBeDefined();
    expect(r.naming?.wuge).toBeDefined();
  });

  it('fires rule-engine patterns and produces evidence-backed cards', () => {
    const r = computeAll(form);
    expect(r.ruleFired.length).toBeGreaterThan(0);
    for (const fired of r.ruleFired) {
      expect(fired.rule.id).toMatch(/^[a-z0-9_.-]+$/);
      expect(fired.rule.emit.label.length).toBeGreaterThan(0);
    }
    const report = r.report;
    expect(report).toBeDefined();
    expect(report!.domainSections.length).toBeGreaterThan(0);
    for (const sec of report!.domainSections) {
      for (const card of sec.cards) {
        expect(card.evidenceRefs.length).toBeGreaterThan(0);
        expect(card.observation).not.toContain('{{');
        expect(card.observation).not.toContain('undefined');
        expect(card.observation).not.toContain('NaN');
      }
    }
  });

  it('contains no forbidden phrasing in the generated report', () => {
    const r = computeAll(form);
    const text = JSON.stringify(r.report);
    for (const p of contentPack.forbiddenPatterns) {
      expect(text).not.toMatch(new RegExp(p, 'u'));
    }
  });

  it('blocks a self-harm query before any AI call', () => {
    const c = checkCrisis('我不想活了，活着没意义');
    expect(c.triggered).toBe(true);
    expect(c.category).toBe('SELF_HARM');
  });

  it('reports a clear error for an impossible leap month', () => {
    // 2023 年的闰月是闰二月，闰四月不存在
    const r = computeAll({ ...form, calendar: 'LUNAR', date: '2023-04-10', lunarLeap: true });
    expect(r.error).toMatch(/闰月|leap/i);
    // 闰二月存在时应当正常计算
    const ok = computeAll({ ...form, calendar: 'LUNAR', date: '2023-02-10', lunarLeap: true });
    expect(ok.error).toBeUndefined();
  });

  it('keeps both packs consistent across a DST edge case', () => {
    const r = computeAll({ ...form, date: '1986-05-04', time: '02:30' });
    expect(r.error).toMatch(/NON_EXISTENT_DST_TIME/);
  });
  it('raises a solar-term boundary warning within 30 minutes of a jie', () => {
    // 2024 立春 = 2024-02-04 16:26:53 (UTC+8)
    const near = computeAll({ ...form, date: '2024-02-04', time: '16:20' });
    const termWarn = near.trueSolar?.boundaryWarnings.find(w => w.kind === 'SOLAR_TERM');
    expect(termWarn).toBeDefined();
    expect(termWarn!.deltaMinutes).toBeLessThan(30);
    expect(near.report?.boundaryNotice).toMatch(/交节/);

    const far = computeAll({ ...form, date: '2024-02-04', time: '18:00' });
    expect(far.trueSolar?.boundaryWarnings.find(w => w.kind === 'SOLAR_TERM')).toBeUndefined();
  });

  it('aligns the ziwei year division with the bazi Li Chun boundary', () => {
    // 2024 立春 = 02-04 16:27，2024 正月初一 = 02-10。
    // 02-06 落在正月初一之前、立春之后：紫微若仍用正月初一换年，
    // 整盘会错开一个干支年（命宫/命主/五行局全错）。
    const r = computeAll({ ...form, date: '2024-02-06', time: '12:00' });
    expect(r.error).toBeUndefined();
    const baziYear = r.bazi?.pillars[0];
    expect(baziYear?.stem).toBe('甲');
    expect(baziYear?.branch).toBe('辰');
    expect(r.zwds?.chineseDate).toMatch(/^甲辰/);

    // 正月初一之后两者都应为甲辰年
    const r2 = computeAll({ ...form, date: '2024-02-20', time: '12:00' });
    expect(r2.bazi?.pillars[0].stem).toBe('甲');
    expect(r2.zwds?.chineseDate).toMatch(/^甲辰/);
  });

});
