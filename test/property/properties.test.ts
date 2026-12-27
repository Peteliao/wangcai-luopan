import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { computeBazi, sixtyIndexOf, stemIndexOf, branchIndexOf } from '../../packages/core-bazi/src/index';
import {
  computeZwds, buildOverlayLayer, buildFlyState, HUA_TYPES, mutagenTargets, EARTHLY_BRANCHES,
} from '../../packages/core-zwds/src/index';
import { evaluateRulePack, evaluateRulePackDetailed } from '../../packages/core-rules/src/evaluator';
import type { RulePack } from '../../packages/core-rules/src/schema';
import { generateReport } from '../../packages/core-report/src/synthesizer';
import { ContentPackSchema } from '../../packages/core-report/src/schema';
import { readFileSync } from 'node:fs';

const pack = ContentPackSchema.parse(
  JSON.parse(readFileSync(new URL('../../packages/core-report/data/sample-content-pack.json', import.meta.url), 'utf8')),
);

const civilArb = fc.record({
  year: fc.integer({ min: 1901, max: 2099 }),
  month: fc.integer({ min: 1, max: 12 }),
  day: fc.integer({ min: 1, max: 28 }),
  hour: fc.integer({ min: 0, max: 23 }),
  minute: fc.integer({ min: 0, max: 59 }),
  second: fc.integer({ min: 0, max: 59 }),
});

