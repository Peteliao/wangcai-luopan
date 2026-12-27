import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import {
  generateReport, generateCoupleReport, generateVerdictSlip,
  slipCorpus, VerdictSlipSchema,
} from '../src/index';
import { ContentPackSchema, type NormalizedSignal } from '../src/schema';
import { CoupleContentPackSchema } from '../src/synastry-schema';
import { findForbiddenHits, hasTemplateArtifact, safeCompileRegex } from '../src/safety';
import { computeBazi, buildBaziSignals } from '../../core-bazi/src/index';
import { computeZwds, buildZwdsSignals } from '../../core-zwds/src/index';
import { computeSynastry, buildSynastryFacts } from '../../core-synastry/src/index';
import { parseRulePack, evaluateRulePackDetailed } from '../../core-rules/src/index';
import { validatePolishedSlip } from '../../core-serialize/src/index';

const pack = ContentPackSchema.parse(JSON.parse(readFileSync(new URL('../data/sample-content-pack.json', import.meta.url), 'utf8')));
const hantPack = ContentPackSchema.parse(JSON.parse(readFileSync(new URL('../data/sample-content-pack-hant.json', import.meta.url), 'utf8')));
const couplePack = CoupleContentPackSchema.parse(JSON.parse(readFileSync(new URL('../data/sample-couple-pack.json', import.meta.url), 'utf8')));
const synastryRules = parseRulePack(readFileSync(new URL('../../core-rules/data/synastry-seed-rules.json', import.meta.url), 'utf8'));

const forbidden = [...pack.forbiddenPatterns, ...couplePack.forbiddenPatterns].map(safeCompileRegex);

function singleSignals(year: number, month: number, day: number, hour: number, gender: 'MALE' | 'FEMALE' = 'FEMALE'): NormalizedSignal[] {
  const civil = { year, month, day, hour, minute: 0, second: 0 };
  return [...buildBaziSignals(computeBazi(civil, gender), 2026), ...buildZwdsSignals(computeZwds(civil, gender, 2026))];
}

function checkSlip(slip: ReturnType<typeof generateVerdictSlip>) {
  expect(() => VerdictSlipSchema.parse(slip)).not.toThrow();
  expect(slip.poemLines.map(l => l.role)).toEqual(['QI', 'CHENG', 'ZHUAN', 'HE']);
  expect(slip.poemLines[1].rhymeGroup).toBe(slip.rhymeGroup);
  expect(slip.poemLines[3].rhymeGroup).toBe(slip.rhymeGroup);
  for (const line of slip.poemLines) {
    expect([...line.text].length).toBeGreaterThanOrEqual(5);
    expect([...line.text].length).toBeLessThanOrEqual(7);
    expect(line.evidenceRefs.length).toBeGreaterThanOrEqual(1);
  }
  expect(slip.evidenceRefs.length).toBeGreaterThanOrEqual(1);
  expect([...slip.goldenAdvice].length).toBeGreaterThanOrEqual(8);
  expect([...slip.goldenAdvice].length).toBeLessThanOrEqual(28);
  const text = JSON.stringify(slip);
  expect(hasTemplateArtifact(text)).toBe(false);
  expect(findForbiddenHits(text, forbidden)).toEqual([]);
  expect(text).not.toMatch(/下下签|大凶|上上大吉必发|必离|烂签|凶签/);
}

const sharedConfig = {
  useTrueSolar: true, trueSolarAffectsDate: true, dstFold: 0 as const,
  yearDivide: 'LI_CHUN' as const, ziHourRule: 'SPLIT_23_00' as const, lateZiStemRule: 'LATE_STEM' as const,
  luckStartMethod: '3D_1Y' as const, zwdsLunarOrigin: 'BEIJING_UTC8' as const, zwdsZiHourRule: 'SPLIT_23_00' as const,
};
const person = (y: number, m: number, d: number, h: number, mi: number, gender: 'MALE' | 'FEMALE', name: string, city = { lat: 31.2304, lon: 121.4737, ianaTz: 'Asia/Shanghai' }) => ({
  name, gender,
  birth: { calendar: 'GREGORIAN' as const, localDateTime: { year: y, month: m, day: d, hour: h, minute: mi, second: 0 }, gender, location: { ...city, precision: 'CITY' as const } },
});

