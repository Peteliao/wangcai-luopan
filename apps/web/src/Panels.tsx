import { useEffect, useMemo, useState } from 'react';
import type { ComputeResult } from './engine';
import { contentPack } from './engine';
import { checkUserQueryCrisis, safeCompileRegex } from '../../../packages/core-report/src/safety';
import {
  buildAiPrompt, collectEvidenceRefIds, validateAiOutput, callByokAi,
} from '../../../packages/core-serialize/src';
import type { LifeDomain } from '../../../packages/core-report/src/schema';
import { appendFeedback } from '../../../packages/core-storage/src';
import { useModalDismiss } from './useModalDismiss';

const SESSION_KEY = 'armiloom.byok.session';

interface ByokSession {
  endpoint: string;
  model: string;
  apiKey: string;
}

const DEFAULT_BYOK: ByokSession = {
  endpoint: 'https://api.openai.com/v1/chat/completions',
  model: 'gpt-4o-mini',
  apiKey: '',
};

/** API Key 仅驻留内存 / sessionStorage（架构方案 §七） */
function loadByok(): ByokSession {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (raw) return { ...DEFAULT_BYOK, ...(JSON.parse(raw) as Partial<ByokSession>) };
  } catch { /* ignore */ }
  return { ...DEFAULT_BYOK };
}

function saveByok(v: ByokSession): void {
  try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(v)); } catch { /* ignore */ }
}

