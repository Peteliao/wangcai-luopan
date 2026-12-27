import { registerTzShard, hasBuiltinTz } from './historical-tz';

/**
 * 海外 tzdata 分片懒加载（架构方案 §二/§七：包体积分级，海外 tzdata 按需加载）。
 * 分片由 scripts/gen-regional-tz.mjs 生成（1900–2100），加载后注册进 core-time 覆写表；
 * 未加载时仍可回退到浏览器 ICU（source='ICU_FALLBACK'）。
 */
const SHARD_LOADERS: Record<string, () => Promise<{ default: Array<{ atUtcMs: number; offsetMinutes: number; standardOffsetMinutes: number; dstOffsetMinutes: number; label: string }> }>> = {
  'America/New_York': () => import('./generated/overseas/new_york'),
  'Europe/London': () => import('./generated/overseas/london'),
  'Asia/Tokyo': () => import('./generated/overseas/tokyo'),
  'Australia/Sydney': () => import('./generated/overseas/sydney'),
};

const loaded = new Set<string>();

/** 懒加载某时区分片；无对应分片时返回 false（调用方回退 ICU） */
export async function ensureTzShard(ianaTz: string): Promise<boolean> {
  if (hasBuiltinTz(ianaTz)) return true;
  const loader = SHARD_LOADERS[ianaTz];
  if (!loader) return false;
  if (loaded.has(ianaTz)) return true;
  try {
    const mod = await loader();
    registerTzShard(ianaTz, mod.default);
    loaded.add(ianaTz);
    return true;
  } catch {
    return false;
  }
}

export function listTzShards(): string[] {
  return Object.keys(SHARD_LOADERS);
}
