import { describe, it, expect } from 'vitest';
import { NormalizedSignalSchema } from '../../core-report/src/schema';
import {
  EARTHLY_BRANCHES,
  HUA_TYPES,
  buildActiveTimeCursor,
  buildFlyState,
  buildOverlayLayer,
  computeZwds,
  overlayToSignals,
} from '../src/index';

const BIRTH = { year: 1990, month: 7, day: 15, hour: 8, minute: 0, second: 0 };
const chart = computeZwds(BIRTH, 'MALE', 2026);

const STEMS = '甲乙丙丁戊己庚辛壬癸';

/** 既有标签，overlayToSignals 不得复用 */
const LEGACY_TAGS = [
  'zwds.spouse_clash_or_ji',
  'zwds.home_or_parent_self_hua',
  'zwds.ming_stars',
  'zwds.leadership',
  'zwds.insight',
  'wealth.opportunity',
  'wealth.partner_leak',
  'bazi.shang_guan_pei_yin',
  'social.helper_present',
  'social.drain_risk',
  'wellness.high_pressure_signal',
];

describe('buildOverlayLayer · 本命层', () => {
  const layer = buildOverlayLayer(chart, 'NATAL');

  it('十二分支齐备且宫干来源全为本命', () => {
    expect(layer.layerId).toBe('NATAL');
    expect(layer.branchOrder).toHaveLength(12);
    for (const b of EARTHLY_BRANCHES) {
      expect(layer.palaceNameByBranch[b]).toBeTruthy();
      expect(layer.palaceStemSource[b]).toBe('NATAL');
    }
    expect(Object.values(layer.palaceStemSource).every(s => s === 'NATAL')).toBe(true);
  });

  it('四化落宫的四化类型合法', () => {
    expect(layer.mutagenStars.length).toBeGreaterThan(0);
    for (const m of layer.mutagenStars) {
      expect(HUA_TYPES).toContain(m.hua);
      expect(m.star).not.toBe('');
      expect(layer.palaceNameByBranch[m.branch]).toBeTruthy();
    }
  });

  it('四化起点干为天干，命宫运曜为空', () => {
    expect(STEMS).toContain(layer.siHuaStem);
    expect(layer.siHuaSourceBranch).toBe(chart.soulBranch);
    expect(layer.transitStars).toHaveLength(0);
    expect(layer.mingBranchIndex).toBe((EARTHLY_BRANCHES as readonly string[]).indexOf(chart.soulBranch));
  });
});

describe('buildOverlayLayer · 大限/流年层', () => {
  const decadal = buildOverlayLayer(chart, 'DECADAL', { currentYear: 2026, gender: 'MALE' });
  const annual = buildOverlayLayer(chart, 'ANNUAL', { currentYear: 2026, gender: 'MALE' });

  it('大限层构建不抛错且四化起点干为天干', () => {
    expect(decadal.layerId).toBe('DECADAL');
    expect(STEMS).toContain(decadal.siHuaStem);
    expect(Object.keys(decadal.palaceNameByBranch)).toHaveLength(12);
    expect(decadal.mutagenStars.length).toBeGreaterThan(0);
  });

  it('流年层同样可构建', () => {
    expect(annual.layerId).toBe('ANNUAL');
    expect(STEMS).toContain(annual.siHuaStem);
    expect(Object.keys(annual.palaceNameByBranch)).toHaveLength(12);
  });

  it('宫干来源区分本命与层内重遁', () => {
    for (const layer of [decadal]) {
      const sources = Object.values(layer.palaceStemSource);
      expect(sources.every(s => s === 'NATAL' || s === 'LAYER_REDERIVED')).toBe(true);
      expect(sources.filter(s => s === 'LAYER_REDERIVED').length).toBeGreaterThan(0);
      expect(layer.palaceStemSource[layer.siHuaSourceBranch]).toBe('LAYER_REDERIVED');
    }
    // ANNUAL 层不得把流年天干硬覆盖到单一宫的 palaceStemByBranch
    expect(Object.values(annual.palaceStemSource).filter(s => s === 'LAYER_REDERIVED')).toHaveLength(0);
  });

  it('运限数据不可用时降级而不抛错', () => {
    const broken = buildOverlayLayer({ ...chart, timeIndex: undefined, time: '未知时辰' }, 'DECADAL', {
      currentYear: 2026,
      gender: 'MALE',
    });
    expect(broken.layerId).toBe('DECADAL');
    expect(broken.mutagenStars).toHaveLength(0);
    expect(broken.transitStars).toHaveLength(0);
    expect(broken.flyTargets).toHaveLength(0);
  });
});