describe('fast-check 属性测试（架构方案 §八.2）', () => {
  it('任意合法时间排盘不崩，且四柱干支均可编码回六十甲子', () => {
    fc.assert(
      fc.property(civilArb, fc.constantFrom<'MALE' | 'FEMALE'>('MALE', 'FEMALE'), (civil, gender) => {
        const chart = computeBazi(civil, gender);
        expect(chart.pillars).toHaveLength(4);
        for (const p of chart.pillars) {
          const idx = sixtyIndexOf(stemIndexOf(p.stem), branchIndexOf(p.branch));
          expect(idx).toBeGreaterThanOrEqual(0);
          expect(idx).toBeLessThan(60);
        }
      }),
      { numRuns: 60 },
    );
  });

  it('连续日期日柱按六十甲子模 60 递进', () => {
    const start = Date.UTC(2024, 0, 1, 12, 0, 0);
    let prev: number | null = null;
    for (let i = 0; i < 70; i++) {
      const d = new Date(start + i * 86400_000);
      const chart = computeBazi(
        { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), hour: 12, minute: 0, second: 0 },
        'MALE',
        { ziHourRule: 'WHOLE_AT_00' },
      );
      const day = chart.pillars[2];
      const idx = sixtyIndexOf(stemIndexOf(day.stem), branchIndexOf(day.branch));
      if (prev !== null) expect(idx).toBe((prev + 1) % 60);
      prev = idx;
    }
  });

  it('任意合法时间紫微排盘主星守恒（14 主星）且每宫宫干必出 4 化', () => {
    fc.assert(
      fc.property(civilArb, fc.constantFrom<'MALE' | 'FEMALE'>('MALE', 'FEMALE'), (civil, gender) => {
        const chart = computeZwds(civil, gender, 2026);
        const majorTotal = chart.palaces.reduce((n, p) => n + p.majorStars.length, 0);
        expect(majorTotal).toBe(14);
        for (const p of chart.palaces) {
          const targets = mutagenTargets(p.heavenlyStem);
          expect(targets).toHaveLength(4);
          expect(new Set(targets).size).toBe(4);
        }
      }),
      { numRuns: 24 },
    );
  });

  it('飞化状态机边守恒：所有边起止均为合法地支、四化类型合法、链条引用真实边 id', () => {
    fc.assert(
      fc.property(civilArb, (civil) => {
        const chart = computeZwds(civil, 'FEMALE', 2026);
        const natal = buildOverlayLayer(chart, 'NATAL', { currentYear: 2026, gender: 'FEMALE' });
        const decadal = buildOverlayLayer(chart, 'DECADAL', { currentYear: 2026, gender: 'FEMALE' });
        const fly = buildFlyState([natal, decadal]);
        const edgeIds = new Set(fly.edges.map(e => e.id));
        for (const e of fly.edges) {
          expect(EARTHLY_BRANCHES).toContain(e.from as (typeof EARTHLY_BRANCHES)[number]);
          expect(EARTHLY_BRANCHES).toContain(e.to as (typeof EARTHLY_BRANCHES)[number]);
          expect(HUA_TYPES).toContain(e.huaType);
        }
        for (const chain of fly.jiToJiChains) {
          for (const id of chain) expect(edgeIds.has(id)).toBe(true);
        }
      }),
      { numRuns: 20 },
    );
  });

  it('畸形规则包（深层嵌套 / 原型污染键）不会死循环或污染原型', () => {
    const deepBomb: RulePack = {
      schemaVersion: 1,
      packId: 'bomb',
      version: '0.0.1',
      checksumSha256: '0'.repeat(64),
      rules: [{
        id: 'r.bomb',
        schemaVersion: 1,
        system: 'BAZI',
        schools: ['test'],
        priority: 1,
        conflictsWith: [],
        confidence: 'EXPERIMENTAL',
        source: 'test',
        when: { op: 'not', condition: { op: 'not', condition: { op: 'not', condition: { op: 'hasTag', tag: 'x' } } } },
        emit: { domain: 'CORE_SELF', polarity: 'NEUTRAL', weight: 10, tags: ['x'], label: 'bomb' },
      }],
    };
    expect(() => evaluateRulePack([], deepBomb)).not.toThrow();
    // maxRuleSteps 单规则预算触发
    const wide: RulePack = {
      ...deepBomb,
      rules: Array.from({ length: 30 }, (_, i) => ({
        ...deepBomb.rules[0],
        id: `r.wide.${i}`,
        when: { op: 'any' as const, conditions: Array.from({ length: 40 }, () => ({ op: 'hasTag' as const, tag: 'x' })) },
      })),
    };
    expect(() => evaluateRulePack([], wide, { maxRuleSteps: 20 })).toThrow(/RULE_EVAL_RULE_STEPS_EXCEEDED/);
    // 原型污染键被拦截
    const polluted = JSON.parse('{"__proto__":{"polluted":true}}') as RulePack;
    expect(() => evaluateRulePackDetailed([], polluted)).toThrow(/FORBIDDEN_KEY/);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('任意合法信号组合生成的报告无空槽位、无禁词、每卡至少 1 条证据', () => {
    const tagDomain: Array<[string, Parameters<typeof generateReport>[0][number]['domain']]> = [
      ['bazi.shang_guan_pei_yin', 'CAREER'],
      ['wealth.opportunity', 'WEALTH'],
      ['wealth.partner_leak', 'WEALTH'],
      ['wellness.high_pressure_signal', 'WELLNESS_HABIT'],
      ['naming.element_aligned', 'NAMING'],
      ['zwds.spouse_clash_or_ji', 'RELATIONSHIP'],
    ];
    const sigArb = fc.array(
      fc.constantFrom(...tagDomain).chain(([tag, domain]) =>
        fc.record({
          id: fc.uuid(),
          tag: fc.constant(tag),
          domain: fc.constant(domain),
          weight: fc.integer({ min: 10, max: 90 }),
          polarity: fc.constantFrom<'OPPORTUNITY' | 'RISK' | 'NEUTRAL'>('OPPORTUNITY', 'RISK', 'NEUTRAL'),
          slots: fc.constant((tag === 'naming.element_aligned' ? { targetElements: '木、火' } : {}) as Record<string, string | number>),
        }),
      ),
      { minLength: 1, maxLength: 8 },
    );
    fc.assert(
      fc.property(sigArb, (rows) => {
        const ir = generateReport(
          rows.map(r => ({
            id: r.id,
            domain: r.domain,
            horizon: 'DECADE' as const,
            system: 'BAZI' as const,
            polarity: r.polarity,
            weight: r.weight,
            tags: [r.tag],
            conflictsWithTags: [],
            slots: r.slots,
            evidenceRefs: [{ refId: `ref.${r.tag}`, system: 'BAZI' as const, kind: 'RULE' as const, label: `依据 ${r.tag}`, confidence: 'CONSENSUS' as const }],
          })),
          pack,
        );
        const text = JSON.stringify(ir);
        expect(/\{\{|\bundefined\b|\bNaN\b/.test(text)).toBe(false);
        for (const sec of ir.domainSections) {
          for (const card of sec.cards) expect(card.evidenceRefs.length).toBeGreaterThan(0);
        }
      }),
      { numRuns: 60 },
    );
  });
});
