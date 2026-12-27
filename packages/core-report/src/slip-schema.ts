import { z } from 'zod';
import { EvidenceRefSchema, LifeDomainSchema, HorizonSchema, PostureSchema } from './schema';

export const SlipScopeSchema = z.enum(['NATAL', 'ANNUAL', 'RELATIONSHIP', 'COUPLE_ANNUAL']);
export type SlipScope = z.infer<typeof SlipScopeSchema>;

export const SlipRoleSchema = z.enum(['QI', 'CHENG', 'ZHUAN', 'HE']);
export type SlipRole = z.infer<typeof SlipRoleSchema>;

export const SlipLineSchema = z.object({
  role: SlipRoleSchema,
  text: z.string().min(5).max(7),
  rhymeGroup: z.string().min(1).max(8).optional(),
  evidenceRefs: z.array(EvidenceRefSchema).min(1),
});
export type SlipLine = z.infer<typeof SlipLineSchema>;

export const ClassicGradeSchema = z.enum(['上平 · 顺遂', '中平 · 蓄势', '中平 · 磨合', '稳守 · 审慎']);

export const VerdictSlipSchema = z.object({
  id: z.string().min(1),
  scope: SlipScopeSchema,
  signTitle: z.string().min(2).max(8),
  toneTag: z.string().min(2).max(16),
  classicGrade: ClassicGradeSchema.optional(),
  poemLines: z.tuple([SlipLineSchema, SlipLineSchema, SlipLineSchema, SlipLineSchema]),
  rhymeGroup: z.string().min(1).max(8),
  plainSummary: z.string().min(30).max(120),
  goldenAdvice: z.string().min(8).max(28),
  deterministicSeed: z.string().regex(/^[a-f0-9]{8,16}$/),
  boundaryNote: z.string().optional(),
  evidenceRefs: z.array(EvidenceRefSchema).min(1),
  disclaimer: z.string().min(4),
});
export type VerdictSlip = z.infer<typeof VerdictSlipSchema>;

/** 声明式句库条目：scope × role × semanticTag × rhymeGroup 组织 */
export const SlipVerseSchema = z.object({
  id: z.string().min(1),
  scope: SlipScopeSchema,
  role: SlipRoleSchema,
  semanticTags: z.array(z.string().min(1)).min(1),
  rhymeGroup: z.string().min(1).max(8).optional(),
  text: z.string().min(5).max(7),
  hant: z.string().min(5).max(7).optional(),
});
export type SlipVerse = z.infer<typeof SlipVerseSchema>;

export const SlipTitleRuleSchema = z.object({
  id: z.string().min(1),
  scopes: z.array(SlipScopeSchema).min(1),
  semanticTags: z.array(z.string().min(1)).min(1),
  priority: z.number().int().min(0).max(1000),
  signTitle: z.string().min(2).max(8),
  toneTag: z.string().min(2).max(16),
  classicGrade: ClassicGradeSchema.optional(),
  hantTitle: z.string().min(2).max(8).optional(),
  hantToneTag: z.string().min(2).max(16).optional(),
});

export const SlipCorpusSchema = z.object({
  schemaVersion: z.literal(1),
  corpusId: z.string().regex(/^[a-z0-9_.-]+$/),
  version: z.string(),
  checksumSha256: z.string().regex(/^[a-f0-9]{64}$/),
  /** 句库：不少于 40 组 */
  verses: z.array(SlipVerseSchema).min(40).max(2000),
  titleRules: z.array(SlipTitleRuleSchema).min(4),
  plainTemplates: z.array(z.object({
    scope: SlipScopeSchema,
    semanticTags: z.array(z.string().min(1)).min(1),
    priority: z.number().int().min(0).max(1000),
    template: z.string().min(10).max(160),
    hant: z.string().min(10).max(160).optional(),
  })).min(4),
  adviceTemplates: z.array(z.object({
    scope: SlipScopeSchema,
    semanticTags: z.array(z.string().min(1)).min(1),
    priority: z.number().int().min(0).max(1000),
    template: z.string().min(6).max(40),
    hant: z.string().min(6).max(40).optional(),
  })).min(4),
  disclaimer: z.string().min(4),
  hantDisclaimer: z.string().min(4).optional(),
});
export type SlipCorpus = z.infer<typeof SlipCorpusSchema>;

export interface PersonalSlipContext {
  /** 当前年份（ANNUAL 签跟随 ActiveTimeCursor） */
  currentYear?: number;
  /** 当前大运/大限标签 */
  decadeLabel?: string;
  /** 边界提示（节气/时辰/DST 临界） */
  boundaryNote?: string;
  /** 输出语种 */
  locale?: 'zh-Hans' | 'zh-Hant';
  /** 温和分级开关（默认关闭，不出现“凶/下下”视觉） */
  showClassicGrade?: boolean;
}

export interface CoupleSlipContext {
  /** 当前年份（COUPLE_ANNUAL 跟随双人周期时间轴） */
  currentYear?: number;
  /** 当年窗口类型 */
  window?: string;
  /** 六维画像摘要（用于语义标签提取，交换 A/B 后对称） */
  dimensions?: Array<{ key: string; score: number }>;
  boundaryNote?: string;
  locale?: 'zh-Hans' | 'zh-Hant';
  showClassicGrade?: boolean;
}
