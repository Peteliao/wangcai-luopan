import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { computeBazi, buildBaziSignals } from '../../packages/core-bazi/src/index';
import { computeZwds, buildZwdsSignals } from '../../packages/core-zwds/src/index';
import { generateReport } from '../../packages/core-report/src/synthesizer';
import { ContentPackSchema } from '../../packages/core-report/src/schema';

const pack = ContentPackSchema.parse(
  JSON.parse(readFileSync(new URL('../../packages/core-report/data/sample-content-pack.json', import.meta.url), 'utf8')),
);

/** 快照 3/3：报告文稿快照（仅文案层），引擎/规则快照各自独立 */
describe('snapshot · 报告文稿', () => {
  it('固定命例离线报告文稿结构', () => {
    const civil = { year: 1990, month: 6, day: 15, hour: 8, minute: 30, second: 0 };
    const bazi = computeBazi(civil, 'FEMALE');
    const zwds = computeZwds(civil, 'FEMALE', 2026);
    const signals = [...buildBaziSignals(bazi, 2026), ...buildZwdsSignals(zwds)];
    const ir = generateReport(signals, pack, { style: 'MODERN_PLAIN' });
    expect({
      contentPackVersion: ir.contentPackVersion,
      summary: ir.executiveSummary,
      checklist: ir.actionChecklist.map(c => c.headline),
      sections: ir.domainSections.map(s => ({ domain: s.domain, title: s.title, posture: s.posture, cards: s.cards.map(c => c.headline) })),
      disclaimer: ir.safetyDisclaimer,
    }).toMatchSnapshot();
  });
});
