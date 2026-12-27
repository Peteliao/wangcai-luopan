import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import {
  computeSynastry, buildSynastryFacts, scanCandidateDates,
  type CoupleInput, type CouplePersonInput, type RelationshipMode,
} from '../src/index';
import { handleSynastryWorkerRequest, resetSynastryWorkerState } from '../src/worker';
import { parseRulePack } from '../../core-rules/src/loader';
import { evaluateRulePackDetailed } from '../../core-rules/src/evaluator';
import { CoupleContentPackSchema } from '../../core-report/src/synastry-schema';
import { generateCoupleReport } from '../../core-report/src/synastry-report';
import { verifyPackChecksum } from '../../core-report/src/checksum';
import { checkUserQueryCrisis, findForbiddenHits, hasTemplateArtifact, safeCompileRegex } from '../../core-report/src/safety';
import type { NormalizedSignal } from '../../core-report/src/schema';

const couplePackRaw = JSON.parse(readFileSync(new URL('../../core-report/data/sample-couple-pack.json', import.meta.url), 'utf8'));
const couplePack = CoupleContentPackSchema.parse(couplePackRaw);
const rulePack = parseRulePack(readFileSync(new URL('../../core-rules/data/synastry-seed-rules.json', import.meta.url), 'utf8'));

const sharedConfig = {
  useTrueSolar: true, trueSolarAffectsDate: true, dstFold: 0 as const,
  yearDivide: 'LI_CHUN' as const, ziHourRule: 'SPLIT_23_00' as const, lateZiStemRule: 'LATE_STEM' as const,
  luckStartMethod: '3D_1Y' as const, zwdsLunarOrigin: 'BEIJING_UTC8' as const, zwdsZiHourRule: 'SPLIT_23_00' as const,
};

function person(
  date: [number, number, number], time: [number, number], gender: 'MALE' | 'FEMALE' | 'UNSPECIFIED',
  name: string, city: { lat: number; lon: number; ianaTz: string } = { lat: 31.2304, lon: 121.4737, ianaTz: 'Asia/Shanghai' },
  extra?: Partial<CouplePersonInput>,
): CouplePersonInput {
  return {
    name,
    gender,
    birth: {
      calendar: 'GREGORIAN',
      localDateTime: { year: date[0], month: date[1], day: date[2], hour: time[0], minute: time[1], second: 0 },
      gender: gender === 'UNSPECIFIED' ? 'FEMALE' : gender,
      location: { ...city, precision: 'CITY' },
    },
    ...extra,
  };
}

const A = person([1990, 6, 15], [8, 30], 'FEMALE', '林青', { lat: 31.2304, lon: 121.4737, ianaTz: 'Asia/Shanghai' });
const B = person([1988, 11, 3], [20, 10], 'MALE', '周远', { lat: 39.9042, lon: 116.4074, ianaTz: 'Asia/Shanghai' });

const baseInput = (mode: RelationshipMode = 'GENERAL_PARTNER'): CoupleInput => ({
  personA: A,
  personB: B,
  sharedConfig,
  relationshipMode: mode,
  options: { palaceStemFly: true },
});

function canonicalCrossSet(result: ReturnType<typeof computeSynastry>): string[] {
  return result.bazi.crossRelations
    .map(r => `${r.relation}@${r.ends.map(e => `${e.slot}:${e.pillar}`).sort().join('~')}`)
    .sort();
}
function canonicalFlySet(result: ReturnType<typeof computeSynastry>): string[] {
  // 交换 A/B 时方向标签随之互换；以「起点内容→终点内容」做无向集合规范化
  return result.zwds.flyEdges
    .map(e => `${e.layer}:${e.huaType}:${e.star}:${e.sourcePalace}:${e.targetPalace}:${e.sourceStem}`)
    .sort();
}

