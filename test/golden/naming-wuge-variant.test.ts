import { describe, expect, it } from 'vitest';
import { calculateWuGe, reduceTo81 } from '../../packages/core-naming/src/kangxi-wuge';
import type { HanziStrokeEntry } from '../../packages/core-naming/src/types';

/**
 * 构造含「繁简一对多」字形的最小字库：
 * 发 → 發（发财）/ 髮（头发），康熙笔画不同，必须由用户确认字形。
 */
const strokeDict = new Map<string, HanziStrokeEntry>([
  ['张', { char: '张', strokesModern: 7, strokesKangxi: 11 }],
  ['发', {
    char: '发',
    strokesModern: 5,
    strokesKangxi: 12,
    tradVariants: [
      { trad: '發', strokesKangxi: 12, meaningHint: '发财、出发' },
      { trad: '髮', strokesKangxi: 15, meaningHint: '头发' },
    ],
  }],
  ['财', { char: '财', strokesModern: 7, strokesKangxi: 10 }],
]);

describe('Golden · 繁简一对多笔画', () => {
  it('未确认字形时不崩溃，挂回 pendingVariantConfirm', () => {
    const res = calculateWuGe('张', '发财', { strokeDict });
    expect(res.pendingVariantConfirm).toHaveLength(1);
    expect(res.pendingVariantConfirm[0].char).toBe('发');
    expect(res.pendingVariantConfirm[0].variants.map(v => v.trad)).toEqual(['發', '髮']);
    // 计算仍然完成，默认取首个字形（發，12 画）
    expect(res.givenStrokes).toEqual([12, 10]);
    expect(res.grids.zong.raw).toBe(11 + 12 + 10);
  });

  it('用户确认繁体后不再重复挂待确认清单', () => {
    const res = calculateWuGe('张', '发财', {
      strokeDict,
      confirmedTraditional: { 发: '髮' },
    });
    expect(res.pendingVariantConfirm).toHaveLength(0);
    expect(res.givenStrokes).toEqual([15, 10]);
  });

  it('81 数理折算：SUBTRACT_80 保留 81，DIRECT_MOD_80 折为 1', () => {
    expect(reduceTo81(81, 'SUBTRACT_80')).toBe(81);
    expect(reduceTo81(81, 'DIRECT_MOD_80')).toBe(1);
    expect(reduceTo81(161, 'SUBTRACT_80')).toBe(81);
    expect(reduceTo81(82, 'SUBTRACT_80')).toBe(2);
    expect(reduceTo81(80, 'SUBTRACT_80')).toBe(80);
    expect(reduceTo81(0)).toBe(1);
  });
});