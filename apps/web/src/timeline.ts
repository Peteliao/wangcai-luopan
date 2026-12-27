import { BRANCHES, STEMS, branchIndexOf, stemIndexOf } from '../../../packages/core-bazi/src/index';
import { buildOverlayLayer, branchIndex } from '../../../packages/core-zwds/src/index';
import type { ComputeResult } from './engine';

export interface YearOutlook {
  year: number;
  /** 周岁（按公历年差估算） */
  age: number;
  /** 虚岁 */
  suiAge: number;
  ganzhi: string;
  tenGod: string;
  /** 是否命中喜用五行 */
  usefulHit: boolean;
  score: number;
  tags: string[];
  note: string;
}

export interface DecadeOutlook {
  index: number;
  label: string;
  startAge: number;
  endAge: number;
  startYear: number;
  endYear: number;
  pillar: string;
  tenGod: string;
  score: number;
  usefulHits: number;
  summary: string;
  opportunities: string[];
  cautions: string[];
  zwds?: {
    palaceName: string;
    stemBranch: string;
    siHuaStem: string;
    mutagens: string[];
    majorStars: string[];
  };
  years: YearOutlook[];
}

export interface LifeTimeline {
  birthYear: number;
  currentYear: number;
  currentAge: number;
  lifeStage: string;
  currentDecadeLabel: string;
  overallSummary: string;
  curve: Array<{ age: number; year: number; score: number }>;
  decades: DecadeOutlook[];
  peakYears: YearOutlook[];
  cautionYears: YearOutlook[];
  disclaimer: string;
}

const STEM_ELEMENT: Record<string, string> = {
  甲: '木', 乙: '木', 丙: '火', 丁: '火', 戊: '土', 己: '土', 庚: '金', 辛: '金', 壬: '水', 癸: '水',
};
const BRANCH_ELEMENT: Record<string, string> = {
  子: '水', 丑: '土', 寅: '木', 卯: '木', 辰: '土', 巳: '火', 午: '火', 未: '土', 申: '金', 酉: '金', 戌: '土', 亥: '水',
};
const GENERATES: Record<string, string> = { 木: '火', 火: '土', 土: '金', 金: '水', 水: '木' };
const OVERCOMES: Record<string, string> = { 木: '土', 土: '水', 水: '火', 火: '金', 金: '木' };

/** 相对日主的十神（用于流年干支） */
function tenGodOf(dayStem: string, targetStem: string): string {
  const dayEl = STEM_ELEMENT[dayStem];
  const tgtEl = STEM_ELEMENT[targetStem];
  const samePolarity = stemIndexOf(dayStem) % 2 === stemIndexOf(targetStem) % 2;
  if (!dayEl || !tgtEl) return '—';
  if (dayEl === tgtEl) return samePolarity ? '比肩' : '劫财';
  if (GENERATES[dayEl] === tgtEl) return samePolarity ? '食神' : '伤官';
  if (GENERATES[tgtEl] === dayEl) return samePolarity ? '偏印' : '正印';
  if (OVERCOMES[dayEl] === tgtEl) return samePolarity ? '偏财' : '正财';
  if (OVERCOMES[tgtEl] === dayEl) return samePolarity ? '七杀' : '正官';
  return '—';
}

function ganzhiOfYear(year: number): { stem: string; branch: string; ganzhi: string; index: number } {
  const idx = ((year - 4) % 60 + 60) % 60;
  const stem = STEMS[idx % 10];
  const branch = BRANCHES[idx % 12];
  return { stem, branch, ganzhi: `${stem}${branch}`, index: idx };
}

export function lifeStageOf(age: number): string {
  if (age < 7) return '幼年';
  if (age < 13) return '童年';
  if (age < 19) return '少年';
  if (age < 31) return '青年';
  if (age < 46) return '壮年';
  if (age < 61) return '中年';
  return '晚年';
}

const clampScore = (n: number) => Math.max(15, Math.min(95, Math.round(n)));

