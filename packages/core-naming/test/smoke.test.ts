import { describe, expect, it } from 'vitest';
import { analyzePhonetics, parsePinyinSyllable } from '../src/phonetics';
import { calculateWuGe, reduceTo81 } from '../src/kangxi-wuge';

describe('core-naming wuge', () => {
  const dict = new Map<string, any>([
    ['张', { char: '张', strokesModern: 7, strokesKangxi: 11 }],
    ['三', { char: '三', strokesModern: 3, strokesKangxi: 3 }],
    ['安', { char: '安', strokesModern: 6, strokesKangxi: 6 }],
  ]);

  it('reduceTo81 边界', () => {
    expect(reduceTo81(81)).toBe(81);
    expect(reduceTo81(82)).toBe(2);
    expect(reduceTo81(161)).toBe(81);
    expect(reduceTo81(80)).toBe(80);
  });

  it('单姓双名五格正确', () => {
    const res = calculateWuGe('张', '三安', { strokeDict: dict });
    // 天=11+1=12, 人=11+3=14, 地=3+6=9, 外=6+1=7, 总=11+3+6=20
    expect(res.grids.tian.normalized).toBe(12);
    expect(res.grids.ren.normalized).toBe(14);
    expect(res.grids.di.normalized).toBe(9);
    expect(res.grids.wai.normalized).toBe(7);
    expect(res.grids.zong.normalized).toBe(20);
    expect(res.pendingVariantConfirm.length).toBe(0);
  });
});

describe('core-naming phonetics', () => {
  it('施 shi ≠ 李 li（舌尖元音区分）', () => {
    const shi = parsePinyinSyllable('施', 'shi', 1);
    const li = parsePinyinSyllable('李', 'li', 3);
    expect(shi.final).toBe('i_retro');
    expect(li.final).toBe('i');
    expect(shi.final).not.toBe(li.final);
  });

  it('杜子腾 → 肚子疼 BLOCK', () => {
    const { homophones, score } = analyzePhonetics([
      parsePinyinSyllable('杜', 'du', 4),
      parsePinyinSyllable('子', 'zi', 3),
      parsePinyinSyllable('腾', 'teng', 2),
    ]);
    const hit = homophones.find(h => h.word === '肚子疼');
    expect(hit).toBeDefined();
    expect(hit?.severity).toBe('BLOCK');
    expect(hit?.matchMode).toBe('TONELESS');
    expect(score).toBeLessThan(100);
  });

  it('思珍 近似口音降级为 WARN', () => {
    const { homophones } = analyzePhonetics([
      parsePinyinSyllable('思', 'si', 1),
      parsePinyinSyllable('珍', 'zhen', 1),
    ]);
    const hit = homophones.find(h => h.word === '湿疹/失真');
    expect(hit).toBeDefined();
    expect(hit?.severity).toBe('WARN');
    expect(hit?.matchMode).toBe('FUZZY_ACCENT');
  });
});
