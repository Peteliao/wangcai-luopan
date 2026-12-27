import Dexie, { type Table } from 'dexie';
import type { LifeDomain } from '../../core-report/src/schema';
import type { BirthInput } from '../../core-time/src/birth-input';
import type { CoupleInput } from '../../core-synastry/src/types';

export interface BoundaryWarningSnapshot {
  kind: string;
  deltaMinutes?: number;
  thresholdMinutes?: number;
  suggestion: string;
}

export interface SavedProfile {
  id: string;
  schemaVersion: number;
  createdAt: string;
  updatedAt: string;
  input: BirthInput;
  configSnapshot: Record<string, unknown>;
  boundaryWarnings: BoundaryWarningSnapshot[];
  versions: {
    engineVersion: string;
    calendarVersion: string;
    rulePackVersion: string;
    dictVersion?: string;
    contentPackVersion: string;
  };
  cachedResultSnapshot?: unknown;
  feedbackNotes?: Array<{ date: string; domain: LifeDomain; note: string; helpfulness?: 1 | 2 | 3 }>;
}

export interface SavedCoupleProfile {
  id: string;
  schemaVersion: number;
  createdAt: string;
  updatedAt: string;
  /** 双人输入快照（内嵌双方 BirthInput；可带 profileId 关联单人存档） */
  inputSnapshot: CoupleInput;
  configSnapshot: Record<string, unknown>;
  boundaryWarnings: Array<{ party: 'A' | 'B' | 'CROSS'; kind: string; suggestion: string; deltaMinutes?: number; thresholdMinutes?: number }>;
  versions: {
    engineVersion: string;
    calendarVersion: string;
    synastryVersion: string;
    rulePackVersion: string;
    contentPackVersion: string;
    dictVersion?: string;
  };
  cachedResultSnapshot?: unknown;
  feedbackNotes?: Array<{ date: string; topic: string; note: string; helpfulness?: 1 | 2 | 3 }>;
}

class ArmiloomDB extends Dexie {
  profiles!: Table<SavedProfile, string>;
  coupleProfiles!: Table<SavedCoupleProfile, string>;
  constructor() {
    super('armiloom-local');
    this.version(1).stores({ profiles: 'id, updatedAt' });
    // v2：新增双人合盘独立表，不影响既有 profiles
    this.version(2).stores({ profiles: 'id, updatedAt', coupleProfiles: 'id, updatedAt' });
  }
}

let dbInstance: ArmiloomDB | null = null;
function db(): ArmiloomDB {
  if (!dbInstance) dbInstance = new ArmiloomDB();
  return dbInstance;
}

export function isStorageAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

export async function saveProfile(profile: SavedProfile): Promise<void> {
  if (!isStorageAvailable()) {
    const key = `armiloom.profile.${profile.id}`;
    localStorage.setItem(key, JSON.stringify(profile));
    return;
  }
  await db().profiles.put(profile);
}

export async function listProfiles(): Promise<SavedProfile[]> {
  if (!isStorageAvailable()) {
    const out: SavedProfile[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('armiloom.profile.')) {
        try { out.push(JSON.parse(localStorage.getItem(k)!) as SavedProfile); } catch { /* ignore */ }
      }
    }
    return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  return db().profiles.orderBy('updatedAt').reverse().toArray();
}

export async function deleteProfile(id: string): Promise<void> {
  if (!isStorageAvailable()) {
    localStorage.removeItem(`armiloom.profile.${id}`);
    return;
  }
  await db().profiles.delete(id);
}

export async function appendFeedback(id: string, note: NonNullable<SavedProfile['feedbackNotes']>[number]): Promise<void> {
  if (!isStorageAvailable()) {
    const key = `armiloom.profile.${id}`;
    const raw = localStorage.getItem(key);
    if (!raw) return;
    const target = JSON.parse(raw) as SavedProfile;
    target.feedbackNotes = [...(target.feedbackNotes ?? []), note];
    target.updatedAt = new Date().toISOString();
    localStorage.setItem(key, JSON.stringify(target));
    return;
  }
  // 单条 rw 事务内按主键读取并回写，避免读全表后覆盖并发写入导致丢数据
  await db().transaction('rw', db().profiles, async () => {
    const target = await db().profiles.get(id);
    if (!target) return;
    target.feedbackNotes = [...(target.feedbackNotes ?? []), note];
    target.updatedAt = new Date().toISOString();
    await db().profiles.put(target);
  });
}

/* ===================== 版本差异体验（架构方案 §七） ===================== */

export interface VersionFieldDiff {
  field: string;
  label: string;
  saved: string;
  current: string;
}

export interface VersionDiffResult {
  changed: boolean;
  fields: VersionFieldDiff[];
}

const VERSION_LABELS: Record<keyof SavedProfile['versions'], string> = {
  engineVersion: '引擎版本',
  calendarVersion: '历法版本',
  rulePackVersion: '规则包版本',
  dictVersion: '取名字库版本',
  contentPackVersion: '语料包版本',
};

