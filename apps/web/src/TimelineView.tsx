import { useMemo, useState } from 'react';
import type { ComputeResult } from './engine';
import { computeLifeTimeline, type DecadeOutlook, type YearOutlook } from './timeline';
import { LuckCurveChart } from './Charts';

function YearRow({ y, currentYear }: { y: YearOutlook; currentYear: number }) {
  return (
    <tr className={y.year === currentYear ? 'current-year' : ''}>
      <td>{y.year}</td>
      <td>{y.age} 岁</td>
      <td><strong>{y.ganzhi}</strong></td>
      <td>{y.tenGod}</td>
      <td><span className={`mini-score ${y.score >= 70 ? 'good' : y.score <= 45 ? 'bad' : ''}`}>{y.score}</span></td>
      <td>
        <div className="year-tags">
          {y.tags.map(t => <span key={t} className={`year-tag ${t === '喜用之年' || t === '财星得用' ? 'good' : ['冲日支', '岁运并临', '官杀压力'].includes(t) ? 'bad' : ''}`}>{t}</span>)}
        </div>
      </td>
      <td className="year-note">{y.note}</td>
    </tr>
  );
}

function DecadeCard({ d, currentYear }: { d: DecadeOutlook; currentYear: number }) {
  const isCurrent = currentYear >= d.startYear && currentYear <= d.endYear;
  return (
    <section className={`panel decade-card ${isCurrent ? 'current' : ''}`}>
      <div className="decade-head">
        <div>
          <span className="decade-label">{d.label}</span>
          <h3>{d.pillar} <small>· {d.tenGod}</small></h3>
          <p className="hint">{d.startAge}–{d.endAge} 岁 · {d.startYear}–{d.endYear} 年{isCurrent ? ' · 当前所处阶段' : ''}</p>
        </div>
        <div className="decade-score">
          <strong>{d.score}</strong>
          <div className="score-bar"><i style={{ width: `${d.score}%` }} /></div>
          <span>节奏指数（启发式）</span>
        </div>
      </div>
      <p className="decade-summary">{d.summary}</p>
      {d.zwds && (
        <div className="zwds-cross">
          <span className="cross-tag">紫微大限对照</span>
          <span>行 {d.zwds.palaceName} 宫（{d.zwds.stemBranch}）</span>
          {d.zwds.majorStars.length > 0 && <span>主星：{d.zwds.majorStars.join('、')}</span>}
          {d.zwds.mutagens.length > 0 && <span>四化：{d.zwds.mutagens.join('、')}</span>}
        </div>
      )}
      <div className="do-avoid">
        {d.opportunities.length > 0 && (
          <div className="do-col">
            <h4>阶段机会窗口</h4>
            <ul>{d.opportunities.map((s, i) => <li key={i}>{s}</li>)}</ul>
          </div>
        )}
        {d.cautions.length > 0 && (
          <div className="avoid-col">
            <h4>阶段留意事项</h4>
            <ul>{d.cautions.map((s, i) => <li key={i}>{s}</li>)}</ul>
          </div>
        )}
      </div>
      <details className="year-details" open={isCurrent}>
        <summary>展开这十年的流年节奏（{d.years.length} 年）</summary>
        <div className="year-table-wrap">
          <table className="year-table">
            <thead>
              <tr><th>年份</th><th>年龄</th><th>流年</th><th>十神</th><th>指数</th><th>信号</th><th>倾向提示</th></tr>
            </thead>
            <tbody>
              {d.years.map(y => <YearRow key={y.year} y={y} currentYear={currentYear} />)}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}

export default function TimelineView({ result }: { result: ComputeResult }) {
  const timeline = useMemo(() => computeLifeTimeline(result), [result]);
  const [showAllDecades, setShowAllDecades] = useState(false);

  if (!timeline) return <p className="hint">需要完整八字盘面才能生成一生时间轴。</p>;

  const currentOutlook = timeline.decades.flatMap(d => d.years).find(y => y.year === timeline.currentYear);
  const visibleDecades = showAllDecades ? timeline.decades : timeline.decades.filter(d =>
    timeline.currentYear >= d.startYear && timeline.currentYear <= d.endYear ||
    d.startYear <= timeline.currentYear + 10 && d.endYear >= timeline.currentYear - 10 ||
    d.index === 0,
  );

  return (
    <div className="stack">
      <section className="panel timeline-hero">
        <div className="panel-title">
          <h3>一生运势总览 · 大运 × 大限 × 流年</h3>
          <span className="hint">离线确定性启发式 · 非宿命论</span>
        </div>
        <div className="life-stats">
          <div><span>出生年份</span><b>{timeline.birthYear}</b></div>
          <div><span>当前年龄</span><b>{timeline.currentAge} 岁</b></div>
          <div><span>人生阶段</span><b>{timeline.lifeStage}</b></div>
          <div><span>当前大运</span><b>{timeline.currentDecadeLabel}</b></div>
          <div><span>当前流年</span><b>{timeline.currentYear} {currentOutlook?.ganzhi ?? ''}</b></div>
        </div>
        <p className="timeline-summary">{timeline.overallSummary}</p>
        {currentOutlook && (
          <div className="current-year-box">
            <strong>今年提示（{currentOutlook.year} · {currentOutlook.tenGod}）</strong>
            <p>{currentOutlook.note}</p>
            <div className="year-tags">
              {currentOutlook.tags.map(t => <span key={t} className="year-tag">{t}</span>)}
            </div>
          </div>
        )}
        <div className="life-disclaimer">{timeline.disclaimer}</div>
      </section>

      <section className="panel">
        <div className="panel-title">
          <h3>一生节奏曲线（0–89 岁）</h3>
          <span className="hint">按大运与流年五行/十神/冲合加权 · 仅供节奏参考</span>
        </div>
        <LuckCurveChart
          labels={timeline.curve.map(p => `${p.age}岁`)}
          values={timeline.curve.map(p => p.score)}
          height={260}
        />
      </section>

      <div className="two-col">
        <section className="panel">
          <div className="panel-title"><h3>相对高光阶段 / 年份</h3><span className="hint">指数较高，适合主动布局</span></div>
          <ul className="key-year-list">
            {timeline.peakYears.map(y => (
              <li key={y.year}>
                <strong>{y.year}（{y.age} 岁）{y.ganzhi}</strong>
                <span>{y.tenGod} · 指数 {y.score}</span>
                <p>{y.note}</p>
              </li>
            ))}
          </ul>
        </section>
        <section className="panel">
          <div className="panel-title"><h3>需要放慢节奏的年份</h3><span className="hint">信号偏紧，宜稳守与留余地</span></div>
          <ul className="key-year-list caution">
            {timeline.cautionYears.map(y => (
              <li key={y.year}>
                <strong>{y.year}（{y.age} 岁）{y.ganzhi}</strong>
                <span>{y.tenGod} · 指数 {y.score}</span>
                <p>{y.note}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="decade-list-head">
        <h3>各时期大运与流年详批</h3>
        <button className="ghost-btn small" onClick={() => setShowAllDecades(v => !v)}>
          {showAllDecades ? '只看当前前后阶段' : `展开全部 ${timeline.decades.length} 个阶段`}
        </button>
      </div>
      {visibleDecades.map(d => <DecadeCard key={d.index} d={d} currentYear={timeline.currentYear} />)}
      {!showAllDecades && timeline.decades.length > visibleDecades.length && (
        <p className="hint">已省略其余 {timeline.decades.length - visibleDecades.length} 个阶段，点击上方按钮展开全部。</p>
      )}
    </div>
  );
}
