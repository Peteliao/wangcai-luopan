import { useEffect, useMemo, useRef, useState } from 'react';
import { CITIES } from './engine';
import { RadarChart, DualLineChart } from './Charts';
import VerdictSlipCard from './VerdictSlipCard';
import {
  computeSynastry, scanCandidateDates, buildSynastryFacts,
  type CoupleInput, type CouplePersonInput, type RelationshipMode, type RelationshipStage,
  type SynastryResult, type SyncWindowKind,
} from '../../../packages/core-synastry/src/index';
import { parseRulePack, evaluateRulePackDetailed } from '../../../packages/core-rules/src/index';
import {
  CoupleContentPackSchema, generateCoupleReport, verifyPackChecksum, checkUserQueryCrisis,
  generateVerdictSlip, type SlipScope, type NormalizedSignal, type CoupleEvidenceRef,
} from '../../../packages/core-report/src/index';
import {
  saveCoupleProfile, listCoupleProfiles, deleteCoupleProfile, appendCoupleFeedback,
  diffCoupleVersions, listProfiles, type SavedCoupleProfile, type SavedProfile,
} from '../../../packages/core-storage/src/index';
import {
  encodeCoupleShare, decodeCoupleShare, collectCoupleEvidenceRefIds, validateAiOutput, callCoupleByokAi,
  buildCoupleAiPrompt,
} from '../../../packages/core-serialize/src/index';
import couplePackText from '../../../packages/core-report/data/sample-couple-pack.json?raw';
import synastryRulesText from '../../../packages/core-rules/data/synastry-seed-rules.json?raw';
import { useModalDismiss } from './useModalDismiss';

const couplePack = (() => {
  const raw = JSON.parse(couplePackText) as unknown;
  verifyPackChecksum(raw);
  return CoupleContentPackSchema.parse(raw);
})();
const synastryRulePack = parseRulePack(synastryRulesText);

const CURRENT_COUPLE_VERSIONS: SavedCoupleProfile['versions'] = {
  engineVersion: '0.2.0',
  calendarVersion: 'tyme4ts@1.5.7+cal-1',
  synastryVersion: '0.1.0',
  rulePackVersion: `synastry-seed-${synastryRulePack.version}`,
  contentPackVersion: `${couplePack.packId}@${couplePack.version}`,
  dictVersion: 'dict-demo-2',
};

interface PersonForm {
  name: string;
  gender: 'MALE' | 'FEMALE' | 'UNSPECIFIED';
  calendar: 'GREGORIAN' | 'LUNAR';
  date: string;
  time: string;
  lunarLeap: boolean;
  cityId: string;
}

export interface CurrentPersonProp {
  name?: string;
  gender: 'MALE' | 'FEMALE';
  birth: CouplePersonInput['birth'];
}

const DEFAULT_B: PersonForm = {
  name: '周远', gender: 'MALE', calendar: 'GREGORIAN', date: '1988-11-03', time: '20:10', lunarLeap: false, cityId: 'beijing',
};

function parseDT(date: string, time: string) {
  const [y, m, d] = date.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  return { year: y || 2000, month: m || 1, day: d || 1, hour: h || 0, minute: mi || 0, second: 0 };
}

function toPersonInput(f: PersonForm): CouplePersonInput {
  const city = CITIES.find(c => c.id === f.cityId) ?? CITIES[1];
  return {
    name: f.name.trim() || undefined,
    gender: f.gender,
    birth: {
      calendar: f.calendar,
      localDateTime: parseDT(f.date, f.time),
      lunarLeap: f.lunarLeap,
      gender: f.gender === 'FEMALE' ? 'FEMALE' : 'MALE',
      location: { lat: city.lat, lon: city.lon, ianaTz: city.ianaTz, precision: 'CITY' },
    },
  };
}

function fromPersonInput(p: CouplePersonInput, fallbackCity = 'shanghai'): PersonForm {
  const dt = p.birth.localDateTime;
  const p2 = (n: number) => String(n).padStart(2, '0');
  const city = CITIES.find(c => c.ianaTz === p.birth.location.ianaTz && Math.abs(c.lat - p.birth.location.lat) < 0.05 && Math.abs(c.lon - p.birth.location.lon) < 0.05)
    ?? CITIES.find(c => c.ianaTz === p.birth.location.ianaTz) ?? CITIES.find(c => c.id === fallbackCity) ?? CITIES[0];
  return {
    name: p.name ?? '',
    gender: p.gender ?? p.birth.gender,
    calendar: p.birth.calendar,
    date: `${dt.year}-${p2(dt.month)}-${p2(dt.day)}`,
    time: `${p2(dt.hour)}:${p2(dt.minute)}`,
    lunarLeap: p.birth.lunarLeap ?? false,
    cityId: city.id,
  };
}

const WINDOW_LABEL: Record<SyncWindowKind, string> = {
  SYNC_HIGH: '同频高光期',
  ONE_SUPPORT: '一方托底期',
  MUTUAL_PRESSURE: '共同承压期',
  RELATIONSHIP_FOCUS: '关系变动关注窗',
  NEUTRAL: '平稳期',
};
const MODE_LABEL: Record<RelationshipMode, string> = {
  MALE_FEMALE: '传统男女合婚',
  GENERAL_PARTNER: '中性伴侣（不套性别角色）',
  COLLABORATION: '协作 / 合伙',
};
const STAGE_LABEL: Record<RelationshipStage, string> = {
  DATING: '恋爱阶段', CONSIDERING_MARRIAGE: '考虑结婚', MARRIED: '已婚', REBUILD: '关系修复期', CO_PARENTING: '共同育儿',
};
const PARTY_LABEL: Record<string, string> = { A: '甲方 A', B: '乙方 B', CROSS: '双方 CROSS' };

