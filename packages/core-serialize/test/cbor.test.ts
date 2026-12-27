import { describe, expect, it } from 'vitest';
import { cborEncode, cborDecode, encodeShare, decodeShare, validateAiOutput } from '../src/index';
import type { ReportIR } from '../../core-report/src/schema';

describe('CBOR 分享编码与 AI 输出校验', () => {
  it('CBOR 往返：字符串 / 整数 / 浮点 / 布尔 / null / 嵌套数组对象', () => {
    const value = {
      title: '定朔仪 Armiloom',
      count: 42,
      big: 1234567890,
      neg: -7,
      ratio: 0.75,
      ok: true,
      none: null,
      list: [1, '二', false, { deep: ['甲', '乙'] }],
    };
    const bytes = cborEncode(value);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(cborDecode(bytes)).toEqual(value);
  });

  it('分享令牌使用 c1. 前缀，脱敏且往返一致', () => {
    const ir = {
      contentPackVersion: 'core-default-hans@0.4.0',
      style: 'MODERN_PLAIN',
      executiveSummary: '整体节奏宜蓄力。',
      domainSections: [{
        domain: 'CAREER', title: '事业', posture: 'BUILD', crossSystemStatus: 'SINGLE', narrative: '稳步积累。',
        cards: [{
          id: 'c1', domain: 'CAREER', horizon: 'LIFELONG', posture: 'BUILD', headline: '靠专业建立壁垒',
          observation: '观察', actionsDo: ['先完成再完美'], actionsAvoid: ['避免情绪化'], crossSystemStatus: 'SINGLE', score: 800,
          evidenceRefs: [{ refId: 'secret.ref', system: 'BAZI', kind: 'RULE', label: '证据', confidence: 'CONSENSUS' }],
        }],
      }],
      actionChecklist: [],
      skippedCards: [],
      safetyDisclaimer: '免责声明',
    } as unknown as ReportIR;
    const token = encodeShare(ir);
    expect(token.startsWith('c1.')).toBe(true);
    expect(token).not.toContain('secret.ref');
    const decoded = decodeShare(token) as { domainSections: Array<{ cards: Array<Record<string, unknown>> }> };
    expect(decoded.domainSections[0].cards[0]).not.toHaveProperty('evidenceRefs');
    expect(decoded.domainSections[0].cards[0].headline).toBe('靠专业建立壁垒');
  });

  it('AI 输出校验拒绝伪造 refId 与恐吓词', () => {
    const allowed = new Set(['bazi.shang_guan_pei_yin']);
    const bad = validateAiOutput('命中 [ref:fake.ref] 你注定离婚', allowed, [/注定离婚/u]);
    expect(bad.ok).toBe(false);
    expect(bad.hallucinatedRefs).toContain('fake.ref');
    expect(bad.forbiddenHits.length).toBe(1);
    const good = validateAiOutput('依据 [ref:bazi.shang_guan_pei_yin] 先完成小闭环', allowed, [/注定离婚/u]);
    expect(good.ok).toBe(true);
  });
});

import {
  collectCoupleEvidenceRefIds, collectCoupleEvidenceParties, buildCoupleAiPrompt,
  encodeCoupleShare, decodeCoupleShare,
} from '../src/index';
import type { CoupleReportIR } from '../../core-report/src/synastry-schema';

describe('双人合盘分享与 AI 引用校验', () => {
  const coupleIr: CoupleReportIR = {
    contentPackVersion: 'core-synastry-default-hans@0.1.0',
    style: 'MODERN_PLAIN',
    executiveSummary: '整体倾向平衡经营。',
    cards: [{
      id: 'synastry.useful_bidirectional',
      domain: 'RELATIONSHIP', horizon: 'LIFELONG', posture: 'ADVANCE',
      headline: '双方五行互补', observation: '观察文本', tensionNote: '张力说明',
      actionsForA: ['A 先倾听'], actionsForB: ['B 给反馈'], actionsTogether: ['每月对齐一次'], actionsAvoid: ['避免替对方决定'],
      score: 800,
      evidenceRefs: [
        { refId: 'synastry.support.a2b', system: 'SYNASTRY', kind: 'USEFUL_ELEMENT', label: 'A→B 支持', confidence: 'CONSENSUS', party: 'A' },
        { refId: 'synastry.day_branch', system: 'SYNASTRY', kind: 'PILLAR_REL', label: '日支六合', confidence: 'CONSENSUS', party: 'CROSS' },
      ],
    }],
    actionChecklist: [], skippedCards: [], safetyDisclaimer: '免责声明', heuristicNote: '启发式参考，非确定预测',
  };

  it('收集证据 id 与 party 映射，Prompt 明确区分 A/B/CROSS', () => {
    expect([...collectCoupleEvidenceRefIds(coupleIr)].sort()).toEqual(['synastry.day_branch', 'synastry.support.a2b']);
    expect(collectCoupleEvidenceParties(coupleIr)['synastry.support.a2b']).toEqual(['A']);
    const prompt = buildCoupleAiPrompt(coupleIr, '我们准备结婚');
    expect(prompt).toContain('party');
    expect(prompt).toContain('A / B / CROSS');
    expect(prompt).toContain('我们准备结婚');
    expect(prompt).toContain('不得虚构');
  });

  it('双人脱敏分享：cp1. 前缀，隐去姓名/出生信息，仅保留忠告结构与证据标签', () => {
    const token = encodeCoupleShare(coupleIr);
    expect(token.startsWith('cp1.')).toBe(true);
    const decoded = decodeCoupleShare(token) as { cards: Array<{ actionsForA: string[]; evidence: Array<{ party: string }> }> };
    expect(decoded.cards[0].actionsForA).toEqual(['A 先倾听']);
    expect(decoded.cards[0].evidence[0].party).toBe('A');
    expect(JSON.stringify(decoded)).not.toContain('1990-06-15');
    expect(() => decodeCoupleShare('not-a-couple-token')).toThrow(/INVALID_COUPLE_SHARE_TOKEN/);
  });

  it('双人 AI 输出校验拦截伪造引用与挑拨词', () => {
    const allowed = collectCoupleEvidenceRefIds(coupleIr);
    const forbidden = [/必须分手/u, /克夫/u];
    const bad = validateAiOutput('依据 [ref:fake.ref] 你们必须分手，命理相克', allowed, forbidden);
    expect(bad.ok).toBe(false);
    expect(bad.hallucinatedRefs).toContain('fake.ref');
    expect(bad.forbiddenHits.length).toBeGreaterThan(0);
    const good = validateAiOutput('依据 [ref:synastry.support.a2b] 建议 A 先倾听', allowed, forbidden);
    expect(good.ok).toBe(true);
  });
});
