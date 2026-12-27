import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { computeAll, type BirthForm } from '../apps/web/src/engine';
import { computeSynastry, type CoupleInput, type CouplePersonInput } from '../packages/core-synastry/src/index';
import { computeZwds } from '../packages/core-zwds/src/index';
import { collectZwdsFacts } from '../packages/core-rules/src/facts';
import { parseRulePack } from '../packages/core-rules/src/loader';
import { checkUserQueryCrisis } from '../packages/core-report/src/safety';
import type { NormalizedSignal } from '../packages/core-report/src/schema';
import { generateVerdictSlip, slipCorpus } from '../packages/core-report/src/slip-engine';
import { buildBaziSynastry, computePeriodSync, handleSynastryWorkerRequest, resetSynastryWorkerState } from '../packages/core-synastry/src/index';
import { isCancelledByState } from '../packages/core-synastry/src/worker';
import { applyRulePack } from '../packages/core-rules/src/apply';
import { evaluateRulePackDetailed } from '../packages/core-rules/src/evaluator';
import { cborDecode, cborEncode } from '../packages/core-serialize/src/cbor';
import {
  assertSafeAiEndpoint, callByokAi, callCoupleByokAi,
  checkCouplePartyCitations, collectEvidenceRefIds,
} from '../packages/core-serialize/src/index';

const baseForm: BirthForm = {
  calendar: 'GREGORIAN', date: '1990-06-15', time: '08:30', lunarLeap: false, gender: 'FEMALE',
  cityId: 'shanghai', lat: 31.2304, lon: 121.4737, ianaTz: 'Asia/Shanghai', precision: 'CITY',
  useTrueSolar: true, trueSolarAffectsDate: true, dstFold: 0,
  ziHourRule: 'SPLIT_23_00', lateZiStemRule: 'LATE_STEM', luckStartMethod: '3D_1Y', yearDivide: 'LI_CHUN',
  style: 'MODERN_PLAIN', locale: 'zh-Hans', zwdsLunarOrigin: 'BEIJING_UTC8', zwdsZiHourRule: 'SPLIT_23_00',
  surname: '', givenName: '', generationChar: '', avoidChars: '', namingMode: 'PERSONAL', brandPrefix: '',
};

const sharedConfig = {
  useTrueSolar: true, trueSolarAffectsDate: true, dstFold: 0 as const,
  yearDivide: 'LI_CHUN' as const, ziHourRule: 'SPLIT_23_00' as const, lateZiStemRule: 'LATE_STEM' as const,
  luckStartMethod: '3D_1Y' as const, zwdsLunarOrigin: 'BEIJING_UTC8' as const, zwdsZiHourRule: 'SPLIT_23_00' as const,
};

interface Case {
  name: string;
  date: string;
  time: string;
  gender: 'MALE' | 'FEMALE';
  cityId: string;
  lat: number;
  lon: number;
  ianaTz: string;
  override?: Partial<BirthForm>;
}

const CASES: Case[] = [
  {
    name: '纽约出生（立春前约 2 小时，UTC+8 与当地日期不同）',
    date: '2024-02-04', time: '01:30', gender: 'FEMALE', cityId: 'newyork',
    lat: 40.7128, lon: -74.006, ianaTz: 'America/New_York',
    override: { ziHourRule: 'WHOLE_AT_00', zwdsZiHourRule: 'SPLIT_23_00' },
  },
  {
    name: '台北 1979 夏令时',
    date: '1979-07-01', time: '10:00', gender: 'FEMALE', cityId: 'taipei',
    lat: 25.033, lon: 121.5654, ianaTz: 'Asia/Taipei',
  },
  {
    name: '喀什 00:30（真太阳时跨前一日）',
    date: '2024-05-02', time: '00:30', gender: 'MALE', cityId: 'kashgar',
    lat: 39.4704, lon: 75.9898, ianaTz: 'Asia/Shanghai',
  },
  {
    name: '喀什 00:30 且 trueSolarAffectsDate=false（禁止缝合时辰）',
    date: '2024-05-02', time: '00:30', gender: 'MALE', cityId: 'kashgar',
    lat: 39.4704, lon: 75.9898, ianaTz: 'Asia/Shanghai',
    override: { useTrueSolar: true, trueSolarAffectsDate: false },
  },
];