const TEN_GOD_HINT: Record<string, string> = {
  正印: '学习、贵人支持与资质积累的倾向较强',
  偏印: '独立思考、专业钻研与非主流路径的倾向较强',
  食神: '表达、创作与生活品质改善的倾向较强',
  伤官: '突破、表达与打破常规的倾向较强，需留意沟通方式',
  正财: '稳健收入与务实经营的倾向较强',
  偏财: '机会型收入与人脉资源活跃，需留意现金流管理',
  正官: '规则、职位与责任加身的倾向较强',
  七杀: '压力、竞争与快速成长的倾向并存，宜先稳后进',
  比肩: '自主意识与同辈协作增强，也需留意资源分配',
  劫财: '行动力与竞争心增强，需留意合伙分账与冲动支出',
};

function buildDecadeYears(
  startYear: number, endYear: number, birthYear: number, decadePillar: string,
  decadeScore: number, dayStem: string, dayBranch: string, yearBranch: string, useful: string[],
): YearOutlook[] {
  const years: YearOutlook[] = [];
  for (let y = startYear; y <= endYear; y++) {
    const gz = ganzhiOfYear(y);
    const tg = tenGodOf(dayStem, gz.stem);
    const el = STEM_ELEMENT[gz.stem];
    const brEl = BRANCH_ELEMENT[gz.branch];
    const usefulHit = useful.includes(el) || useful.includes(brEl);
    const tags: string[] = [];
    let score = decadeScore;
    if (usefulHit) { score += 8; tags.push('喜用之年'); }
    if (Math.abs(branchIndexOf(gz.branch) - branchIndexOf(dayBranch)) === 6) { score -= 8; tags.push('冲日支'); }
    if (Math.abs(branchIndexOf(gz.branch) - branchIndexOf(yearBranch)) === 6) { score -= 4; tags.push('冲年支'); }
    if (gz.ganzhi === decadePillar) { score -= 6; tags.push('岁运并临'); }
    if (y === startYear && startYear > birthYear) { tags.push('换大运'); }
    if (y === new Date().getFullYear()) { tags.push('当前年份'); }
    if (['正官', '七杀'].includes(tg) && !usefulHit) { score -= 4; tags.push('官杀压力'); }
    if (['正财', '偏财'].includes(tg) && usefulHit) { score += 4; tags.push('财星得用'); }
    const notes: string[] = [TEN_GOD_HINT[tg] ?? '节奏相对平稳'];
    if (tags.includes('冲日支')) notes.push('流年与日支相冲，环境、居所或亲密关系容易出现调整窗口');
    if (tags.includes('岁运并临')) notes.push('流年与大运干支相同，转折与压力信号叠加，重大决定宜留冷静期');
    if (tags.includes('换大运')) notes.push('进入新一步大运，长期方向与外部环境容易切换');
    if (tags.includes('喜用之年')) notes.push('五行与喜用取向呼应，适合推进重要计划');
    years.push({
      year: y,
      age: y - birthYear,
      suiAge: y - birthYear + 1,
      ganzhi: gz.ganzhi,
      tenGod: tg,
      usefulHit,
      score: clampScore(score),
      tags,
      note: notes.join('；') + '。',
    });
  }
  return years;
}

/**
 * 一生运势时间轴（离线确定性启发式，非宿命论预测）。
 * 组合：八字大运（周岁） × 紫微大限（虚岁） × 流年干支（十神 / 冲合 / 喜用）。
 * 仅描述阶段主题与倾向，不做宿命判断。
 */