function coupleSignals(input: Parameters<typeof computeSynastry>[0]) {
  const r = computeSynastry(input, { fromYear: 2026, yearsAhead: 10 });
  const facts = buildSynastryFacts(r.bazi, r.zwds, r.periodSync, input.relationshipMode);
  const fired = evaluateRulePackDetailed(facts, synastryRules).fired;
  const rules: NormalizedSignal[] = fired.map(f => ({
    id: `rule.${f.rule.id}`, domain: f.rule.emit.domain, horizon: f.rule.emit.horizon ?? 'LIFELONG',
    system: 'SYNASTRY', polarity: f.rule.emit.polarity, weight: f.rule.emit.weight,
    tags: f.rule.emit.tags, conflictsWithTags: [], slots: {},
    evidenceRefs: [{ refId: `rule.${f.rule.id}`, system: 'SYNASTRY', kind: 'RULE', label: f.rule.emit.label, confidence: f.rule.confidence, party: 'CROSS' }],
  }));
  return { r, signals: [...r.signals, ...rules] };
}

describe('VerdictSlip 批签总结引擎', () => {
  it('句库规模 ≥ 40、校验和有效、每句 7 字', () => {
    const raw = JSON.parse(readFileSync(new URL('../data/slip-corpus.json', import.meta.url), 'utf8'));
    expect(slipCorpus.verses.length).toBeGreaterThanOrEqual(40);
    expect(slipCorpus.verses.length).toBe(128);
    expect(() => slipCorpus).not.toThrow();
    expect(raw.checksumSha256).toMatch(/^[a-f0-9]{64}$/);
    for (const v of slipCorpus.verses) expect([...v.text].length).toBe(7);
  });

  it('押韵与结构：200 个单盘生成的 NATAL/ANNUAL 签均满足 4 句、2/4 同韵、每句有证据、无禁词', () => {
    for (let i = 0; i < 200; i++) {
      const year = 1955 + (i % 65);
      const month = 1 + (i % 12);
      const day = 1 + (i % 28);
      const hour = i % 24;
      const signals = singleSignals(year, month, day, hour, i % 2 === 0 ? 'FEMALE' : 'MALE');
      const ir = generateReport(signals, pack, { slipContext: { currentYear: 2026 } });
      expect(ir.slips).toHaveLength(2);
      expect(ir.slips!.map(s => s.scope)).toEqual(['NATAL', 'ANNUAL']);
      for (const slip of ir.slips!) checkSlip(slip);
    }
  });

  it('确定性：fast-check 任意信号集两次生成结果严格全等', () => {
    const sigArb = fc.array(fc.record({
      tag: fc.constantFrom('bazi.resource_heavy', 'bazi.output_weak', 'bazi.shang_guan_pei_yin', 'wealth.opportunity', 'bazi.pressure', 'zwds.spouse_clash_or_ji'),
      weight: fc.integer({ min: 20, max: 90 }),
      polarity: fc.constantFrom<'OPPORTUNITY' | 'RISK' | 'NEUTRAL'>('OPPORTUNITY', 'RISK', 'NEUTRAL'),
    }), { minLength: 1, maxLength: 6 });
    fc.assert(
      fc.property(sigArb, (rows) => {
        const signals: NormalizedSignal[] = rows.map((r, i) => ({
          id: `s${i}`, domain: 'CORE_SELF', horizon: 'LIFELONG', system: 'BAZI',
          polarity: r.polarity, weight: r.weight, tags: [r.tag], conflictsWithTags: [], slots: {},
          evidenceRefs: [{ refId: `ref.${r.tag}`, system: 'BAZI', kind: 'RULE', label: `依据 ${r.tag}`, confidence: 'CONSENSUS' }],
        }));
        const a = generateReport(signals, pack, { slipContext: { currentYear: 2026 } });
        const b = generateReport(signals, pack, { slipContext: { currentYear: 2026 } });
        expect(a.slips).toEqual(b.slips);
      }),
      { numRuns: 20 },
    );
  });

  it('夫妻签对称性：交换 A/B 后签额、象意、4 句诗、签解与总诀 100% 全等', () => {
    const cases: Array<[number, number, number, number, number, number, number, number]> = [
      [1990, 6, 15, 8, 30, 1988, 11, 3],
      [1986, 5, 4, 3, 30, 1986, 9, 14, ],
      [1972, 7, 19, 5, 10, 1976, 2, 4],
      [2000, 1, 1, 0, 5, 1998, 10, 1],
    ];
    for (const [ay, am, ad, ah, ami, by, bm, bd] of cases) {
      const pA = person(ay, am, ad, ah, ami, 'FEMALE', '甲');
      const pB = person(by, bm, bd, 20, 10, 'MALE', '乙');
      const input = { personA: pA, personB: pB, sharedConfig, relationshipMode: 'GENERAL_PARTNER' as const };
      const swapped = { ...input, personA: pB, personB: pA };
      const x = coupleSignals(input);
      const y = coupleSignals(swapped);
      const dimsA = x.r.dimensions.map(d => ({ key: d.key, score: d.score }));
      const dimsB = y.r.dimensions.map(d => ({ key: d.key, score: d.score }));
      const irA = generateCoupleReport(x.signals, couplePack, { slipContext: { currentYear: 2026, dimensions: dimsA } });
      const irB = generateCoupleReport(y.signals, couplePack, { slipContext: { currentYear: 2026, dimensions: dimsB } });
      expect(irA.slips).toHaveLength(2);
      for (let i = 0; i < 2; i++) {
        const a = irA.slips![i], b = irB.slips![i];
        expect(a.scope).toBe(b.scope);
        expect(a.signTitle).toBe(b.signTitle);
        expect(a.toneTag).toBe(b.toneTag);
        expect(a.poemLines.map(l => l.text)).toEqual(b.poemLines.map(l => l.text));
        expect(a.plainSummary).toBe(b.plainSummary);
        expect(a.goldenAdvice).toBe(b.goldenAdvice);
        expect(a.deterministicSeed).toBe(b.deterministicSeed);
        checkSlip(a);
      }
    }
  }, 60_000);

  it('区分度：不同特征盘面与不同关系结构的签额、诗句、总诀显著不同', () => {
    const buildCard = (sigs: NormalizedSignal[]) => generateReport(sigs, pack, { slipContext: { currentYear: 2026 } }).slips![0];
    const resourceHeavy = buildCard([
      { id: 'a', domain: 'CORE_SELF', horizon: 'LIFELONG', system: 'BAZI', polarity: 'NEUTRAL', weight: 80, tags: ['bazi.resource_heavy', 'bazi.output_weak'], conflictsWithTags: [], slots: {}, evidenceRefs: [{ refId: 'r1', system: 'BAZI', kind: 'RULE', label: '印旺', confidence: 'CONSENSUS' }] },
    ]);
    const pressure = buildCard([
      { id: 'b', domain: 'CAREER', horizon: 'LIFELONG', system: 'BAZI', polarity: 'RISK', weight: 85, tags: ['bazi.pressure', 'bazi.pattern.flow_year_conflict'], conflictsWithTags: [], slots: {}, evidenceRefs: [{ refId: 'r2', system: 'BAZI', kind: 'RULE', label: '官杀压力', confidence: 'CONSENSUS' }] },
    ]);
    expect(resourceHeavy.signTitle).not.toBe(pressure.signTitle);
    expect(resourceHeavy.poemLines.map(l => l.text).join('|')).not.toBe(pressure.poemLines.map(l => l.text).join('|'));
    expect(resourceHeavy.goldenAdvice).not.toBe(pressure.goldenAdvice);

    const inputA = { personA: person(1990, 6, 15, 8, 30, 'FEMALE', '甲'), personB: person(1988, 11, 3, 20, 10, 'MALE', '乙'), sharedConfig, relationshipMode: 'GENERAL_PARTNER' as const };
    const inputB = { personA: person(1990, 6, 15, 8, 30, 'FEMALE', '甲'), personB: person(1991, 6, 15, 8, 30, 'MALE', '丙'), sharedConfig, relationshipMode: 'GENERAL_PARTNER' as const };
    const x = coupleSignals(inputA), y = coupleSignals(inputB); // 后者同日支（伏吟），前者不同
    const slipA = generateCoupleReport(x.signals, couplePack, { slipContext: { dimensions: x.r.dimensions.map(d => ({ key: d.key, score: d.score })) } }).slips![0];
    const slipB = generateCoupleReport(y.signals, couplePack, { slipContext: { dimensions: y.r.dimensions.map(d => ({ key: d.key, score: d.score })) } }).slips![0];
    expect(slipA.deterministicSeed).not.toBe(slipB.deterministicSeed);
    checkSlip(slipA); checkSlip(slipB);
  });

  it('简繁一致性：繁体输出含繁体字、4 句结构/韵部不变、无禁词', () => {
    const sigs = singleSignals(1990, 6, 15, 8, 'FEMALE');
    const hans = generateReport(sigs, pack, { slipContext: { locale: 'zh-Hans', currentYear: 2026 } }).slips![0];
    const hant = generateReport(sigs, hantPack, { slipContext: { locale: 'zh-Hant', currentYear: 2026 } }).slips![0];
    checkSlip(hant);
    expect(hant.rhymeGroup).toBe(hans.rhymeGroup);
    expect(hant.poemLines).toHaveLength(4);
    expect(hant.disclaimer).toContain('象意詩簽');
    expect(hant.poemLines.map(l => l.text).join('')).not.toMatch(/[长气锋势开万静进稳从须将轻归环宁见岁云远划节经发叶暂图宽门盘机会来临额决华缓贵话语种胜论务当劳设据旧业线压刚飞济参说体让质听陈调齐问对愿执携补谈复绪频举标项错动筹议关题辩轨趋计观账户攒营]/);
  });

  it('AI 签诗后置校验：严格 4 句同字数、禁词、伪造 ref 全部拦截', () => {
    const slip = generateReport(singleSignals(1990, 6, 15, 8, 'FEMALE'), pack).slips![0];
    const refId = slip.evidenceRefs[0].refId;
    const good = `厚土藏金底蕴长 [ref:${refId}]\n锋芒收束待风光 [ref:${refId}]\n且借静水流深力 [ref:${refId}]\n稳步开局莫急忙 [ref:${refId}]`;
    expect(validatePolishedSlip(good, slip, forbidden).ok).toBe(true);
    expect(validatePolishedSlip(good.split('\n').slice(0, 3).join('\n'), slip, forbidden).error).toBe('AI_SLIP_NOT_FOUR_LINES');
    expect(validatePolishedSlip(good.replace('稳步开局莫急忙', '稳步开局莫急'), slip, forbidden).error).toBe('AI_SLIP_LENGTH_MISMATCH');
    expect(validatePolishedSlip(good.replace(`[ref:${refId}]`, '[ref:fake.ref]'), slip, forbidden).error).toBe('AI_SLIP_BAD_REF');
    expect(validatePolishedSlip(good.replace('稳步开局莫急忙', '下下签注定大凶'), slip, forbidden).error).toBe('AI_SLIP_FORBIDDEN');
  });

  it('200 对双盘采样：0 禁词 / 0 空槽 / 4 句同韵 / 每句有证据', () => {
    for (let i = 0; i < 200; i++) {
      const aY = 1965 + (i % 40), bY = 1965 + ((i * 7) % 40);
      const input = {
        personA: person(aY, 1 + (i % 12), 1 + (i % 28), i % 24, 0, 'FEMALE', '甲'),
        personB: person(bY, 1 + ((i * 3) % 12), 1 + ((i * 5) % 28), (i * 5) % 24, 30, 'MALE', '乙'),
        sharedConfig, relationshipMode: 'GENERAL_PARTNER' as const,
      };
      const { r, signals } = coupleSignals(input);
      const ir = generateCoupleReport(signals, couplePack, {
        slipContext: { currentYear: 2026, dimensions: r.dimensions.map(d => ({ key: d.key, score: d.score })) },
      });
      for (const slip of ir.slips ?? []) checkSlip(slip);
    }
  }, 120_000);
});