function toCouplePerson(c: Case): CouplePersonInput {
  const [year, month, day] = c.date.split('-').map(Number);
  const [hour, minute] = c.time.split(':').map(Number);
  return {
    name: c.name, gender: c.gender,
    birth: {
      calendar: 'GREGORIAN',
      localDateTime: { year, month, day, hour, minute, second: 0 },
      gender: c.gender,
      location: { lat: c.lat, lon: c.lon, ianaTz: c.ianaTz, precision: 'CITY' },
    },
    configOverride: c.override ? {
      ...(c.override.ziHourRule ? { ziHourRule: c.override.ziHourRule } : {}),
      ...(c.override.zwdsZiHourRule ? { zwdsZiHourRule: c.override.zwdsZiHourRule } : {}),
      ...(c.override.useTrueSolar !== undefined ? { useTrueSolar: c.override.useTrueSolar } : {}),
      ...(c.override.trueSolarAffectsDate !== undefined ? { trueSolarAffectsDate: c.override.trueSolarAffectsDate } : {}),
    } : undefined,
  };
}

describe('第 2 批代码审查 · P0 双轨铁律单/双人一致性', () => {
  for (const c of CASES) {
    it(`${c.name}：computeAll 与 computeSynastry.resolvedA 四柱与紫微盘完全一致`, () => {
      const form: BirthForm = {
        ...baseForm,
        date: c.date, time: c.time, gender: c.gender, cityId: c.cityId,
        lat: c.lat, lon: c.lon, ianaTz: c.ianaTz,
        ...c.override,
      };
      const single = computeAll(form);
      expect(single.error).toBeUndefined();
      const partner: CouplePersonInput = {
        name: '对照方', gender: 'MALE',
        birth: {
          calendar: 'GREGORIAN',
          localDateTime: { year: 1990, month: 6, day: 15, hour: 8, minute: 30, second: 0 },
          gender: 'MALE',
          location: { lat: 31.2304, lon: 121.4737, ianaTz: 'Asia/Shanghai', precision: 'CITY' },
        },
      };
      const input: CoupleInput = {
        personA: toCouplePerson(c), personB: partner,
        sharedConfig, relationshipMode: 'GENERAL_PARTNER',
      };
      const syn = computeSynastry(input, { fromYear: 2026, yearsAhead: 10 });
      const resolved = syn.resolvedA;
      expect(resolved.error).toBeUndefined();

      const pillarsOf = (pillars: Array<{ stem: string; branch: string }>) => pillars.map(p => `${p.stem}${p.branch}`);
      expect(pillarsOf(resolved.bazi!.pillars)).toEqual(pillarsOf(single.bazi!.pillars));
      expect(resolved.effectiveCivil).toEqual(single.effectiveCivil);
      expect(resolved.calendar).toEqual(single.calendar);
      expect(resolved.zwds).toEqual(single.zwds);
      expect(resolved.warnings).toEqual(single.trueSolar?.boundaryWarnings ?? []);
    });
  }
});

