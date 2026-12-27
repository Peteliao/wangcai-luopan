import { z } from 'zod';

export const RuleConditionSchema: z.ZodType<RuleCondition> = z.lazy(() =>
  z.discriminatedUnion('op', [
    z.object({ op: z.literal('hasTag'), tag: z.string().min(1) }),
    z.object({ op: z.literal('hasAnyTag'), tags: z.array(z.string().min(1)).min(1) }),
    z.object({ op: z.literal('hasAllTags'), tags: z.array(z.string().min(1)).min(1) }),
    z.object({ op: z.literal('not'), condition: RuleConditionSchema }),
    z.object({ op: z.literal('all'), conditions: z.array(RuleConditionSchema).min(1).max(32) }),
    z.object({ op: z.literal('any'), conditions: z.array(RuleConditionSchema).min(1).max(32) }),
    z.object({ op: z.literal('atLeast'), n: z.number().int().min(1).max(32), conditions: z.array(RuleConditionSchema).min(1).max(32) }),
    z.object({
      op: z.literal('cross'),
      predicate: z.enum(['DAY_BRANCH', 'DAY_STEM', 'USEFUL_SUPPORT', 'PALACE_OVERLAP', 'FLY_HUA', 'TIMING_WINDOW', 'MODE']),
      value: z.string().min(1),
    }),
  ]),
);

export type RuleCondition =
  | { op: 'hasTag'; tag: string }
  | { op: 'hasAnyTag'; tags: string[] }
  | { op: 'hasAllTags'; tags: string[] }
  | { op: 'not'; condition: RuleCondition }
  | { op: 'all'; conditions: RuleCondition[] }
  | { op: 'any'; conditions: RuleCondition[] }
  | { op: 'atLeast'; n: number; conditions: RuleCondition[] }
  /** 双盘交叉谓词：对事实标签 `cross.<predicate>=<value>` 求值（仅 SYNASTRY 规则使用） */
  | { op: 'cross'; predicate: 'DAY_BRANCH' | 'DAY_STEM' | 'USEFUL_SUPPORT' | 'PALACE_OVERLAP' | 'FLY_HUA' | 'TIMING_WINDOW' | 'MODE'; value: string };

export const HorizonSchema = z.enum(['LIFELONG', 'DECADE', 'ANNUAL', 'MONTHLY', 'IMMEDIATE']);

export const RuleSchema = z.object({
  id: z.string().regex(/^[a-z0-9_.-]+$/).max(80),
  schemaVersion: z.literal(1),
  system: z.enum(['BAZI', 'ZWDS', 'BOTH', 'SYNASTRY']),
  schools: z.array(z.string().min(1)).min(1),
  priority: z.number().int().min(0).max(1000),
  conflictsWith: z.array(z.string()).default([]),
  confidence: z.enum(['CONSENSUS', 'DEBATED', 'EXPERIMENTAL']),
  source: z.string().max(120),
  when: RuleConditionSchema,
  emit: z.object({
    tags: z.array(z.string().min(1)).min(1),
    domain: z.enum(['CORE_SELF', 'CAREER', 'WEALTH', 'RELATIONSHIP', 'FAMILY', 'WELLNESS_HABIT', 'LEARNING', 'SOCIAL', 'TIMING_DECADE', 'TIMING_YEAR', 'NAMING']),
    polarity: z.enum(['OPPORTUNITY', 'RISK', 'NEUTRAL']),
    weight: z.number().min(0).max(100),
    label: z.string().min(1).max(80),
    /** 未声明时按 domain 推导（LIFELONG 兜底） */
    horizon: HorizonSchema.optional(),
  }),
});
export type Rule = z.infer<typeof RuleSchema>;

export const RulePackSchema = z.object({
  schemaVersion: z.literal(1),
  packId: z.string().regex(/^[a-z0-9_.-]+$/),
  version: z.string(),
  checksumSha256: z.string().regex(/^[a-f0-9]{64}$/),
  rules: z.array(RuleSchema).min(1).max(5000),
});
export type RulePack = z.infer<typeof RulePackSchema>;

export interface FiredRule {
  rule: Rule;
  label: string;
}
