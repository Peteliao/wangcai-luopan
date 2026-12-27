import { assertNoPrototypePollution } from '../../core-report/src/safety';
import type { Rule, RuleCondition, RulePack, FiredRule } from './schema';

export interface RuleEvalFilters {
  /** 仅求值命中这些流派的规则（缺省不过滤） */
  activeSchools?: readonly string[];
  /** 仅求值这些系统的规则（缺省不过滤） */
  systems?: readonly Rule['system'][];
}

export interface RuleEvalLimits {
  maxDepth: number;
  /** 单条规则内条件求值步数预算（架构方案 §五：maxRuleSteps=500） */
  maxRuleSteps: number;
  /** 整包总步数预算（架构方案 §五：maxSteps=50,000） */
  maxSteps: number;
  /** 整包求值墙钟超时（毫秒，架构方案 §五：timeoutMs=50ms） */
  timeoutMs: number;
}

export const DEFAULT_LIMITS: RuleEvalLimits = {
  maxDepth: 12,
  maxRuleSteps: 500,
  maxSteps: 50_000,
  timeoutMs: 50,
};

class StepBudget {
  steps = 0;
  ruleSteps = 0;
  private readonly startedAt = Date.now();
  constructor(private readonly limits: RuleEvalLimits) {}
  startRule(): void {
    this.ruleSteps = 0;
  }
  tick(): void {
    this.steps += 1;
    this.ruleSteps += 1;
    if (this.steps > this.limits.maxSteps) throw new Error('RULE_EVAL_BUDGET_EXCEEDED');
    if (this.ruleSteps > this.limits.maxRuleSteps) throw new Error('RULE_EVAL_RULE_STEPS_EXCEEDED');
    // 每 64 步检查一次墙钟，避免 Date.now() 成为热点
    if ((this.steps & 63) === 0 && Date.now() - this.startedAt > this.limits.timeoutMs) {
      throw new Error('RULE_EVAL_TIMEOUT');
    }
  }
}

function evalCondition(cond: RuleCondition, facts: Set<string>, depth: number, budget: StepBudget, limits: RuleEvalLimits): boolean {
  budget.tick();
  if (depth > limits.maxDepth) throw new Error('RULE_EVAL_DEPTH_EXCEEDED');
  switch (cond.op) {
    case 'hasTag': return facts.has(cond.tag);
    case 'hasAnyTag': return cond.tags.some(t => facts.has(t));
    case 'hasAllTags': return cond.tags.every(t => facts.has(t));
    case 'not': return !evalCondition(cond.condition, facts, depth + 1, budget, limits);
    case 'all': return cond.conditions.every(c => evalCondition(c, facts, depth + 1, budget, limits));
    case 'any': return cond.conditions.some(c => evalCondition(c, facts, depth + 1, budget, limits));
    case 'atLeast': return cond.conditions.filter(c => evalCondition(c, facts, depth + 1, budget, limits)).length >= cond.n;
    case 'cross': return facts.has(`cross.${cond.predicate}=${cond.value}`);
  }
}

export interface RuleEvalResult {
  fired: FiredRule[];
  /** 被更高优先级规则按 conflictsWith 互斥压制掉的规则 id */
  suppressed: string[];
}

/**
 * 规则包求值：沙箱限流 + 互斥压制。
 * 限流维度：maxDepth / maxRuleSteps / maxSteps / timeoutMs。
 * 压制规则：若 A.priority > B.priority 且 A.conflictsWith 含 B.id，则 B 被压制。
 */
export function evaluateRulePackDetailed(
  facts: Iterable<string>,
  pack: RulePack,
  limits: Partial<RuleEvalLimits> = {},
  filters: RuleEvalFilters = {},
): RuleEvalResult {
  assertNoPrototypePollution(pack);
  const effective: RuleEvalLimits = { ...DEFAULT_LIMITS, ...limits };
  const factSet = new Set(facts);
  const budget = new StepBudget(effective);
  const fired: FiredRule[] = [];
  for (const rule of pack.rules) {
    if (filters.systems && !filters.systems.includes(rule.system)) continue;
    if (filters.activeSchools && !rule.schools.some(s => filters.activeSchools!.includes(s))) continue;
    budget.startRule();
    budget.tick();
    if (evalCondition(rule.when, factSet, 0, budget, effective)) {
      fired.push({ rule, label: rule.emit.label });
    }
  }
  const suppressed = new Set<string>();
  // 按 priority 降序传播压制（稳定排序保留同优先级原始顺序）：已被压制的规则不得继续压制其它规则
  const byPriority = [...fired].sort((a, b) => b.rule.priority - a.rule.priority);
  for (const a of byPriority) {
    if (suppressed.has(a.rule.id)) continue;
    for (const b of byPriority) {
      if (a.rule.id !== b.rule.id && a.rule.priority > b.rule.priority && a.rule.conflictsWith.includes(b.rule.id)) {
        suppressed.add(b.rule.id);
      }
    }
  }
  return {
    fired: byPriority
      .filter(f => !suppressed.has(f.rule.id)),
    suppressed: [...suppressed],
  };
}

export function evaluateRulePack(
  facts: Iterable<string>,
  pack: RulePack,
  limits: Partial<RuleEvalLimits> = {},
  filters: RuleEvalFilters = {},
): FiredRule[] {
  return evaluateRulePackDetailed(facts, pack, limits, filters).fired;
}
