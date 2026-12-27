import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { saveProfile, listProfiles, deleteProfile, appendFeedback, isStorageAvailable, type SavedProfile } from '../src';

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

beforeEach(() => {
  (globalThis as { localStorage?: unknown }).localStorage = new FakeLocalStorage();
});

afterEach(() => {
  (globalThis as { localStorage?: unknown }).localStorage = original;
});

const profile = (id: string, updatedAt: string): SavedProfile => ({
  id,
  schemaVersion: 1,
  createdAt: updatedAt,
  updatedAt,
  input: {
    calendar: 'GREGORIAN',
    localDateTime: { year: 1990, month: 6, day: 15, hour: 8, minute: 30, second: 0 },
    gender: 'FEMALE',
    location: { lat: 31.2304, lon: 121.4737, ianaTz: 'Asia/Shanghai', precision: 'CITY' },
  },
  configSnapshot: { useTrueSolar: true },
  boundaryWarnings: [],
  versions: {
    engineVersion: '0.1.0-demo',
    calendarVersion: 'tyme4ts@1.5.7+cal-1',
    rulePackVersion: 'seed-0.1.0',
    contentPackVersion: 'core-default-hans@0.2.0',
  },
});

describe('core-storage', () => {
  it('reports storage availability without throwing', () => {
    expect(typeof isStorageAvailable()).toBe('boolean');
  });

  it('saves and lists profiles newest first', async () => {
    await saveProfile(profile('a', '2026-01-01T00:00:00.000Z'));
    await saveProfile(profile('b', '2026-02-01T00:00:00.000Z'));
    const all = await listProfiles();
    expect(all).toHaveLength(2);
    expect(all[0].id).toBe('b');
  });

  it('deletes a profile', async () => {
    await saveProfile(profile('a', '2026-01-01T00:00:00.000Z'));
    await deleteProfile('a');
    expect(await listProfiles()).toHaveLength(0);
  });

  it('appends feedback notes to a stored profile', async () => {
    await saveProfile(profile('a', '2026-01-01T00:00:00.000Z'));
    await appendFeedback('a', { date: '2026-01-02', domain: 'WEALTH', note: '财帛忠告贴合实际', helpfulness: 3 });
    const [stored] = await listProfiles();
    expect(stored.feedbackNotes).toHaveLength(1);
    expect(stored.feedbackNotes?.[0].domain).toBe('WEALTH');
  });

  it('ignores feedback for unknown profiles', async () => {
    await appendFeedback('missing', { date: '2026-01-02', domain: 'WEALTH', note: 'x' });
    expect(await listProfiles()).toHaveLength(0);
  });
});
