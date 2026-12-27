import { useMemo, useRef, useState } from 'react';
import type { EvidenceRef, VerdictSlip, SlipScope } from '../../../packages/core-report/src/index';
import { polishVerdictSlipWithAi } from '../../../packages/core-serialize/src/index';

const ROLE_LABEL: Record<string, string> = { QI: '起', CHENG: '承', ZHUAN: '转', HE: '合' };
const SCOPE_LABEL: Record<SlipScope, string> = {
  NATAL: '本命总签', ANNUAL: '流年签', RELATIONSHIP: '关系总签', COUPLE_ANNUAL: '今年相处签',
};

function wrapCanvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const lines: string[] = [];
  let cur = '';
  for (const ch of text) {
    if (ctx.measureText(cur + ch).width > maxWidth) {
      lines.push(cur);
      cur = ch;
      if (lines.length >= maxLines) break;
    } else cur += ch;
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  return lines;
}

/** 导出脱敏签卡 PNG（仅含签卡内容，不含姓名、生日与地点） */
export function exportSlipPng(slip: VerdictSlip): void {
  const W = 720, H = 960;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  // 宣纸底
  ctx.fillStyle = '#f7f1e4';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#c8ad7a';
  ctx.lineWidth = 2;
  ctx.strokeRect(28, 28, W - 56, H - 56);
  ctx.strokeStyle = 'rgba(180,134,59,.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(38, 38, W - 76, H - 76);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#7a5a24';
  ctx.font = '18px serif';
  ctx.fillText('旺财小罗盘 · 批签总结', W / 2, 88);

  // 朱砂签印
  ctx.fillStyle = '#a5341e';
  ctx.fillRect(W / 2 - 120, 124, 240, 86);
  ctx.fillStyle = '#fff7ea';
  ctx.font = 'bold 42px serif';
  ctx.fillText(slip.signTitle, W / 2, 182);

  ctx.fillStyle = '#8f6a2b';
  ctx.font = '18px serif';
  ctx.fillText(slip.toneTag + (slip.classicGrade ? ` · ${slip.classicGrade}` : ''), W / 2, 246);

  // 四句签诗
  ctx.font = 'bold 32px serif';
  ctx.fillStyle = '#3b2a14';
  slip.poemLines.forEach((line, i) => {
    ctx.fillText([ROLE_LABEL[line.role], line.text].join(' · '), W / 2, 330 + i * 74);
  });

  ctx.textAlign = 'left';
  ctx.fillStyle = '#5c3f14';
  ctx.font = 'bold 19px serif';
  ctx.fillText('签解', 76, 660);
  ctx.fillStyle = '#5a4a38';
  ctx.font = '18px sans-serif';
  wrapCanvasText(ctx, slip.plainSummary, W - 152, 4).forEach((l, i) => ctx.fillText(l, 76, 696 + i * 32));

  ctx.fillStyle = '#a5341e';
  ctx.font = 'bold 19px serif';
  ctx.fillText('行动总诀', 76, 838);
  ctx.fillStyle = '#6b4b16';
  ctx.font = '18px sans-serif';
  ctx.fillText(slip.goldenAdvice, 76, 874);

  ctx.fillStyle = '#8a7a64';
  ctx.font = '13px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(slip.disclaimer + ' · 脱敏签卡', W / 2, 920);

  const url = canvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = url;
  a.download = `旺财小罗盘批签-${slip.signTitle}.png`;
  a.click();
}

