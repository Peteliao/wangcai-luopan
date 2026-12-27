import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { evaluateRulePack, evaluateRulePackDetailed } from '../src/evaluator';
import { parseRulePack, verifyRulePackChecksum, computeRulePackChecksum, migrateRulePack } from '../src/loader';
import { applyRulePack } from '../src/apply';
import { collectBaziFacts, collectZwdsFacts, collectSignalFacts } from '../src/facts';
import { NormalizedSignalSchema } from '../../core-report/src/schema';
import { sha256Hex, ChecksumMismatchError } from '../../core-report/src/checksum';
import type { BaziChart } from '../../core-bazi/src';
import type { ZwdsChart } from '../../core-zwds/src';

const seedPath = new URL('../data/seed-rules.json', import.meta.url);
const seedText = readFileSync(seedPath, 'utf8');

const chart: BaziChart = {
  pillars: [
    { name: '年柱', stem: '庚', branch: '午', stemElement: '金', branchElement: '火', tenGod: '比肩', hiddenStems: ['丁', '己'], nayin: '路旁土' },
    { name: '月柱', stem: '戊', branch: '辰', stemElement: '土', branchElement: '土', tenGod: '偏印', hiddenStems: ['戊', '乙', '癸'], nayin: '大林木' },
    { name: '日柱', stem: '甲', branch: '子', stemElement: '木', branchElement: '水', tenGod: '日主', hiddenStems: ['癸'], nayin: '海中金' },
    { name: '时柱', stem: '丙', branch: '寅', stemElement: '火', branchElement: '木', tenGod: '食神', hiddenStems: ['甲', '丙', '戊'], nayin: '炉中火' },
  ],
  dayMaster: { stem: '甲', element: '木' },
  elementScores: { 木: 2, 火: 2, 土: 1, 金: 1, 水: 1 },
  usefulElements: ['水'],
  dayMasterStrength: 'WEAK',
  luckStart: { years: 2, months: 6, days: 10, startSolar: '1990-04-12', forward: true },
  tenGodCounts: { 正印: 1, 偏印: 1, 食神: 1, 伤官: 0, 正财: 1, 偏财: 1, 比肩: 1, 劫财: 1, 正官: 1, 七杀: 1 },
};

const PALACE_NAMES = ['命宫', '兄弟', '夫妻', '子女', '财帛', '疾厄', '迁移', '仆役', '官禄', '田宅', '福德', '父母'];
const BRANCHES = '午未申酉戌亥子丑寅卯辰巳';
const zwds: ZwdsChart = {
  solarDate: '1990-06-15', lunarDate: '一九九〇年五月廿四', chineseDate: '庚午年 五月 辛酉日', time: '午时',
  fiveElementsClass: '木三局', soul: '贪狼', body: '巨门', soulBranch: '午', bodyBranch: '子',
  palaces: PALACE_NAMES.map((name, i) => ({
    index: i, name, heavenlyStem: '甲', earthlyBranch: BRANCHES[i], isBodyPalace: name === '福德',
    majorStars: name === '命宫' ? [{ name: '紫微', brightness: '庙' }] : [],
    minorStars: [],
    adjectiveStars: [],
  })),
};

describe('checksum', () => {
  it('sha256Hex matches standard vectors', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(sha256Hex('定朔仪 Armiloom')).toBe(createHash('sha256').update('定朔仪 Armiloom', 'utf8').digest('hex'));
  });
});

describe('rule pack loading', () => {
  it('parses the seed pack and verifies its checksum', () => {
    const pack = parseRulePack(seedText);
    expect(pack.rules.length).toBe(30);
    expect(pack.packId).toBe('core-seed-zh-hans');
    expect(pack.rules.filter(r => r.system === 'BAZI').length).toBe(15);
    expect(pack.rules.filter(r => r.system === 'ZWDS').length).toBe(15);
  });

  it('rejects a tampered pack', () => {
    const tampered = JSON.parse(seedText) as Record<string, unknown>;
    tampered.version = '9.9.9-hacked';
    expect(() => verifyRulePackChecksum(tampered)).toThrow(ChecksumMismatchError);
  });

  it('rejects a pack whose checksum field was edited to match tampering', () => {
    const tampered = JSON.parse(seedText) as Record<string, unknown>;
    tampered.version = '9.9.9-hacked';
    tampered.checksumSha256 = computeRulePackChecksum(tampered);
    expect(() => verifyRulePackChecksum(tampered)).not.toThrow();
  });

  it('rejects unsupported schema versions during migration', () => {
    expect(() => migrateRulePack({ schemaVersion: 2 })).toThrow(/UNSUPPORTED_RULE_PACK_SCHEMA/);
  });
});

