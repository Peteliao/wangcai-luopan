import { describe, expect, it } from 'vitest';
import { computeBazi } from '../../packages/core-bazi/src/index';
import { computeZwds } from '../../packages/core-zwds/src/index';

/** 快照 1/3：引擎计算快照（四柱 + 紫微宫位），改文案不影响本快照 */
describe('snapshot · 引擎计算', () => {
  it('固定命例四柱与十神', () => {
    const chart = computeBazi({ year: 1990, month: 6, day: 15, hour: 8, minute: 30, second: 0 }, 'FEMALE');
    const snap = {
      pillars: chart.pillars.map(p => `${p.name}:${p.stem}${p.branch}:${p.tenGod}:${p.nayin}`),
      dayMaster: chart.dayMaster,
      usefulElements: chart.usefulElements,
      luckStart: chart.luckStart,
    };
    expect(snap).toMatchSnapshot();
  });

  it('固定命例紫微主星与四化', () => {
    const chart = computeZwds({ year: 1990, month: 6, day: 15, hour: 8, minute: 30, second: 0 }, 'FEMALE', 2026);
    const snap = {
      fiveElementsClass: chart.fiveElementsClass,
      soulBranch: chart.soulBranch,
      bodyBranch: chart.bodyBranch,
      effectiveSolarDate: chart.effectiveSolarDate,
      palaces: chart.palaces.map(p => ({
        name: p.name,
        stemBranch: `${p.heavenlyStem}${p.earthlyBranch}`,
        major: p.majorStars.map(s => `${s.name}${s.mutagen ? `化${s.mutagen}` : ''}`),
      })),
    };
    expect(snap).toMatchSnapshot();
  });
});
