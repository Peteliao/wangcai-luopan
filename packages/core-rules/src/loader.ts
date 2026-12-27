import { RulePack, RulePackSchema } from './schema';
import { assertNoPrototypePollution } from '../../core-report/src/safety';
import { computePackChecksum, verifyPackChecksum } from '../../core-report/src/checksum';

/**
 * 规则包加载器：版本迁移 + 校验和验证 + Zod 强校验。
 * 校验未通过的规则包一律拒绝加载，绝不进入求值链路。
 */

/** 版本迁移：当前仅支持 schemaVersion 1；未来版本在此逐级升级 */
export function migrateRulePack(raw: unknown): unknown {
  const obj = raw as { schemaVersion?: number } | null;
  const version = obj && typeof obj === 'object' ? obj.schemaVersion ?? 1 : 1;
  if (version > 1) throw new Error(`UNSUPPORTED_RULE_PACK_SCHEMA:${version}`);
  return raw;
}

/** 计算规则包内容校验和（覆盖除 checksumSha256 自身以外的全部内容） */
export function computeRulePackChecksum(raw: unknown): string {
  return computePackChecksum(raw);
}

/** 校验规则包校验和，不一致抛 ChecksumMismatchError */
export function verifyRulePackChecksum(raw: unknown): void {
  verifyPackChecksum(raw);
}

/** 解析 + 原型污染拦截 + 迁移 + 校验和验证 + Zod 校验 */
export function parseRulePack(rawText: string): RulePack {
  const parsed = JSON.parse(rawText) as unknown;
  // 必须在 migrateRulePack / verifyRulePackChecksum 之前拦截 __proto__ 等危险键
  assertNoPrototypePollution(parsed);
  const migrated = migrateRulePack(parsed);
  verifyRulePackChecksum(migrated);
  return RulePackSchema.parse(migrated);
}
