import { z } from 'zod';

/** 差异严重度：CRITICAL 必须登记，否则 CI 直接 fail（见 架构方案.md §八.1） */
export const KnownDiffSeveritySchema = z.enum(['CRITICAL', 'MAJOR', 'MINOR']);
export type KnownDiffSeverity = z.infer<typeof KnownDiffSeveritySchema>;

export const KnownDiffSchema = z.object({
  id: z.string().min(1),
  /** 公历日期 YYYY-MM-DD */
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** 差异字段，如 dayPillar / monthPillar / solarTerm */
  field: z.string().min(1),
  /** 独立实现给出的期望值 */
  expected: z.string(),
  /** 被测实现给出的实际值 */
  actual: z.string(),
  severity: KnownDiffSeveritySchema,
  reason: z.string().min(1),
  /** 登记日期 ISO 字符串 */
  registeredAt: z.string().min(1),
});
export type KnownDiff = z.infer<typeof KnownDiffSchema>;

export const KnownDiffsFileSchema = z.object({
  schemaVersion: z.literal(1),
  notes: z.string().optional(),
  diffs: z.array(KnownDiffSchema),
});
export type KnownDiffsFile = z.infer<typeof KnownDiffsFileSchema>;

/** 依据 (date, field) 命中已登记差异 */
export function findKnownDiff(diffs: readonly KnownDiff[], date: string, field: string): KnownDiff | undefined {
  return diffs.find(d => d.date === date && d.field === field);
}