function PersonEditor({ title, value, onChange, current, onUseCurrent }: {
  title: string;
  value: PersonForm;
  onChange: (next: PersonForm) => void;
  current?: CurrentPersonProp;
  onUseCurrent?: () => void;
}) {
  const set = <K extends keyof PersonForm>(k: K, v: PersonForm[K]) => onChange({ ...value, [k]: v });
  return (
    <div className="person-card">
      <div className="person-head">
        <h4>{title}</h4>
        {current && onUseCurrent && <button className="ghost-btn small" onClick={onUseCurrent}>使用左侧当前命例</button>}
      </div>
      <div className="row-2">
        <label className="field"><span>姓名（可选）</span><input value={value.name} maxLength={8} onChange={e => set('name', e.target.value)} /></label>
        <label className="field"><span>性别</span>
          <select value={value.gender} onChange={e => set('gender', e.target.value as PersonForm['gender'])}>
            <option value="FEMALE">女</option>
            <option value="MALE">男</option>
            <option value="UNSPECIFIED">不指定</option>
          </select>
        </label>
      </div>
      <div className="segmented small">
        <button className={value.calendar === 'GREGORIAN' ? 'active' : ''} onClick={() => set('calendar', 'GREGORIAN')}>公历</button>
        <button className={value.calendar === 'LUNAR' ? 'active' : ''} onClick={() => set('calendar', 'LUNAR')}>农历</button>
      </div>
      <div className="row-2">
        <label className="field"><span>出生日期</span><input type="date" value={value.date} onChange={e => set('date', e.target.value)} /></label>
        <label className="field"><span>出生时间</span><input type="time" value={value.time} onChange={e => set('time', e.target.value)} /></label>
      </div>
      {value.calendar === 'LUNAR' && (
        <label className="check-line"><input type="checkbox" checked={value.lunarLeap} onChange={e => set('lunarLeap', e.target.checked)} />闰月</label>
      )}
      <label className="field"><span>出生城市</span>
        <select value={value.cityId} onChange={e => set('cityId', e.target.value)}>
          {Array.from(new Set(CITIES.map(c => c.region))).map(region => (
            <optgroup key={region} label={region}>
              {CITIES.filter(c => c.region === region).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </optgroup>
          ))}
        </select>
      </label>
    </div>
  );
}

export default function SynastryView({ currentPerson }: { currentPerson?: CurrentPersonProp }) {
  const defaultA: PersonForm = useMemo(() => currentPerson ? {
    name: currentPerson.name ?? '',
    gender: currentPerson.gender,
    calendar: currentPerson.birth.calendar,
    date: `${currentPerson.birth.localDateTime.year}-${String(currentPerson.birth.localDateTime.month).padStart(2, '0')}-${String(currentPerson.birth.localDateTime.day).padStart(2, '0')}`,
    time: `${String(currentPerson.birth.localDateTime.hour).padStart(2, '0')}:${String(currentPerson.birth.localDateTime.minute).padStart(2, '0')}`,
    lunarLeap: currentPerson.birth.lunarLeap ?? false,
    cityId: CITIES.find(c => c.ianaTz === currentPerson.birth.location.ianaTz)?.id ?? 'shanghai',
  } : { name: '林青', gender: 'FEMALE', calendar: 'GREGORIAN', date: '1990-06-15', time: '08:30', lunarLeap: false, cityId: 'shanghai' }, [currentPerson]);

  const [formA, setFormA] = useState<PersonForm>(defaultA);
  const [formB, setFormB] = useState<PersonForm>(DEFAULT_B);
  const [mode, setMode] = useState<RelationshipMode>('GENERAL_PARTNER');
  const [stage, setStage] = useState<RelationshipStage>('DATING');
  const [focusTopics, setFocusTopics] = useState<string[]>(['COMMUNICATION', 'FINANCE']);
  const [natalMutagenCross, setNatalMutagenCross] = useState(true);
  const [palaceStemFly, setPalaceStemFly] = useState(false);
  const [starMirror, setStarMirror] = useState(true);
  const [zodiacAuxiliary, setZodiacAuxiliary] = useState(true);
  const [yearsAhead, setYearsAhead] = useState(20);

  const [result, setResult] = useState<SynastryResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [activeRef, setActiveRef] = useState<CoupleEvidenceRef | null>(null);
  const [savedCouple, setSavedCouple] = useState<SavedCoupleProfile[]>([]);
  const [lastSavedId, setLastSavedId] = useState('');
  const [profileView, setProfileView] = useState<{ profile: SavedCoupleProfile; mode: 'OLD' | 'NEW' | null } | null>(null);
  const [shareView, setShareView] = useState<unknown>(null);
  const [dateFrom, setDateFrom] = useState('2026-05-01');
  const [dateTo, setDateTo] = useState('2026-06-30');
  const [candidateDates, setCandidateDates] = useState<ReturnType<typeof scanCandidateDates>>([]);
  const [feedbackTopic, setFeedbackTopic] = useState('COMMUNICATION');
  const [feedbackScore, setFeedbackScore] = useState<1 | 2 | 3>(2);
  const [feedbackNote, setFeedbackNote] = useState('');
  const [feedbackMsg, setFeedbackMsg] = useState('');
  const [notes, setNotes] = useState<NonNullable<SavedCoupleProfile['feedbackNotes']>>([]);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiKey, setAiKey] = useState('');
  const [aiEndpoint, setAiEndpoint] = useState('https://api.openai.com/v1/chat/completions');
  const [aiModel, setAiModel] = useState('gpt-4o-mini');
  const [aiOut, setAiOut] = useState('');
  const [aiStatus, setAiStatus] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const workerRef = useRef<Worker | null>(null);
  const jobRef = useRef('');

  const crisis = useMemo(() => checkUserQueryCrisis(query, couplePack.crisisPatterns), [query]);

  const buildInput = (fa = formA, fb = formB, m = mode): CoupleInput => ({
    personA: toPersonInput(fa),
    personB: toPersonInput(fb),
    sharedConfig: {
      useTrueSolar: true, trueSolarAffectsDate: true, dstFold: 0, yearDivide: 'LI_CHUN',
      ziHourRule: 'SPLIT_23_00', lateZiStemRule: 'LATE_STEM', luckStartMethod: '3D_1Y',
      zwdsLunarOrigin: 'BEIJING_UTC8', zwdsZiHourRule: 'SPLIT_23_00',
    },
    relationshipMode: m,
    context: { stage, focusTopics: focusTopics as never[] },
    options: { natalMutagenCross, palaceStemFly, starMirror, zodiacAuxiliary },
  });

  const applyResult = (res: SynastryResult) => {
    setResult(res);
    setCandidateDates([]);
    setShareView(null);
  };

  const runCompute = (inputOverride?: CoupleInput) => {
    const input = inputOverride ?? buildInput();
    setError('');
    setLoading(true);
    const id = `syn-${Date.now()}`;
    jobRef.current = id;
    const fallback = () => {
      try {
        applyResult(computeSynastry(input, { fromYear: new Date().getFullYear(), yearsAhead }));
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
      setLoading(false);
    };
    try {
      if (!workerRef.current) {
        workerRef.current = new Worker(new URL('./synastry.worker.ts', import.meta.url), { type: 'module' });
      }
      const w = workerRef.current;
      w.onmessage = (e: MessageEvent) => {
        const res = e.data as { id: string; type: string; result?: SynastryResult; error?: string };
        if (res.id !== jobRef.current) return;
        setLoading(false);
        if (res.type === 'RESULT' && res.result) applyResult(res.result);
        else if (res.type === 'CANCELLED') { /* 已取消 */ }
        else setError(res.error ?? 'SYNASTRY_WORKER_ERROR');
      };
      w.onerror = () => { workerRef.current?.terminate(); workerRef.current = null; fallback(); };
      w.postMessage({ id, type: 'COMPUTE', payload: { input, fromYear: new Date().getFullYear(), yearsAhead } });
    } catch {
      fallback();
    }
  };

  useEffect(() => {
    void listCoupleProfiles().then(setSavedCouple).catch(() => undefined);
    try {
      const m = window.location.hash.match(/^#couple=(.+)$/);
      if (m) setShareView(decodeCoupleShare(decodeURIComponent(m[1])));
    } catch { /* 忽略无效分享码 */ }
    return () => { workerRef.current?.terminate(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cancelCompute = () => {
    if (workerRef.current && jobRef.current) {
      workerRef.current.postMessage({ id: 'cancel', type: 'CANCEL', targetId: jobRef.current });
    }
    jobRef.current = '';
    setLoading(false);
  };

  const ruleFired = useMemo(() => {
    if (!result) return [];
    const facts = buildSynastryFacts(result.bazi, result.zwds, result.periodSync, result.input.relationshipMode);
    return evaluateRulePackDetailed(facts, synastryRulePack).fired;
  }, [result]);

  const combinedSignals = useMemo<NormalizedSignal[]>(() => {
    if (!result) return [];
    const ruleSignals: NormalizedSignal[] = ruleFired.map(f => ({
      id: `rule.${f.rule.id}`,
      domain: f.rule.emit.domain,
      horizon: f.rule.emit.horizon ?? 'LIFELONG',
      system: 'SYNASTRY',
      polarity: f.rule.emit.polarity,
      weight: f.rule.emit.weight,
      tags: f.rule.emit.tags,
      conflictsWithTags: [],
      slots: {},
      evidenceRefs: [{
        refId: `rule.${f.rule.id}`, system: 'SYNASTRY', kind: 'RULE', label: f.rule.emit.label,
        confidence: f.rule.confidence, party: 'CROSS',
      }],
    }));
    return [...result.signals, ...ruleSignals];
  }, [result, ruleFired]);

  const report = useMemo(() => {
    if (!result) return null;
    const boundaryNotice = result.warnings.length > 0
      ? `定盘提示：${result.warnings.map(w => `[${PARTY_LABEL[w.party]}] ${w.suggestion}`).join(' ')}`
      : undefined;
    return generateCoupleReport(combinedSignals, couplePack, {
      boundaryNotice, maxCards: 8, maxChecklist: 5,
      slipContext: {
        currentYear: new Date().getFullYear(),
        dimensions: result.dimensions.map(d => ({ key: d.key, score: d.score })),
        boundaryNote: boundaryNotice,
        locale: result.input.sharedConfig.locale ?? 'zh-Hans',
      },
    });
  }, [result, combinedSignals]);

  const handleSave = async (): Promise<string> => {
    if (!result || !report) return '';
    const now = new Date().toISOString();
    const id = lastSavedId || `couple-${Date.now()}`;
    const existing = savedCouple.find(p => p.id === id);
    const profile: SavedCoupleProfile = {
      id,
      schemaVersion: 1,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      inputSnapshot: result.input,
      configSnapshot: { relationshipMode: mode, stage, focusTopics, yearsAhead, palaceStemFly, natalMutagenCross },
      boundaryWarnings: result.warnings,
      versions: { ...CURRENT_COUPLE_VERSIONS },
      cachedResultSnapshot: { report, dimensions: result.dimensions, periodSyncSummary: result.periodSync.summary },
      feedbackNotes: existing?.feedbackNotes,
    };
    await saveCoupleProfile(profile);
    setSavedCouple(await listCoupleProfiles());
    setLastSavedId(id);
    setNotes(existing?.feedbackNotes ?? []);
    return id;
  };

  const handleLoad = (p: SavedCoupleProfile) => {
    setFormA(fromPersonInput(p.inputSnapshot.personA));
    setFormB(fromPersonInput(p.inputSnapshot.personB));
    setMode(p.inputSnapshot.relationshipMode);
    setLastSavedId(p.id);
    setNotes(p.feedbackNotes ?? []);
    setProfileView({ profile: p, mode: null });
    runCompute(p.inputSnapshot);
  };

  const handleShare = () => {
    if (!report) return;
    const token = encodeCoupleShare(report);
    const url = `${window.location.origin}${window.location.pathname}#couple=${token}`;
    navigator.clipboard?.writeText(url).then(
      () => setFeedbackMsg('双人脱敏分享链接已复制（不含姓名、生日与地点）'),
      () => setFeedbackMsg('剪贴板不可用'),
    );
  };

  const submitFeedback = async () => {
    if (!feedbackNote.trim()) { setFeedbackMsg('请先填写复盘内容'); return; }
    const id = await handleSave();
    if (!id) return;
    const entry = { date: new Date().toISOString().slice(0, 10), topic: feedbackTopic, note: feedbackNote.trim(), helpfulness: feedbackScore };
    await appendCoupleFeedback(id, entry);
    setNotes(prev => [...prev, entry]);
    setFeedbackNote('');
    setFeedbackMsg('已写入双人复盘笔记（本机）');
  };

  const handleScanDates = () => {
    if (!result) return;
    setCandidateDates(scanCandidateDates(result.resolvedA, result.resolvedB, dateFrom, dateTo, 10));
  };

  const handleAi = async () => {
    if (!report || crisis.triggered) return;
    if (!aiKey.trim()) { setAiStatus('请填写 API Key（仅保存在当前标签页 sessionStorage）'); return; }
    setAiLoading(true);
    setAiStatus('正在调用 AI…');
    try { sessionStorage.setItem('armiloom.byok.session', JSON.stringify({ endpoint: aiEndpoint, model: aiModel, apiKey: aiKey })); } catch { /* ignore */ }
    const offline = report.cards.map(c => `· ${c.headline}\n  A：${c.actionsForA.join('；')}\n  B：${c.actionsForB.join('；')}\n  共同：${c.actionsTogether.join('；')}`).join('\n');
    const res = await callCoupleByokAi({ endpoint: aiEndpoint, apiKey: aiKey.trim(), model: aiModel }, report, query, couplePack.forbiddenPatterns, offline);
    setAiLoading(false);
    setAiOut(res.text);
    setAiStatus(res.ok ? `AI 润色通过引用校验（${res.check?.citedCount ?? 0} 处引用）` : `AI 输出未通过（${res.error}），已回退离线安全文本`);
  };

  const snapshotOld = profileView?.profile.cachedResultSnapshot as { report?: { cards?: Array<{ headline: string }>; executiveSummary?: string } } | undefined;
  const versionDiff = profileView ? diffCoupleVersions(profileView.profile.versions, CURRENT_COUPLE_VERSIONS) : null;
  useModalDismiss(!!activeRef, () => setActiveRef(null));

  return (
    <div className="stack">
      {shareView !== null && (
        <section className="panel share-panel">
          <div className="panel-title"><h3>双人脱敏分享（只读）</h3><button className="ghost-btn small" onClick={() => { setShareView(null); window.history.replaceState(null, '', window.location.pathname); }}>关闭</button></div>
          <pre className="ai-text">{JSON.stringify(shareView, null, 2)}</pre>
        </section>
      )}

      <section className="panel">
        <div className="panel-title">
          <h3>双人合盘 · 夫妻与伴侣组合推算（Synastry）</h3>
          <span className="hint">A/B 各自独立排盘 · 本地计算 · 非宿命论</span>
        </div>
        <div className="syn-persons">
          <PersonEditor title="甲方 A" value={formA} onChange={setFormA} current={currentPerson} onUseCurrent={() => currentPerson && setFormA({
            name: currentPerson.name ?? '', gender: currentPerson.gender, calendar: currentPerson.birth.calendar,
            date: `${currentPerson.birth.localDateTime.year}-${String(currentPerson.birth.localDateTime.month).padStart(2, '0')}-${String(currentPerson.birth.localDateTime.day).padStart(2, '0')}`,
            time: `${String(currentPerson.birth.localDateTime.hour).padStart(2, '0')}:${String(currentPerson.birth.localDateTime.minute).padStart(2, '0')}`,
            lunarLeap: currentPerson.birth.lunarLeap ?? false,
            cityId: CITIES.find(c => c.ianaTz === currentPerson.birth.location.ianaTz)?.id ?? 'shanghai',
          })} />
          <PersonEditor title="乙方 B" value={formB} onChange={setFormB} />
        </div>
        <div className="syn-config">
          <label className="field"><span>关系模式</span>
            <select value={mode} onChange={e => setMode(e.target.value as RelationshipMode)}>
              {Object.entries(MODE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="field"><span>关系阶段</span>
            <select value={stage} onChange={e => setStage(e.target.value as RelationshipStage)}>
              {Object.entries(STAGE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="field"><span>同步时间轴年数</span>
            <select value={yearsAhead} onChange={e => setYearsAhead(Number(e.target.value))}>
              <option value={10}>未来 10 年</option>
              <option value={20}>未来 20 年</option>
              <option value={30}>未来 30 年</option>
            </select>
          </label>
        </div>
        <div className="syn-topics">
          {(['COMMUNICATION', 'FINANCE', 'FAMILY', 'TIMING', 'LIVING', 'PARENTING'] as const).map(t => (
            <label key={t} className="check-line">
              <input type="checkbox" checked={focusTopics.includes(t)} onChange={e => setFocusTopics(prev => e.target.checked ? [...prev, t] : prev.filter(x => x !== t))} />
              {{ COMMUNICATION: '沟通', FINANCE: '财务', FAMILY: '家庭', TIMING: '时机', LIVING: '居住', PARENTING: '育儿' }[t]}
            </label>
          ))}
          <label className="check-line"><input type="checkbox" checked={natalMutagenCross} onChange={e => setNatalMutagenCross(e.target.checked)} />生年四化互入</label>
          <label className="check-line"><input type="checkbox" checked={palaceStemFly} onChange={e => setPalaceStemFly(e.target.checked)} />命/夫宫干飞化（流派有分歧）</label>
          <label className="check-line"><input type="checkbox" checked={starMirror} onChange={e => setStarMirror(e.target.checked)} />神煞互映</label>
          <label className="check-line"><input type="checkbox" checked={zodiacAuxiliary} onChange={e => setZodiacAuxiliary(e.target.checked)} />生肖/纳音弱参考</label>
        </div>
        <div className="query-actions">
          <button className="primary" disabled={loading} onClick={() => runCompute()}>{loading ? '计算中…' : result ? '重新合盘' : '开始双人合盘'}</button>
          {loading && <button className="ghost-btn" onClick={cancelCompute}>取消计算</button>}
          <button className="ghost-btn" onClick={() => { void handleSave(); setFeedbackMsg('已保存双人存档到本机'); }} disabled={!result}>保存双人存档</button>
          <button className="ghost-btn" onClick={handleShare} disabled={!report}>复制脱敏分享链接</button>
          {error && <span className="error-inline">{error}</span>}
        </div>
        <p className="hint">姓名/生日仅保存在本机 IndexedDB；分享链接默认脱敏（不含姓名、生日与地点）。</p>
      </section>

      {profileView && versionDiff && (
        <section className="panel diff-panel">
          <div className="panel-title">
            <h3>双人存档版本核对</h3>
            <button className="ghost-btn small" onClick={() => setProfileView(null)}>关闭</button>
          </div>
          {versionDiff.changed ? (
            <div className="diff-fields">{versionDiff.fields.map(f => <span key={f.field} className="diff-pill">{f.label}：{f.saved} → {f.current}</span>)}</div>
          ) : <p className="hint">版本一致。</p>}
          <div className="query-actions">
            <button className={profileView.mode === 'OLD' ? 'primary' : 'ghost-btn'} onClick={() => setProfileView({ ...profileView, mode: 'OLD' })}>查看历史快照</button>
            <button className={profileView.mode === 'NEW' ? 'primary' : 'ghost-btn'} onClick={() => setProfileView({ ...profileView, mode: 'NEW' })}>用新版重算并对比差异</button>
          </div>
          {profileView.mode === 'OLD' && (
            <pre className="ai-text snapshot-text">{snapshotOld?.report ? `${snapshotOld.report.executiveSummary}\n\n${(snapshotOld.report.cards ?? []).map(c => `· ${c.headline}`).join('\n')}` : '暂无历史快照'}</pre>
          )}
          {profileView.mode === 'NEW' && report && snapshotOld?.report && (
            <div className="snapshot-diff">
              <div><strong>新增忠告卡：</strong>{report.cards.filter(c => !(snapshotOld.report!.cards ?? []).some(o => o.headline === c.headline)).map(c => c.headline).join('；') || '无'}</div>
              <div><strong>不再出现的卡：</strong>{(snapshotOld.report.cards ?? []).filter(o => !report.cards.some(c => c.headline === o.headline)).map(o => o.headline).join('；') || '无'}</div>
            </div>
          )}
        </section>
      )}

      {savedCouple.length > 0 && (
        <section className="panel subtle">
          <div className="panel-title"><h3>本机双人存档</h3><span className="hint">独立于单人命例 · 共 {savedCouple.length} 个</span></div>
          <div className="saved-list horizontal">
            {savedCouple.slice(0, 8).map(p => (
              <div key={p.id} className={`saved-item ${lastSavedId === p.id ? 'active' : ''}`}>
                <button className="saved-load" onClick={() => handleLoad(p)}>
                  <strong>{p.inputSnapshot.personA.name ?? 'A'} × {p.inputSnapshot.personB.name ?? 'B'}</strong>
                  <em>{MODE_LABEL[p.inputSnapshot.relationshipMode]} · {p.updatedAt.slice(0, 10)} · 笔记 {p.feedbackNotes?.length ?? 0}</em>
                </button>
                <button type="button" className="saved-del" aria-label="删除该双人存档" title="删除" onClick={async () => { await deleteCoupleProfile(p.id); setSavedCouple(await listCoupleProfiles()); }}>×</button>
              </div>
            ))}
          </div>
        </section>
      )}

      {!result && !loading && (
        <section className="panel">
          <p className="hint">填写甲乙双方出生信息后点击「开始双人合盘」。也可以先保存单人命例，在「本机双人存档」或上方按钮快速载入。</p>
          <SavedSinglePicker onPick={(p) => {
            const pf = fromPersonInput({ gender: p.input.gender, birth: p.input });
            setFormA(pf);
          }} />
        </section>
      )}

      {result && report && (
        <>
          {result.warnings.length > 0 && (
            <section className="panel">
              <div className="panel-title"><h3>定盘与口径预警（聚合）</h3><span className="hint">标注受影响方 A / B / 双方</span></div>
              <ul className="warning-list">
                {result.warnings.map((w, i) => (
                  <li key={i} className={w.party === 'CROSS' ? 'cross' : ''}>
                    <span className={`party-badge party-${w.party.toLowerCase()}`}>{PARTY_LABEL[w.party]}</span>
                    <span>{w.suggestion}</span>
                  </li>
                ))}
              </ul>
              <p className="hint">{result.configConsistency.note}</p>
            </section>
          )}

          <VerdictSlipCard
            slips={report.slips ?? []}
            forbiddenPatterns={couplePack.forbiddenPatterns}
            isCouple
            currentYear={new Date().getFullYear()}
            onAnnualChange={(scope: SlipScope, year: number) => {
              const y = result.periodSync.years.find(p => p.year === year);
              return generateVerdictSlip(scope, report, combinedSignals, {
                currentYear: year,
                window: y?.window,
                dimensions: result.dimensions.map(d => ({ key: d.key, score: d.score })),
                boundaryNote: report.boundaryNotice,
              });
            }}
          />

          <section className="panel">
            <div className="panel-title"><h3>六维关系画像</h3><span className="hint">禁止单一“合婚总分判死刑” · 每项 0–100 倾向指数</span></div>
            <div className="syn-radar-wrap">
              <RadarChart
                indicators={result.dimensions.map(d => ({ name: {
                  COMPLEMENTARITY: '优势互补', COMMUNICATION: '沟通节奏', EMOTION_SUPPORT: '情绪支持',
                  FINANCE_SYNERGY: '财务协同', FAMILY_BOUNDARY: '家庭边界', TIMING_SYNC: '节奏同步',
                }[d.key], max: 100 }))}
                values={result.dimensions.map(d => d.score)}
                name="关系画像"
                height={300}
              />
              <div className="dimension-grid">
                {result.dimensions.map(d => (
                  <div key={d.key} className="dimension-card">
                    <div className="dimension-top"><strong>{d.label}</strong><span>{d.score}</span></div>
                    <div className="score-bar"><i style={{ width: `${d.score}%` }} /></div>
                    <p>{d.summary}</p>
                  </div>
                ))}
              </div>
            </div>
            <p className="hint">{result.heuristicNote}</p>
          </section>

          <section className="panel">
            <div className="panel-title"><h3>双人八字合盘</h3><span className="hint">喜用支持有向 · 日主/日支/四柱交叉无向</span></div>
            <div className="support-grid">
              <div className="support-card">
                <span className="support-dir">A → B 支持度</span>
                <strong>{result.bazi.supportAtoB.score}</strong>
                <em>{result.bazi.supportAtoB.level}</em>
                <p>{result.bazi.supportAtoB.note}</p>
              </div>
              <div className="support-card">
                <span className="support-dir">B → A 支持度</span>
                <strong>{result.bazi.supportBtoA.score}</strong>
                <em>{result.bazi.supportBtoA.level}</em>
                <p>{result.bazi.supportBtoA.note}</p>
              </div>
              <div className="support-card wide">
                <span className="support-dir">喜用互补模式</span>
                <strong>{result.bazi.supportPattern}</strong>
                <p>{result.bazi.supportPatternNote}</p>
                <p className="hint">{result.bazi.elementProfile.climateNote}</p>
              </div>
            </div>
            <div className="syn-two-col">
              <div className="mini-panel">
                <h4>日主与日支（夫妻宫）</h4>
                <p><strong>日主：</strong>{result.bazi.dayStem.relation}{result.bazi.dayStem.combineStatus ? `（合化 ${result.bazi.dayStem.combineStatus}）` : ''} · {result.bazi.dayStem.polarity}</p>
                <p className="hint">{result.bazi.dayStem.note}</p>
                <p><strong>日支：</strong>{result.bazi.dayBranch.relations.length ? result.bazi.dayBranch.relations.join('、') : '无显著关系'}</p>
                <p className="hint">{result.bazi.dayBranch.note}</p>
                <h4>十神与伴侣星参照</h4>
                {result.bazi.spouseStarNote.map((n, i) => <p key={i} className="hint">{n}</p>)}
                <h4>年柱 / 纳音 / 生肖（弱权重辅助）</h4>
                <p className="hint">{result.bazi.zodiacAuxiliary.note}</p>
              </div>
              <div className="mini-panel">
                <h4>四柱全量交叉关系（{result.bazi.crossRelations.length} 条）</h4>
                <div className="relation-scroll">
                  <table className="year-table">
                    <thead><tr><th>关系</th><th>两端</th><th>权重</th><th>说明</th></tr></thead>
                    <tbody>
                      {result.bazi.crossRelations.slice(0, 18).map(r => (
                        <tr key={r.id}>
                          <td><strong>{r.relation}</strong></td>
                          <td>{r.ends.map(e => `${e.party}·${e.slot}(${e.pillar})`).join(' ↔ ')}</td>
                          <td>{r.weight}</td>
                          <td className="year-note">{r.note}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-title"><h3>紫微斗数双盘互参</h3><span className="hint">基础互参 CONSENSUS · 飞星互化 DEBATED</span></div>
            <div className="syn-two-col">
              <div className="mini-panel">
                <h4>命宫/身宫 ↔ 伴侣宫 与 伴侣宫互映</h4>
                <ul className="plain-list">
                  {result.zwds.crossAspects.map((a, i) => (
                    <li key={i}>
                      <span className={`year-tag ${a.resonance === 'TENSION' ? 'bad' : a.resonance === 'NEUTRAL' ? '' : 'good'}`}>{a.direction} · {a.aspect} · {a.resonance}</span>
                      <p>{a.note}</p>
                    </li>
                  ))}
                </ul>
                <h4>固定地支坐标互叠（{result.zwds.palaceMirrors.length} 条）</h4>
                <div className="relation-scroll">
                  <table className="year-table">
                    <thead><tr><th>落入方</th><th>对方宫位</th><th>本命宫位</th><th>本命星曜</th></tr></thead>
                    <tbody>
                      {result.zwds.palaceMirrors.slice(0, 10).map((m, i) => (
                        <tr key={i}><td>{m.party}</td><td>{m.partnerPalace}（{m.partnerBranch}）</td><td>{m.ownPalaceName}（{m.ownBranch}）</td><td>{m.stars.join('、') || '—'}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              <div className="mini-panel">
                <h4>飞星互化有向边（{result.zwds.flyEdges.length} 条）</h4>
                {result.zwds.flyEdges.length === 0 ? <p className="hint">当前未开启或未命中飞化边。</p> : (
                  <div className="relation-scroll">
                    <table className="year-table">
                      <thead><tr><th>方向</th><th>层</th><th>四化</th><th>源宫干</th><th>落对方宫位</th></tr></thead>
                      <tbody>
                        {result.zwds.flyEdges.slice(0, 14).map(e => (
                          <tr key={e.id}>
                            <td><strong>{e.fromParty}→{e.toParty}</strong></td>
                            <td>{e.layer === 'NATAL_MUTAGEN' ? '生年四化' : '宫干飞化'}</td>
                            <td><span className={`year-tag ${e.huaType === '忌' ? 'bad' : e.huaType === '禄' ? 'good' : ''}`}>{e.star}化{e.huaType}</span></td>
                            <td>{e.sourcePalace}（{e.sourceStem}）</td>
                            <td>{e.targetPalace}（{e.targetBranch}）</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {result.zwds.starMirror.length > 0 && (
                  <>
                    <h4>神煞/辅煞互映</h4>
                    <div className="year-tags">{result.zwds.starMirror.map((s, i) => <span key={i} className="year-tag">{s.party}·{s.palace}·{s.star}</span>)}</div>
                  </>
                )}
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-title"><h3>双人大运 / 流年同步时间轴</h3><span className="hint">启发式参考，非确定预测 · 共享公历 UTC 年份游标</span></div>
            <p className="hint">{result.periodSync.summary}</p>
            <DualLineChart
              labels={result.periodSync.years.map(y => String(y.year))}
              seriesA={result.periodSync.years.map(y => y.scoreA)}
              seriesB={result.periodSync.years.map(y => y.scoreB)}
            />
            <div className="window-chips">
              {result.periodSync.windows.map((w, i) => (
                <span key={i} className={`window-chip w-${w.kind.toLowerCase()}`} title={w.note}>{w.fromYear}{w.fromYear !== w.toYear ? `–${w.toYear}` : ''} · {w.label}</span>
              ))}
            </div>
            <div className="relation-scroll">
              <table className="year-table">
                <thead><tr><th>年份</th><th>A 大运/流年</th><th>A 分</th><th>B 大运/流年</th><th>B 分</th><th>窗口</th><th>提示</th></tr></thead>
                <tbody>
                  {result.periodSync.years.map(y => (
                    <tr key={y.year} className={y.year === new Date().getFullYear() ? 'current-year' : ''}>
                      <td><strong>{y.year}</strong></td>
                      <td>{y.pillarA} · {y.tenGodA}<br /><small className="hint">{y.decadalA ?? '—'}</small></td>
                      <td><span className={`mini-score ${y.scoreA >= 65 ? 'good' : y.scoreA <= 45 ? 'bad' : ''}`}>{y.scoreA}</span></td>
                      <td>{y.pillarB} · {y.tenGodB}<br /><small className="hint">{y.decadalB ?? '—'}</small></td>
                      <td><span className={`mini-score ${y.scoreB >= 65 ? 'good' : y.scoreB <= 45 ? 'bad' : ''}`}>{y.scoreB}</span></td>
                      <td><span className={`window-chip w-${y.window.toLowerCase()}`}>{WINDOW_LABEL[y.window]}</span></td>
                      <td className="year-note">{y.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="panel">
            <div className="panel-title"><h3>双视角可执行忠告</h3><span className="hint">A / B / 共同行动 + 证据溯源 · 共 {report.cards.length} 张</span></div>
            <p className="timeline-summary">{report.executiveSummary}</p>
            {report.boundaryNotice && <div className="life-disclaimer">{report.boundaryNotice}</div>}
            {report.cards.map(card => (
              <article key={card.id} className="couple-card">
                <div className="couple-card-head">
                  <h4>{card.headline}</h4>
                  <span className="score-pill">{card.posture}</span>
                </div>
                <p>{card.observation}</p>
                {card.tensionNote && <div className="tension-note"><strong>张力融合：</strong>{card.tensionNote}</div>}
                <div className="couple-actions">
                  <div><h5>甲方 A 可以</h5><ul>{card.actionsForA.map((a, i) => <li key={i}>{a}</li>)}</ul></div>
                  <div><h5>乙方 B 可以</h5><ul>{card.actionsForB.map((a, i) => <li key={i}>{a}</li>)}</ul></div>
                  <div><h5>双方共同</h5><ul>{card.actionsTogether.map((a, i) => <li key={i}>{a}</li>)}</ul></div>
                  <div><h5>避免</h5><ul>{card.actionsAvoid.map((a, i) => <li key={i}>{a}</li>)}</ul></div>
                </div>
                <div className="evidence-row">
                  {card.evidenceRefs.map(e => (
                    <button key={`${e.refId}-${e.party}`} className="evidence-chip" onClick={() => setActiveRef(e)}>
                      <span className={`party-badge party-${e.party.toLowerCase()}`}>{PARTY_LABEL[e.party]}</span>
                      {e.label}
                    </button>
                  ))}
                </div>
              </article>
            ))}
            <p className="hint">{report.safetyDisclaimer} · {report.heuristicNote} · 语料包 {report.contentPackVersion}</p>
          </section>

          <section className="panel">
            <div className="panel-title"><h3>可选：家庭取名联动与择日扫描</h3><span className="hint">民俗参考 · 轻耦合复用现有模块</span></div>
            <div className="syn-two-col">
              <div className="mini-panel">
                <h4>宝宝取名联合诊断上下文</h4>
                <p>合并喜用参考：<strong>{result.namingContext.mergedUsefulElements.join('、') || '—'}</strong></p>
                <p className="hint">A 喜用：{result.namingContext.fatherUsefulElements.join('、') || '—'}；B 喜用：{result.namingContext.motherUsefulElements.join('、') || '—'}</p>
                <p className="hint">自动避讳字（父母姓名用字）：{result.namingContext.avoidChars.join('、') || '（未填写姓名）'}</p>
                {result.namingContext.climateNotes.map((n, i) => <p key={i} className="hint">{n}</p>)}
              </div>
              <div className="mini-panel">
                <h4>订婚 / 领证 / 婚礼择日扫描</h4>
                <div className="row-2">
                  <label className="field"><span>开始日期</span><input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} /></label>
                  <label className="field"><span>结束日期</span><input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} /></label>
                </div>
                <button className="ghost-btn small" onClick={handleScanDates}>扫描候选日期</button>
                {candidateDates.length > 0 && (
                  <div className="relation-scroll" style={{ marginTop: 8 }}>
                    <table className="year-table">
                      <thead><tr><th>日期</th><th>星期</th><th>日柱</th><th>分</th><th>依据/避开</th></tr></thead>
                      <tbody>
                        {candidateDates.map(d => (
                          <tr key={d.date}>
                            <td><strong>{d.date}</strong></td><td>{d.weekday}</td><td>{d.dayGanzhi}</td>
                            <td><span className="mini-score good">{d.score}</span></td>
                            <td className="year-note">{d.reasons.join('；')}{d.flags.length ? ` ｜ 避开：${d.flags.join('、')}` : ''}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <p className="hint">{candidateDates[0]?.disclaimer}</p>
                  </div>
                )}
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-title"><h3>双人复盘笔记与 AI 润色</h3><span className="hint">本地存储 · 高危拦截先于 AI</span></div>
            <div className="feedback-row">
              <label className="field"><span>主题</span>
                <select value={feedbackTopic} onChange={e => setFeedbackTopic(e.target.value)}>
                  <option value="COMMUNICATION">沟通</option><option value="FINANCE">财务</option><option value="FAMILY">家庭</option>
                  <option value="TIMING">时机</option><option value="LIVING">居住</option><option value="PARENTING">育儿</option>
                </select>
              </label>
              <label className="field"><span>贴合度</span>
                <select value={feedbackScore} onChange={e => setFeedbackScore(Number(e.target.value) as 1 | 2 | 3)}>
                  <option value={1}>1 · 不太贴合</option><option value={2}>2 · 部分贴合</option><option value={3}>3 · 很贴合</option>
                </select>
              </label>
            </div>
            <textarea rows={2} value={feedbackNote} placeholder="记录最近磨合/复盘情况，哪条建议有效或无效…" onChange={e => setFeedbackNote(e.target.value)} />
            <div className="query-actions">
              <button className="primary" onClick={() => { void submitFeedback(); }}>保存复盘笔记</button>
              {feedbackMsg && <span className="hint">{feedbackMsg}</span>}
            </div>
            {notes.length > 0 && (
              <ul className="feedback-list">
                {notes.map((n, i) => <li key={i}><span className="feedback-meta">{n.date} · {n.topic} · {'★'.repeat(n.helpfulness ?? 2)}</span><p>{n.note}</p></li>)}
              </ul>
            )}
            <div className="divider" />
            <textarea rows={2} value={query} placeholder="可选背景/提问：例如「我们准备明年结婚，财务怎么分工？」" onChange={e => setQuery(e.target.value)} />
            {crisis.triggered ? (
              <div className="crisis-box">
                <strong>已触发本地前置拦截 · {crisis.category}</strong>
                <p>{crisis.message}</p>
                <p className="hint">不会向任何 AI 端点发送请求；合盘结果不能替代专业求助。</p>
              </div>
            ) : (
              <>
                <div className="query-actions">
                  <button className="ghost-btn" onClick={() => setAiOpen(v => !v)}>{aiOpen ? '收起 AI 润色' : 'BYOK AI 个性化润色（可选）'}</button>
                  <span className="hint">AI 仅基于双人 ReportIR 润色，强制 [ref:refId] 引用校验</span>
                </div>
                {aiOpen && (
                  <div className="byok-box">
                    <div className="byok-grid">
                      <label className="field"><span>端点 URL</span><input value={aiEndpoint} onChange={e => setAiEndpoint(e.target.value)} /></label>
                      <label className="field"><span>模型</span><input value={aiModel} onChange={e => setAiModel(e.target.value)} /></label>
                      <label className="field"><span>API Key（仅 sessionStorage）</span><input type="password" value={aiKey} autoComplete="off" onChange={e => setAiKey(e.target.value)} /></label>
                    </div>
                    <div className="query-actions">
                      <button className="primary" disabled={aiLoading} onClick={() => { void handleAi(); }}>{aiLoading ? '调用中…' : '生成 AI 双人版'}</button>
                      <span className="hint">Prompt 预览长度：{report ? buildCoupleAiPrompt(report, query).length : 0} 字符；AI 输出以纯文本渲染。</span>
                    </div>
                    {aiStatus && <div className="notice-box">{aiStatus}</div>}
                    {aiOut && <pre className="ai-text">{aiOut}</pre>}
                  </div>
                )}
              </>
            )}
          </section>
        </>
      )}

      {activeRef && (
        <div className="modal-backdrop" onClick={() => setActiveRef(null)}>
          <div className="modal" role="dialog" aria-modal="true" aria-label="双人证据溯源" onClick={e => e.stopPropagation()}>
            <div className="modal-head">
              <h3>双人证据溯源</h3>
              <button type="button" className="modal-close" aria-label="关闭双人证据溯源" onClick={() => setActiveRef(null)}>×</button>
            </div>
            <dl className="ref-detail">
              <dt>归属方</dt><dd>{PARTY_LABEL[activeRef.party]}</dd>
              <dt>refId</dt><dd>{activeRef.refId}</dd>
              <dt>标签</dt><dd>{activeRef.label}</dd>
              <dt>系统</dt><dd>{activeRef.system}</dd>
              <dt>类型</dt><dd>{activeRef.kind}</dd>
              <dt>置信度</dt><dd>{activeRef.confidence}</dd>
              {activeRef.source && (<><dt>出处</dt><dd>{activeRef.source}</dd></>)}
            </dl>
          </div>
        </div>
      )}
    </div>
  );
}

function SavedSinglePicker({ onPick }: { onPick: (p: SavedProfile) => void }) {
  const [list, setList] = useState<SavedProfile[]>([]);
  useEffect(() => { void listProfiles().then(setList).catch(() => undefined); }, []);
  if (list.length === 0) return null;
  return (
    <div className="saved-list horizontal" style={{ marginTop: 8 }}>
      {list.slice(0, 6).map(p => (
        <button key={p.id} className="saved-load" onClick={() => onPick(p)}>
          <strong>载入已存单人：{p.input.localDateTime.year}-{String(p.input.localDateTime.month).padStart(2, '0')}-{String(p.input.localDateTime.day).padStart(2, '0')} {String(p.input.localDateTime.hour).padStart(2, '0')}:{String(p.input.localDateTime.minute).padStart(2, '0')}</strong>
          <em>{p.input.gender === 'FEMALE' ? '女' : '男'} · 作为甲方 A</em>
        </button>
      ))}
    </div>
  );
}