describe('buildFlyState', () => {
  const layers = [
    buildOverlayLayer(chart, 'NATAL'),
    buildOverlayLayer(chart, 'DECADAL', { currentYear: 2026, gender: 'MALE' }),
    buildOverlayLayer(chart, 'ANNUAL', { currentYear: 2026, gender: 'MALE' }),
  ];
  const state = buildFlyState(layers);

  it('边数与各层四化目标数守恒', () => {
    const targets = layers.reduce((n, l) => n + l.flyTargets.length, 0);
    expect(state.edges).toHaveLength(targets);
    expect(state.edges.length).toBeGreaterThan(0);
  });

  it('每条边的起落都能解析到已知宫名', () => {
    const known = new Set(layers.flatMap(l => Object.keys(l.palaceNameByBranch)));
    for (const e of state.edges) {
      expect(known.has(e.from)).toBe(true);
      expect(known.has(e.to)).toBe(true);
      expect(e.conditionFlags).toContain(e.layer);
      expect(HUA_TYPES).toContain(e.huaType);
      expect(e.priority).toBeGreaterThan(0);
      expect(['FORWARD', 'BACKWARD']).toContain(e.direction);
    }
  });

  it('边 id 唯一', () => {
    expect(new Set(state.edges.map(e => e.id)).size).toBe(state.edges.length);
  });

  it('忌转忌链长度均不小于 2', () => {
    for (const chain of state.jiToJiChains) {
      expect(chain.length).toBeGreaterThanOrEqual(2);
      const edgeIds = new Set(state.edges.map(e => e.id));
      for (const id of chain) expect(edgeIds.has(id)).toBe(true);
    }
  });

  it('禄随忌走的记录可解析', () => {
    for (const p of state.luFollowsJi) {
      expect(p.luBranch).not.toBe('');
      expect(p.jiBranch).not.toBe('');
    }
  });

  it('本命层能识别出忌转忌链', () => {
    const natalState = buildFlyState([buildOverlayLayer(chart, 'NATAL')]);
    expect(natalState.jiToJiChains.length).toBeGreaterThan(0);
    expect(natalState.luFollowsJi.length).toBeGreaterThan(0);
  });

  it('自化（飞回本宫）方向记为 BACKWARD', () => {
    const annual = buildOverlayLayer(chart, 'ANNUAL', { currentYear: 2026, gender: 'MALE' });
    const annualState = buildFlyState([annual]);
    const selfEdges = annualState.edges.filter(e => e.from === e.to);
    expect(selfEdges.length).toBeGreaterThan(0);
    for (const e of selfEdges) {
      expect(e.direction).toBe('BACKWARD');
      expect(e.conditionFlags).toContain('SELF_HUA');
    }
  });

  it('空输入不抛错', () => {
    const empty = buildFlyState([]);
    expect(empty.edges).toHaveLength(0);
    expect(empty.jiToJiChains).toHaveLength(0);
    expect(empty.luFollowsJi).toHaveLength(0);
    expect(empty.crossLayerEdges).toHaveLength(0);
  });
});

describe('overlayToSignals', () => {
  const layer = buildOverlayLayer(chart, 'DECADAL', { currentYear: 2026, gender: 'MALE' });
  const signals = overlayToSignals(layer, chart);

  it('输出通过 NormalizedSignalSchema 校验', () => {
    expect(signals.length).toBeGreaterThan(0);
    for (const s of signals) {
      expect(() => NormalizedSignalSchema.parse(s)).not.toThrow();
      expect(s.system).toBe('ZWDS');
      expect(s.evidenceRefs.length).toBeGreaterThan(0);
      expect(s.tags.length).toBeGreaterThan(0);
      expect(s.weight).toBeGreaterThanOrEqual(0);
      expect(s.weight).toBeLessThanOrEqual(100);
    }
  });

  it('新标签不与既有标签冲突', () => {
    const tags = new Set(signals.flatMap(s => s.tags));
    for (const t of tags) expect(LEGACY_TAGS).not.toContain(t);
  });
});

describe('buildActiveTimeCursor', () => {
  it('按虚岁定位紫微大限，并并列八字起运轴', () => {
    const cursor = buildActiveTimeCursor(chart, {
      utcInstant: Date.UTC(2026, 5, 1),
      suiAge: 37,
      baziStartAge: 8,
    });
    expect(cursor.utcInstant).toBe(Date.UTC(2026, 5, 1));
    expect(cursor.suiAge).toBe(37);
    expect(cursor.baziStartAge).toBe(8);
    expect(cursor.decadalRange[0]).toBeLessThanOrEqual(37);
    expect(cursor.decadalRange[1]).toBeGreaterThanOrEqual(37);
    expect(cursor.decadalName).not.toBe('');
  });
});