export default function VerdictSlipCard({
  slips,
  forbiddenPatterns,
  onAnnualChange,
  isCouple = false,
  currentYear,
}: {
  slips: VerdictSlip[];
  forbiddenPatterns: string[];
  /** 切换流年/年度相处签年份时重新生成（保持确定性） */
  onAnnualChange?: (scope: SlipScope, year: number) => VerdictSlip;
  isCouple?: boolean;
  currentYear?: number;
}) {
  const [activeIdx, setActiveIdx] = useState(0);
  const [year, setYear] = useState(currentYear ?? new Date().getFullYear());
  const [activeEvidence, setActiveEvidence] = useState<{ line: string; refs: EvidenceRef[] } | null>(null);
  const [aiSlip, setAiSlip] = useState<VerdictSlip | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiKey, setAiKey] = useState('');
  const [aiEndpoint, setAiEndpoint] = useState('https://api.openai.com/v1/chat/completions');
  const [aiModel, setAiModel] = useState('gpt-4o-mini');
  const [aiStatus, setAiStatus] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const keyRef = useRef('');

  const baseSlip = slips[activeIdx] ?? slips[0];
  const displayed = useMemo(() => {
    if (!baseSlip) return null;
    if (onAnnualChange && (baseSlip.scope === 'ANNUAL' || baseSlip.scope === 'COUPLE_ANNUAL') && year !== currentYear) {
      try { return onAnnualChange(baseSlip.scope, year); } catch { return baseSlip; }
    }
    return baseSlip;
  }, [baseSlip, onAnnualChange, year, currentYear]);

  if (!displayed) return null;
  const slip = aiSlip && aiSlip.scope === displayed.scope ? aiSlip : displayed;

  const handleAi = async () => {
    let key = aiKey.trim();
    if (!key) {
      try {
        const saved = JSON.parse(sessionStorage.getItem('armiloom.byok.session') ?? '{}') as { apiKey?: string; endpoint?: string; model?: string };
        key = saved.apiKey ?? '';
        if (saved.endpoint) setAiEndpoint(saved.endpoint);
        if (saved.model) setAiModel(saved.model);
      } catch { /* ignore */ }
    }
    if (!key) { setAiStatus('请填写 BYOK API Key（仅保存在当前标签页 sessionStorage）'); return; }
    try { sessionStorage.setItem('armiloom.byok.session', JSON.stringify({ endpoint: aiEndpoint, model: aiModel, apiKey: key })); } catch { /* ignore */ }
    keyRef.current = key;
    setAiLoading(true);
    setAiStatus('正在润色签诗并做后置校验…');
    const res = await polishVerdictSlipWithAi(
      { endpoint: aiEndpoint, apiKey: key, model: aiModel },
      displayed,
      forbiddenPatterns,
    );
    setAiLoading(false);
    if (res.ok) {
      setAiSlip(res.slip);
      setAiStatus('AI 润色通过：4 句同字数、0 禁词、引用合法');
    } else {
      setAiSlip(null);
      setAiStatus(`AI 输出未通过（${res.error}），已自动回退离线确定性签文`);
    }
  };

  return (
    <section className="panel verdict-panel">
      <div className="panel-title">
        <h3>批签总结 · VerdictSlip</h3>
        <div className="slip-tabs">
          {slips.map((s, i) => (
            <button key={s.scope} className={activeIdx === i ? 'active' : ''} onClick={() => { setActiveIdx(i); setAiSlip(null); setAiStatus(''); }}>
              {SCOPE_LABEL[s.scope]}
            </button>
          ))}
        </div>
      </div>
      <div className="slip-body">
        <div className="slip-paper">
          <div className="slip-seal">
            <span>{slip.signTitle}</span>
          </div>
          <div className="slip-meta">
            <strong>{slip.toneTag}</strong>
            {slip.classicGrade && <span className="slip-grade">{slip.classicGrade}</span>}
            <span className="hint">{SCOPE_LABEL[slip.scope]} · 指纹 {slip.deterministicSeed}</span>
          </div>
          <div className="slip-poem">
            {slip.poemLines.map((line, i) => (
              <button
                key={line.role}
                className="slip-line"
                title="点击查看本句依据"
                onClick={() => setActiveEvidence({ line: `${ROLE_LABEL[line.role]} · ${line.text}`, refs: line.evidenceRefs })}
              >
                <span className="slip-role">{ROLE_LABEL[line.role]}</span>
                <strong>{line.text}</strong>
                <span className="slip-ref-count">{line.evidenceRefs.length} 据</span>
              </button>
            ))}
          </div>
          <p className="slip-summary">{slip.plainSummary}</p>
          <div className="slip-advice"><strong>行动总诀</strong><span>{slip.goldenAdvice}</span></div>
          {slip.boundaryNote && <div className="slip-boundary">定盘提示：{slip.boundaryNote}</div>}
          <p className="hint slip-disclaimer">{slip.disclaimer} · {slip.disclaimer.includes('詩簽') ? '詩句點擊可逐句溯源' : '诗句点击可逐句溯源'}</p>
        </div>
      </div>

      <div className="query-actions" style={{ marginTop: 12 }}>
        <button className="ghost-btn small" onClick={() => exportSlipPng(slip)}>导出签卡图片（PNG · 脱敏）</button>
        <button className="ghost-btn small" onClick={() => setAiOpen(v => !v)}>{aiOpen ? '收起 AI 润色' : 'AI 润色签诗（BYOK）'}</button>
        {(slip.scope === 'ANNUAL' || slip.scope === 'COUPLE_ANNUAL') && onAnnualChange && (
          <label className="field inline">
            <span>切换年份</span>
            <input type="number" min={1990} max={2100} value={year} onChange={e => setYear(Number(e.target.value) || new Date().getFullYear())} />
          </label>
        )}
        {aiStatus && <span className="hint">{aiStatus}</span>}
      </div>

      {aiOpen && (
        <div className="byok-box">
          <div className="byok-grid">
            <label className="field"><span>端点 URL</span><input value={aiEndpoint} onChange={e => setAiEndpoint(e.target.value)} /></label>
            <label className="field"><span>模型</span><input value={aiModel} onChange={e => setAiModel(e.target.value)} /></label>
            <label className="field"><span>API Key（仅 sessionStorage）</span><input type="password" autoComplete="off" value={aiKey} onChange={e => setAiKey(e.target.value)} /></label>
          </div>
          <div className="query-actions">
            <button className="primary small" disabled={aiLoading} onClick={() => { void handleAi(); }}>{aiLoading ? '校验中…' : '生成 AI 润色签'}</button>
            <span className="hint">后置校验：严格 4 句同字数（五/七言）、0 禁词、[ref:...] 必须合法，否则回退离线签文。</span>
          </div>
        </div>
      )}

      {activeEvidence && (
        <div className="slip-evidence-drawer">
          <div className="panel-title">
            <h4>依据溯源 · {activeEvidence.line}</h4>
            <button className="ghost-btn small" onClick={() => setActiveEvidence(null)}>关闭</button>
          </div>
          <ul className="evidence-detail-list">
            {activeEvidence.refs.map((e, i) => (
              <li key={`${e.refId}-${i}`}>
                <span className={`party-badge party-${(isCouple ? (e.party ?? 'CROSS') : 'cross').toLowerCase()}`}>
                  {isCouple ? { A: '甲方 A', B: '乙方 B', CROSS: '双方 CROSS' }[e.party ?? 'CROSS'] : '依据'}
                </span>
                <strong>{e.label}</strong>
                <em>{e.refId}</em>
                <span className="hint">{e.system} · {e.kind} · {e.confidence}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