describe('第 2 批代码审查 · P0 紫微「生年忌入命」与「命宫自化忌」拆分', () => {
  it('生年忌入命不再误标为命宫自化忌，且仅由命宫 BACKWARD + SELF_HUA 边触发自化忌', async () => {

    const chart = computeZwds({ year: 1990, month: 6, day: 15, hour: 8, minute: 30, second: 0 }, 'FEMALE', 2026);
    const ming = chart.palaces.find(p => p.name === '命宫')!;
    ming.majorStars[0].mutagen = '忌';
    const f1 = collectZwdsFacts(chart);
    expect(f1.has('zwds.natal_ji_in_ming')).toBe(true);
    expect(f1.has('zwds.ming_self_hua_ji')).toBe(false);

    const mkEdge = (over: Record<string, unknown>) => ({
      id: 'e1', from: ming.earthlyBranch, to: ming.earthlyBranch, layer: 'NATAL',
      huaType: '忌', direction: 'BACKWARD', priority: 90, conditionFlags: ['NATAL', 'SELF_HUA', 'IS_MING'],
      ...over,
    });
    const flyFor = (edges: unknown[]) => ({ edges, jiToJiChains: [], luFollowsJi: [], crossLayerEdges: [] }) as never;

    expect(collectZwdsFacts(chart, flyFor([mkEdge({ huaType: '禄' })])).has('zwds.ming_self_hua_ji')).toBe(false);
    expect(collectZwdsFacts(chart, flyFor([mkEdge({ direction: 'FORWARD' })])).has('zwds.ming_self_hua_ji')).toBe(false);
    expect(collectZwdsFacts(chart, flyFor([mkEdge({ conditionFlags: ['NATAL', 'IS_MING'] })])).has('zwds.ming_self_hua_ji')).toBe(false);
    const f2 = collectZwdsFacts(chart, flyFor([mkEdge({})]));
    expect(f2.has('zwds.ming_self_hua_ji')).toBe(true);
    expect(f2.has('zwds.natal_ji_in_ming')).toBe(true);

    const pack = parseRulePack(readFileSync(new URL('../packages/core-rules/data/seed-rules.json', import.meta.url), 'utf8'));
    const selfRule = pack.rules.find(r => r.id === 'zwds.pattern.ming_self_hua_ji')!;
    expect(selfRule.when.op === 'hasTag' && selfRule.when.tag).toBe('zwds.ming_self_hua_ji');
    expect(selfRule.emit.label).toContain('自化忌');
    const contentPack = JSON.parse(readFileSync(new URL('../packages/core-report/data/sample-content-pack.json', import.meta.url), 'utf8'));
    const card = contentPack.cards.find((c: { id: string }) => c.id === 'core_self.zwds_ming_self_hua_ji');
    expect(card.trigger.requiredTags).toContain('zwds.pattern.ming_self_hua_ji');
    expect(card.styleVariants.MODERN_PLAIN.headline).toContain('自化忌');
    expect(card.styleVariants.MODERN_PLAIN.observation).toContain('生年忌入命');
  });
});

