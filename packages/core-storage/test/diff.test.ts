import { describe, expect, it } from 'vitest';
import { diffProfileVersions, diffReportSnapshots, type SavedProfile } from '../src/index';

describe('版本差异体验辅助函数', () => {
  const base: SavedProfile['versions'] = {
    engineVersion: '0.1.0', calendarVersion: 'tyme4ts@1.5.7+cal-1', rulePackVersion: 'seed-0.1.0',
    dictVersion: 'dict-demo-1', contentPackVersion: 'core-default-hans@0.3.0',
  };
  const current: SavedProfile['versions'] = {
    engineVersion: '0.2.0', calendarVersion: 'tyme4ts@1.5.7+cal-1', rulePackVersion: 'seed-0.1.0',
    dictVersion: 'dict-demo-2', contentPackVersion: 'core-default-hans@0.4.0',
  };

  it('列出发生变化的版本字段', () => {
    const diff = diffProfileVersions(base, current);
    expect(diff.changed).toBe(true);
    expect(diff.fields.map(f => f.field).sort()).toEqual(['contentPackVersion', 'dictVersion', 'engineVersion']);
    expect(diffProfileVersions(current, current).changed).toBe(false);
  });

  it('对比旧快照与新版重算报告的新增/消失卡片', () => {
    const oldReport = {
      executiveSummary: '旧摘要',
      domainSections: [{ domain: 'CAREER', cards: [{ headline: '旧卡片' }, { headline: '保留卡片' }] }],
    };
    const newReport = {
      executiveSummary: '新摘要',
      domainSections: [
        { domain: 'CAREER', cards: [{ headline: '保留卡片' }] },
        { domain: 'WEALTH', cards: [{ headline: '新卡片' }] },
      ],
    };
    const diff = diffReportSnapshots(oldReport, newReport);
    expect(diff.summaryChanged).toBe(true);
    expect(diff.addedDomains).toEqual(['WEALTH']);
    expect(diff.removedDomains).toEqual([]);
    expect(diff.addedCards).toEqual(['新卡片']);
    expect(diff.removedCards).toEqual(['旧卡片']);
  });
});