export function AiPolishPanel({
  result, query, setQuery, onShare, onOpenPrivacy,
}: {
  result: ComputeResult;
  query: string;
  setQuery: (v: string) => void;
  onShare: () => void;
  onOpenPrivacy: () => void;
}) {
  const [byok, setByok] = useState<ByokSession>(() => loadByok());
  const [showKey, setShowKey] = useState(false);
  const [status, setStatus] = useState('');
  const [aiText, setAiText] = useState('');
  const [aiCheck, setAiCheck] = useState<{ ok: boolean; hallucinatedRefs: string[]; forbiddenHits: string[]; citedCount: number } | null>(null);
  const [loading, setLoading] = useState(false);

  const crisis = useMemo(() => checkUserQueryCrisis(query, contentPack.crisisPatterns), [query]);
  const report = result.report;

  const updateByok = (patch: Partial<ByokSession>) => {
    const next = { ...byok, ...patch };
    setByok(next);
    saveByok(next);
  };

  const offlineText = useMemo(() => {
    if (!report) return '';
    return report.domainSections.map(s => `【${s.title}】\n${s.narrative}`).join('\n\n');
  }, [report]);

  const handleDemo = () => {
    if (!report) return;
    const allowed = collectEvidenceRefIds(report);
    const fake = '基于你的盘面，建议把重大转型拆成小步验证 [ref:bazi.shang_guan_pei_yin] [ref:fake.ref] 你一定会发财';
    const check = validateAiOutput(fake, allowed, contentPack.forbiddenPatterns.map(safeCompileRegex));
    setAiCheck(check);
    setAiText(fake);
    setStatus(check.ok ? '示例 AI 输出校验通过' : `已拦截：幻觉引用 ${check.hallucinatedRefs.join(',') || '无'}；禁词 ${check.forbiddenHits.join(',') || '无'}`);
  };

  const handleCall = async () => {
    if (!report) return;
    if (crisis.triggered) return;
    if (!byok.apiKey.trim()) { setStatus('请先填写 API Key（仅保存在当前标签页 sessionStorage）'); return; }
    if (!/^https?:\/\//.test(byok.endpoint)) { setStatus('端点需以 http(s):// 开头'); return; }
    setLoading(true);
    setStatus('正在调用 AI…');
    const res = await callByokAi(
      { endpoint: byok.endpoint, apiKey: byok.apiKey.trim(), model: byok.model.trim() || 'gpt-4o-mini' },
      report,
      query,
      contentPack.forbiddenPatterns,
      offlineText,
    );
    setLoading(false);
    setAiText(res.text);
    setAiCheck(res.check ?? null);
    if (res.ok) setStatus(`AI 个性化版生成完成 · 引用 ${res.check?.citedCount ?? 0} 处，全部通过校验`);
    else setStatus(`AI 调用未通过（${res.error ?? 'UNKNOWN'}），已自动回退为离线安全文本`);
  };

  const promptPreview = useMemo(() => (report ? buildAiPrompt(report, query) : ''), [report, query]);

  return (
    <section className="panel query-panel">
      <div className="panel-title">
        <h3>可选提问框 · 本地高危拦截 · BYOK 个性化润色</h3>
        <span className="hint">高危拦截先于任何 AI 调用执行</span>
      </div>
      <textarea
        rows={3}
        value={query}
        placeholder="例如：今年适合换工作吗？ / 最近压力很大……"
        onChange={e => setQuery(e.target.value)}
      />
      {crisis.triggered ? (
        <div className="crisis-box">
          <strong>已触发本地前置拦截 · {crisis.category}</strong>
          <p>{crisis.message}</p>
          <p className="hint">此状态下不会向任何 AI 端点发送请求。</p>
        </div>
      ) : (
        <>
          <div className="query-actions">
            <span className="hint">离线模式零上传；AI 仅在你主动填写 Key 并点击调用时发送 ReportIR。</span>
            <button className="ghost-btn" onClick={handleDemo}>演示 AI 引用校验器</button>
            <button className="ghost-btn" onClick={onShare}>复制脱敏分享链接</button>
            <button className="ghost-btn" onClick={onOpenPrivacy}>隐私与合规说明</button>
          </div>

          <details className="byok-box" open={!!byok.apiKey}>
            <summary>BYOK 设置（OpenAI 兼容端点 · Key 仅驻留 sessionStorage）</summary>
            <div className="byok-grid">
              <label className="field">
                <span>端点 URL</span>
                <input value={byok.endpoint} onChange={e => updateByok({ endpoint: e.target.value })} />
              </label>
              <label className="field">
                <span>模型</span>
                <input value={byok.model} onChange={e => updateByok({ model: e.target.value })} />
              </label>
              <label className="field">
                <span>API Key</span>
                <div className="key-row">
                  <input
                    type={showKey ? 'text' : 'password'}
                    value={byok.apiKey}
                    placeholder="sk-..."
                    autoComplete="off"
                    aria-label="API Key"
                    onChange={e => updateByok({ apiKey: e.target.value })}
                  />
                  <button type="button" className="ghost-btn small" onClick={() => setShowKey(s => !s)}>{showKey ? '隐藏' : '显示'}</button>
                </div>
              </label>
            </div>
            <p className="hint">安全提示：Key 不会写入 IndexedDB / localStorage；关闭标签页即清除。请勿在公共设备上填写。AI 输出以纯文本渲染（不解析 HTML），并通过引用与禁词校验。</p>
            <div className="query-actions">
              <button className="primary" disabled={loading} onClick={handleCall}>{loading ? '调用中…' : '调用 AI 生成个性化版'}</button>
              <button className="ghost-btn" onClick={() => { updateByok({ apiKey: '' }); setStatus('已清除当前标签页的 API Key'); }}>清除 Key</button>
            </div>
          </details>

          {status && <div className="notice-box">{status}</div>}
          {aiCheck && (
            <div className={`ai-check ${aiCheck.ok ? 'ok' : 'bad'}`}>
              <span>引用校验：{aiCheck.ok ? '通过' : '未通过'}</span>
              <span>引用数 {aiCheck.citedCount}</span>
              <span>幻觉引用 {aiCheck.hallucinatedRefs.length ? aiCheck.hallucinatedRefs.join('、') : '无'}</span>
              <span>禁词命中 {aiCheck.forbiddenHits.length ? aiCheck.forbiddenHits.join('、') : '无'}</span>
            </div>
          )}
          {aiText && (
            <div className="ai-compare">
              <div className="ai-col">
                <h4>离线确定性版</h4>
                <pre className="ai-text">{offlineText}</pre>
              </div>
              <div className="ai-col">
                <h4>AI 个性化版（纯文本）</h4>
                <pre className="ai-text">{aiText}</pre>
              </div>
            </div>
          )}
          {!aiText && promptPreview && (
            <details className="prompt-preview">
              <summary>查看将发送给 AI 的 Prompt（{promptPreview.length} 字符）</summary>
              <pre className="ai-text">{promptPreview}</pre>
            </details>
          )}
        </>
      )}
    </section>
  );
}

const FEEDBACK_DOMAINS: Array<{ key: LifeDomain; label: string }> = [
  { key: 'CORE_SELF', label: '性格与思维' },
  { key: 'CAREER', label: '事业' },
  { key: 'WEALTH', label: '财务' },
  { key: 'RELATIONSHIP', label: '感情' },
  { key: 'FAMILY', label: '家庭' },
  { key: 'WELLNESS_HABIT', label: '作息健康' },
  { key: 'LEARNING', label: '学习' },
  { key: 'SOCIAL', label: '人际' },
  { key: 'TIMING_DECADE', label: '大运大限' },
  { key: 'TIMING_YEAR', label: '流年' },
  { key: 'NAMING', label: '姓名' },
];

export function FeedbackPanel({
  ensureProfileId, existingNotes,
}: {
  ensureProfileId: () => Promise<string>;
  existingNotes?: Array<{ date: string; domain: LifeDomain; note: string; helpfulness?: 1 | 2 | 3 }>;
}) {
  const [domain, setDomain] = useState<LifeDomain>('CAREER');
  const [helpfulness, setHelpfulness] = useState<1 | 2 | 3>(2);
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState('');
  const [notes, setNotes] = useState(existingNotes ?? []);

  useEffect(() => {
    setNotes(existingNotes ?? []);
  }, [existingNotes]);

  const submit = async () => {
    if (!note.trim()) { setMsg('请先填写复盘内容'); return; }
    const id = await ensureProfileId();
    const entry = { date: new Date().toISOString().slice(0, 10), domain, note: note.trim(), helpfulness };
    await appendFeedback(id, entry);
    setNotes(prev => [...prev, entry]);
    setNote('');
    setMsg('已写入本机验盘笔记');
  };

  return (
    <section className="panel">
      <div className="panel-title"><h3>验盘笔记与忠告复盘</h3><span className="hint">本地存储 · 帮助验证哪类忠告更贴合实际</span></div>
      <div className="feedback-row">
        <label className="field">
          <span>领域</span>
          <select value={domain} onChange={e => setDomain(e.target.value as LifeDomain)}>
            {FEEDBACK_DOMAINS.map(d => <option key={d.key} value={d.key}>{d.label}</option>)}
          </select>
        </label>
        <label className="field">
          <span>贴合度</span>
          <select value={helpfulness} onChange={e => setHelpfulness(Number(e.target.value) as 1 | 2 | 3)}>
            <option value={1}>1 · 不太贴合</option>
            <option value={2}>2 · 部分贴合</option>
            <option value={3}>3 · 很贴合</option>
          </select>
        </label>
      </div>
      <textarea rows={2} value={note} placeholder="记录近期实际发生的事，以及哪条忠告对你有帮助…" onChange={e => setNote(e.target.value)} />
      <div className="query-actions">
        <button className="primary" onClick={submit}>保存复盘笔记</button>
        {msg && <span className="hint">{msg}</span>}
      </div>
      {notes.length > 0 && (
        <ul className="feedback-list">
          {notes.map((n, i) => (
            <li key={i}>
              <span className="feedback-meta">{n.date} · {FEEDBACK_DOMAINS.find(d => d.key === n.domain)?.label ?? n.domain} · {'★'.repeat(n.helpfulness ?? 2)}</span>
              <p>{n.note}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function PrivacyModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  useModalDismiss(open, onClose);
  if (!open) return null;
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal wide" role="dialog" aria-modal="true" aria-label="隐私政策与合规说明" onClick={e => e.stopPropagation()}>
        <div className="modal-head">
          <h3>隐私政策与合规说明</h3>
          <button type="button" className="modal-close" aria-label="关闭隐私说明" onClick={onClose}>×</button>
        </div>
        <div className="privacy-body">
          <h4>零上传与本地优先</h4>
          <p>排盘、规则判定、报告生成与取名全部在浏览器本地完成；出生信息、命例与验盘笔记仅保存在本机 IndexedDB / localStorage，不会上传到任何服务器。</p>
          <h4>BYOK AI（可选）</h4>
          <p>只有在你主动填写 API Key 并点击调用时，才会将脱敏后的 ReportIR 与提问框内容发送到你指定的 OpenAI 兼容端点。API Key 仅保存在当前标签页的 sessionStorage 与内存中，关闭标签页即清除；AI 输出会经过引用校验（[ref:refId] 必须真实存在）与禁词滤网，未通过时自动回退为离线文本。AI 输出以纯文本渲染，不执行 HTML。</p>
          <h4>安全护栏</h4>
          <p>系统禁止输出宿命论恐吓、医疗诊断与停药建议、具体投资推荐、法律诉讼胜负保证与任何改运商品诱导；涉及自伤、急性医疗或重大危机的提问会在本地被前置拦截，并优先提示寻求专业帮助。传统文化推算不构成医疗、财务或法律建议。</p>
          <h4>分享链接</h4>
          <p>分享码仅包含报告结构与忠告文本，不包含出生日期、时间、地点与个人笔记，采用 CBOR + lz-string 编码。</p>
        </div>
      </div>
    </div>
  );
}
