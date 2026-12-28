import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  CITIES, computeAll, checkCrisis, contentPack, rulePack, ELEMENT_KEY, preloadTzShard,
  type BirthForm, type ComputeResult,
} from './engine';
import type { AdviceCard, EvidenceRef, LifeDomain, ReportStyle } from '../../../packages/core-report/src/schema';
import {
  createNameWorkerClient, NAME_WEIGHT_PRESETS, loadHanziDictV2, getActiveDictVersion, compareNames,
  type NameCandidate, type NameDimension, type NameWeightPreset,
} from '../../../packages/core-naming/src';
import {
  saveProfile, listProfiles, deleteProfile, appendFeedback, diffProfileVersions, diffReportSnapshots,
  type SavedProfile,
} from '../../../packages/core-storage/src';
import {
  buildAiPrompt, collectEvidenceRefIds, validateAiOutput, encodeShare, decodeShare, callByokAi,
} from '../../../packages/core-serialize/src';
import { RadarChart, LuckCurveChart, useElementSize } from './Charts';
import { AiPolishPanel, FeedbackPanel, PrivacyModal } from './Panels';
import TimelineView from './TimelineView';
// 双人合盘体积较大（含独立 Worker），仅在用户切换到该 Tab 时按需加载，缩短首屏下载
const SynastryView = lazy(() => import('./SynastryView'));
import type { CurrentPersonProp } from './SynastryView';
import VerdictSlipCard from './VerdictSlipCard';
import { useModalDismiss } from './useModalDismiss';
import { generateVerdictSlip, type SlipScope } from '../../../packages/core-report/src/index';

type TabKey = 'overview' | 'bazi' | 'zwds' | 'timeline' | 'synastry' | 'report' | 'naming';

const ELEMENT_FROM_CN: Record<string, 'WOOD' | 'FIRE' | 'EARTH' | 'METAL' | 'WATER'> = { 木: 'WOOD', 火: 'FIRE', 土: 'EARTH', 金: 'METAL', 水: 'WATER' };

const CITY_REGIONS = Array.from(new Set(CITIES.map(c => c.region)));

const TABS: Array<{ key: TabKey; label: string }> = [
  { key: 'overview', label: '总览' },
  { key: 'bazi', label: '八字排盘' },
  { key: 'zwds', label: '紫微星盘' },
  { key: 'timeline', label: '一生运势' },
  { key: 'synastry', label: '双人合盘' },
  { key: 'report', label: '解读报告' },
  { key: 'naming', label: '取名测名' },
];

const POSTURE_TEXT: Record<string, string> = {
  ADVANCE: '宜稳步进取',
  BUILD: '宜蓄力打磨',
  CONSOLIDATE: '宜守成理顺',
  CAUTION: '宜审慎风控',
};

const CROSS_TEXT: Record<string, string> = {
  CONVERGENT: '双盘同向印证',
  DIVERGENT: '双盘各有侧重',
  SINGLE: '单体系信号',
};

const STYLE_LABEL: Record<ReportStyle, string> = {
  MODERN_PLAIN: '通俗白话',
  PSYCHOLOGY: '心理成长',
  CLASSIC: '典籍对照',
};

const NAME_DIM_LABEL: Array<[NameDimension, string]> = [
  ['wuge', '五格'], ['phonetics', '音律'], ['element', '喜用'],
  ['meaning', '字义'], ['common', '常用'], ['imagery', '意象'],
];

const DOMAIN_ORDER: LifeDomain[] = [
  'CORE_SELF', 'CAREER', 'WEALTH', 'RELATIONSHIP', 'FAMILY',
  'WELLNESS_HABIT', 'LEARNING', 'SOCIAL', 'TIMING_DECADE', 'TIMING_YEAR', 'NAMING',
];

const BRANCH_GRID: Record<string, { col: number; row: number }> = {
  巳: { col: 1, row: 1 }, 午: { col: 2, row: 1 }, 未: { col: 3, row: 1 }, 申: { col: 4, row: 1 },
  辰: { col: 1, row: 2 }, 酉: { col: 4, row: 2 },
  卯: { col: 1, row: 3 }, 戌: { col: 4, row: 3 },
  寅: { col: 1, row: 4 }, 丑: { col: 2, row: 4 }, 子: { col: 3, row: 4 }, 亥: { col: 4, row: 4 },
};

const DEFAULT_FORM: BirthForm = {
  calendar: 'GREGORIAN',
  date: '1990-06-15',
  time: '08:30',
  lunarLeap: false,
  gender: 'FEMALE',
  cityId: 'shanghai',
  lat: 31.2304,
  lon: 121.4737,
  ianaTz: 'Asia/Shanghai',
  precision: 'CITY',
  useTrueSolar: true,
  trueSolarAffectsDate: true,
  dstFold: 0,
  ziHourRule: 'SPLIT_23_00',
  lateZiStemRule: 'LATE_STEM',
  luckStartMethod: '3D_1Y',
  yearDivide: 'LI_CHUN',
  style: 'MODERN_PLAIN',
  locale: 'zh-Hans',
  zwdsLunarOrigin: 'BEIJING_UTC8',
  zwdsZiHourRule: 'SPLIT_23_00',
  surname: '张',
  givenName: '子涵',
  generationChar: '',
  avoidChars: '',
  namingMode: 'PERSONAL',
  namingElementMode: undefined,
  namingAvoidUnfavorable: false,
  brandPrefix: '朔',
};

const ZI_HOUR_LABEL: Record<string, string> = {
  SPLIT_23_00: 'SPLIT_23_00 · 23:00 换日柱',
  WHOLE_AT_23: 'WHOLE_AT_23 · 子时整块归 23:00 起',
  WHOLE_AT_00: 'WHOLE_AT_00 · 00:00 换日柱',
};
const LATE_ZI_LABEL: Record<string, string> = {
  EARLY_STEM: 'EARLY_STEM · 时干取当日日干',
  LATE_STEM: 'LATE_STEM · 时干取次日日干',
};
const LUCK_METHOD_LABEL: Record<string, string> = {
  '3D_1Y': '3D_1Y · 三天折一年（传统）',
  '365.2422': '365.2422 · 按真实时间流逝折算',
};
const ZWDS_ORIGIN_LABEL: Record<string, string> = {
  BEIJING_UTC8: 'BEIJING_UTC8 · 按有效当地日期查标准农历',
  LOCAL_CIVIL: 'LOCAL_CIVIL · 取当地墙上钟日期，不叠加时区',
  TST_DATE: 'TST_DATE · 真太阳时日期（实验性）',
};
const NAMING_MODE_LABEL: Record<string, string> = {
  PERSONAL: '个人起名 / 测名',
  COMPANY: '公司 / 品牌名',
  PEN_NAME: '笔名 / 艺名',
};

function EvidenceChips({ refs, onPick }: { refs: EvidenceRef[]; onPick: (r: EvidenceRef) => void }) {
  return (
    <div className="evidence-row">
      {refs.map(r => (
        <button key={r.refId} className="evidence-chip" onClick={() => onPick(r)} title="点击查看依据溯源">
          <span className={`ev-dot ev-${r.system.toLowerCase()}`} />
          {r.label}
        </button>
      ))}
    </div>
  );
}

