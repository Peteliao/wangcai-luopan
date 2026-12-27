import { describe, expect, it } from 'vitest';
import { collectEvidenceRefIds, buildAiPrompt, validateAiOutput, encodeShare, decodeShare } from '../src';
import type { ReportIR } from '../../core-report/src/schema';

const ir: ReportIR = {
  contentPackVersion: 'core-default-hans@0.2.0',
  style: 'MODERN_PLAIN',
  executiveSummary: '整体节奏宜蓄力打磨。',
  domainSections: [{
    domain: 'WEALTH',
    title: '财务节奏与风险边界',
    posture: 'CONSOLIDATE',
    crossSystemStatus: 'CONVERGENT',
    narrative: '机会与漏损同源。',
    cards: [{
      id: 'wealth.opportunity_vs_peer_leak',
      domain: 'WEALTH',
      horizon: 'DECADE',
      posture: 'CONSOLIDATE',
      headline: '赚钱线索活跃，但须同步扎紧分账',
      observation: '当前周期在合作业务上有可见机会。',
      actionsDo: ['提前书面明确分润顺序'],
      actionsAvoid: ['避免口头借贷'],
      crossSystemStatus: 'CONVERGENT',
      score: 900,
      evidenceRefs: [{ refId: 'bazi.wealth.opportunity', system: 'BAZI', kind: 'RULE', label: '八字·财星透显', confidence: 'CONSENSUS' }],
    }],
  }],
  actionChecklist: [],
  skippedCards: [],
  safetyDisclaimer: '免责声明',
};

describe('core-serialize', () => {
  it('collects evidence ref ids', () => {
    expect([...collectEvidenceRefIds(ir)]).toEqual(['bazi.wealth.opportunity']);
  });

  it('builds a prompt that only allows known ref ids', () => {
    const prompt = buildAiPrompt(ir, '我今年想换工作');
    expect(prompt).toContain('bazi.wealth.opportunity');
    expect(prompt).toContain('我今年想换工作');
    expect(prompt).toContain('不得虚构');
  });

  it('rejects hallucinated refs and forbidden phrasing', () => {
    const forbidden = [/注定离婚/u, /稳赚不赔/u];
    const bad = validateAiOutput('建议马上行动 [ref:fake.ref] 你注定离婚', new Set(['bazi.wealth.opportunity']), forbidden);
    expect(bad.ok).toBe(false);
    expect(bad.hallucinatedRefs).toContain('fake.ref');
    expect(bad.forbiddenHits.length).toBeGreaterThan(0);

    const good = validateAiOutput('依据 [ref:bazi.wealth.opportunity] 建议提前写好分润顺序', new Set(['bazi.wealth.opportunity']), forbidden);
    expect(good.ok).toBe(true);
    expect(good.citedCount).toBe(1);
  });

  it('flags template artifacts in AI output', () => {
    const res = validateAiOutput('建议 {{undefined}} 和 NaN', new Set(), []);
    expect(res.ok).toBe(false);
  });

  it('round-trips a desensitised share payload', () => {
    const token = encodeShare(ir);
    const decoded = decodeShare(token) as { domainSections: Array<{ cards: Array<{ evidenceRefs?: unknown }> }> };
    expect(decoded.domainSections[0].cards[0]).not.toHaveProperty('evidenceRefs');
    expect(token).not.toContain('bazi.wealth.opportunity');
  });

  it('rejects an invalid share token', () => {
    expect(() => decodeShare('not-a-token')).toThrow();
  });
});
