import { z } from 'zod';
import type { VerdictSlip } from './slip-schema';

export const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export const LifeDomainSchema = z.enum([
  'CORE_SELF', 'CAREER', 'WEALTH', 'RELATIONSHIP', 'FAMILY',
  'WELLNESS_HABIT', 'LEARNING', 'SOCIAL', 'TIMING_DECADE', 'TIMING_YEAR', 'NAMING',
]);
export type LifeDomain = z.infer<typeof LifeDomainSchema>;

export const PostureSchema = z.enum(['ADVANCE', 'BUILD', 'CONSOLIDATE', 'CAUTION']);
export type Posture = z.infer<typeof PostureSchema>;

export const HorizonSchema = z.enum(['LIFELONG', 'DECADE', 'ANNUAL', 'MONTHLY', 'IMMEDIATE']);
export type Horizon = z.infer<typeof HorizonSchema>;

export const StyleSchema = z.enum(['MODERN_PLAIN', 'PSYCHOLOGY', 'CLASSIC']);
export type ReportStyle = z.infer<typeof StyleSchema>;

export const ConfidenceSchema = z.enum(['CONSENSUS', 'DEBATED', 'EXPERIMENTAL']);

export const EvidenceRefSchema = z.object({
  refId: z.string().regex(/^[a-zA-Z0-9_.:-]+$/).max(80),
  system: z.enum(['BAZI', 'ZWDS', 'NAMING', 'CROSS', 'SYNASTRY', 'BOTH']),
  kind: z.enum(['RULE', 'PILLAR_REL', 'PALACE_STAR', 'SIHUA', 'USEFUL_ELEMENT', 'NAME_SCORE']),
  label: z.string().min(1).max(60),
  source: z.string().max(120).optional(),
  confidence: ConfidenceSchema,
  /** 双人合盘：证据归属方（A / B / CROSS）；单人报告省略 */
  party: z.enum(['A', 'B', 'CROSS']).optional(),
});
export type EvidenceRef = z.infer<typeof EvidenceRefSchema>;

export const NormalizedSignalSchema = z.object({
  id: z.string().min(1),
  domain: LifeDomainSchema,
  horizon: HorizonSchema,
  system: z.enum(['BAZI', 'ZWDS', 'NAMING', 'SYNASTRY', 'BOTH']),
  polarity: z.enum(['OPPORTUNITY', 'RISK', 'NEUTRAL']),
  /** 归一化权重 0..100 */
  weight: z.number().min(0).max(100),
  /** 用于触发模板与冲突配对的语义标签，如 "wealth.opportunity", "wealth.partner_leak" */
  tags: z.array(z.string().min(1)).min(1),
  /** 可选冲突分组键；同组出现 OPP+RISK 将优先触发张力融合模板 */
  tensionGroup: z.string().optional(),
  /** 互斥/对抗信号标签 */
  conflictsWithTags: z.array(z.string()).default([]),
  /** 可选模板插槽值 */
  slots: z.record(z.string(), z.union([z.string(), z.number()])).default({}),
  evidenceRefs: z.array(EvidenceRefSchema).min(1),
});
export type NormalizedSignal = z.infer<typeof NormalizedSignalSchema>;

const LocalizedCopySchema = z.object({
  headline: z.string().min(4).max(40),
  observation: z.string().min(10).max(260),
  tensionTemplate: z.string().min(10).max(240).optional(),
});

export const AdviceCardTemplateSchema = z.object({
  id: z.string().regex(/^[a-z0-9_.-]+$/).max(64),
  domain: LifeDomainSchema,
  horizon: HorizonSchema,
  /** 触发条件 */
  trigger: z.object({
    requiredTags: z.array(z.string()).min(1),
    /** 若配置了 tensionTag，当同时命中 requiredTags 与 tensionTag 时启用张力融合模式 */
    tensionTags: z.array(z.string()).default([]),
    minTotalWeight: z.number().min(0).default(20),
    /** 是否要求至少出现正负双极性信号（专用张力融合卡） */
    requirePolarityTension: z.boolean().default(false),
  }),
  priority: z.number().int().min(0).max(1000),
  defaultPosture: PostureSchema,
  /** 声明所需模板槽位，如 ["elementName"]，渲染时缺失则安全跳过该卡 */
  requiredSlots: z.array(z.string()).default([]),
  styleVariants: z.object({
    MODERN_PLAIN: LocalizedCopySchema,
    PSYCHOLOGY: LocalizedCopySchema.optional(),
    CLASSIC: LocalizedCopySchema.optional(),
  }),
  actionsDo: z.array(z.string().min(6).max(120)).min(1).max(3),
  actionsAvoid: z.array(z.string().min(6).max(120)).min(1).max(2),
  tags: z.array(z.string()).default([]),
});
export type AdviceCardTemplate = z.infer<typeof AdviceCardTemplateSchema>;

export const ContentPackSchema = z.object({
  schemaVersion: z.literal(1),
  packId: z.string().regex(/^[a-z0-9_.-]+$/),
  version: z.string(),
  locale: z.enum(['zh-Hans', 'zh-Hant']).default('zh-Hans'),
  /** 构建脚本生成的 SHA-256，校验通过后才允许加载 */
  checksumSha256: z.string().regex(/^[a-f0-9]{64}$/),
  /** 禁词（正则字符串，编译时加 u 标志，严格限长防 ReDoS） */
  forbiddenPatterns: z.array(z.string().min(1).max(80)).min(1),
  /** 高危危机词（本地先于 AI 拦截） */
  crisisPatterns: z.array(z.string().min(1).max(80)).min(1),
  /** 绝对化语气降级替换词 */
  softeningRules: z.array(z.object({
    from: z.string().min(1),
    to: z.string().min(1),
  })).default([]),
  domainTitles: z.record(LifeDomainSchema, z.string().min(1)),
  cards: z.array(AdviceCardTemplateSchema).min(1).max(2000),
});
export type ContentPack = z.infer<typeof ContentPackSchema>;

export interface AdviceCard {
  id: string;
  domain: LifeDomain;
  horizon: Horizon;
  posture: Posture;
  headline: string;
  observation: string;
  tensionNote?: string;
  actionsDo: string[];
  actionsAvoid: string[];
  crossSystemStatus: 'CONVERGENT' | 'DIVERGENT' | 'SINGLE';
  score: number;
  evidenceRefs: EvidenceRef[];
}

export interface ReportIR {
  contentPackVersion: string;
  style: ReportStyle;
  boundaryNotice?: string;
  executiveSummary: string;
  domainSections: Array<{
    domain: LifeDomain;
    title: string;
    posture: Posture;
    crossSystemStatus: 'CONVERGENT' | 'DIVERGENT' | 'SINGLE';
    narrative: string;
    cards: AdviceCard[];
  }>;
  actionChecklist: AdviceCard[];
  skippedCards: Array<{ cardId: string; reason: string }>;
  safetyDisclaimer: string;
  /** 可选批签总结（旧版快照缺失时向后兼容） */
  slips?: VerdictSlip[];
}