function CardView({ card, onPick }: { card: AdviceCard; onPick: (r: EvidenceRef) => void }) {
  return (
    <article className="advice-card">
      <div className="advice-head">
        <div>
          <div className="advice-tags">
            <span className={`badge posture-${card.posture.toLowerCase()}`}>{POSTURE_TEXT[card.posture]}</span>
            <span className="badge ghost">{CROSS_TEXT[card.crossSystemStatus]}</span>
          </div>
          <h4>{card.headline}</h4>
        </div>
        <span className="score-pill">{card.score}</span>
      </div>
      <p className="advice-observation">{card.observation}</p>
      {card.tensionNote && (
        <div className="tension-note">
          <span className="tension-label">张力融合</span>
          {card.tensionNote}
        </div>
      )}
      <div className="do-avoid">
        <div>
          <div className="list-title do">宜</div>
          <ul>{card.actionsDo.map((a, i) => <li key={i}>{a}</li>)}</ul>
        </div>
        <div>
          <div className="list-title avoid">忌</div>
          <ul>{card.actionsAvoid.map((a, i) => <li key={i}>{a}</li>)}</ul>
        </div>
      </div>
      <EvidenceChips refs={card.evidenceRefs} onPick={onPick} />
    </article>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}

function Overview({ result, onPick, onOpenTimeline, locale }: { result: ComputeResult; onPick: (r: EvidenceRef) => void; onOpenTimeline?: () => void; locale?: 'zh-Hans' | 'zh-Hant' }) {
  const ts = result.trueSolar;
  const bazi = result.bazi;
  const zwds = result.zwds;
  const report = result.report;
  const regenerateAnnual = (scope: SlipScope, year: number) =>
    report ? generateVerdictSlip(scope, report, result.signals, {
      currentYear: year,
      boundaryNote: report.boundaryNotice,
      locale: locale ?? 'zh-Hans',
    }) : null;
  return (
    <div className="stack">
      {(result.chartDateMismatch || result.southernHemisphere) && (
        <div className="badge-row">
          {result.chartDateMismatch && (
            <div className="sync-badge warn">
              <strong>双盘日期不同步</strong>
              <span>八字 {result.chartDateMismatch.baziDate} · 紫微 {result.chartDateMismatch.zwdsDate}。{result.chartDateMismatch.reason}</span>
            </div>
          )}
          {result.southernHemisphere && (
            <div className="sync-badge experimental">
              <strong>南半球 · 实验性</strong>
              <span>传统命理对南半球无定论，月令/节气仅按天文计算，结果仅供参考。</span>
            </div>
          )}
        </div>
      )}
      {report && (
        <VerdictSlipCard
          slips={report.slips ?? []}
          forbiddenPatterns={contentPack.forbiddenPatterns}
          currentYear={result.currentYear}
          onAnnualChange={(scope, year) => regenerateAnnual(scope, year)!}
        />
      )}
      {onOpenTimeline && (
        <section className="panel timeline-cta">
          <div>
            <h3>想看这个人一生的阶段节奏？</h3>
            <p className="hint">在「一生运势」页按大运、大限与流年逐年展开，查看每个时期的机会窗口、需留意年份与行动提示。</p>
          </div>
          <button className="primary" onClick={onOpenTimeline}>打开一生运势时间轴</button>
        </section>
      )}
      {ts && (
        <section className="panel">
          <div className="panel-title">
            <h3>真太阳时双轨</h3>
            <span className="hint">轨 A 绝对时刻 · 轨 B 天文真太阳时</span>
          </div>
          <div className="solar-grid">
            <div className="solar-cell">
              <span>钟表时间</span>
              <strong>{fmtCivil(ts.civilWallClock)}</strong>
              <em>UTC{ts.appliedOffsetMinutes >= 0 ? '+' : ''}{ts.appliedOffsetMinutes / 60} · {ts.tzSource}</em>
            </div>
            <div className="solar-cell">
              <span>标准时间</span>
              <strong>{fmtCivil(ts.standardWallClock)}</strong>
              <em>标准偏移 +{ts.standardOffsetMinutes / 60}h{ts.dstOffsetMinutes ? ` / DST +${ts.dstOffsetMinutes}m` : ''}</em>
            </div>
            <div className="solar-cell accent">
              <span>真太阳时</span>
              <strong>{fmtCivil(ts.trueSolarWallClock)}</strong>
              <em>经度差 {ts.longitudeDeltaMinutes} 分 · EoT {ts.eotMinutes > 0 ? '+' : ''}{ts.eotMinutes} 分</em>
            </div>
          </div>
          <div className="solar-meta">
            <span>UTC 时刻：{new Date(ts.utcInstant).toISOString().replace('T', ' ').slice(0, 19)}</span>
            <span>{ts.precisionNote}</span>
          </div>
          {ts.boundaryWarnings.length > 0 && (
            <div className="warn-box">
              <strong>边界预警</strong>
              <ul>
                {ts.boundaryWarnings.map((w, i) => <li key={i}>{w.kind} · {w.suggestion}</li>)}
              </ul>
            </div>
          )}
        </section>
      )}

      <div className="two-col">
        <section className="panel">
          <div className="panel-title"><h3>四柱速览</h3><span className="hint">{bazi?.dayMaster.stem}{bazi?.dayMaster.element}日主</span></div>
          {bazi && (
            <div className="pillars-mini">
              {bazi.pillars.map(p => (
                <div key={p.name} className="pillar-mini">
                  <span>{p.name}</span>
                  <strong>{p.stem}</strong>
                  <strong>{p.branch}</strong>
                  <em>{p.tenGod}</em>
                </div>
              ))}
            </div>
          )}
          <div className="element-bars">
            {bazi && (Object.keys(bazi.elementScores) as Array<keyof typeof bazi.elementScores>).map(el => {
              const max = Math.max(...Object.values(bazi.elementScores), 1);
              return (
                <div key={el} className="element-bar">
                  <span className="el-name">{el}</span>
                  <div className="bar-track"><div className={`bar-fill el-${el}`} style={{ width: `${(bazi.elementScores[el] / max) * 100}%` }} /></div>
                  <span className="el-val">{bazi.elementScores[el].toFixed(1)}</span>
                </div>
              );
            })}
          </div>
          {bazi && (
            <div className="useful-line">
              喜用启发式：{bazi.usefulElements.map(e => <span key={e} className="element-pill">{e}</span>)}
              <span className="hint">（参考，不作绝对依据）</span>
            </div>
          )}
        </section>

        <section className="panel">
          <div className="panel-title"><h3>紫微命盘</h3><span className="hint">{zwds?.fiveElementsClass ?? '—'}</span></div>
          {zwds ? (
            <>
              <div className="zwds-brief">
                <div><span>命宫</span><strong>{zwds.soulBranch}</strong><em>{zwds.palaces.find(p => p.name === '命宫')?.majorStars.map(s => s.name).join('、') || '空宫'}</em></div>
                <div><span>身宫</span><strong>{zwds.bodyBranch}</strong><em>命主 {zwds.soul} · 身主 {zwds.body}</em></div>
                <div><span>大限</span><strong>{zwds.horoscopeDecadal?.range.join('–') ?? '—'}</strong><em>{zwds.horoscopeDecadal?.stem}{zwds.horoscopeDecadal?.branch}</em></div>
              </div>
              <p className="hint">农历：{zwds.lunarDate} · 干支：{zwds.chineseDate}</p>
            </>
          ) : (
            <p className="error-text">紫微盘计算失败：{result.zwdsError ?? '未知错误'}</p>
          )}
        </section>
      </div>

      {report && (
        <section className="panel">
          <div className="panel-title"><h3>报告摘要</h3><span className="hint">语料包 {report.contentPackVersion} · {STYLE_LABEL[report.style]}</span></div>
          {report.boundaryNotice && <div className="notice-box">{report.boundaryNotice}</div>}
          <p className="summary-text">{report.executiveSummary}</p>
          <div className="checklist">
            {report.actionChecklist.map((c, i) => (
              <div key={c.id} className="check-item">
                <span className="check-index">{i + 1}</span>
                <div>
                  <strong>{c.headline}</strong>
                  <p>{c.actionsDo[0]}</p>
                </div>
              </div>
            ))}
          </div>
          {report.actionChecklist.length === 0 && <p className="hint">当前盘面未命中示例忠告卡，可切换命例或填写姓名体验取名信号。</p>}
        </section>
      )}
      {report && report.domainSections.length > 0 && (
        <section className="panel">
          <div className="panel-title"><h3>分领域信号</h3><span className="hint">共 {result.signals.length} 条信号 → {report.domainSections.length} 个领域</span></div>
          <div className="domain-pills">
            {report.domainSections.map(s => (
              <div key={s.domain} className="domain-pill">
                <span>{s.title}</span>
                <em className={`badge posture-${s.posture.toLowerCase()}`}>{POSTURE_TEXT[s.posture]}</em>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="panel">
        <div className="panel-title">
          <h3>格局判定 · 声明式规则引擎</h3>
          <span className="hint">
            规则包 {rulePack.packId}@{rulePack.version} · 命中 {result.ruleFired.length} 条
            {result.ruleSuppressed.length > 0 ? ` · 互斥压制 ${result.ruleSuppressed.length} 条` : ''}
          </span>
        </div>
        {result.ruleFired.length === 0 ? (
          <p className="hint">当前盘面未命中种子格局规则。</p>
        ) : (
          <div className="rule-list">
            {result.ruleFired.map(r => (
              <div key={r.rule.id} className="rule-item">
                <span className={`rule-system ${r.rule.system.toLowerCase()}`}>
                  {r.rule.system === 'BAZI' ? '八字' : r.rule.system === 'ZWDS' ? '紫微' : '双盘'}
                </span>
                <div>
                  <strong>{r.label}</strong>
                  <em>{r.rule.schools.join(' / ')} · 优先级 {r.rule.priority} · {r.rule.confidence}</em>
                </div>
              </div>
            ))}
          </div>
        )}
        {result.ruleSuppressed.length > 0 && (
          <p className="hint">已按 conflictsWith 互斥压制：{result.ruleSuppressed.join('、')}</p>
        )}
      </section>
    </div>
  );
}

function BaziView({ result }: { result: ComputeResult }) {
  const bazi = result.bazi;
  if (!bazi) return <p className="error-text">暂无八字结果</p>;
  const entries = Object.entries(bazi.tenGodCounts).sort((a, b) => b[1] - a[1]);
  return (
    <div className="stack">
      <section className="panel">
        <div className="panel-title"><h3>四柱八字</h3><span className="hint">日主 {bazi.dayMaster.stem}{bazi.dayMaster.element} · {bazi.dayMasterStrength === 'STRONG' ? '偏强' : bazi.dayMasterStrength === 'WEAK' ? '偏弱' : '中和'}（启发式）</span></div>
        <div className="pillars-full">
          {bazi.pillars.map(p => (
            <div key={p.name} className="pillar-card">
              <div className="pillar-name">{p.name}</div>
              <div className="pillar-god">{p.tenGod}</div>
              <div className="pillar-stem">{p.stem}<small>{p.stemElement}</small></div>
              <div className="pillar-branch">{p.branch}<small>{p.branchElement}</small></div>
              <div className="pillar-hidden">藏干：{p.hiddenStems.join('、') || '—'}</div>
              <div className="pillar-nayin">{p.nayin}</div>
            </div>
          ))}
        </div>
      </section>
      <div className="two-col">
        <section className="panel">
          <div className="panel-title"><h3>五行量化</h3><span className="hint">天干 + 地支 + 藏干加权</span></div>
          <div className="element-bars big">
            {(Object.keys(bazi.elementScores) as Array<keyof typeof bazi.elementScores>).map(el => {
              const max = Math.max(...Object.values(bazi.elementScores), 1);
              return (
                <div key={el} className="element-bar">
                  <span className="el-name">{el}</span>
                  <div className="bar-track"><div className={`bar-fill el-${el}`} style={{ width: `${(bazi.elementScores[el] / max) * 100}%` }} /></div>
                  <span className="el-val">{bazi.elementScores[el].toFixed(1)}</span>
                </div>
              );
            })}
          </div>
          <div className="useful-line">喜用启发式：{bazi.usefulElements.map(e => <span key={e} className="element-pill">{e}</span>)}</div>
        </section>
        <section className="panel">
          <div className="panel-title"><h3>十神分布与起运</h3><span className="hint">口径 {bazi.luckStartMethod ?? '3D_1Y'} · 子时 {bazi.ziHourRule ?? 'SPLIT_23_00'}</span></div>
          <div className="ten-god-list">
            {entries.map(([k, v]) => <span key={k} className="ten-god-pill">{k} <b>{v}</b></span>)}
          </div>
          <div className="luck-box">
            <div><span>起运</span><strong>{bazi.luckStart.years} 年 {bazi.luckStart.months} 个月 {bazi.luckStart.days} 天</strong></div>
            <div><span>交运日期</span><strong>{bazi.luckStart.startSolar}</strong></div>
            <div><span>顺逆</span><strong>{bazi.luckStart.forward ? '顺行' : '逆行'}</strong></div>
          </div>
          {bazi.auxiliary && (
            <div className="aux-row">
              <span>胎元 <b>{bazi.auxiliary.taiyuan.stem}{bazi.auxiliary.taiyuan.branch}</b></span>
              <span>命宫 <b>{bazi.auxiliary.minggong.stem}{bazi.auxiliary.minggong.branch}</b></span>
              <span>身宫 <b>{bazi.auxiliary.shengong.stem}{bazi.auxiliary.shengong.branch}</b></span>
            </div>
          )}
          <p className="hint">{bazi.dayMasterStrengthNote}</p>
        </section>
      </div>

      {bazi.transforms && bazi.transforms.length > 0 && (
        <section className="panel">
          <div className="panel-title"><h3>独立合化判定</h3><span className="hint">月令 · 透干 · 争合妒合 · 日主承载</span></div>
          <div className="transform-list">
            {bazi.transforms.map((t, i) => (
              <div key={i} className={`transform-item st-${t.status.toLowerCase()}`}>
                <span className="transform-pair">{t.pair[0]}{t.pair[1]}</span>
                <div>
                  <strong>{t.type} · {t.status === 'SUCCESS' ? '成立' : t.status === 'BOUND' ? '合而不化' : '不成'}</strong>
                  <em>{t.note} · 置信度 {t.confidence}</em>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {bazi.luckPillars && bazi.luckPillars.length > 0 && (
        <section className="panel">
          <div className="panel-title"><h3>大运序列</h3><span className="hint">十年一步 · 起运 {bazi.luckStart.years} 岁</span></div>
          <div className="luck-track">
            {bazi.luckPillars.map(lp => (
              <div key={lp.index} className="luck-step">
                <span className="luck-age">{lp.startAge}–{lp.endAge}</span>
                <strong>{lp.stem}{lp.branch}</strong>
                <em>{lp.tenGod}</em>
                <small>{lp.startSolar}</small>
              </div>
            ))}
          </div>
          <div className="divider" />
          <div className="panel-title"><h3>大运节奏曲线</h3><span className="hint">启发式参考 · ECharts 按需加载</span></div>
          <LuckCurveChart
            labels={bazi.luckPillars.map(lp => `${lp.startAge}岁 ${lp.stem}${lp.branch}`)}
            values={bazi.luckPillars.map(lp => {
              const el = (stemElementOf(lp.stem) + branchElementOf(lp.branch));
              const hits = [...el].filter(e => bazi.usefulElements.includes(e as never)).length;
              const godBonus = lp.tenGod.includes('印') || lp.tenGod.includes('食') || lp.tenGod.includes('财') ? 10 : 0;
              return Math.max(10, Math.min(95, 42 + hits * 16 + godBonus));
            })}
          />
        </section>
      )}
    </div>
  );
}

const STEM_ELEMENT: Record<string, string> = {
  甲: '木', 乙: '木', 丙: '火', 丁: '火', 戊: '土', 己: '土', 庚: '金', 辛: '金', 壬: '水', 癸: '水',
};
const BRANCH_ELEMENT: Record<string, string> = {
  子: '水', 丑: '土', 寅: '木', 卯: '木', 辰: '土', 巳: '火', 午: '火', 未: '土', 申: '金', 酉: '金', 戌: '土', 亥: '水',
};
function stemElementOf(stem: string): string { return STEM_ELEMENT[stem] ?? ''; }
function branchElementOf(branch: string): string { return BRANCH_ELEMENT[branch] ?? ''; }


function ZwdsGrid({ zwds, fly }: { zwds: NonNullable<ComputeResult['zwds']>; fly?: ComputeResult['zwdsFly'] }) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [lines, setLines] = useState<Array<{ id: string; x1: number; y1: number; x2: number; y2: number; hua: string; direction: string }>>([]);
  const edges = useMemo(() => (fly?.edges ?? []).slice(0, 10), [fly]);
  const edgeKey = edges.map(e => e.id).join('|');

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const measure = () => {
      const rect = wrap.getBoundingClientRect();
      if (rect.width === 0) return;
      setBox({ w: rect.width, h: rect.height });
      const centers = new Map<string, { x: number; y: number }>();
      wrap.querySelectorAll<HTMLElement>('[data-branch]').forEach(el => {
        const r = el.getBoundingClientRect();
        centers.set(el.dataset.branch ?? '', { x: r.left - rect.left + r.width / 2, y: r.top - rect.top + r.height / 2 });
      });
      const next: Array<{ id: string; x1: number; y1: number; x2: number; y2: number; hua: string; direction: string }> = [];
      for (const e of edges) {
        const a = centers.get(e.from);
        const b = centers.get(e.to);
        if (!a || !b) continue;
        if (e.direction === 'BACKWARD') {
          // 自化：在同一宫位画一个小回环
          next.push({ id: e.id, x1: a.x - 14, y1: a.y - 14, x2: a.x + 14, y2: a.y - 14, hua: e.huaType, direction: e.direction });
        } else {
          next.push({ id: e.id, x1: a.x, y1: a.y, x2: b.x, y2: b.y, hua: e.huaType, direction: e.direction });
        }
      }
      setLines(next);
    };
    measure();
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(measure);
      ro.observe(wrap);
    }
    window.addEventListener('resize', measure);
    const timer = window.setTimeout(measure, 80);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
      window.clearTimeout(timer);
    };
  }, [edgeKey, zwds.solarDate, zwds.chineseDate]);

  const HUA_COLOR: Record<string, string> = { 禄: '#2f7a54', 权: '#3d74b4', 科: '#b0863b', 忌: '#a5341f' };
  return (
    <div className="zwds-grid-wrap" ref={wrapRef}>
      <div className="zwds-grid">
        {zwds.palaces.map(p => {
          const pos = BRANCH_GRID[p.earthlyBranch] ?? { col: 1, row: 1 };
          const isMing = p.name === '命宫';
          return (
            <div
              key={p.index}
              data-branch={p.earthlyBranch}
              className={`zwds-palace ${isMing ? 'ming' : ''} ${p.isBodyPalace ? 'body' : ''}`}
              style={{ gridColumn: pos.col, gridRow: pos.row }}
            >
              <div className="palace-top">
                <span className="palace-name">{p.name}</span>
                {p.isBodyPalace && <span className="body-tag">身</span>}
              </div>
              <div className="palace-stars">
                {p.majorStars.map(st => (
                  <span key={st.name} className={`star major ${st.mutagen ? `mutagen-${st.mutagen}` : ''}`}>
                    {st.name}{st.mutagen ? `化${st.mutagen}` : ''}{st.brightness ? <small>{st.brightness}</small> : null}
                  </span>
                ))}
                {p.majorStars.length === 0 && <span className="star empty">空宫</span>}
              </div>
              <div className="palace-minor">
                {p.minorStars.slice(0, 5).map(st => <span key={st.name}>{st.name}</span>)}
              </div>
              <div className="palace-stem">{p.heavenlyStem}{p.earthlyBranch}</div>
            </div>
          );
        })}
        <div className="zwds-center">
          <div className="center-brand">旺财小罗盘</div>
          <div className="center-row"><span>命宫</span><b>{zwds.soulBranch}</b></div>
          <div className="center-row"><span>身宫</span><b>{zwds.bodyBranch}</b></div>
          <div className="center-row"><span>五行局</span><b>{zwds.fiveElementsClass}</b></div>
          <div className="center-row"><span>干支</span><b>{zwds.chineseDate}</b></div>
          <div className="center-row"><span>大限</span><b>{zwds.horoscopeDecadal?.range.join('–') ?? '—'}</b></div>
        </div>
      </div>
      {box.w > 0 && lines.length > 0 && (
        <svg className="fly-overlay" width={box.w} height={box.h} viewBox={`0 0 ${box.w} ${box.h}`} aria-label="飞化连线">
          <defs>
            {Object.entries(HUA_COLOR).map(([hua, color]) => (
              <marker key={hua} id={`arrow-${hua}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill={color} />
              </marker>
            ))}
          </defs>
          {lines.map(l => (
            l.direction === 'BACKWARD'
              ? <path key={l.id} d={`M ${l.x1} ${l.y1} Q ${(l.x1 + l.x2) / 2} ${l.y1 - 26} ${l.x2} ${l.y2}`} fill="none" stroke={HUA_COLOR[l.hua] ?? '#888'} strokeWidth="1.6" strokeDasharray="4 3" markerEnd={`url(#arrow-${l.hua})`} opacity="0.75" />
              : <line key={l.id} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} stroke={HUA_COLOR[l.hua] ?? '#888'} strokeWidth="1.4" strokeDasharray="5 4" markerEnd={`url(#arrow-${l.hua})`} opacity="0.55" />
          ))}
        </svg>
      )}
    </div>
  );
}

function ZwdsView({ result }: { result: ComputeResult }) {
  const zwds = result.zwds;
  if (!zwds) return <p className="error-text">紫微盘计算失败：{result.zwdsError ?? '未知错误'}</p>;
  return (
    <div className="stack">
      <section className="panel">
        <div className="panel-title">
          <h3>紫微斗数本命盘</h3>
          <span className="hint">iztro 2.7.1 Adapter · {zwds.fiveElementsClass} · 命主 {zwds.soul} · 身主 {zwds.body}</span>
        </div>
        <ZwdsGrid zwds={zwds} fly={result.zwdsFly} />
        <p className="hint">农历：{zwds.lunarDate} · 时辰：{zwds.time} · 太阳日：{zwds.solarDate}</p>
      </section>

      {result.zwdsCursor && result.zwdsDecadalLayer && (
        <section className="panel">
          <div className="panel-title">
            <h3>大限与飞星</h3>
            <span className="hint">本命 + 大限双层 · 类型化有向边 · 忌转忌 / 禄随忌走受控追踪</span>
          </div>
          <div className="cursor-row">
            <div><span>当前虚岁</span><strong>{result.zwdsCursor.suiAge} 岁</strong></div>
            <div><span>八字起运轴</span><strong>{result.zwdsCursor.baziStartAge} 岁</strong></div>
            <div><span>紫微大限轴</span><strong>{result.zwdsCursor.decadalRange[0]}–{result.zwdsCursor.decadalRange[1]} 岁</strong></div>
            <div><span>当前大限宫</span><strong>{result.zwdsCursor.decadalName}</strong></div>
          </div>
          <div className="fly-meta">
            <span>大限宫干：<b>{result.zwdsDecadalLayer.siHuaStem}</b></span>
            <span>飞化起点宫：<b>{result.zwdsDecadalLayer.siHuaSourceBranch}</b></span>
            <span>四化落宫：<b>{result.zwdsDecadalLayer.mutagenStars.map(m => m.palaceName + m.branch + '化' + m.hua).join('、') || '—'}</b></span>
          </div>
          {result.zwdsFly && result.zwdsFly.edges.length > 0 && (
            <div className="fly-edges">
              {result.zwdsFly.edges.slice(0, 16).map(e => (
                <span key={e.id} className={`fly-edge hua-${e.huaType}`}>
                  {e.from} → {e.to} · {e.huaType}{e.direction === 'BACKWARD' ? '（自化）' : ''}
                </span>
              ))}
              {result.zwdsFly.edges.length > 16 && (
                <span className="fly-edge more">…共 {result.zwdsFly.edges.length} 条飞化边</span>
              )}
            </div>
          )}
          {result.zwdsFly && result.zwdsFly.jiToJiChains.length > 0 && (
            <div className="warn-box">
              <strong>忌转忌 · {result.zwdsFly.jiToJiChains.length} 条连转链</strong>
              <p>忌化连续落到下一宫的链条，说明该主题会自我放大并向下游传导；建议对链首宫位定期复盘，而不是等到问题显形才处理。</p>
            </div>
          )}
          {result.zwdsFly && result.zwdsFly.luFollowsJi.length > 0 && (
            <div className="warn-box">
              <strong>禄随忌走 · {result.zwdsFly.luFollowsJi.length} 组</strong>
              <p>同一通道既带来收益也带来损耗：获利的入口往往正是风险敞口的入口，需要为它单独设置退出线与止损规则。</p>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function ReportView({ result, onPick, locale }: { result: ComputeResult; onPick: (r: EvidenceRef) => void; locale?: 'zh-Hans' | 'zh-Hant' }) {
  const report = result.report;
  if (!report) return <p className="error-text">暂无报告</p>;
  const ordered = [...report.domainSections].sort((a, b) => DOMAIN_ORDER.indexOf(a.domain) - DOMAIN_ORDER.indexOf(b.domain));
  const regenerateAnnual = (scope: SlipScope, year: number) =>
    generateVerdictSlip(scope, report, result.signals, {
      currentYear: year,
      boundaryNote: report.boundaryNotice,
      locale: locale ?? 'zh-Hans',
    });
  return (
    <div className="stack">
      <VerdictSlipCard
        slips={report.slips ?? []}
        forbiddenPatterns={contentPack.forbiddenPatterns}
        onAnnualChange={regenerateAnnual}
        currentYear={result.currentYear}
      />
      {report.boundaryNotice && <div className="notice-box">{report.boundaryNotice}</div>}
      <section className="panel">
        <div className="panel-title"><h3>执行摘要</h3><span className="hint">离线确定性生成 · {STYLE_LABEL[report.style]} · {report.contentPackVersion}</span></div>
        <p className="summary-text">{report.executiveSummary}</p>
        <div className="checklist">
          {report.actionChecklist.map((c, i) => (
            <div key={c.id} className="check-item">
              <span className="check-index">{i + 1}</span>
              <div>
                <strong>{c.headline}</strong>
                <p>{c.actionsDo.join('；')}</p>
              </div>
            </div>
          ))}
        </div>
      </section>
      {ordered.map(sec => (
        <section key={sec.domain} className="panel">
          <div className="panel-title">
            <h3>{sec.title}</h3>
            <div className="title-badges">
              <span className={`badge posture-${sec.posture.toLowerCase()}`}>{POSTURE_TEXT[sec.posture]}</span>
              <span className="badge ghost">{CROSS_TEXT[sec.crossSystemStatus]}</span>
            </div>
          </div>
          <p className="narrative">{sec.narrative}</p>
          <div className="cards-grid">
            {sec.cards.map(c => <CardView key={c.id} card={c} onPick={onPick} />)}
          </div>
        </section>
      ))}
      {report.skippedCards.length > 0 && (
        <section className="panel subtle">
          <div className="panel-title"><h3>安全降级记录</h3><span className="hint">{report.skippedCards.length} 张卡片被优雅跳过</span></div>
          <div className="skipped-list">
            {report.skippedCards.map((s, i) => <span key={i} className="skipped-pill">{s.cardId} · {s.reason}</span>)}
          </div>
        </section>
      )}
      <section className="panel subtle">
        <div className="panel-title"><h3>证据溯源链</h3><span className="hint">共 {collectEvidenceRefIds(report).size} 条依据</span></div>
        <div className="evidence-all">
          {ordered.flatMap(s => s.cards).flatMap(c => c.evidenceRefs).filter((r, i, arr) => arr.findIndex(x => x.refId === r.refId) === i).map(r => (
            <button key={r.refId} className="evidence-chip" onClick={() => onPick(r)}>
              <span className={`ev-dot ev-${r.system.toLowerCase()}`} />
              {r.label}
            </button>
          ))}
        </div>
      </section>
      <p className="disclaimer">{report.safetyDisclaimer}</p>
    </div>
  );
}

function NamingView({
  result, surname, givenName, gender, usefulElements, unfavorableElements, avoidChars, generationChar,
  confirmedTraditional, onConfirmTraditional, elementMode, avoidUnfavorable,
  nameLength, weightPreset, onNameLengthChange, onWeightPresetChange, dictReady,
}: {
  result: ComputeResult;
  surname: string;
  givenName: string;
  elementMode?: 'RADICAL' | 'MEANING' | 'SOUND' | 'STRICT_ALL';
  avoidUnfavorable?: boolean;
  gender: 'MALE' | 'FEMALE';
  usefulElements: Array<'WOOD' | 'FIRE' | 'EARTH' | 'METAL' | 'WATER'>;
  unfavorableElements: Array<'WOOD' | 'FIRE' | 'EARTH' | 'METAL' | 'WATER'>;
  avoidChars: string;
  generationChar: string;
  confirmedTraditional: Record<string, string>;
  onConfirmTraditional: (char: string, trad: string) => void;
  nameLength: 'SINGLE' | 'DOUBLE' | 'BOTH';
  weightPreset?: NameWeightPreset;
  onNameLengthChange: (v: 'SINGLE' | 'DOUBLE' | 'BOTH') => void;
  onWeightPresetChange: (v: NameWeightPreset | undefined) => void;
  dictReady: boolean;
}) {
  const naming = result.naming;
  const [radarIdx, setRadarIdx] = useState(0);
  const [workerCandidates, setWorkerCandidates] = useState<NameCandidate[] | null>(null);
  const [workerStatus, setWorkerStatus] = useState('');
  const [groupFilter, setGroupFilter] = useState<'ALL' | 'SINGLE' | 'DOUBLE'>('ALL');
  const tradKey = JSON.stringify(confirmedTraditional);
  const activePreset = weightPreset ? NAME_WEIGHT_PRESETS[weightPreset] : undefined;

  // Web Worker 漏斗：防抖 250ms + 任务取消契约；字形确认 / 字数 / 权重变更时取消旧请求并清空过期候选
  useEffect(() => {
    if (!surname.trim()) { setWorkerCandidates(null); return; }
    setWorkerCandidates(null);
    let cancelled = false;
    let client: ReturnType<typeof createNameWorkerClient> | null = null;
    let worker: Worker | null = null;
    try {
      worker = new Worker(new URL('../../../packages/core-naming/src/worker.ts', import.meta.url), { type: 'module' });
      client = createNameWorkerClient(worker);
    } catch {
      setWorkerStatus('Worker 不可用，已使用本地同步结果');
      return;
    }
    const timer = window.setTimeout(() => {
      if (!client) return;
      const { id, promise } = client.generate({
        surname: surname.trim(),
        gender,
        usefulElements,
        unfavorableElements,
        avoidUnfavorable,
        elementMode,
        fixedChars: generationChar ? [generationChar] : undefined,
        bannedChars: [...avoidChars.trim()],
        nameLength,
        weights: activePreset?.weights,
        confirmedTraditional: JSON.parse(tradKey) as Record<string, string>,
        count: 12,
      });
      setWorkerStatus('Worker 计算中…');
      promise.then(list => {
        if (cancelled) return;
        setWorkerCandidates(list);
        setWorkerStatus(`Worker 完成（${list.length} 个候选）`);
      }).catch((e: Error) => {
        if (cancelled || e.message === 'NAME_TASK_CANCELLED') return;
        setWorkerStatus('回退主线程结果');
      });
      void id;
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      try { client?.cancel(); } catch { /* ignore */ }
      worker?.terminate();
    };
  }, [surname, gender, usefulElements.join(','), unfavorableElements.join(','), avoidChars, generationChar,
    elementMode, avoidUnfavorable, nameLength, weightPreset, tradKey, dictReady, activePreset]);

  if (!naming) return <p className="hint">请在左侧填写姓名。</p>;
  const w = naming.wuge;
  const rawCandidates = workerCandidates && workerCandidates.length > 0 ? workerCandidates : naming.candidates;
  const comparison = useMemo(() => {
    if (!rawCandidates?.length || !givenName.trim()) return naming.comparison;
    return compareNames(surname, [givenName.trim(), ...rawCandidates.map(c => c.name)], {
      usefulElements,
      candidatePool: rawCandidates,
      confirmedTraditional,
    }).map(r => ({
      name: r.name,
      rank: r.rank,
      deltaToBest: r.deltaToBest,
      score: r.candidate.score,
      isCurrent: r.name === surname + givenName.trim(),
    }));
  }, [rawCandidates, givenName, surname, usefulElements.join(','), tradKey, naming.comparison]);
  const candidates = (rawCandidates ?? []).filter(c =>
    groupFilter === 'ALL' || (groupFilter === 'SINGLE' ? c.chars.length === 1 : c.chars.length === 2),
  );
  const selectedCandidate = candidates[radarIdx] ?? candidates[0] ?? rawCandidates?.[0];
  return (
    <div className="stack">
      {naming.missingStrokes.length > 0 && (
        <div className="warn-box">
          <strong>{dictReady ? '未收录该罕见字' : '字库演示版未收录'}</strong>
          <p>{naming.missingStrokes.join('、')}{dictReady ? '（字库暂未收录该罕见字，笔画与音律待核）' : '（完整字库加载中，可稍候重试）'}</p>
        </div>
      )}
      {w && (
        <>
          <section className="panel">
            <div className="panel-title">
              <h3>康熙五格</h3>
              <span className="hint">{w.surnameChars.join('')} {w.givenChars.join('')} · 三才 {w.sanCai.code} · 综合 {w.totalScore} 分 · {getActiveDictVersion()}</span>
            </div>
            <div className="wuge-grid">
              {[w.grids.tian, w.grids.ren, w.grids.di, w.grids.wai, w.grids.zong].map(g => (
                <div key={g.name} className="wuge-item">
                  <span>{g.name}</span>
                  <strong>{g.normalized}</strong>
                  <em>康熙 {g.raw} 画 · {ELEMENT_KEY[g.element]} · {g.luck === 'DA_JI' ? '大吉' : g.luck === 'JI' ? '吉' : g.luck === 'BAN_JI' ? '半吉' : '凶'}</em>
                  <small>{g.title}</small>
                </div>
              ))}
            </div>
            <div className="sancai-line">
              三才配置：{w.sanCai.code} · 天人 {relationText(w.sanCai.tianToRen)} · 人地 {relationText(w.sanCai.renToDi)} · 和谐度 {w.sanCai.harmonyScore}/100
            </div>
            {w.pendingVariantConfirm.length > 0 && (
              <div className="warn-box">
                <strong>繁简一对多字形待确认（点击选择后按对应康熙笔画重算）</strong>
                <div className="variant-confirm-row">
                  {w.pendingVariantConfirm.map(v => (
                    <span key={v.char} className="variant-group">
                      <strong>{v.char}：</strong>
                      {v.variants.map(x => (
                        <button
                          key={x.trad}
                          className={`ghost-btn small ${confirmedTraditional[v.char] === x.trad ? 'active' : ''}`}
                          title={`${x.meaningHint} · 康熙 ${x.strokesKangxi} 画`}
                          onClick={() => onConfirmTraditional(v.char, x.trad)}
                        >
                          {x.trad}（{x.strokesKangxi}画）
                        </button>
                      ))}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </section>
          <section className="panel">
            <div className="panel-title"><h3>五格数理与喜用取向</h3><span className="hint">喜用：{result.bazi?.usefulElements.join('、')}</span></div>
            <p className="narrative">五格评分权重：人格 30% · 总格 25% · 地格 20% · 外格 10% · 三才 15%。天格为姓氏先天不计吉凶。喜用神直接复用八字诊断，不做“缺什么补什么”。</p>
          </section>
        </>
      )}
      {naming.wugeError && <div className="error-text">五格计算失败：{naming.wugeError}</div>}
      {naming.phonetics && (
        <section className="panel">
          <div className="panel-title">
            <h3>音律平仄与谐音滑窗</h3>
            <span className="hint">平仄 {naming.phonetics.pingZePattern} · 声调 {naming.phonetics.toneSequence.join('-')} · {naming.phonetics.score} 分</span>
          </div>
          <div className="syllable-row">
            {naming.phonetics.syllables.map((s, i) => (
              <div key={i} className="syllable-pill">
                <strong>{s.char}</strong>
                <span>{s.base}{s.tone || '·'}</span>
                <em>{s.pingZe === 'P' ? '平' : s.pingZe === 'Z' ? '仄' : '轻'} · {s.initial || '∅'}/{s.final}</em>
              </div>
            ))}
          </div>
          {naming.phonetics.issues.length > 0 ? (
            <ul className="issue-list">
              {naming.phonetics.issues.map((it, i) => <li key={i}><span className="issue-kind">{it.kind}</span>{it.description}（-{it.penalty}）</li>)}
            </ul>
          ) : <p className="ok-line">未发现声母/韵母/声调绕口问题。</p>}
          {naming.phonetics.homophones.length > 0 && (
            <div className="homophone-list">
              {naming.phonetics.homophones.map((h, i) => (
                <span key={i} className={`homophone-pill ${h.severity.toLowerCase()}`}>
                  {h.matchedChars} → {h.word} · {h.severity} · {h.matchMode}
                </span>
              ))}
            </div>
          )}
        </section>
      )}
      {naming.missingPinyin.length > 0 && (
        <p className="hint">{dictReady ? '未收录该罕见字读音' : '拼音库演示版未收录'}：{naming.missingPinyin.join('、')}，已跳过音律分析。</p>
      )}

      {rawCandidates && rawCandidates.length > 0 && (
        <section className="panel">
          <div className="panel-title">
            <h3>智能起名候选</h3>
            <span className="hint">六维加权 + MMR 多样性重排 · {activePreset ? activePreset.label : '自定义权重'} · 喜用：{result.bazi?.usefulElements.join('、')} · 点击卡片查看雷达图{workerStatus ? ` · ${workerStatus}` : ''}</span>
          </div>
          <div className="row-2 row-2-selects" style={{ marginBottom: 10 }}>
            <Field label="名字字数">
              <select value={nameLength} onChange={e => onNameLengthChange(e.target.value as 'SINGLE' | 'DOUBLE' | 'BOTH')}>
                <option value="BOTH">精选单字 + 双字（配额推荐）</option>
                <option value="DOUBLE">仅双字名</option>
                <option value="SINGLE">仅单字名</option>
              </select>
            </Field>
            <Field label="评分权重预设">
              <select value={weightPreset ?? ''} onChange={e => onWeightPresetChange((e.target.value || undefined) as NameWeightPreset | undefined)}>
                {Object.entries(NAME_WEIGHT_PRESETS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                <option value="">自定义（沿用默认权重）</option>
              </select>
            </Field>
          </div>
          <div className="variant-confirm-row" style={{ marginBottom: 10 }}>
            {(['ALL', 'SINGLE', 'DOUBLE'] as const).map(k => (
              <button key={k} className={`ghost-btn small ${groupFilter === k ? 'active' : ''}`} onClick={() => { setGroupFilter(k); setRadarIdx(0); }}>
                {k === 'ALL' ? `全部 (${rawCandidates.length})` : k === 'SINGLE' ? `单字名 (${rawCandidates.filter(c => c.chars.length === 1).length})` : `双字名 (${rawCandidates.filter(c => c.chars.length === 2).length})`}
              </button>
            ))}
          </div>
          {selectedCandidate && (
            <div className="radar-wrap">
              <RadarChart
                indicators={NAME_DIM_LABEL.map(([, label]) => ({ name: label, max: 100 }))}
                values={NAME_DIM_LABEL.map(([key]) => Math.round(selectedCandidate.dimensions[key]))}
                name={selectedCandidate.name}
              />
              <div className="radar-meta">
                <strong>{result.naming?.wuge ? `${form0Name(selectedCandidate)}` : selectedCandidate.name}</strong>
                <p>综合分 {selectedCandidate.score} · 字库 {selectedCandidate.dictVersion}{selectedCandidate.chars.length === 1 ? ' · 单字名：侧重人格/地格/总格与音律' : ''}</p>
                <ul>{selectedCandidate.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
              </div>
            </div>
          )}
          <div className="name-grid">
            {candidates.map((c, idx) => (
              <div
                key={c.name}
                className={`name-card ${idx === radarIdx ? 'active' : ''}`}
                onClick={() => setRadarIdx(idx)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setRadarIdx(idx); } }}
                role="button"
                tabIndex={0}
              >
                <div className="name-top">
                  <strong>{c.name}<small>{c.chars.length === 1 ? ' · 单字名' : ''}</small></strong>
                  <span className="score-pill">{c.score}</span>
                </div>
                <div className="dim-bars">
                  {NAME_DIM_LABEL.map(([key, label]) => (
                    <div key={key} className="dim-row">
                      <span>{label}</span>
                      <div className="dim-track"><div className="dim-fill" style={{ width: `${c.dimensions[key]}%` }} /></div>
                      <em>{Math.round(c.dimensions[key])}</em>
                    </div>
                  ))}
                </div>
                <ul className="reason-list">
                  {c.reasons.slice(0, 3).map((r, i) => <li key={i}>{r}</li>)}
                </ul>
                <div className="name-meta">
                  三才 {c.wuge.sanCai.code} · 总格 {c.wuge.grids.zong.normalized} · 平仄 {c.phonetics.pingZePattern}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {naming.brands && naming.brands.length > 0 && (
        <section className="panel">
          <div className="panel-title"><h3>公司名 / 笔名扩展</h3><span className="hint">复用喜用与音律 · 确定性排序</span></div>
          <div className="name-grid">
            {naming.brands.map(b => (
              <div key={b.name} className="name-card">
                <div className="name-top">
                  <strong>{b.name}</strong>
                  <span className="score-pill">{b.score}</span>
                </div>
                <ul className="reason-list">
                  {b.reasons.map((r, i) => <li key={i}>{r}</li>)}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}

      {comparison && comparison.length > 0 && (
        <section className="panel">
          <div className="panel-title"><h3>改名对比</h3><span className="hint">当前名与候选名同口径排序</span></div>
          <div className="table-scroll">
            <table className="cmp-table">
              <thead>
                <tr><th>排名</th><th>名</th><th>综合分</th><th>与最优差距</th></tr>
              </thead>
              <tbody>
                {comparison.slice(0, 8).map(c => (
                  <tr key={c.name} className={c.isCurrent ? 'current' : ''}>
                    <td>{c.rank}</td>
                    <td>{c.name}{c.isCurrent ? '（当前）' : ''}</td>
                    <td>{c.score}</td>
                    <td>{c.deltaToBest}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

function form0Name(c: { name: string }): string {
  return c.name;
}

function relationText(r: string): string {
  return r === 'GENERATE' ? '相生' : r === 'SAME' ? '比和' : r === 'DRAINED' ? '被泄' : r === 'OVERCOME' ? '相克' : '被克';
}

function fmtCivil(c: { year: number; month: number; day: number; hour: number; minute: number; second: number }): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${c.year}-${p(c.month)}-${p(c.day)} ${p(c.hour)}:${p(c.minute)}:${p(c.second)}`;
}

const CURRENT_VERSIONS: SavedProfile['versions'] = {
  engineVersion: '0.2.0',
  calendarVersion: 'tyme4ts@1.5.7+cal-1',
  rulePackVersion: 'seed-0.1.0',
  dictVersion: 'dict-demo-2',
  contentPackVersion: 'core-default-hans@0.4.0',
};

function reportTextOf(report: ComputeResult['report']): string {
  if (!report) return '暂无快照';
  const sections = report.domainSections.map(s =>
    `【${s.title}】\n${s.cards.map(c => `· ${c.headline}\n  宜：${c.actionsDo.join('；')}\n  忌：${c.actionsAvoid.join('；')}`).join('\n')}`,
  ).join('\n\n');
  return `${report.executiveSummary}\n\n${sections}`;
}

export default function App() {
  const [form, setForm] = useState<BirthForm>(DEFAULT_FORM);
  const [confirmedTraditional, setConfirmedTraditional] = useState<Record<string, string>>({});
  const [tab, setTab] = useState<TabKey>('overview');
  const [activeRef, setActiveRef] = useState<EvidenceRef | null>(null);
  const [query, setQuery] = useState('');
  const [toast, setToast] = useState<string>('');
  const [saved, setSaved] = useState<SavedProfile[]>([]);
  const [lastSavedId, setLastSavedId] = useState<string>('');
  const [tick, setTick] = useState(0);
  const [profileView, setProfileView] = useState<{ profile: SavedProfile; mode: 'OLD' | 'NEW' | null } | null>(null);
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [shareData, setShareData] = useState<unknown>(null);
  const [dictReady, setDictReady] = useState(false);
  const [computeReady, setComputeReady] = useState(false);
  const mainRef = useRef<HTMLElement | null>(null);
  const topbarRef = useRef<HTMLElement | null>(null);
  // 首屏先绘制页面骨架，再在下一帧执行 ~1s 的同步排盘计算，避免阻塞首次绘制
  const [result, setResult] = useState<ComputeResult>(() => ({
    civil: { year: 2000, month: 1, day: 1, hour: 0, minute: 0, second: 0 },
    effectiveCivil: { year: 2000, month: 1, day: 1, hour: 0, minute: 0, second: 0 },
    signals: [], currentYear: new Date().getFullYear(), ruleFired: [], ruleSuppressed: [], southernHemisphere: false,
  }));

  useEffect(() => {
    setComputeReady(false);
    const frame = requestAnimationFrame(() => {
      setResult(computeAll(form, { confirmedTraditional, skipCandidateSearch: true }));
      setComputeReady(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [form, tick, confirmedTraditional]);

  // 启动：读取本机命例 + 解析 URL Hash 中的脱敏分享
  useEffect(() => {
    void listProfiles().then(setSaved).catch(() => undefined);
    try {
      const m = window.location.hash.match(/^#share=(.+)$/);
      if (m) {
        setShareData(decodeShare(decodeURIComponent(m[1])));
        setTab('report');
      }
    } catch {
      // 无效分享码静默忽略
    }
  }, []);

  // 海外时区分片懒加载：切换城市后异步加载，完成后触发一次重算（加载前由 ICU 兜底）
  useEffect(() => {
    let alive = true;
    void preloadTzShard(form.ianaTz).then(() => { if (alive) setTick(t => t + 1); });
    return () => { alive = false; };
  }, [form.ianaTz]);

  // 完整常用字库懒加载：进入「取名测名」Tab 时按需 fetch + IndexedDB 缓存（按 dictVersion 失效），离线可用
  useEffect(() => {
    if (tab !== 'naming' || dictReady) return;
    let alive = true;
    void loadHanziDictV2().then(ok => {
      if (alive && ok) { setDictReady(true); setTick(t => t + 1); }
      // 加载失败时保留 RAW + DICT_DATA 最小兜底，不打断 UI
    });
    return () => { alive = false; };
  }, [tab, dictReady]);

  const update = <K extends keyof BirthForm>(key: K, value: BirthForm[K]) => {
    setForm(prev => {
      const next = { ...prev, [key]: value };
      if (key === 'cityId') {
        const city = CITIES.find(c => c.id === value);
        if (city) return { ...next, lat: city.lat, lon: city.lon, ianaTz: city.ianaTz };
      }
      return next;
    });
  };

  // 吸顶抬头高度会随断点、安全区与字号换行变化，实时同步给粘性页签与滚动偏移
  useEffect(() => {
    const el = topbarRef.current;
    if (!el) return;
    const sync = () => {
      const h = Math.ceil(el.getBoundingClientRect().height);
      document.documentElement.style.setProperty('--topbar-height', `${h}px`);
    };
    sync();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(sync) : null;
    ro?.observe(el);
    window.addEventListener('resize', sync);
    window.addEventListener('orientationchange', sync);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', sync);
      window.removeEventListener('orientationchange', sync);
    };
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 2600);
  };

  // 切换页签时回到内容区顶部（扣除吸顶抬头高度），避免新页签被抬头或粘性导航遮挡
  const switchTab = (next: TabKey) => {
    setTab(next);
    requestAnimationFrame(() => {
      const el = mainRef.current;
      if (!el) return;
      const topbarH = topbarRef.current?.getBoundingClientRect().height ?? 0;
      const top = el.getBoundingClientRect().top + window.scrollY - topbarH - 8;
      window.scrollTo(0, Math.max(0, top));
    });
  };

  const buildProfile = (id: string, createdAt?: string): SavedProfile => {
    const now = new Date().toISOString();
    return {
      id,
      schemaVersion: 1,
      createdAt: createdAt ?? now,
      updatedAt: now,
      input: {
        calendar: form.calendar,
        localDateTime: result.civil,
        lunarLeap: form.lunarLeap,
        gender: form.gender,
        location: { lat: form.lat, lon: form.lon, ianaTz: form.ianaTz, precision: form.precision },
      },
      configSnapshot: {
        useTrueSolar: form.useTrueSolar,
        trueSolarAffectsDate: form.trueSolarAffectsDate,
        style: form.style,
        locale: form.locale,
        dstFold: form.dstFold,
        ziHourRule: form.ziHourRule,
        lateZiStemRule: form.lateZiStemRule,
        luckStartMethod: form.luckStartMethod,
        yearDivide: form.yearDivide,
        zwdsLunarOrigin: form.zwdsLunarOrigin,
        zwdsZiHourRule: form.zwdsZiHourRule,
        surname: form.surname,
        givenName: form.givenName,
        generationChar: form.generationChar,
        avoidChars: form.avoidChars,
        namingMode: form.namingMode,
        namingElementMode: form.namingElementMode,
        namingAvoidUnfavorable: form.namingAvoidUnfavorable,
        brandPrefix: form.brandPrefix,
      },
      boundaryWarnings: (result.trueSolar?.boundaryWarnings ?? []).map(w => ({
        kind: w.kind, deltaMinutes: w.deltaMinutes, thresholdMinutes: w.thresholdMinutes, suggestion: w.suggestion,
      })),
      versions: {
        ...CURRENT_VERSIONS,
        contentPackVersion: result.report?.contentPackVersion ?? CURRENT_VERSIONS.contentPackVersion,
      },
      cachedResultSnapshot: result.report,
    };
  };

  const handleSave = async (): Promise<string> => {
    const id = `profile-${Date.now()}`;
    const profile = buildProfile(id);
    await saveProfile(profile);
    setSaved(await listProfiles());
    setLastSavedId(id);
    showToast('已保存到本机 IndexedDB');
    return id;
  };

  const ensureProfileId = async (): Promise<string> => {
    if (lastSavedId) {
      const existing = saved.find(p => p.id === lastSavedId);
      if (existing) {
        await saveProfile({ ...buildProfile(existing.id, existing.createdAt), feedbackNotes: existing.feedbackNotes });
        return existing.id;
      }
    }
    return handleSave();
  };

  const applyProfile = (profile: SavedProfile) => {
    const cfg = profile.configSnapshot as Record<string, unknown>;
    const str = (k: string, fallback: string) => (typeof cfg[k] === 'string' ? (cfg[k] as string) : fallback);
    const bool = (k: string, fallback: boolean) => (typeof cfg[k] === 'boolean' ? (cfg[k] as boolean) : fallback);
    const dt = profile.input.localDateTime;
    const p2 = (n: number) => String(n).padStart(2, '0');
    setForm(prev => ({
      ...prev,
      calendar: profile.input.calendar,
      date: `${dt.year}-${p2(dt.month)}-${p2(dt.day)}`,
      time: `${p2(dt.hour)}:${p2(dt.minute)}`,
      lunarLeap: profile.input.lunarLeap ?? false,
      gender: profile.input.gender,
      lat: profile.input.location.lat,
      lon: profile.input.location.lon,
      ianaTz: profile.input.location.ianaTz,
      precision: profile.input.location.precision,
      cityId: CITIES.find(c => c.ianaTz === profile.input.location.ianaTz && Math.abs(c.lat - profile.input.location.lat) < 0.01)?.id ?? prev.cityId,
      useTrueSolar: bool('useTrueSolar', prev.useTrueSolar),
      trueSolarAffectsDate: bool('trueSolarAffectsDate', prev.trueSolarAffectsDate),
      style: str('style', prev.style) as ReportStyle,
      locale: str('locale', prev.locale) as BirthForm['locale'],
      dstFold: (typeof cfg.dstFold === 'number' ? cfg.dstFold : prev.dstFold) as 0 | 1,
      ziHourRule: str('ziHourRule', prev.ziHourRule) as BirthForm['ziHourRule'],
      lateZiStemRule: str('lateZiStemRule', prev.lateZiStemRule) as BirthForm['lateZiStemRule'],
      luckStartMethod: str('luckStartMethod', prev.luckStartMethod) as BirthForm['luckStartMethod'],
      yearDivide: str('yearDivide', prev.yearDivide) as BirthForm['yearDivide'],
      zwdsLunarOrigin: str('zwdsLunarOrigin', prev.zwdsLunarOrigin) as BirthForm['zwdsLunarOrigin'],
      zwdsZiHourRule: str('zwdsZiHourRule', prev.zwdsZiHourRule) as BirthForm['zwdsZiHourRule'],
      surname: str('surname', prev.surname),
      givenName: str('givenName', prev.givenName),
      generationChar: str('generationChar', prev.generationChar),
      avoidChars: str('avoidChars', prev.avoidChars),
      namingMode: str('namingMode', prev.namingMode) as BirthForm['namingMode'],
      brandPrefix: str('brandPrefix', prev.brandPrefix),
    }));
    setProfileView({ profile, mode: null });
    switchTab('overview');
    showToast('已载入历史命例');
  };

  const handleDeleteProfile = async (id: string) => {
    await deleteProfile(id);
    setSaved(await listProfiles());
    if (lastSavedId === id) setLastSavedId('');
    if (profileView?.profile.id === id) setProfileView(null);
    showToast('已删除该命例');
  };

  const handleShare = () => {
    if (!result.report) return;
    const token = encodeShare(result.report);
    const url = `${window.location.origin}${window.location.pathname}#share=${token}`;
    navigator.clipboard?.writeText(url).then(
      () => showToast('脱敏分享链接已复制到剪贴板'),
      () => showToast('剪贴板不可用，已生成本地分享码'),
    );
  };

  const currentPersonForSynastry: CurrentPersonProp = useMemo(() => {
    const [y, m, d] = form.date.split('-').map(Number);
    const [hh, mm] = form.time.split(':').map(Number);
    return {
      name: `${form.surname}${form.givenName}`.trim() || undefined,
      gender: form.gender,
      birth: {
        calendar: form.calendar,
        localDateTime: { year: y || 2000, month: m || 1, day: d || 1, hour: hh || 0, minute: mm || 0, second: 0 },
        lunarLeap: form.lunarLeap,
        gender: form.gender,
        location: { lat: form.lat, lon: form.lon, ianaTz: form.ianaTz, precision: form.precision },
      },
    };
  }, [form]);

  const lastProfile = saved.find(p => p.id === lastSavedId);
  const versionDiff = profileView ? diffProfileVersions(profileView.profile.versions, CURRENT_VERSIONS) : null;
  const snapshotDiff = profileView?.mode === 'NEW' ? diffReportSnapshots(profileView.profile.cachedResultSnapshot, result.report) : null;
  useModalDismiss(!!activeRef, () => setActiveRef(null));

  return (
    <div className="app-shell">
      <header className="topbar" ref={topbarRef}>
        <div className="brand">
          <img className="brand-logo" src={`${import.meta.env.BASE_URL}logo.jpg`} alt="旺财小罗盘" />
          <div>
            <h1>旺财小罗盘</h1>
            <p>打开旺财小罗盘，八字紫微取名全，少走弯路心不烦！</p>
          </div>
        </div>
        <div className="topbar-badges">
          <span className="pill">纯离线</span>
          <span className="pill">Local-First</span>
          <span className="pill">安全护栏已启用</span>
          <button className="ghost-btn small" onClick={() => setShowPrivacy(true)}>隐私与合规</button>
        </div>
      </header>

      <div className="layout">
        <aside className="sidebar">
          <section className="panel form-panel">
            <div className="panel-title"><h3>出生信息</h3><span className="hint">本地计算 · 零上传</span></div>

            <div className="segmented">
              <button className={form.calendar === 'GREGORIAN' ? 'active' : ''} onClick={() => update('calendar', 'GREGORIAN')}>公历</button>
              <button className={form.calendar === 'LUNAR' ? 'active' : ''} onClick={() => update('calendar', 'LUNAR')}>农历</button>
            </div>

            <Field label={form.calendar === 'GREGORIAN' ? '公历日期' : '农历日期'}>
              <input type="date" value={form.date} onChange={e => update('date', e.target.value)} />
            </Field>
            {form.calendar === 'LUNAR' && (
              <label className="check-line">
                <input type="checkbox" checked={form.lunarLeap} onChange={e => update('lunarLeap', e.target.checked)} />
                闰月
              </label>
            )}
            <div className="row-2">
              <Field label="出生时间"><input type="time" value={form.time} onChange={e => update('time', e.target.value)} /></Field>
              <Field label="性别">
                <select value={form.gender} onChange={e => update('gender', e.target.value as BirthForm['gender'])}>
                  <option value="FEMALE">女</option>
                  <option value="MALE">男</option>
                </select>
              </Field>
            </div>

            <Field label="出生城市">
              <select value={form.cityId} onChange={e => update('cityId', e.target.value)}>
                {CITY_REGIONS.map(region => (
                  <optgroup key={region} label={region}>
                    {CITIES.filter(c => c.region === region).map(c => (
                      <option key={c.id} value={c.id}>{c.name}（{c.ianaTz}）</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </Field>
            <div className="row-2">
              <Field label="纬度"><input type="number" step="0.0001" value={form.lat} onChange={e => update('lat', Number(e.target.value))} /></Field>
              <Field label="经度"><input type="number" step="0.0001" value={form.lon} onChange={e => update('lon', Number(e.target.value))} /></Field>
            </div>
            {form.lat < 0 && (
              <div className="sync-badge experimental compact"><strong>南半球 · 实验性 / 传统无定论</strong></div>
            )}
            <div className="row-2 row-2-selects">
              <Field label="定位精度">
                <select value={form.precision} onChange={e => update('precision', e.target.value as BirthForm['precision'])}>
                  <option value="CITY">城市（30 分钟阈值）</option>
                  <option value="HOSPITAL">医院（15 分钟阈值）</option>
                  <option value="MAP_PICK">地图选点（15 分钟）</option>
                  <option value="MANUAL">手动（15 分钟）</option>
                </select>
              </Field>
              <Field label="回拨 dstFold">
                <select value={form.dstFold} onChange={e => update('dstFold', Number(e.target.value) as 0 | 1)}>
                  <option value={0}>0 · 首次（夏令时）</option>
                  <option value={1}>1 · 二次（标准时）</option>
                </select>
              </Field>
            </div>

            <div className="toggle-row">
              <label className="check-line"><input type="checkbox" checked={form.useTrueSolar} onChange={e => update('useTrueSolar', e.target.checked)} />启用真太阳时</label>
              <label className="check-line"><input type="checkbox" checked={form.trueSolarAffectsDate} onChange={e => update('trueSolarAffectsDate', e.target.checked)} />真太阳时影响日期</label>
            </div>
            {form.useTrueSolar && !form.trueSolarAffectsDate && (
              <p className="hint">仅跨日开关开启时应用真太阳时：当前真太阳时仅用于双轨展示、节气与预警对照，不参与日柱/时柱。</p>
            )}

            <div className="divider" />

            <div className="panel-title"><h3>排盘口径</h3><span className="hint">流派开关</span></div>
            <Field label="八字 · 子时三态">
              <select value={form.ziHourRule} onChange={e => update('ziHourRule', e.target.value as BirthForm['ziHourRule'])}>
                {Object.entries(ZI_HOUR_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
            <Field label="晚子时时干">
              <select value={form.lateZiStemRule} onChange={e => update('lateZiStemRule', e.target.value as BirthForm['lateZiStemRule'])}>
                {Object.entries(LATE_ZI_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
            <Field label="起运口径">
              <select value={form.luckStartMethod} onChange={e => update('luckStartMethod', e.target.value as BirthForm['luckStartMethod'])}>
                {Object.entries(LUCK_METHOD_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
            <Field label="年柱分界">
              <select value={form.yearDivide} onChange={e => update('yearDivide', e.target.value as BirthForm['yearDivide'])}>
                <option value="LI_CHUN">立春换年</option>
                <option value="LUNAR_NEW_YEAR">农历正月初一换年</option>
              </select>
            </Field>
            <Field label="紫微 · 农历取用口径">
              <select value={form.zwdsLunarOrigin} onChange={e => update('zwdsLunarOrigin', e.target.value as BirthForm['zwdsLunarOrigin'])}>
                {Object.entries(ZWDS_ORIGIN_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
            <Field label="紫微 · 子时三态">
              <select value={form.zwdsZiHourRule} onChange={e => update('zwdsZiHourRule', e.target.value as BirthForm['zwdsZiHourRule'])}>
                {Object.entries(ZI_HOUR_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>

            <div className="divider" />

            <Field label="输出语种 / 语料包">
              <select value={form.locale} onChange={e => update('locale', e.target.value as BirthForm['locale'])}>
                <option value="zh-Hans">简体中文（29 张忠告卡）</option>
                <option value="zh-Hant">繁體中文（zh-Hant 語料包）</option>
              </select>
            </Field>
            <Field label="文风预设">
              <select value={form.style} onChange={e => update('style', e.target.value as ReportStyle)}>
                {Object.entries(STYLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
            <div className="row-2">
              <Field label="姓"><input value={form.surname} maxLength={2} onChange={e => update('surname', e.target.value)} /></Field>
              <Field label="名"><input value={form.givenName} maxLength={2} onChange={e => update('givenName', e.target.value)} /></Field>
            </div>
            <p className="hint">可试试：张子涵 · 李思珍 · 王浩然 · 陈雨欣</p>
            <div className="row-2">
              <Field label="固定辈分字"><input value={form.generationChar} maxLength={1} placeholder="如 思" onChange={e => update('generationChar', e.target.value)} /></Field>
              <Field label="避讳字"><input value={form.avoidChars} maxLength={4} placeholder="长辈名讳/二胎已用" onChange={e => update('avoidChars', e.target.value)} /></Field>
            </div>
            <Field label="取名模式">
              <select value={form.namingMode} onChange={e => update('namingMode', e.target.value as BirthForm['namingMode'])}>
                {Object.entries(NAMING_MODE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
            <Field label="取名 · 五行取用口径">
              <select value={form.namingElementMode ?? ''} onChange={e => update('namingElementMode', (e.target.value || undefined) as BirthForm['namingElementMode'])}>
                <option value="">综合（偏旁优先，兼容旧口径）</option>
                <option value="RADICAL">仅看偏旁五行</option>
                <option value="MEANING">仅看字义五行</option>
                <option value="SOUND">仅看音律五行</option>
                <option value="STRICT_ALL">三者皆合（严格）</option>
              </select>
            </Field>
            <Field label="取名 · 名字字数">
              <select value={form.namingNameLength ?? 'BOTH'} onChange={e => update('namingNameLength', e.target.value as BirthForm['namingNameLength'])}>
                <option value="BOTH">单字 + 双字（公平配额）</option>
                <option value="DOUBLE">仅双字名</option>
                <option value="SINGLE">仅单字名</option>
              </select>
            </Field>
            <Field label="取名 · 评分权重预设">
              <select value={form.namingWeightPreset ?? ''} onChange={e => update('namingWeightPreset', (e.target.value || undefined) as BirthForm['namingWeightPreset'])}>
                {Object.entries(NAME_WEIGHT_PRESETS).map(([k, v]) => <option key={k} value={k}>{v.label} · {v.note}</option>)}
                <option value="">自定义（默认权重）</option>
              </select>
            </Field>
            <label className="check-line"><input type="checkbox" checked={!!form.namingAvoidUnfavorable} onChange={e => update('namingAvoidUnfavorable', e.target.checked)} />硬过滤八字忌神用字</label>
            {form.namingMode !== 'PERSONAL' && (
              <Field label="公司名 / 笔名前缀"><input value={form.brandPrefix} maxLength={4} onChange={e => update('brandPrefix', e.target.value)} /></Field>
            )}

            <div className="form-actions">
              <button className="primary" onClick={() => { void handleSave(); }}>保存命例到本机</button>
              <button className="ghost-btn" onClick={() => { setForm(DEFAULT_FORM); switchTab('overview'); setProfileView(null); }}>恢复默认</button>
            </div>
            {saved.length > 0 && <p className="hint">本机已保存 {saved.length} 个命例</p>}

            {saved.length > 0 && (
              <div className="saved-list">
                {saved.slice(0, 6).map(p => (
                  <div key={p.id} className={`saved-item ${lastSavedId === p.id ? 'active' : ''}`}>
                    <button className="saved-load" onClick={() => applyProfile(p)}>
                      <strong>{p.input.localDateTime.year}-{String(p.input.localDateTime.month).padStart(2, '0')}-{String(p.input.localDateTime.day).padStart(2, '0')} {String(p.input.localDateTime.hour).padStart(2, '0')}:{String(p.input.localDateTime.minute).padStart(2, '0')}</strong>
                      <em>{p.input.gender === 'MALE' ? '男' : '女'} · {p.versions.contentPackVersion} · 笔记 {p.feedbackNotes?.length ?? 0}</em>
                    </button>
                    <button type="button" className="saved-del" aria-label="删除该命例" title="删除" onClick={() => { void handleDeleteProfile(p.id); }}>×</button>
                  </div>
                ))}
              </div>
            )}

            <div className="divider" />

            <section className="selfcheck">
              <div className="panel-title"><h3>引擎自检</h3><span className="hint">离线 · 零上传</span></div>
              <ul className="selfcheck-list">
                <li><span>历法真源</span><b>tyme4ts@1.5.7</b></li>
                <li><span>规则包</span><b>{rulePack.packId}@{rulePack.version}</b><i>校验和通过</i></li>
                <li><span>语料包</span><b>{form.locale === 'zh-Hant' ? 'core-default-hant' : contentPack.packId}@{form.locale === 'zh-Hant' ? '0.1.0' : contentPack.version}</b><i>校验和通过</i></li>
                <li><span>忠告卡</span><b>{result.report?.domainSections.reduce((a, s) => a + s.cards.length, 0) ?? 0} 张命中</b></li>
                <li><span>命中格局</span><b>{result.ruleFired.length} 条</b></li>
                <li><span>盘面信号</span><b>{result.signals.length} 条</b></li>
                <li><span>时区来源</span><b>{result.trueSolar?.tzSource ?? '—'}</b></li>
              </ul>
            </section>
          </section>
        </aside>

        <main className="content" ref={mainRef}>
          {result.error && (
            <div className="error-box">
              <strong>时间解析错误</strong>
              <p>{result.error}</p>
            </div>
          )}

          {shareData !== null && (
            <section className="panel share-panel">
              <div className="panel-title"><h3>脱敏分享报告（只读）</h3><button className="ghost-btn small" onClick={() => { setShareData(null); window.history.replaceState(null, '', window.location.pathname); }}>关闭</button></div>
              <pre className="ai-text">{JSON.stringify(shareData, null, 2)}</pre>
            </section>
          )}

          {profileView && versionDiff && (
            <section className="panel diff-panel">
              <div className="panel-title">
                <h3>历史命例版本核对</h3>
                <button className="ghost-btn small" onClick={() => setProfileView(null)}>关闭</button>
              </div>
              {versionDiff.changed ? (
                <>
                  <p className="hint">该命例保存时的版本与当前运行版本不一致，请选择查看方式：</p>
                  <div className="diff-fields">
                    {versionDiff.fields.map(f => (
                      <span key={f.field} className="diff-pill">{f.label}：{f.saved} → {f.current}</span>
                    ))}
                  </div>
                </>
              ) : (
                <p className="hint">版本一致，可直接对照当前重算结果。</p>
              )}
              <div className="query-actions">
                <button className={profileView.mode === 'OLD' ? 'primary' : 'ghost-btn'} onClick={() => setProfileView({ ...profileView, mode: 'OLD' })}>按旧版快照查看</button>
                <button className={profileView.mode === 'NEW' ? 'primary' : 'ghost-btn'} onClick={() => setProfileView({ ...profileView, mode: 'NEW' })}>按新版重算并高亮差异</button>
              </div>
              {profileView.mode === 'OLD' && (
                <pre className="ai-text snapshot-text">{reportTextOf(profileView.profile.cachedResultSnapshot as ComputeResult['report'])}</pre>
              )}
              {profileView.mode === 'NEW' && snapshotDiff && (
                <div className="snapshot-diff">
                  <div><strong>摘要变化：</strong>{snapshotDiff.summaryChanged ? '是' : '否'}</div>
                  <div><strong>新增领域：</strong>{snapshotDiff.addedDomains.join('、') || '无'}</div>
                  <div><strong>消失领域：</strong>{snapshotDiff.removedDomains.join('、') || '无'}</div>
                  <div className="diff-added"><strong>新增忠告卡：</strong>{snapshotDiff.addedCards.join('；') || '无'}</div>
                  <div className="diff-removed"><strong>不再出现的忠告卡：</strong>{snapshotDiff.removedCards.join('；') || '无'}</div>
                </div>
              )}
            </section>
          )}

          <nav className="tabs" aria-label="功能导航">
            {TABS.map(t => (
              <button
                key={t.key}
                type="button"
                className={tab === t.key ? 'active' : ''}
                aria-current={tab === t.key ? 'page' : undefined}
                onClick={() => switchTab(t.key)}
              >
                {t.label}
                {t.key === 'report' && result.report && <span className="tab-count">{result.report.domainSections.reduce((a, s) => a + s.cards.length, 0)}</span>}
              </button>
            ))}
          </nav>

          {!computeReady ? (
            <section className="panel"><p className="hint">正在初始化本地排盘引擎…（全部计算在本机完成，不上传数据）</p></section>
          ) : !result.error && (
            <>
              {tab === 'overview' && <Overview result={result} onPick={setActiveRef} onOpenTimeline={() => switchTab('timeline')} locale={form.locale} />}
              {tab === 'bazi' && <BaziView result={result} />}
              {tab === 'zwds' && <ZwdsView result={result} />}
              {tab === 'timeline' && <TimelineView result={result} />}
              {tab === 'synastry' && (
                <Suspense fallback={<p className="hint">正在按需加载双人合盘模块…</p>}>
                  <SynastryView currentPerson={currentPersonForSynastry} />
                </Suspense>
              )}
              {tab === 'report' && <ReportView result={result} onPick={setActiveRef} locale={form.locale} />}
              {tab === 'naming' && (
                <NamingView
                  result={result}
                  surname={form.surname}
                  givenName={form.givenName}
                  gender={form.gender}
                  usefulElements={(result.bazi?.usefulElements ?? []).map(e => ELEMENT_FROM_CN[e]).filter((e): e is 'WOOD' | 'FIRE' | 'EARTH' | 'METAL' | 'WATER' => !!e)}
                  unfavorableElements={(result.bazi?.unfavorableElements ?? []).map(e => ELEMENT_FROM_CN[e]).filter((e): e is 'WOOD' | 'FIRE' | 'EARTH' | 'METAL' | 'WATER' => !!e)}
                  elementMode={form.namingElementMode}
                  avoidUnfavorable={form.namingAvoidUnfavorable}
                  avoidChars={form.avoidChars}
                  generationChar={form.generationChar}
                  confirmedTraditional={confirmedTraditional}
                  onConfirmTraditional={(ch, trad) => setConfirmedTraditional(prev => ({ ...prev, [ch]: trad }))}
                  nameLength={form.namingNameLength ?? 'BOTH'}
                  weightPreset={form.namingWeightPreset}
                  onNameLengthChange={v => update('namingNameLength', v)}
                  onWeightPresetChange={v => update('namingWeightPreset', v)}
                  dictReady={dictReady}
                />
              )}

              {tab === 'report' && (
                <>
                  <AiPolishPanel
                    result={result}
                    query={query}
                    setQuery={setQuery}
                    onShare={handleShare}
                    onOpenPrivacy={() => setShowPrivacy(true)}
                  />
                  <FeedbackPanel
                    ensureProfileId={ensureProfileId}
                    existingNotes={lastProfile?.feedbackNotes}
                  />
                </>
              )}
            </>
          )}
        </main>
      </div>

      {activeRef && (
        <div className="modal-backdrop" onClick={() => setActiveRef(null)}>
          <div className="modal" role="dialog" aria-modal="true" aria-label="证据溯源" onClick={e => e.stopPropagation()}>
            <div className="modal-head">
              <span className={`ev-dot ev-${activeRef.system.toLowerCase()}`} />
              <h3>证据溯源</h3>
              <button type="button" className="modal-close" aria-label="关闭证据溯源" onClick={() => setActiveRef(null)}>×</button>
            </div>
            <dl className="ref-detail">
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

      <PrivacyModal open={showPrivacy} onClose={() => setShowPrivacy(false)} />

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
