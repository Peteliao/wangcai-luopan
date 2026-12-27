import type { NormalizedSignal } from '../../core-report/src/schema';
import type { FiredRule, RulePack } from './schema';
import { evaluateRulePackDetailed } from './evaluator';

export interface RuleApplication {
  signals: NormalizedSignal[];
  fired: FiredRule[];
  suppressed: string[];
}

const HORIZON_BY_DOMAIN: Record<string, NormalizedSignal['horizon']> = {
  TIMING_DECADE: 'DECADE',
  TIMING_YEAR: 'ANNUAL',
  NAMING: 'IMMEDIATE',
};

function horizonOf(rule: FiredRule): NormalizedSignal['horizon'] {
  const declared = rule.rule.emit.horizon;
  if (declared) return declared;
  return HORIZON_BY_DOMAIN[rule.rule.emit.domain] ?? 'LIFELONG';
}

/**
 * 把命中的规则转换为可被 core-report 消费的归一化信号。
 * 每条信号强制携带 evidenceRefs（kind='RULE'），保证忠告可溯源。
 */
export function applyRulePack(facts: Iterable<string>, pack: RulePack): RuleApplication {
  const { fired, suppressed } = evaluateRulePackDetailed(facts, pack);
  const signals: NormalizedSignal[] = fired.map(f => {
    // 保留规则声明的真实 system（BAZI / ZWDS / BOTH / SYNASTRY），不再塌缩为 BAZI
    const system: NormalizedSignal['system'] = f.rule.system;
    return {
      id: `rule.${f.rule.id}`,
      domain: f.rule.emit.domain,
      horizon: horizonOf(f),
      system,
      polarity: f.rule.emit.polarity,
      weight: f.rule.emit.weight,
      tags: f.rule.emit.tags,
      conflictsWithTags: [],
      slots: {},
      evidenceRefs: [{
        refId: `rule.${f.rule.id}`,
        system,
        kind: 'RULE',
        label: f.rule.emit.label,
        source: f.rule.source,
        confidence: f.rule.confidence,
      }],
    };
  });
  return { signals, fired, suppressed };
}
