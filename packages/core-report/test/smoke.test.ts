import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  checkUserQueryCrisis,
  generateReport,
} from '../src';
import type { NormalizedSignal } from '../src';
import { ContentPackSchema } from '../src/schema';
import assert from 'node:assert';

const pack = ContentPackSchema.parse(JSON.parse(readFileSync(new URL('../data/sample-content-pack.json', import.meta.url), 'utf8')));

const baseSignal = (overrides: Partial<NormalizedSignal>): NormalizedSignal => ({
  id: 's1',
  domain: 'WEALTH',
  horizon: 'DECADE',
  system: 'BAZI',
  polarity: 'OPPORTUNITY',
  weight: 70,
  tags: ['wealth.opportunity'],
  conflictsWithTags: [],
  slots: {},
  evidenceRefs: [{ refId: 'r1', system: 'BAZI', kind: 'RULE', label: '八字·正财透干', confidence: 'CONSENSUS' }],
  ...overrides,
});

describe('synthesizer smoke', () => {
  it('wealth.opportunity + wealth.partner_leak triggers tension融合', () => {
    const ir = generateReport([
      baseSignal({ tags: ['wealth.opportunity'] }),
      { ...baseSignal({ id: 's2', system: 'ZWDS', polarity: 'RISK', weight: 55, tags: ['wealth.partner_leak'] }) },
    ], pack, { maxCardsPerDomain: 1 });

    const card = ir.domainSections[0]?.cards[0];
    expect(card).toBeDefined();
    expect(card!.posture).toBe('CONSOLIDATE');
    expect(card!.tensionNote).toBeDefined();
    expect(ir.skippedCards.map(s => s.cardId)).not.toContain(card!.id);
    assert(!card!.observation.includes('{{'));
    assert(!card!.observation.includes('undefined'));
  });

  it('missing slot is skipped gracefully, not rendered with {{slot}}', () => {
    const signals: NormalizedSignal[] = [
      { ...baseSignal({ id: 's9', domain: 'TIMING_YEAR', tags: ['timing.flow_change_active'], weight: 60 }), slots: {} },
    ];
    const ir = generateReport(signals, pack);
    const skipped = ir.skippedCards.some(s => s.cardId === 'timing.year_transition_pivot');
    expect(skipped).toBe(true);
    const rendered = ir.domainSections.map(s => s.narrative).join('');
    expect(rendered).not.toContain('{{yearLabel}}');
    expect(rendered).not.toContain('undefined');
  });
});

describe('safety smoke', () => {
  it('checkUserQueryCrisis blocks self-harm + acute medical', () => {
    const r1 = checkUserQueryCrisis('不想活了，活着没意义');
    expect(r1.triggered).toBe(true);
    expect(r1.category).toBe('SELF_HARM');

    const r2 = checkUserQueryCrisis('胸痛剧烈，呼吸困难');
    expect(r2.triggered).toBe(true);
    expect(r2.category).toBe('ACUTE_MEDICAL');

    const r3 = checkUserQueryCrisis('今天运势如何');
    expect(r3.triggered).toBe(false);
  });
});
