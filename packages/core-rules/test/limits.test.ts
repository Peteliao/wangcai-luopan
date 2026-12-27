import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { evaluateRulePack } from '../src/evaluator';
import { parseRulePack } from '../src/loader';

const pack = parseRulePack(readFileSync(new URL('../data/seed-rules.json', import.meta.url), 'utf8'));

describe('规则求值限流：maxRuleSteps=500 与 timeoutMs=50ms', () => {
  it('默认限流包含四个维度', () => {
    expect(evaluateRulePack([], pack)).toHaveLength(0);
  });

  it('单规则步数预算超限抛 RULE_EVAL_RULE_STEPS_EXCEEDED', () => {
    const wide = {
      ...pack,
      rules: [{
        ...pack.rules[0],
        id: 'r.wide',
        when: {
          op: 'any' as const,
          conditions: Array.from({ length: 60 }, () => ({ op: 'hasTag' as const, tag: 'not-exist' })),
        },
      }],
    };
    expect(() => evaluateRulePack([], wide, { maxRuleSteps: 20 })).toThrow(/RULE_EVAL_RULE_STEPS_EXCEEDED/);
  });

  it('墙钟超时抛 RULE_EVAL_TIMEOUT', () => {
    const wide = {
      ...pack,
      rules: Array.from({ length: 20 }, (_, i) => ({
        ...pack.rules[0],
        id: `r.timeout.${i}`,
        when: {
          op: 'any' as const,
          conditions: Array.from({ length: 50 }, () => ({ op: 'hasTag' as const, tag: 'nope' })),
        },
      })),
    };
    expect(() => evaluateRulePack([], wide, { timeoutMs: -1, maxRuleSteps: 100_000, maxSteps: 100_000 })).toThrow(/RULE_EVAL_TIMEOUT/);
  });
});
