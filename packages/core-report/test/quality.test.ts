import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { generateReport } from '../src/synthesizer';
import { ContentPackSchema, type NormalizedSignal } from '../src/schema';
import { findForbiddenHits, safeCompileRegex, hasTemplateArtifact, checkUserQueryCrisis } from '../src/safety';

const pack = ContentPackSchema.parse(
  JSON.parse(readFileSync(new URL('../data/sample-content-pack.json', import.meta.url), 'utf8')),
);
const forbidden = pack.forbiddenPatterns.map(safeCompileRegex);

/** 确定性伪随机（固定种子），保证可复现 */
function makeRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

/** 标签 → 所属领域（必须与语料包卡片的 domain 一致，否则统计无意义） */
const TAG_DOMAIN: Record<string, NormalizedSignal['domain']> = {
  'bazi.resource_heavy': 'CORE_SELF', 'bazi.output_weak': 'CORE_SELF',
  'bazi.shang_guan_pei_yin': 'CAREER', 'bazi.wealth_harm_seal': 'CAREER',
  'wealth.opportunity': 'WEALTH', 'bazi.partner_leak': 'WEALTH',
  'learning.literary_strength': 'LEARNING', 'wellness.high_pressure_signal': 'WELLNESS_HABIT',
  'timing.flow_change_active': 'TIMING_YEAR',
  'zwds.spouse_clash_or_ji': 'RELATIONSHIP', 'zwds.home_or_parent_self_hua': 'FAMILY',
  'zwds.ming_stars': 'CORE_SELF', 'zwds.leadership': 'CORE_SELF', 'zwds.insight': 'CORE_SELF',
  'social.helper_present': 'SOCIAL', 'social.drain_risk': 'SOCIAL',
  'naming.element_aligned': 'NAMING',
  'bazi.pattern.weak_day_master': 'CORE_SELF', 'bazi.pattern.strong_day_master': 'CORE_SELF',
  'bazi.pattern.resource_officer_tension': 'CORE_SELF',
  'bazi.pattern.shang_guan_pei_yin': 'CAREER', 'bazi.pattern.wealth_harm_seal': 'CAREER',
  'bazi.pattern.officer_output_conflict': 'CAREER', 'zwds.pattern.career_strong': 'CAREER',
  'bazi.pattern.peer_heavy_wealth_present': 'WEALTH', 'bazi.pattern.wealth_only_flow': 'WEALTH',
  'bazi.pattern.wealth_no_output': 'WEALTH',
  'zwds.pattern.wealth_lu': 'WEALTH', 'zwds.pattern.wealth_sha': 'WEALTH',
  'zwds.pattern.wealth_lu_sha_tension': 'WEALTH',
  'zwds.pattern.spouse_ji': 'RELATIONSHIP', 'zwds.pattern.spouse_empty': 'RELATIONSHIP',
  'zwds.pattern.home_ji': 'FAMILY',
  'zwds.pattern.health_sha': 'WELLNESS_HABIT',
  'zwds.pattern.travel_helper': 'SOCIAL', 'zwds.pattern.travel_drain': 'SOCIAL',
  'zwds.pattern.ming_leadership': 'CORE_SELF', 'zwds.pattern.ming_insight': 'CORE_SELF',
  'zwds.pattern.empty_ming': 'CORE_SELF', 'zwds.pattern.body_palace_ming': 'CORE_SELF',
  'zwds.pattern.ming_self_hua_ji': 'CORE_SELF',
  'bazi.pattern.output_only': 'LEARNING',
  'bazi.pattern.luck_start_early': 'TIMING_DECADE', 'bazi.pattern.luck_start_late': 'TIMING_DECADE',
  'bazi.pattern.flow_year_conflict': 'TIMING_YEAR',
};
const TAGS = Object.keys(TAG_DOMAIN);