export function computeLifeTimeline(result: ComputeResult): LifeTimeline | null {
  const bazi = result.bazi;
  if (!bazi) return null;
  const birthYear = result.effectiveCivil.year;
  const currentYear = result.currentYear;
  const currentAge = Math.max(0, currentYear - birthYear);
  const dayStem = bazi.dayMaster.stem;
  const dayBranch = bazi.pillars[2]?.branch ?? '子';
  const yearBranch = bazi.pillars[0]?.branch ?? '子';
  const useful = bazi.usefulElements as string[];

  const luckPillars = bazi.luckPillars ?? [];
  const decades: DecadeOutlook[] = [];

  const pushDecade = (
    index: number, label: string, pillar: string, tenGod: string,
    startAge: number, endAge: number, startYear: number, endYear: number,
  ) => {
    const stem = pillar[0] ?? '';
    const branch = pillar[1] ?? '';
    const els = [STEM_ELEMENT[stem], BRANCH_ELEMENT[branch]].filter(Boolean) as string[];
    const usefulHits = els.filter(e => useful.includes(e)).length;
    let score = 50 + usefulHits * 14;
    if (['正印', '偏印', '食神', '伤官', '正财', '偏财'].includes(tenGod)) score += 6;
    if (['正官', '七杀'].includes(tenGod)) score += 2;
    if (['比肩', '劫财'].includes(tenGod)) score -= 4;
    score = clampScore(score);

    // 紫微大限对照：用该阶段中间年份定位大限层
    let zwds: DecadeOutlook['zwds'];
    if (result.zwds && endAge >= 4) {
      try {
        const midAge = Math.floor((startAge + endAge) / 2);
        const midYear = birthYear + midAge;
        const layer = buildOverlayLayer(result.zwds, 'DECADAL', { currentYear: midYear, gender: result.zwds.gender });
        const palace = result.zwds.palaces.find(p => branchIndex(p.earthlyBranch) === layer.mingBranchIndex);
        zwds = {
          palaceName: palace?.name ?? layer.palaceNameByBranch[result.zwds.palaces[layer.mingBranchIndex]?.earthlyBranch ?? ''] ?? '大限',
          stemBranch: palace ? `${palace.heavenlyStem}${palace.earthlyBranch}` : '—',
          siHuaStem: layer.siHuaStem,
          mutagens: layer.mutagenStars.map(m => `${m.star}化${m.hua}→${m.palaceName}`),
          majorStars: palace?.majorStars.map(s => s.name) ?? [],
        };
      } catch {
        // 紫微大限不可用时仅展示八字大运
      }
    }

    const opportunities: string[] = [];
    const cautions: string[] = [];
    if (usefulHits > 0) opportunities.push(`大运五行契合喜用（${els.filter(e => useful.includes(e)).join('、')}），适合主动布局与积累`);
    else cautions.push('大运五行与喜用取向呼应较少，宜稳守基本盘、减少高杠杆决策');
    if (['正印', '偏印'].includes(tenGod)) opportunities.push('印星主学习与贵人，适合进修、考证、建立专业壁垒');
    if (['食神', '伤官'].includes(tenGod)) opportunities.push('食伤主输出与表达，适合作品、创业、个人品牌与技术创新');
    if (['正财', '偏财'].includes(tenGod)) opportunities.push('财星主经营与资源，适合业务拓展与资产规划');
    if (['正官', '七杀'].includes(tenGod)) cautions.push('官杀主压力与责任，注意节奏管理与权责边界，避免硬扛');
    if (['比肩', '劫财'].includes(tenGod)) cautions.push('比劫主竞争与分利，合伙分账与借贷担保需白纸黑字');
    if (zwds && zwds.mutagens.some(m => m.includes('化忌'))) cautions.push(`紫微大限见${zwds.mutagens.find(m => m.includes('化忌'))}，相关宫位议题容易被放大`);
    if (zwds && zwds.mutagens.some(m => m.includes('化禄'))) opportunities.push(`紫微大限见${zwds.mutagens.find(m => m.includes('化禄'))}，资源与助力相对活跃`);

    const years = buildDecadeYears(startYear, endYear, birthYear, pillar, score, dayStem, dayBranch, yearBranch, useful);
    const summary = `此阶段行「${pillar}」运，十神为${tenGod}：${TEN_GOD_HINT[tenGod] ?? '整体节奏相对平稳'}。` +
      (usefulHits > 0 ? '五行与喜用同向，是较适合主动推进的十年。' : '五行与喜用呼应有限，更适合蓄力、打磨与风险控制。');

    decades.push({
      index, label, startAge, endAge, startYear, endYear, pillar, tenGod, score, usefulHits,
      summary, opportunities, cautions, zwds, years,
    });
  };

  // 童限（起运前）：以月柱为参照
  const first = luckPillars[0];
  const firstStartYear = first ? Number(first.startSolar.slice(0, 4)) : birthYear;
  if (first && firstStartYear > birthYear) {
    const monthPillar = bazi.pillars[1];
    pushDecade(0, '童限', `${monthPillar.stem}${monthPillar.branch}`, monthPillar.tenGod, 0, Math.max(0, first.startAge - 1), birthYear, firstStartYear - 1);
  }

  luckPillars.forEach((lp, i) => {
    const startYear = Number(lp.startSolar.slice(0, 4));
    const nextStart = luckPillars[i + 1] ? Number(luckPillars[i + 1].startSolar.slice(0, 4)) : null;
    const endYear = nextStart ? nextStart - 1 : startYear + Math.max(1, lp.endAge - lp.startAge);
    pushDecade(decades.length, `第 ${lp.index} 步大运`, `${lp.stem}${lp.branch}`, lp.tenGod, lp.startAge, lp.endAge, startYear, endYear);
  });

  // 若大运只排到 80 岁左右，补一段晚年总览至 90 岁
  const last = decades[decades.length - 1];
  if (last && last.endAge < 90) {
    const startYear = last.endYear + 1;
    const endYear = birthYear + 89;
    if (endYear >= startYear) {
      const lp = luckPillars[luckPillars.length - 1];
      pushDecade(decades.length, '晚运延展', `${lp?.stem ?? ''}${lp?.branch ?? ''}`, lp?.tenGod ?? '—', last.endAge + 1, 90, startYear, endYear);
    }
  }

  // 一生曲线：0–89 岁逐年
  const curve: Array<{ age: number; year: number; score: number }> = [];
  for (let age = 0; age < 90; age++) {
    const year = birthYear + age;
    const d = decades.find(x => year >= x.startYear && year <= x.endYear);
    const y = d?.years.find(x => x.year === year);
    curve.push({ age, year, score: y?.score ?? d?.score ?? 50 });
  }

  const allYears = decades.flatMap(d => d.years);
  const peakYears = [...allYears].sort((a, b) => b.score - a.score).slice(0, 5);
  const cautionYears = [...allYears].sort((a, b) => a.score - b.score).slice(0, 5);

  const currentDecade = decades.find(d => currentYear >= d.startYear && currentYear <= d.endYear);
  const currentOutlook = currentDecade?.years.find(y => y.year === currentYear);
  const bestDecade = [...decades].sort((a, b) => b.score - a.score)[0];
  const overallSummary =
    `一生共排 ${decades.length} 个阶段：起运前为童限，随后每十年一步大运，并与紫微大限并列对照。` +
    `当前 ${currentAge} 岁（${lifeStageOf(currentAge)}），处于「${currentDecade?.label ?? '—'} ${currentDecade?.pillar ?? ''}」阶段` +
    (currentOutlook ? `，${currentYear} 年流年 ${currentOutlook.ganzhi}（${currentOutlook.tenGod}），${currentOutlook.note}` : '。') +
    `相对更契合喜用的阶段为「${bestDecade?.label ?? '—'} ${bestDecade?.pillar ?? ''}」（${bestDecade?.startAge ?? 0}–${bestDecade?.endAge ?? 0} 岁），可作为长期布局的参考窗口。` +
    '所有阶段与年份均为倾向性提示，具体事件取决于个人选择、环境与行动，不构成宿命判断。';

  return {
    birthYear,
    currentYear,
    currentAge,
    lifeStage: lifeStageOf(currentAge),
    currentDecadeLabel: currentDecade ? `${currentDecade.label} ${currentDecade.pillar}` : '—',
    overallSummary,
    curve,
    decades,
    peakYears,
    cautionYears,
    disclaimer:
      '本页为离线确定性启发式推演（大运 × 大限 × 流年），描述的是阶段主题与倾向，不是「注定发生的大事」。' +
      '具体事件取决于个人选择、环境与行动；若关注健康，请以正规体检与专业医师意见为准。',
  };
}
