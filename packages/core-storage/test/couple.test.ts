import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import {
  saveCoupleProfile, listCoupleProfiles, deleteCoupleProfile, appendCoupleFeedback, diffCoupleVersions,
  type SavedCoupleProfile,
} from '../src';

class FakeLocalStorage {
  private map = new Map<string, string>();
  get length(): number { return this.map.size; }
  key(i: number): string | null { return [...this.map.keys()][i] ?? null; }
  getItem(k: string): string | null { return this.map.get(k) ?? null; }
  setItem(k: string, v: string): void { this.map.set(k, v); }
  removeItem(k: string): void { this.map.delete(k); }
  clear(): void { this.map.clear(); }
}
const original = (globalThis as { localStorage?: unknown }).localStorage;
beforeEach(() => { (globalThis as { localStorage?: unknown }).localStorage = new FakeLocalStorage(); });
afterEach(() => { (globalThis as { localStorage?: unknown }).localStorage = original; });

const couple = (id: string, updatedAt: string): SavedCoupleProfile => ({
  id, schemaVersion: 1, createdAt: updatedAt, updatedAt,
  inputSnapshot: {
    personA: { name: '甲', gender: 'FEMALE', birth: { calendar: 'GREGORIAN', localDateTime: { year: 1990, month: 6, day: 15, hour: 8, minute: 30, second: 0 }, gender: 'FEMALE', location: { lat: 31.23, lon: 121.47, ianaTz: 'Asia/Shanghai', precision: 'CITY' } } },
    personB: { name: '乙', gender: 'MALE', birth: { calendar: 'GREGORIAN', localDateTime: { year: 1988, month: 11, day: 3, hour: 20, minute: 10, second: 0 }, gender: 'MALE', location: { lat: 39.9, lon: 116.4, ianaTz: 'Asia/Shanghai', precision: 'CITY' } } },
    sharedConfig: { useTrueSolar: true, trueSolarAffectsDate: true },
    relationshipMode: 'GENERAL_PARTNER',
  },
  configSnapshot: { relationshipMode: 'GENERAL_PARTNER' },
  boundaryWarnings: [],
  versions: {
    engineVersion: '0.2.0', calendarVersion: 'tyme4ts@1.5.7+cal-1', synastryVersion: '0.1.0',
    rulePackVersion: 'synastry-seed-0.1.0', contentPackVersion: 'core-synastry-default-hans@0.1.0',
  },
  cachedResultSnapshot: { executiveSummary: '旧版快照' },
});

describe('core-storage · SavedCoupleProfile（独立集合，不影响 SavedProfile）', () => {
  it('保存 / 列出 / 删除双人存档', async () => {
    await saveCoupleProfile(couple('c1', '2026-01-01T00:00:00.000Z'));
    await saveCoupleProfile(couple('c2', '2026-02-01T00:00:00.000Z'));
    const all = await listCoupleProfiles();
    expect(all.map(p => p.id)).toEqual(['c2', 'c1']);
    await deleteCoupleProfile('c2');
    expect(await listCoupleProfiles()).toHaveLength(1);
  });

  it('追加双人复盘笔记并保留历史快照', async () => {
    await saveCoupleProfile(couple('c1', '2026-01-01T00:00:00.000Z'));
    await appendCoupleFeedback('c1', { date: '2026-03-01', topic: 'COMMUNICATION', note: '冷静期约定有效', helpfulness: 3 });
    const [stored] = await listCoupleProfiles();
    expect(stored.feedbackNotes).toHaveLength(1);
    expect(stored.feedbackNotes?.[0].topic).toBe('COMMUNICATION');
    expect(stored.cachedResultSnapshot).toEqual({ executiveSummary: '旧版快照' });
  });

  it('按主键追加笔记不覆盖同库其它双人存档', async () => {
    await saveCoupleProfile(couple('c1', '2026-01-01T00:00:00.000Z'));
    await saveCoupleProfile(couple('c2', '2026-02-01T00:00:00.000Z'));
    await appendCoupleFeedback('c1', { date: '2026-03-01', topic: 'FINANCE', note: '预算表已共享', helpfulness: 2 });
    await appendCoupleFeedback('c1', { date: '2026-03-02', topic: 'TIMING', note: '错峰决策', helpfulness: 3 });
    const all = await listCoupleProfiles();
    expect(all.find(p => p.id === 'c1')?.feedbackNotes).toHaveLength(2);
    expect(all.find(p => p.id === 'c2')?.feedbackNotes).toBeUndefined();
  });

  it('版本差异：列出合盘模块/语料包等变化字段', () => {
    const saved = couple('c1', '2026-01-01T00:00:00.000Z').versions;
    const current = { ...saved, synastryVersion: '0.2.0', contentPackVersion: 'core-synastry-default-hans@0.2.0' };
    const diff = diffCoupleVersions(saved, current);
    expect(diff.changed).toBe(true);
    expect(diff.fields.map(f => f.field).sort()).toEqual(['contentPackVersion', 'synastryVersion']);
  });
});