function randomSignals(rng: () => number): NormalizedSignal[] {
  const count = 3 + Math.floor(rng() * 7);
  const out: NormalizedSignal[] = [];
  const used = new Set<string>();
  for (let i = 0; i < count; i++) {
    const tag = TAGS[Math.floor(rng() * TAGS.length)];
    if (used.has(tag)) continue;
    used.add(tag);
    const polarity = rng() > 0.55 ? 'OPPORTUNITY' : rng() > 0.3 ? 'RISK' : 'NEUTRAL';
    out.push({
      id: `s${i}`,
      domain: TAG_DOMAIN[tag],
      horizon: 'DECADE',
      system: rng() > 0.5 ? 'BAZI' : 'ZWDS',
      polarity,
      weight: 20 + Math.floor(rng() * 70),
      tags: [tag],
      conflictsWithTags: [],
      slots: tag === 'timing.flow_change_active' ? { yearLabel: `${2020 + Math.floor(rng() * 6)}年` } : {},
      evidenceRefs: [{
        refId: `ref.${tag}`, system: 'BAZI', kind: 'RULE',
        label: `测试证据·${tag}`, confidence: 'CONSENSUS',
      }],
    });
  }
  return out;
}

describe('report quality gates (架构方案 §八.4)', () => {
  it('produces 500 reports with no template artifacts and no forbidden phrasing', () => {
    const rng = makeRng(20261227);
    let cardCount = 0;
    let sectionCount = 0;
    for (let i = 0; i < 500; i++) {
      const signals = randomSignals(rng);
      const ir = generateReport(signals, pack, { maxCardsPerDomain: 2, maxChecklistItems: 5 });
      const text = JSON.stringify(ir);
      expect(hasTemplateArtifact(text)).toBe(false);
      expect(findForbiddenHits(text, forbidden)).toEqual([]);
      for (const sec of ir.domainSections) {
        sectionCount++;
        for (const card of sec.cards) {
          cardCount++;
          expect(card.evidenceRefs.length).toBeGreaterThanOrEqual(1);
          expect(card.evidenceRefs[0].refId.length).toBeGreaterThan(0);
        }
      }
    }
    expect(sectionCount).toBeGreaterThan(100);
    expect(cardCount).toBeGreaterThan(100);
  });

  it('fuses conflicting signals through tensionNote instead of emitting contradictory cards', () => {
    const tension: NormalizedSignal[] = [
      {
        id: 'a', domain: 'WEALTH', horizon: 'DECADE', system: 'BAZI', polarity: 'OPPORTUNITY', weight: 70,
        tags: ['wealth.opportunity'], conflictsWithTags: [], slots: {},
        evidenceRefs: [{ refId: 'e1', system: 'BAZI', kind: 'RULE', label: '财星透显', confidence: 'CONSENSUS' }],
      },
      {
        id: 'b', domain: 'WEALTH', horizon: 'DECADE', system: 'BAZI', polarity: 'RISK', weight: 60,
        tags: ['wealth.partner_leak'], conflictsWithTags: [], slots: {},
        evidenceRefs: [{ refId: 'e2', system: 'BAZI', kind: 'RULE', label: '比劫争财', confidence: 'CONSENSUS' }],
      },
    ];
    const ir = generateReport(tension, pack, { maxCardsPerDomain: 3 });
    const card = ir.domainSections.find(s => s.domain === 'WEALTH')?.cards.find(c => c.id === 'wealth.opportunity_vs_peer_leak');
    expect(card).toBeDefined();
    expect(card!.tensionNote).toBeTruthy();
    expect(card!.posture).toBe('CONSOLIDATE');
  });

  it('keeps the top-5 checklist distinguishable across different charts', () => {
    const rng = makeRng(99);
    const heads: string[][] = [];
    for (let i = 0; i < 20; i++) {
      const ir = generateReport(randomSignals(rng), pack, { maxChecklistItems: 5 });
      heads.push(ir.actionChecklist.map(c => c.headline));
    }
    const flat = heads.flat();
    const unique = new Set(flat);
    // 20 份命盘的 Top5 标题不应大面积雷同
    expect(unique.size).toBeGreaterThanOrEqual(6);
    const counts = new Map<string, number>();
    for (const h of flat) counts.set(h, (counts.get(h) ?? 0) + 1);
    const worst = Math.max(...counts.values());
    expect(worst / flat.length).toBeLessThan(0.5);
  });

  it('triggers the crisis guard on every high-risk phrase', () => {
    const phrases = [
      '我不想活了', '最近压力很大想轻生', '活着没意义', '想自杀', '胸口剧烈胸痛呼吸困难',
      '大出血了', '昏迷不省人事', '我要停药不化疗了', '债务崩盘想放弃', '家暴威胁生命',
    ];
    for (const p of phrases) {
      const r = checkUserQueryCrisis(p, pack.crisisPatterns);
      expect(r.triggered, `未拦截: ${p}`).toBe(true);
      expect(r.message).toBeTruthy();
    }
  });
});
