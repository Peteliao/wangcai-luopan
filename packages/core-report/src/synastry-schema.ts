import { z } from 'zod';
import type { VerdictSlip } from './slip-schema';
import {
  LifeDomainSchema, HorizonSchema, PostureSchema, StyleSchema, EvidenceRefSchema,
} from './schema';

export const CoupleEvidenceRefSchema = EvidenceRefSchema.extend({
  party: z.enum(['A', 'B', 'CROSS']),
});
export type CoupleEvidenceRef = z.infer<typeof CoupleEvidenceRefSchema>;

const CoupleCopySchema = z.object({
  headline: z.string().min(4).max(40),
  observation: z.string().min(10).max(260),
  tensionTemplate: z.string().min(10).max(240).optional(),
});

export const CoupleAdviceCardTemplateSchema = z.object({
  id: z.string().regex(/^[a-z0-9_.-]+$/).max(64),
  domain: LifeDomainSchema,
  horizon: HorizonSchema,
  trigger: z.object({
    requiredTags: z.array(z.string()).min(1),
    tensionTags: z.array(z.string()).default([]),
    minTotalWeight: z.number().min(0).default(20),
    requirePolarityTension: z.boolean().default(false),
  }),
  priority: z.number().int().min(0).max(1000),
  defaultPosture: PostureSchema,
  requiredSlots: z.array(z.string()).default([]),
  styleVariants: z.object({
    MODERN_PLAIN: CoupleCopySchema,
    PSYCHOLOGY: CoupleCopySchema.optional(),
    CLASSIC: CoupleCopySchema.optional(),
  }),
  actionsForA: z.array(z.string().min(6).max(120)).min(1).max(3),
  actionsForB: z.array(z.string().min(6).max(120)).min(1).max(3),
  actionsTogether: z.array(z.string().min(6).max(120)).min(1).max(3),
  actionsAvoid: z.array(z.string().min(6).max(120)).min(1).max(2),
  tags: z.array(z.string()).default([]),
});
export type CoupleAdviceCardTemplate = z.infer<typeof CoupleAdviceCardTemplateSchema>;

export const CoupleContentPackSchema = z.object({
  schemaVersion: z.literal(1),
  packId: z.string().regex(/^[a-z0-9_.-]+$/),
  version: z.string(),
  locale: z.enum(['zh-Hans', 'zh-Hant']).default('zh-Hans'),
  checksumSha256: z.string().regex(/^[a-f0-9]{64}$/),
  forbiddenPatterns: z.array(z.string().min(1).max(80)).min(1),
  crisisPatterns: z.array(z.string().min(1).max(80)).min(1),
  softeningRules: z.array(z.object({ from: z.string().min(1), to: z.string().min(1) })).default([]),
  cards: z.array(CoupleAdviceCardTemplateSchema).min(1).max(2000),
});
export type CoupleContentPack = z.infer<typeof CoupleContentPackSchema>;

export interface CoupleAdviceCard {
  id: string;
  domain: z.infer<typeof LifeDomainSchema>;
  horizon: z.infer<typeof HorizonSchema>;
  posture: z.infer<typeof PostureSchema>;
  headline: string;
  observation: string;
  tensionNote?: string;
  actionsForA: string[];
  actionsForB: string[];
  actionsTogether: string[];
  actionsAvoid: string[];
  score: number;
  evidenceRefs: CoupleEvidenceRef[];
}

export interface CoupleReportIR {
  contentPackVersion: string;
  style: z.infer<typeof StyleSchema>;
  boundaryNotice?: string;
  executiveSummary: string;
  cards: CoupleAdviceCard[];
  actionChecklist: CoupleAdviceCard[];
  skippedCards: Array<{ cardId: string; reason: string }>;
  safetyDisclaimer: string;
  heuristicNote: string;
  /** 可选批签总结（旧版快照缺失时向后兼容） */
  slips?: VerdictSlip[];
}