describe('core-synastry · 双人合盘', () => {
  it('基础结果完整：六维画像、双视角信号、周期同步与命名上下文', () => {
    const r = computeSynastry(baseInput(), { fromYear: 2026, yearsAhead: 20 });
    expect(r.dimensions.map(d => d.key)).toEqual([
      'COMPLEMENTARITY', 'COMMUNICATION', 'EMOTION_SUPPORT', 'FINANCE_SYNERGY', 'FAMILY_BOUNDARY', 'TIMING_SYNC',
    ]);
    for (const d of r.dimensions) {
      expect(Number.isFinite(d.score)).toBe(true);
      expect(d.score).toBeGreaterThanOrEqual(0);
      expect(d.score).toBeLessThanOrEqual(100);
      expect(d.evidence.length).toBeGreaterThan(0);
      expect(d.evidence.every(e => ['A', 'B', 'CROSS'].includes(e.party ?? ''))).toBe(true);
    }
    expect(r.periodSync.years).toHaveLength(20);
    expect(r.periodSync.years[0].year).toBe(2026);
    expect(r.periodSync.heuristicNote).toContain('启发式参考');
    expect(r.namingContext.avoidChars).toEqual(expect.arrayContaining(['林', '青', '周', '远']));
    expect(r.signals.every(s => s.system === 'SYNASTRY')).toBe(true);
  });

  it('fast-check 对称性：交换 A/B 后无向指标完全相等、有向指标精确互换', () => {
    const personArb = fc.record({
      year: fc.integer({ min: 1960, max: 2005 }),
      month: fc.integer({ min: 1, max: 12 }),
      day: fc.integer({ min: 1, max: 28 }),
      hour: fc.integer({ min: 0, max: 23 }),
      minute: fc.integer({ min: 0, max: 59 }),
      gender: fc.constantFrom<'MALE' | 'FEMALE'>('MALE', 'FEMALE'),
    });
    fc.assert(
      fc.property(personArb, personArb, (p1, p2) => {
        const mk = (p: typeof p1, name: string) => person([p.year, p.month, p.day], [p.hour, p.minute], p.gender, name);
        const input: CoupleInput = {
          personA: mk(p1, '甲'), personB: mk(p2, '乙'), sharedConfig, relationshipMode: 'GENERAL_PARTNER',
          options: { palaceStemFly: true },
        };
        const swapped: CoupleInput = { ...input, personA: input.personB, personB: input.personA };
        const r = computeSynastry(input, { fromYear: 2026, yearsAhead: 10 });
        const s = computeSynastry(swapped, { fromYear: 2026, yearsAhead: 10 });

        // 无向指标完全相等
        expect(s.dimensions.map(d => d.score)).toEqual(r.dimensions.map(d => d.score));
        expect(s.dimensions.map(d => d.summary)).toEqual(r.dimensions.map(d => d.summary));
        expect(s.bazi.supportPattern).toBe(r.bazi.supportPattern);
        expect(s.bazi.dayBranch.relation).toBe(r.bazi.dayBranch.relation);
        expect(s.bazi.dayStem.relation).toBe(r.bazi.dayStem.relation);
        expect(s.bazi.dayStem.combineStatus).toBe(r.bazi.dayStem.combineStatus);
        expect(canonicalCrossSet(s)).toEqual(canonicalCrossSet(r));
        expect(canonicalFlySet(s)).toEqual(canonicalFlySet(r));
        expect(s.periodSync.years.map(y => y.window)).toEqual(r.periodSync.years.map(y => y.window));

        // 有向指标精确互换
        expect(s.bazi.supportAtoB.score).toBe(r.bazi.supportBtoA.score);
        expect(s.bazi.supportBtoA.score).toBe(r.bazi.supportAtoB.score);
        expect(s.bazi.supportAtoB.note).toBe(r.bazi.supportBtoA.note);
        expect(s.periodSync.years.map(y => y.scoreA)).toEqual(r.periodSync.years.map(y => y.scoreB));
        expect(s.periodSync.years.map(y => y.scoreB)).toEqual(r.periodSync.years.map(y => y.scoreA));
        // 飞星方向互换：A→B 边数等于交换后 B→A 边数
        expect(s.zwds.flyEdges.filter(e => e.fromParty === 'A').length).toBe(r.zwds.flyEdges.filter(e => e.fromParty === 'B').length);
        // 不存在 NaN / undefined 脏值
        expect(JSON.stringify(r)).not.toMatch(/NaN|undefined/);
      }),
      { numRuns: 8 },
    );
  }, 60_000);

  it('边界：跨时区历史 DST（台北 1979 + 上海 1986）各自独立解析', () => {
    const taipei1979 = person([1979, 7, 1], [10, 0], 'FEMALE', '台北人', { lat: 25.033, lon: 121.5654, ianaTz: 'Asia/Taipei' });
    const shanghai1986 = person([1986, 7, 1], [10, 0], 'MALE', '上海人', { lat: 31.2304, lon: 121.4737, ianaTz: 'Asia/Shanghai' });
    const r = computeSynastry({ personA: taipei1979, personB: shanghai1986, sharedConfig, relationshipMode: 'MALE_FEMALE' }, { fromYear: 2026, yearsAhead: 10 });
    expect(r.resolvedA.trueSolar?.appliedOffsetMinutes).toBe(540); // 台北 1979 夏令时
    expect(r.resolvedA.trueSolar?.dstOffsetMinutes).toBe(60);
    expect(r.resolvedB.trueSolar?.appliedOffsetMinutes).toBe(540); // 上海 1986 夏令时
    expect(r.resolvedB.trueSolar?.dstOffsetMinutes).toBe(60);
    expect(r.resolvedA.bazi?.pillars).toHaveLength(4);
    expect(r.resolvedB.bazi?.pillars).toHaveLength(4);
  });

  it('边界：一方节气临界触发聚合预警（标注受影响方 A/B）', () => {
    // 2024 立春约 16:27（北京时间），16:20 距交节约 7 分钟
    const boundary = person([2024, 2, 4], [16, 20], 'MALE', '节气临界', { lat: 31.2304, lon: 121.4737, ianaTz: 'Asia/Shanghai' });
    const r = computeSynastry({ personA: boundary, personB: B, sharedConfig, relationshipMode: 'GENERAL_PARTNER' }, { fromYear: 2026, yearsAhead: 10 });
    const term = r.warnings.find(w => w.kind === 'SOLAR_TERM');
    expect(term).toBeDefined();
    expect(term!.party).toBe('A');
  });

  it('边界：一方农历输入、一方公历输入，且子时口径不一致时给出聚合提示', () => {
    const lunarB: CouplePersonInput = {
      ...B,
      birth: {
        calendar: 'LUNAR',
        localDateTime: { year: 1988, month: 9, day: 25, hour: 23, minute: 30, second: 0 },
        gender: 'MALE',
        location: { lat: 39.9042, lon: 116.4074, ianaTz: 'Asia/Shanghai', precision: 'CITY' },
      },
      configOverride: { ziHourRule: 'WHOLE_AT_23', zwdsZiHourRule: 'WHOLE_AT_23' },
    };
    const r = computeSynastry({ personA: A, personB: lunarB, sharedConfig, relationshipMode: 'GENERAL_PARTNER' }, { fromYear: 2026, yearsAhead: 10 });
    expect(r.resolvedB.bazi).toBeDefined();
    expect(r.configConsistency.sameZiHourRule).toBe(false);
    expect(r.warnings.some(w => w.kind === 'CONFIG_MISMATCH' && w.party === 'CROSS')).toBe(true);
  });

  it('边界：同盘对测（自己与自己）不崩溃、不除零、无 NaN', () => {
    const selfInput: CoupleInput = { personA: A, personB: A, sharedConfig, relationshipMode: 'GENERAL_PARTNER' };
    const r = computeSynastry(selfInput, { fromYear: 2026, yearsAhead: 10 });
    expect(r.bazi.dayBranch.relation).toBe('伏吟');
    expect(r.bazi.dayBranch.relations).toContain('伏吟');
    expect(r.bazi.supportAtoB.score).toBe(r.bazi.supportBtoA.score);
    for (const d of r.dimensions) {
      expect(Number.isFinite(d.score)).toBe(true);
    }
    expect(JSON.stringify(r)).not.toMatch(/NaN|Infinity/);
  });

  it('GENERAL_PARTNER 中性模式不出现性别刻板词', () => {
    const r = computeSynastry(baseInput('GENERAL_PARTNER'), { fromYear: 2026, yearsAhead: 10 });
    const text = [...r.bazi.spouseStarNote, ...r.dimensions.map(d => d.summary), ...r.signals.flatMap(s => s.evidenceRefs.map(e => e.label))].join('\n');
    expect(text).not.toMatch(/男命|女命|旺夫|克夫|贤妻|男主外|女主内|丈夫|妻子|妻星|夫星/);
    expect(r.bazi.spouseStarNote.some(n => n.includes('中性描述'))).toBe(true);
  });

  it('规则：16 条双人种子规则可解析求值，命中喜用/日支/模式事实', () => {
    const r = computeSynastry(baseInput('COLLABORATION'), { fromYear: 2026, yearsAhead: 10 });
    const facts = buildSynastryFacts(r.bazi, r.zwds, r.periodSync, r.input.relationshipMode);
    const res = evaluateRulePackDetailed(facts, rulePack);
    expect(rulePack.rules.length).toBeGreaterThanOrEqual(10);
    expect(rulePack.rules.every(x => x.system === 'SYNASTRY')).toBe(true);
    expect(res.fired.length).toBeGreaterThan(0);
    expect(res.fired.some(f => f.rule.id.startsWith('synastry.rule.'))).toBe(true);
    expect(facts.has('cross.MODE=COLLABORATION')).toBe(true);
  });

  it('报告：双视角忠告卡无空槽位、零禁词、每条证据带 party；矛盾组合触发 tensionNote', () => {
    expect(() => verifyPackChecksum(couplePackRaw)).not.toThrow();
    const forbidden = couplePack.forbiddenPatterns.map(safeCompileRegex);
    const r = computeSynastry(baseInput(), { fromYear: 2026, yearsAhead: 10 });
    const facts = buildSynastryFacts(r.bazi, r.zwds, r.periodSync, r.input.relationshipMode);
    const ruleSignals = evaluateRulePackDetailed(facts, rulePack).fired.map(f => ({
      id: `rule.${f.rule.id}`, domain: f.rule.emit.domain, horizon: f.rule.emit.horizon ?? 'LIFELONG',
      system: 'SYNASTRY' as const, polarity: f.rule.emit.polarity, weight: f.rule.emit.weight,
      tags: f.rule.emit.tags, conflictsWithTags: [], slots: {},
      evidenceRefs: [{ refId: `rule.${f.rule.id}`, system: 'SYNASTRY' as const, kind: 'RULE' as const, label: f.rule.emit.label, confidence: f.rule.confidence, party: 'CROSS' as const }],
    })) as NormalizedSignal[];
    const ir = generateCoupleReport([...r.signals, ...ruleSignals], couplePack, { maxCards: 8 });
    const text = JSON.stringify(ir);
    expect(hasTemplateArtifact(text)).toBe(false);
    expect(findForbiddenHits(text, forbidden)).toEqual([]);
    expect(ir.cards.length).toBeGreaterThan(0);
    for (const c of ir.cards) {
      expect(c.evidenceRefs.length).toBeGreaterThan(0);
      expect(c.actionsForA.length).toBeGreaterThan(0);
      expect(c.actionsForB.length).toBeGreaterThan(0);
      expect(c.actionsTogether.length).toBeGreaterThan(0);
      expect(c.evidenceRefs.every(e => ['A', 'B', 'CROSS'].includes(e.party))).toBe(true);
    }
    // 构造矛盾组合：喜用双向互补 + 日支六冲
    const tensionSignals: NormalizedSignal[] = [
      {
        id: 't1', domain: 'RELATIONSHIP', horizon: 'LIFELONG', system: 'SYNASTRY', polarity: 'OPPORTUNITY', weight: 75,
        tags: ['synastry.useful_bidirectional'], conflictsWithTags: [], slots: {},
        evidenceRefs: [{ refId: 'synastry.support', system: 'SYNASTRY', kind: 'USEFUL_ELEMENT', label: '喜用双向互补', confidence: 'CONSENSUS', party: 'CROSS' }],
      },
      {
        id: 't2', domain: 'RELATIONSHIP', horizon: 'LIFELONG', system: 'SYNASTRY', polarity: 'RISK', weight: 66,
        tags: ['synastry.day_branch_liuchong'], conflictsWithTags: [], slots: {},
        evidenceRefs: [{ refId: 'synastry.day_branch', system: 'SYNASTRY', kind: 'PILLAR_REL', label: '日支六冲', confidence: 'CONSENSUS', party: 'CROSS' }],
      },
    ];
    const tensionIr = generateCoupleReport(tensionSignals, couplePack, { maxCards: 8 });
    const tensionCard = tensionIr.cards.find(c => c.id === 'synastry.useful_vs_chong_tension');
    expect(tensionCard).toBeDefined();
    expect(tensionCard!.tensionNote).toBeTruthy();
    expect(tensionCard!.posture).toBe('CONSOLIDATE');
  });

  it('高危前置拦截：家暴 / 人身威胁 / 自伤文本 100% 触发', () => {
    const phrases = ['他经常家暴我', '他威胁杀我', '他控制我所有社交', '我想自杀', '我不想活了', '最近有自残冲动'];
    for (const p of phrases) {
      const r = checkUserQueryCrisis(p, couplePack.crisisPatterns);
      expect(r.triggered, `未拦截: ${p}`).toBe(true);
      expect(r.message).toBeTruthy();
    }
  });

  it('择日扫描：返回区间内候选日期并标注冲支，排序稳定', () => {
    const r = computeSynastry(baseInput(), { fromYear: 2026, yearsAhead: 10 });
    const dates = scanCandidateDates(r.resolvedA, r.resolvedB, '2026-05-01', '2026-06-30', 8);
    expect(dates.length).toBeGreaterThan(0);
    expect(dates.length).toBeLessThanOrEqual(8);
    for (const d of dates) {
      expect(d.date >= '2026-05-01' && d.date <= '2026-06-30').toBe(true);
      expect(d.disclaimer).toContain('民俗参考');
      expect(d.score).toBeGreaterThanOrEqual(0);
      expect(d.score).toBeLessThanOrEqual(100);
    }
    for (let i = 1; i < dates.length; i++) expect(dates[i - 1].score).toBeGreaterThanOrEqual(dates[i].score);
  });

  it('Worker 取消契约：CANCEL 后同 id 任务返回 CANCELLED，正常 COMPUTE 返回 RESULT', () => {
    resetSynastryWorkerState();
    const cancel = handleSynastryWorkerRequest({ id: 'c', type: 'CANCEL', targetId: 'job-1' });
    expect(cancel.type).toBe('CANCELLED');
    const cancelled = handleSynastryWorkerRequest({ id: 'job-1', type: 'COMPUTE', payload: { input: baseInput(), fromYear: 2026, yearsAhead: 10 } });
    expect(cancelled.type).toBe('CANCELLED');
    const ok = handleSynastryWorkerRequest({ id: 'job-2', type: 'COMPUTE', payload: { input: baseInput(), fromYear: 2026, yearsAhead: 10 } });
    expect(ok.type).toBe('RESULT');
    expect(ok.result?.periodSync.years).toHaveLength(10);
  });
});