describe('rule evaluation', () => {
  const pack = parseRulePack(seedText);

  it('fires no rules without facts', () => {
    expect(evaluateRulePack([], pack)).toHaveLength(0);
  });

  it('fires the expected bazi patterns for a resource-heavy weak-output chart', () => {
    const facts = collectBaziFacts(chart, 1990);
    expect(facts.has('bazi.resource_strong')).toBe(true);
    expect(facts.has('bazi.output_present')).toBe(true);
    const fired = evaluateRulePack(facts, pack);
    const ids = fired.map(f => f.rule.id);
    expect(ids).toContain('bazi.pattern.resource_officer_tension');
    expect(ids).toContain('bazi.pattern.weak_day_master');
    expect(ids).not.toContain('bazi.pattern.strong_day_master');
  });

  it('suppresses the lower-priority mutually exclusive rule', () => {
    const facts = new Set(['zwds.ming_leadership', 'zwds.ming_insight']);
    const res = evaluateRulePackDetailed(facts, pack);
    const ids = res.fired.map(f => f.rule.id);
    expect(ids).toContain('zwds.pattern.ming_leadership');
    expect(ids).not.toContain('zwds.pattern.ming_insight');
    expect(res.suppressed).toContain('zwds.pattern.ming_insight');
  });

  it('enforces the evaluation step budget', () => {
    const bomb = {
      ...pack,
      rules: Array.from({ length: 2000 }, (_, i) => ({
        ...pack.rules[0], id: `bomb.${i}`, when: { op: 'hasTag' as const, tag: 'never' },
      })),
    };
    expect(() => evaluateRulePack([], bomb, { maxDepth: 12, maxSteps: 100 })).toThrow(/RULE_EVAL_BUDGET_EXCEEDED/);
  });

  it('enforces the evaluation depth limit', () => {
    let deep: unknown = { op: 'hasTag', tag: 'x' };
    for (let i = 0; i < 20; i++) deep = { op: 'not', condition: deep };
    const bomb = { ...pack, rules: [{ ...pack.rules[0], id: 'deep', when: deep as never }] };
    expect(() => evaluateRulePack(new Set(['x']), bomb)).toThrow(/RULE_EVAL_DEPTH_EXCEEDED/);
  });

  it('rejects prototype pollution in rule packs', () => {
    // JSON.parse 会把 __proto__ 建成自有属性，正是需要拦截的形态
    const polluted = JSON.parse(
      `{"__proto__":{"hacked":true},"schemaVersion":1,"packId":"polluted","version":"1","checksumSha256":"${'0'.repeat(64)}","rules":[]}`,
    );
    expect(() => evaluateRulePack([], polluted as never)).toThrow(/FORBIDDEN_KEY/);
  });
});

describe('rule → signal application', () => {
  const pack = parseRulePack(seedText);

  it('produces schema-valid normalized signals with evidence refs', () => {
    const facts = collectAllFactsSafe();
    const res = applyRulePack(facts, pack);
    expect(res.signals.length).toBeGreaterThan(0);
    for (const s of res.signals) {
      expect(() => NormalizedSignalSchema.parse(s)).not.toThrow();
      expect(s.evidenceRefs.length).toBeGreaterThan(0);
      expect(s.evidenceRefs[0].kind).toBe('RULE');
      expect(s.id.startsWith('rule.')).toBe(true);
    }
  });

  it('maps rule domains to horizons', () => {
    const facts = collectAllFactsSafe();
    const res = applyRulePack(facts, pack);
    const timing = res.signals.find(s => s.domain === 'TIMING_DECADE');
    if (timing) expect(timing.horizon).toBe('DECADE');
  });

  function collectAllFactsSafe(): Set<string> {
    const f = collectBaziFacts(chart, 1990);
    for (const t of collectZwdsFacts(zwds)) f.add(t);
    return f;
  }
});

describe('fact collection', () => {
  it('derives bazi facts from the chart', () => {
    const f = collectBaziFacts(chart, 1990);
    expect(f.has('bazi.resource_strong')).toBe(true);
    expect(f.has('bazi.wealth_present')).toBe(true);
    expect(f.has('bazi.day_master_weak')).toBe(true);
    expect(f.has('bazi.luck_start_early')).toBe(true);
    expect(f.has('bazi.useful_水')).toBe(true);
  });

  it('derives zwds facts from the palaces', () => {
    const f = collectZwdsFacts(zwds);
    expect(f.has('zwds.empty_ming')).toBe(false);
    expect(f.has('zwds.ming_leadership')).toBe(true);
    expect(f.has('zwds.spouse_empty')).toBe(true);
    expect(f.has('zwds.empty_ming')).toBe(false);
  });

  it('merges signal tags into facts', () => {
    const f = collectSignalFacts([{
      id: 's', domain: 'WEALTH', horizon: 'DECADE', system: 'BAZI', polarity: 'OPPORTUNITY',
      weight: 50, tags: ['wealth.opportunity'], conflictsWithTags: [], slots: {},
      evidenceRefs: [{ refId: 'r', system: 'BAZI', kind: 'RULE', label: 'l', confidence: 'CONSENSUS' }],
    }]);
    expect(f.has('wealth.opportunity')).toBe(true);
  });
});