/** 比较历史命例快照版本与当前运行版本，返回差异字段（用于“按旧版快照查看 / 按新版重算并高亮差异”） */
export function diffProfileVersions(saved: SavedProfile['versions'], current: SavedProfile['versions']): VersionDiffResult {
  const fields: VersionFieldDiff[] = [];
  for (const key of Object.keys(VERSION_LABELS) as Array<keyof SavedProfile['versions']>) {
    const a = saved[key] ?? '';
    const b = current[key] ?? '';
    if (a !== b) fields.push({ field: key, label: VERSION_LABELS[key], saved: a || '—', current: b || '—' });
  }
  return { changed: fields.length > 0, fields };
}

export interface ReportSnapshotDiff {
  addedDomains: string[];
  removedDomains: string[];
  addedCards: string[];
  removedCards: string[];
  summaryChanged: boolean;
}

/** 比较旧快照与新版重算报告，输出新增/消失的领域与卡片标题 */
export function diffReportSnapshots(oldReport: unknown, newReport: unknown): ReportSnapshotDiff {
  const extract = (r: unknown) => {
    const rep = (r ?? {}) as { executiveSummary?: string; domainSections?: Array<{ domain: string; cards?: Array<{ headline?: string }> }> };
    const domains = new Map<string, string[]>();
    for (const s of rep.domainSections ?? []) {
      domains.set(s.domain, (s.cards ?? []).map(c => c.headline ?? ''));
    }
    return { summary: rep.executiveSummary ?? '', domains };
  };
  const a = extract(oldReport);
  const b = extract(newReport);
  const cardsOf = (m: Map<string, string[]>) => new Set([...m.values()].flat());
  const aCards = cardsOf(a.domains);
  const bCards = cardsOf(b.domains);
  return {
    addedDomains: [...b.domains.keys()].filter(d => !a.domains.has(d)),
    removedDomains: [...a.domains.keys()].filter(d => !b.domains.has(d)),
    addedCards: [...bCards].filter(c => !aCards.has(c)),
    removedCards: [...aCards].filter(c => !bCards.has(c)),
    summaryChanged: a.summary !== b.summary,
  };
}


/* ===================== 双人合盘存档（SavedCoupleProfile，独立于 SavedProfile） ===================== */

export async function saveCoupleProfile(profile: SavedCoupleProfile): Promise<void> {
  if (!isStorageAvailable()) {
    localStorage.setItem(`armiloom.couple.${profile.id}`, JSON.stringify(profile));
    return;
  }
  await db().coupleProfiles.put(profile);
}

export async function listCoupleProfiles(): Promise<SavedCoupleProfile[]> {
  if (!isStorageAvailable()) {
    const out: SavedCoupleProfile[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('armiloom.couple.')) {
        try { out.push(JSON.parse(localStorage.getItem(k)!) as SavedCoupleProfile); } catch { /* ignore */ }
      }
    }
    return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  return db().coupleProfiles.orderBy('updatedAt').reverse().toArray();
}

export async function deleteCoupleProfile(id: string): Promise<void> {
  if (!isStorageAvailable()) {
    localStorage.removeItem(`armiloom.couple.${id}`);
    return;
  }
  await db().coupleProfiles.delete(id);
}

export async function appendCoupleFeedback(
  id: string,
  note: NonNullable<SavedCoupleProfile['feedbackNotes']>[number],
): Promise<void> {
  if (!isStorageAvailable()) {
    const key = `armiloom.couple.${id}`;
    const raw = localStorage.getItem(key);
    if (!raw) return;
    const target = JSON.parse(raw) as SavedCoupleProfile;
    target.feedbackNotes = [...(target.feedbackNotes ?? []), note];
    target.updatedAt = new Date().toISOString();
    localStorage.setItem(key, JSON.stringify(target));
    return;
  }
  await db().transaction('rw', db().coupleProfiles, async () => {
    const target = await db().coupleProfiles.get(id);
    if (!target) return;
    target.feedbackNotes = [...(target.feedbackNotes ?? []), note];
    target.updatedAt = new Date().toISOString();
    await db().coupleProfiles.put(target);
  });
}

const COUPLE_VERSION_LABELS: Record<keyof SavedCoupleProfile['versions'], string> = {
  engineVersion: '引擎版本',
  calendarVersion: '历法版本',
  synastryVersion: '合盘模块版本',
  rulePackVersion: '规则包版本',
  contentPackVersion: '合盘语料包版本',
  dictVersion: '取名字库版本',
};

/** 双人存档版本差异（用于「查看历史快照 / 用新版重算并对比」） */
export function diffCoupleVersions(
  saved: SavedCoupleProfile['versions'],
  current: SavedCoupleProfile['versions'],
): VersionDiffResult {
  const fields: VersionFieldDiff[] = [];
  for (const key of Object.keys(COUPLE_VERSION_LABELS) as Array<keyof SavedCoupleProfile['versions']>) {
    const a = saved[key] ?? '';
    const b = current[key] ?? '';
    if (a !== b) fields.push({ field: key, label: COUPLE_VERSION_LABELS[key], saved: a || '—', current: b || '—' });
  }
  return { changed: fields.length > 0, fields };
}
