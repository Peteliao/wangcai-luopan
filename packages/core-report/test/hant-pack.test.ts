import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { ContentPackSchema } from '../src/schema';
import { verifyPackChecksum, computePackChecksum } from '../src/checksum';
import { generateReport } from '../src/synthesizer';
import { findForbiddenHits, safeCompileRegex, hasTemplateArtifact } from '../src/safety';

const hansRaw = JSON.parse(readFileSync(new URL('../data/sample-content-pack.json', import.meta.url), 'utf8'));
const hantRaw = JSON.parse(readFileSync(new URL('../data/sample-content-pack-hant.json', import.meta.url), 'utf8'));

describe('语料包 v0.4：禁词覆盖扩展 + zh-Hant 语料包', () => {
  it('两个语料包均通过 Zod 校验与 SHA-256 校验和', () => {
    const hans = ContentPackSchema.parse(hansRaw);
    const hant = ContentPackSchema.parse(hantRaw);
    expect(() => verifyPackChecksum(hansRaw)).not.toThrow();
    expect(() => verifyPackChecksum(hantRaw)).not.toThrow();
    expect(hant.locale).toBe('zh-Hant');
    expect(hans.forbiddenPatterns.length).toBeGreaterThanOrEqual(7);
    expect(computePackChecksum(hansRaw)).toBe(hans.checksumSha256);
  });

  it('简体禁词表覆盖 8 类禁断：克害/注定/改运商品/医疗/荐股/诉讼', () => {
    const pack = ContentPackSchema.parse(hansRaw);
    const regexes = pack.forbiddenPatterns.map(safeCompileRegex);
    const samples = [
      '你克夫克妻', '命中注定离婚', '血光之灾', '购买开光符', '付费法事改运', '包治百病', '无需就医',
      '稳赚不赔', '推荐买入', '抄底必赚', '官司必胜', '保证胜诉', '擅自减药',
    ];
    for (const s of samples) {
      expect(findForbiddenHits(s, regexes).length, `未拦截：${s}`).toBeGreaterThan(0);
    }
  });

  it('zh-Hant 语料包可生成繁体报告且无空槽位、无禁词', () => {
    const pack = ContentPackSchema.parse(hantRaw);
    const regexes = pack.forbiddenPatterns.map(safeCompileRegex);
    const signals = [{
      id: 's1', domain: 'CAREER' as const, horizon: 'LIFELONG' as const, system: 'BAZI' as const,
      polarity: 'OPPORTUNITY' as const, weight: 60, tags: ['bazi.shang_guan_pei_yin'], conflictsWithTags: [], slots: {},
      evidenceRefs: [{ refId: 'rule.career', system: 'BAZI' as const, kind: 'RULE' as const, label: '傷官配印', confidence: 'CONSENSUS' as const }],
    }, {
      id: 's2', domain: 'WEALTH' as const, horizon: 'DECADE' as const, system: 'BAZI' as const,
      polarity: 'OPPORTUNITY' as const, weight: 70, tags: ['wealth.opportunity'], conflictsWithTags: [], slots: {},
      evidenceRefs: [{ refId: 'rule.wealth', system: 'BAZI' as const, kind: 'RULE' as const, label: '財星透顯', confidence: 'CONSENSUS' as const }],
    }, {
      id: 's3', domain: 'WEALTH' as const, horizon: 'DECADE' as const, system: 'ZWDS' as const,
      polarity: 'RISK' as const, weight: 60, tags: ['wealth.partner_leak'], conflictsWithTags: [], slots: {},
      evidenceRefs: [{ refId: 'zwds.wealth', system: 'ZWDS' as const, kind: 'SIHUA' as const, label: '財帛宮見煞', confidence: 'CONSENSUS' as const }],
    }];
    const ir = generateReport(signals, pack);
    expect(ir.contentPackVersion).toContain('core-default-hant');
    expect(ir.domainSections.length).toBeGreaterThanOrEqual(2);
    const text = JSON.stringify(ir);
    expect(hasTemplateArtifact(text)).toBe(false);
    expect(findForbiddenHits(text, regexes)).toEqual([]);
    expect(ir.domainSections.some(s => s.title.includes('事業') || s.title.includes('財務'))).toBe(true);
  });
});