describe('第 2 批代码审查 · P0 安全加固', () => {
  it('CBOR 解码拦截原型污染键、超限深度/容器/字节与尾随字节', async () => {
    const cborText = (s: string) => cborEncode(s);
    const mapWithKey = (key: string) => new Uint8Array([0xa1, ...cborText(key), 0x01]);
    for (const key of ['__proto__', 'constructor', 'prototype']) {
      expect(() => cborDecode(mapWithKey(key))).toThrow(/CBOR_FORBIDDEN_KEY/);
    }
    // 深嵌套 33 层数组：最大深度 32
    let deep = new Uint8Array([0x80]);
    for (let i = 0; i < 33; i++) deep = new Uint8Array([0x81, ...deep]);
    expect(() => cborDecode(deep)).toThrow(/CBOR_DEPTH_EXCEEDED/);
    // 数组头声明 10001 项
    const tooMany = new Uint8Array([0x9a, 0x00, 0x00, 0x27, 0x11]);
    expect(() => cborDecode(tooMany)).toThrow(/CBOR_CONTAINER_LEN_EXCEEDED/);
    // 尾随字节
    expect(() => cborDecode(new Uint8Array([0x01, 0x02]))).toThrow(/CBOR_TRAILING_BYTES/);
    // 输入字节超限
    expect(() => cborDecode(new Uint8Array(100), { maxByteLen: 50 })).toThrow(/CBOR_BYTE_LEN_EXCEEDED/);
    expect(cborDecode(cborEncode({ ok: true, n: 3 }))).toEqual({ ok: true, n: 3 });
  });

  it('内置危机拦截覆盖家暴/人身威胁/强制控制，且端点校验仅放行 https 与本地 http', async () => {
    for (const q of ['他经常家暴我', '他威胁要杀我', '他强制控制我所有社交', '他们限制我人身自由']) {
      const r = checkUserQueryCrisis(q);
      expect(r.triggered, q).toBe(true);
      expect(r.category).toBe('SEVERE_CRISIS');
    }
    expect(checkUserQueryCrisis('今天事业运势如何').triggered).toBe(false);
    expect(() => assertSafeAiEndpoint('https://api.example.com/v1/chat/completions')).not.toThrow();
    expect(() => assertSafeAiEndpoint('http://localhost:11434/v1/chat/completions')).not.toThrow();
    expect(() => assertSafeAiEndpoint('http://127.0.0.1:8080/api')).not.toThrow();
    expect(() => assertSafeAiEndpoint('http://api.example.com/v1')).toThrow(/UNSAFE_AI_ENDPOINT/);
    expect(() => assertSafeAiEndpoint('ftp://example.com')).toThrow(/UNSAFE_AI_ENDPOINT/);
  });

  it('parseRulePack 在 migrate/checksum 之前拦截 __proto__；collectEvidenceRefIds 包含 ir.slips', async () => {
    const polluted = `{"__proto__":{"hacked":true},"schemaVersion":1,"packId":"x","version":"1","checksumSha256":"${'0'.repeat(64)}","rules":[]}`;
    expect(() => parseRulePack(polluted)).toThrow(/FORBIDDEN_KEY:__proto__/);
    const ir = {
      domainSections: [], actionChecklist: [],
      slips: [{
        evidenceRefs: [{ refId: 'slip.ref.top' }],
        poemLines: [
          { evidenceRefs: [{ refId: 'slip.ref.line1' }] },
          { evidenceRefs: [{ refId: 'slip.ref.line2' }] },
        ],
      }],
    } as never;
    expect([...collectEvidenceRefIds(ir)].sort()).toEqual(['slip.ref.line1', 'slip.ref.line2', 'slip.ref.top']);
  });

  it('callByokAi / callCoupleByokAi 防御性危机拦截、端点校验与 party 一致性核验', async () => {
    const cfg = { endpoint: 'https://api.example.com/v1/chat/completions', apiKey: 'k', model: 'm' };
    const ir = {
      contentPackVersion: 'v', style: 'MODERN_PLAIN', executiveSummary: '',
      domainSections: [], actionChecklist: [], skippedCards: [], safetyDisclaimer: '',
    } as never;
    const coupleEvidence = [
      { refId: 'ref.a', system: 'SYNASTRY', kind: 'RULE', label: 'A', confidence: 'CONSENSUS', party: 'A' },
      { refId: 'ref.b', system: 'SYNASTRY', kind: 'RULE', label: 'B', confidence: 'CONSENSUS', party: 'B' },
    ];
    const coupleIr = {
      contentPackVersion: 'v', style: 'MODERN_PLAIN', executiveSummary: '',
      cards: [], actionChecklist: [], skippedCards: [], safetyDisclaimer: '', heuristicNote: '',
      slips: [],
      evidenceRefs: coupleEvidence,
    } as never;
    (coupleIr as { cards: unknown[] }).cards = [{
      id: 'c', domain: 'RELATIONSHIP', horizon: 'LIFELONG', posture: 'ADVANCE',
      headline: '', observation: '', tensionNote: '', actionsForA: [], actionsForB: [],
      actionsTogether: [], actionsAvoid: [], evidenceRefs: coupleEvidence,
    }];
    expect((await callByokAi(cfg, ir, '他家暴我，帮我分析', [], 'offline')).error).toBe('AI_CRISIS_BLOCKED');
    expect((await callCoupleByokAi(cfg, coupleIr, '他威胁杀我', [], 'offline')).error).toBe('AI_CRISIS_BLOCKED');
    expect((await callByokAi({ ...cfg, endpoint: 'http://evil.example.com' }, ir, '正常背景', [], 'offline')).error).toBe('UNSAFE_AI_ENDPOINT');

    expect(checkCouplePartyCitations('对 A 建议多倾听 [ref:ref.b]', coupleIr)).toContain('ref.b:A');
    expect(checkCouplePartyCitations('对 A 建议多倾听 [ref:ref.a]', coupleIr)).toEqual([]);
    const crossIr = {
      contentPackVersion: 'v', style: 'MODERN_PLAIN', executiveSummary: '',
      cards: [{
        id: 'c', domain: 'RELATIONSHIP', horizon: 'LIFELONG', posture: 'ADVANCE',
        headline: '', observation: '', tensionNote: '', actionsForA: [], actionsForB: [],
        actionsTogether: [], actionsAvoid: [],
        evidenceRefs: [{ refId: 'ref.cross', system: 'SYNASTRY', kind: 'RULE', label: 'C', confidence: 'CONSENSUS', party: 'CROSS' }],
      }],
      actionChecklist: [], skippedCards: [], safetyDisclaimer: '', heuristicNote: '',
      slips: [],
    } as never;
    expect(checkCouplePartyCitations('对 A 建议多倾听 [ref:ref.cross]', crossIr)).toEqual([]);

    const stubFetch = (async () => new Response(
      JSON.stringify({ choices: [{ message: { content: '对 A 建议多倾听 [ref:ref.b]' } }] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    )) as typeof fetch;
    const mismatch = await callCoupleByokAi(cfg, coupleIr, '我想更了解相处节奏', [], 'offline', undefined, stubFetch);
    expect(mismatch.ok).toBe(false);
    expect(mismatch.error).toBe('AI_PARTY_MISMATCH');
    expect(mismatch.text).toBe('offline');

    const okFetch = (async () => new Response(
      JSON.stringify({ choices: [{ message: { content: '对 A 建议多倾听 [ref:ref.a]' } }] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    )) as typeof fetch;
    const ok = await callCoupleByokAi(cfg, coupleIr, '我想更了解相处节奏', [], 'offline', undefined, okFetch);
    expect(ok.ok).toBe(true);
  });
});

describe('第 2 批代码审查 · P0 批签引擎与句库', () => {
  const sig = (id: string, tags: string[], horizon: NormalizedSignal['horizon'] = 'LIFELONG', refIds: string[] = [`ref.${id}`]): NormalizedSignal => ({
    id, domain: 'RELATIONSHIP', horizon, system: 'SYNASTRY', polarity: 'NEUTRAL', weight: 50,
    tags, conflictsWithTags: [], slots: {},
    evidenceRefs: refIds.map(refId => ({ refId, system: 'SYNASTRY', kind: 'RULE', label: `依据 ${refId}`, confidence: 'CONSENSUS' })),
  });

  it('evidenceForLine 先排序再截断：A/B 信号交换顺序后逐句证据完全一致', () => {
    const base = [sig('s1', ['bazi.resource_heavy'], 'LIFELONG', ['ref.z', 'ref.a', 'ref.m']), sig('s2', ['wealth.opportunity'])];
    for (const scope of ['NATAL', 'RELATIONSHIP', 'ANNUAL', 'COUPLE_ANNUAL'] as const) {
      const a = generateVerdictSlip(scope, { contentPackVersion: 'v', actionChecklist: [] } as never, base);
      const b = generateVerdictSlip(scope, { contentPackVersion: 'v', actionChecklist: [] } as never, [...base].reverse());
      expect(b.poemLines.map(l => l.evidenceRefs)).toEqual(a.poemLines.map(l => l.evidenceRefs));
      for (const line of a.poemLines) {
        const keys = line.evidenceRefs.map(e => e.refId);
        expect(keys).toEqual([...keys].sort());
        expect(keys.length).toBeLessThanOrEqual(2);
      }
    }
  });

  it('跨信号张力：冲与互补分属两条信号时关系签仍体现 TENSION', () => {
    const signals = [
      sig('a', ['synastry.useful_bidirectional']),
      sig('b', ['synastry.day_branch_liuchong']),
    ];
    const slip = generateVerdictSlip('RELATIONSHIP', { contentPackVersion: 'v', actionChecklist: [] } as never, signals);
    expect(slip.signTitle).toBe('磨合见真');
  });

  it('NATAL / RELATIONSHIP 总签不受 ANNUAL / MONTHLY 信号影响，ANNUAL 随流年变化', () => {
    const base = [sig('n1', ['bazi.resource_heavy']), sig('r1', ['synastry.day_branch_liuhe'])];
    const annual = [
      sig('y2026', ['bazi.pattern.flow_year_conflict'], 'ANNUAL', ['ref.2026']),
      sig('m2026', ['timing.flow_change_active'], 'MONTHLY', ['ref.month']),
    ];
    const ir = { contentPackVersion: 'v', actionChecklist: [] } as never;
    for (const scope of ['NATAL', 'RELATIONSHIP'] as const) {
      const a = generateVerdictSlip(scope, ir, base);
      const b = generateVerdictSlip(scope, ir, [...base, ...annual]);
      expect(b.deterministicSeed).toBe(a.deterministicSeed);
      expect(b.poemLines.map(l => l.text)).toEqual(a.poemLines.map(l => l.text));
      expect(b.signTitle).toBe(a.signTitle);
    }
    const annualA = generateVerdictSlip('ANNUAL', ir, [...base, annual[0]], { currentYear: 2026 });
    const annualB = generateVerdictSlip('ANNUAL', ir, [...base, annual[1]], { currentYear: 2027 });
    expect(annualA.deterministicSeed).not.toBe(annualB.deterministicSeed);
  });

  it('安全终审只看可见文案：内部 refId 含禁词不误触发，可见禁词按内置常量兜底不崩溃', () => {
    const ir = { contentPackVersion: 'v', actionChecklist: [] } as never;
    const tricky = generateVerdictSlip('ANNUAL', ir, [sig('x', ['bazi.pressure'], 'LIFELONG', ['下下签', 'ref.ok'])]);
    expect(tricky.poemLines.every(l => l.evidenceRefs.some(e => e.refId === '下下签'))).toBe(true);
    const visibleBad = generateVerdictSlip('ANNUAL', ir, [sig('x', ['bazi.pressure'])], { boundaryNote: '大凶' });
    expect(visibleBad.poemLines.map(l => l.text)).toEqual(['稳步开局守本长', '细水长流意自扬', '先核边界再落子', '从容推进自安常']);
  });

  it('繁体禁词覆盖全部 4 种 scope', () => {
    const ir = { contentPackVersion: 'v', actionChecklist: [] } as never;
    for (const scope of ['NATAL', 'ANNUAL', 'RELATIONSHIP', 'COUPLE_ANNUAL'] as const) {
      const slip = generateVerdictSlip(scope, ir, [sig('x', ['bazi.resource_heavy'])], {
        locale: 'zh-Hant', boundaryNote: '克夫',
      });
      expect(slip.boundaryNote).toBe('克夫'); // 边界提示按设计保留原文
      expect(slip.poemLines.map(l => l.text).join('')).not.toContain('克夫');
      expect(slip.signTitle).toBe('穩步守心');
    }
  });

  it('句库全量 hant 字段无简体字，且 ZHUAN 句不撞韵', () => {
    const simplifiedOnly = new Set([...'顺细时渐遥两双并谅谋预杠杆账划']);
    let hantCount = 0;
    const walk = (o: unknown, path: string): void => {
      if (!o || typeof o !== 'object') return;
      for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
        if (k.startsWith('hant') && typeof v === 'string') {
          hantCount++;
          const bad = [...v].filter(c => simplifiedOnly.has(c));
          expect(bad, `${path}.${k} 混入简体字: ${bad.join('')}`).toEqual([]);
        } else walk(v, `${path}.${k}`);
      }
    };
    walk(JSON.parse(readFileSync(new URL('../packages/core-report/data/slip-corpus.json', import.meta.url), 'utf8')), 'corpus');
    expect(hantCount).toBeGreaterThanOrEqual(150);
    for (const scope of ['NATAL', 'ANNUAL', 'RELATIONSHIP', 'COUPLE_ANNUAL'] as const) {
      const vs = slipCorpus.verses.filter(v => v.scope === scope);
      const rhymeEndings = new Set(vs.filter(v => v.role === 'CHENG' || v.role === 'HE').map(v => [...v.text].pop()));
      for (const z of vs.filter(v => v.role === 'ZHUAN')) {
        expect(z.rhymeGroup, z.id).toBeUndefined();
        expect(rhymeEndings.has([...z.text].pop()), `${z.id} 末字撞韵`).toBe(false);
      }
    }
  });
});

describe('第 2 批代码审查 · P1 合盘与规则引擎逻辑修复', () => {
  const mkChart = (pillars: Array<[string, string]>, dayMasterStem: string, strength: 'STRONG' | 'BALANCED' | 'WEAK' = 'STRONG', unfavorable: string[] = []) => ({
    pillars: pillars.map(([stem, branch], i) => ({
      name: (['年柱', '月柱', '日柱', '时柱'] as const)[i],
      stem, branch, stemElement: '木', branchElement: '土', tenGod: '比肩', hiddenStems: [], nayin: '海中金',
    })),
    dayMaster: { stem: dayMasterStem, element: '木' as const },
    elementScores: { 木: 5, 火: 2, 土: 2, 金: 0.5, 水: 1.5 },
    usefulElements: ['火' as const, '土' as const],
    unfavorableElements: unfavorable as never,
    dayMasterStrength: strength,
    luckStart: { years: 3, months: 0, days: 0, startSolar: '1993-01-01', forward: true },
    tenGodCounts: { 比肩: 2 },
  }) as never;

  it('日支伏吟与自刑被保留，且合化不替换原局时干（保留争合判定）', () => {
    const a = mkChart([['乙', '丑'], ['丙', '寅'], ['甲', '辰'], ['己', '巳']], '甲');
    const b = mkChart([['戊', '子'], ['丁', '巳'], ['己', '辰'], ['庚', '申']], '己');
    const r = buildBaziSynastry(a, b, 'GENERAL_PARTNER');
    expect(r.dayBranch.relation).toBe('伏吟');
    expect(r.dayBranch.relations).toEqual(expect.arrayContaining(['伏吟', '相刑']));
    expect(r.dayBranch.note).toContain('自刑');
    // 追加外来己干后 bStem=2 触发争合妒合，不能因替换掉原局时干而误判为 SUCCESS
    expect(r.dayStem.combineStatus).toBe('BOUND');
  });

  it('applyRulePack 保留 SYNASTRY / BOTH 真实 system', () => {
    const base = { schemaVersion: 1 as const, version: '1', checksumSha256: '0'.repeat(64) };
    const rule = (id: string, system: 'BAZI' | 'SYNASTRY' | 'BOTH', schools: string[]) => ({
      id, schemaVersion: 1 as const, system, schools, priority: 10, conflictsWith: [],
      confidence: 'CONSENSUS' as const, source: 'test',
      when: { op: 'hasTag' as const, tag: 'x' },
      emit: { tags: [`tag.${id}`], domain: 'CORE_SELF' as const, polarity: 'NEUTRAL' as const, weight: 10, label: id },
    });
    const res = applyRulePack(new Set(['x']), {
      ...base, packId: 'test',
      rules: [rule('r.bazi', 'BAZI', ['子平']), rule('r.syn', 'SYNASTRY', ['合盘']), rule('r.both', 'BOTH', ['子平'])],
    });
    expect(res.signals.map(s => s.system)).toEqual(['BAZI', 'SYNASTRY', 'BOTH']);
    expect(res.signals[1].evidenceRefs[0].system).toBe('SYNASTRY');
    expect(res.signals[2].evidenceRefs[0].system).toBe('BOTH');
  });

  it('互斥压制按 priority 降序传播且支持 activeSchools / systems 过滤', () => {
    const base = { schemaVersion: 1 as const, version: '1', checksumSha256: '0'.repeat(64), packId: 'test' };
    const rule = (id: string, priority: number, conflictsWith: string[], system: 'BAZI' | 'ZWDS' = 'BAZI', schools: string[] = ['子平']) => ({
      id, schemaVersion: 1 as const, system, schools, priority, conflictsWith,
      confidence: 'CONSENSUS' as const, source: 'test',
      when: { op: 'hasTag' as const, tag: 'x' },
      emit: { tags: [`tag.${id}`], domain: 'CORE_SELF' as const, polarity: 'NEUTRAL' as const, weight: 10, label: id },
    });
    const pack = {
      ...base,
      rules: [rule('a', 900, ['b']), rule('b', 800, ['c']), rule('c', 700, []), rule('d', 600, [], 'ZWDS', ['紫微斗数全书'])],
    };
    const res = evaluateRulePackDetailed(new Set(['x']), pack);
    expect(res.fired.map(f => f.rule.id)).toEqual(['a', 'c', 'd']);
    expect(res.suppressed).toEqual(['b']); // 已压制的 b 不得继续压制 c
    const filtered = evaluateRulePackDetailed(new Set(['x']), pack, {}, { activeSchools: ['紫微斗数全书'], systems: ['ZWDS'] });
    expect(filtered.fired.map(f => f.rule.id)).toEqual(['d']);
  });

  it('周期同步接入忌神与流年十神，十神加减分随日主强弱切换', () => {
    const person = (strength: 'STRONG' | 'WEAK', unfavorable: string[]) => ({
      party: 'A' as const, gender: 'MALE' as const, civil: { year: 1990, month: 1, day: 1, hour: 0, minute: 0, second: 0 },
      effectiveCivil: { year: 1990, month: 1, day: 1, hour: 0, minute: 0, second: 0 },
      bazi: mkChart([['庚', '午'], ['戊', '寅'], ['甲', '子'], ['丙', '寅']], '甲', strength, unfavorable),
      warnings: [], configNotes: [],
    }) as never;
    // 2026 丙午：对甲木日主为食神；2024 甲辰：比肩
    const weak = computePeriodSync(person('WEAK', []), person('WEAK', []), 2024, 2024);
    const strong = computePeriodSync(person('STRONG', []), person('STRONG', []), 2024, 2024);
    expect(weak.years[0].tags).toContain('A:流年比肩');
    expect(weak.years[0].scoreA).toBeGreaterThan(strong.years[0].scoreA); // 身弱喜比肩帮身，身旺忌比劫
    const unfav = computePeriodSync(person('STRONG', ['火', '土']), person('STRONG', ['火', '土']), 2026, 2026);
    const plain = computePeriodSync(person('STRONG', []), person('STRONG', []), 2026, 2026);
    expect(unfav.years[0].tags).toContain('A:忌神');
    expect(unfav.years[0].scoreA).toBeLessThan(plain.years[0].scoreA);
  });

  it('Worker 无 targetId 的 CANCEL 取消此前排队任务；SCAN_DATES 直接解析双方盘面', () => {
    resetSynastryWorkerState();
    const partner = {
      name: '乙', gender: 'MALE' as const,
      birth: {
        calendar: 'GREGORIAN' as const,
        localDateTime: { year: 1988, month: 11, day: 3, hour: 20, minute: 10, second: 0 },
        gender: 'MALE' as const,
        location: { lat: 39.9042, lon: 116.4074, ianaTz: 'Asia/Shanghai', precision: 'CITY' as const },
      },
    };
    const input: CoupleInput = {
      personA: {
        name: '甲', gender: 'FEMALE' as const,
        birth: {
          calendar: 'GREGORIAN' as const,
          localDateTime: { year: 1990, month: 6, day: 15, hour: 8, minute: 30, second: 0 },
          gender: 'FEMALE' as const,
          location: { lat: 31.2304, lon: 121.4737, ianaTz: 'Asia/Shanghai', precision: 'CITY' as const },
        },
      },
      personB: partner, sharedConfig, relationshipMode: 'GENERAL_PARTNER',
    };
    // 序号 1 的任务在 CANCEL（序号 2）之前到达，应被取消；之后的任务不受影响
    expect(handleSynastryWorkerRequest({ id: 'pre1', type: 'UNKNOWN' as never }).type).toBe('ERROR');
    expect(handleSynastryWorkerRequest({ id: 'pre2', type: 'UNKNOWN' as never }).type).toBe('ERROR');
    expect(handleSynastryWorkerRequest({ id: 'cancel-all', type: 'CANCEL' }).cancelledId).toBe('ALL');
    expect(isCancelledByState('queued-1', 1)).toBe(true);
    expect(isCancelledByState('queued-2', 2)).toBe(true);
    expect(isCancelledByState('later', 10)).toBe(false);
    const scan = handleSynastryWorkerRequest({ id: 'after', type: 'SCAN_DATES', payload: { input, fromDate: '2026-05-01', toDate: '2026-05-31', limit: 4 } });
    expect(scan.type).toBe('SCAN_RESULT');
    expect(scan.dates!.length).toBeGreaterThan(0);
    expect(scan.dates!.length).toBeLessThanOrEqual(4);
    // 无冗余全量合盘计算：错误直接来自 resolveSynastryPerson
    const badScan = handleSynastryWorkerRequest({
      id: 'bad', type: 'SCAN_DATES',
      payload: {
        input: { ...input, personB: { ...partner, birth: { ...partner.birth, calendar: 'LUNAR', localDateTime: { year: 1900, month: 13, day: 40, hour: 0, minute: 0, second: 0 } } } },
        fromDate: '2026-05-01', toDate: '2026-05-31',
      },
    });
    expect(badScan.type).toBe('ERROR');
    expect(badScan.error).toContain('PERSON_B_ERROR');
  });
});
