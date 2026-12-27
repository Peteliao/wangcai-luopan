import type { NormalizedSignal } from '../../core-report/src/schema';
import type { ZwdsChart } from './chart';
import { branchIndex } from './chart';
import type { HuaType, OverlayLayerId } from './chart';
import { LAYER_LABELS } from './overlay';
import type { OverlayLayer } from './overlay';
import { buildFlyState } from './fly';

/** 层标识 → 信号标签前缀（小写） */
const LAYER_KEYS: Record<OverlayLayerId, string> = {
  NATAL: 'natal',
  DECADAL: 'decadal',
  ANNUAL: 'annual',
};

/** 四化 → 标签后缀 */
const HUA_KEYS: Record<HuaType, string> = {
  禄: 'lu',
  权: 'quan',
  科: 'ke',
  忌: 'ji',
};

/** 宫名 → 领域映射（未命中时按层取默认领域） */
const PALACE_DOMAIN: Record<string, NormalizedSignal['domain']> = {
  命宫: 'CORE_SELF',
  身宫: 'CORE_SELF',
  来因: 'CORE_SELF',
  财帛: 'WEALTH',
  官禄: 'CAREER',
  夫妻: 'RELATIONSHIP',
  父母: 'FAMILY',
  田宅: 'FAMILY',
  子女: 'FAMILY',
  兄弟: 'SOCIAL',
  仆役: 'SOCIAL',
  交友: 'SOCIAL',
  迁移: 'SOCIAL',
  疾厄: 'WELLNESS_HABIT',
  福德: 'LEARNING',
};

const LAYER_HORIZON: Record<OverlayLayerId, NormalizedSignal['horizon']> = {
  NATAL: 'LIFELONG',
  DECADAL: 'DECADE',
  ANNUAL: 'ANNUAL',
};

const LAYER_DEFAULT_DOMAIN: Record<OverlayLayerId, NormalizedSignal['domain']> = {
  NATAL: 'CORE_SELF',
  DECADAL: 'TIMING_DECADE',
  ANNUAL: 'TIMING_YEAR',
};

const HUA_WEIGHT: Record<HuaType, number> = { 禄: 50, 权: 45, 科: 40, 忌: 55 };
const HUA_POLARITY: Record<HuaType, NormalizedSignal['polarity']> = {
  禄: 'OPPORTUNITY',
  权: 'OPPORTUNITY',
  科: 'OPPORTUNITY',
  忌: 'RISK',
};

function domainOf(palaceName: string, layerId: OverlayLayerId): NormalizedSignal['domain'] {
  return PALACE_DOMAIN[palaceName] ?? LAYER_DEFAULT_DOMAIN[layerId];
}

function signal(
  id: string,
  domain: NormalizedSignal['domain'],
  horizon: NormalizedSignal['horizon'],
  polarity: NormalizedSignal['polarity'],
  weight: number,
  tags: string[],
  evidenceRefs: NormalizedSignal['evidenceRefs'],
  slots: NormalizedSignal['slots'] = {},
): NormalizedSignal {
  return {
    id,
    domain,
    horizon,
    system: 'ZWDS',
    polarity,
    weight,
    tags,
    conflictsWithTags: [],
    slots,
    evidenceRefs,
  };
}

/**
 * 把一个叠加层的飞星信息转成归一化信号。
 * 新增标签一律使用 zwds.* 命名空间，避免与既有标签（内容包/规则包依赖）冲突。
 */
export function overlayToSignals(layer: OverlayLayer, chart: ZwdsChart): NormalizedSignal[] {
  const out: NormalizedSignal[] = [];
  const layerKey = LAYER_KEYS[layer.layerId];
  const horizon = LAYER_HORIZON[layer.layerId];
  const layerLabel = LAYER_LABELS[layer.layerId];
  // 本命宫名对照：运限层的宫名会轮转，附本命宫名便于溯源
  const natalNameByBranch = new Map<string, string>();
  for (const p of chart.palaces) natalNameByBranch.set(p.earthlyBranch, p.name);

  // 本层四化落宫
  for (const m of layer.mutagenStars) {
    const huaKey = HUA_KEYS[m.hua];
    const idx = branchIndex(m.branch);
    const domain = domainOf(m.palaceName, layer.layerId);
    const natalPalaceName = natalNameByBranch.get(m.branch) ?? m.palaceName;
    out.push(
      signal(
        `zwds.overlay.${layerKey}.${huaKey}.${idx}`,
        domain,
        horizon,
        HUA_POLARITY[m.hua],
        HUA_WEIGHT[m.hua],
        [`zwds.${layerKey}_fly.${huaKey}`],
        [
          {
            refId: `zwds.overlay.${layerKey}.${huaKey}.b${idx}`,
            system: 'ZWDS',
            kind: 'SIHUA',
            label: `紫微·${layerLabel}${m.palaceName}(${m.branch}) ${m.star}化${m.hua}`,
            confidence: 'CONSENSUS',
          },
        ],
        {
          branch: m.branch,
          palaceName: m.palaceName,
          natalPalaceName,
          star: m.star,
          hua: m.hua,
          layer: layer.layerId,
        },
      ),
    );
  }

  // 忌转忌 / 禄随忌走：仅用本层单独成链时才算
  const state = buildFlyState([layer]);
  const edgeById = new Map(state.edges.map(e => [e.id, e]));
  if (state.jiToJiChains.length > 0) {
    const refs: NormalizedSignal['evidenceRefs'] = [];
    state.jiToJiChains.forEach((chain, i) => {
      const branches = chain.map(id => edgeById.get(id)).map(e => (e ? `${e.from}->${e.to}` : '')).filter(Boolean);
      refs.push({
        refId: `zwds.overlay.${layerKey}.jitoji.c${i}`,
        system: 'ZWDS',
        kind: 'SIHUA',
        label: `紫微·${layerLabel}忌转忌 ${branches.join(' ')}`.slice(0, 60),
        confidence: 'CONSENSUS',
      });
    });
    out.push(
      signal(
        `zwds.overlay.${layerKey}.ji_to_ji`,
        LAYER_DEFAULT_DOMAIN[layer.layerId],
        horizon,
        'RISK',
        70,
        ['zwds.ji_to_ji'],
        refs,
        { layer: layer.layerId, chainCount: state.jiToJiChains.length },
      ),
    );
  }
  if (state.luFollowsJi.length > 0) {
    const refs: NormalizedSignal['evidenceRefs'] = [];
    state.luFollowsJi.slice(0, 12).forEach((pair, i) => {
      refs.push({
        refId: `zwds.overlay.${layerKey}.luji.p${i}`,
        system: 'ZWDS',
        kind: 'SIHUA',
        label: `紫微·${layerLabel}禄随忌走 禄在${pair.luBranch}忌在${pair.jiBranch}`.slice(0, 60),
        confidence: 'CONSENSUS',
      });
    });
    out.push(
      signal(
        `zwds.overlay.${layerKey}.lu_follows_ji`,
        LAYER_DEFAULT_DOMAIN[layer.layerId],
        horizon,
        'RISK',
        60,
        ['zwds.lu_follows_ji'],
        refs,
        { layer: layer.layerId, pairCount: state.luFollowsJi.length },
      ),
    );
  }

  // 运限飞入星曜
  if (layer.transitStars.length > 0) {
    const refs: NormalizedSignal['evidenceRefs'] = [];
    layer.transitStars.slice(0, 12).forEach((t, i) => {
      refs.push({
        refId: `zwds.overlay.${layerKey}.transit.t${i}`,
        system: 'ZWDS',
        kind: 'PALACE_STAR',
        label: `紫微·${layerLabel}飞入 ${t.star}于${t.palaceName}(${t.branch})`.slice(0, 60),
        confidence: 'CONSENSUS',
      });
    });
    out.push(
      signal(
        `zwds.overlay.${layerKey}.transit_stars`,
        LAYER_DEFAULT_DOMAIN[layer.layerId],
        horizon,
        'NEUTRAL',
        25,
        [`zwds.${layerKey}_transit_stars`],
        refs,
        { layer: layer.layerId, starCount: layer.transitStars.length },
      ),
    );
  }

  // 宫位与命宫对照信息，便于下游核对（不产生新标签）
  const mingBranch = layer.branchOrder[layer.mingBranchIndex];
  if (mingBranch) {
    const mingName = layer.palaceNameByBranch[mingBranch] ?? mingBranch;
    out.push(
      signal(
        `zwds.overlay.${layerKey}.ming`,
        'CORE_SELF',
        horizon,
        'NEUTRAL',
        20,
        [`zwds.${layerKey}_ming_palace`],
        [
          {
            refId: `zwds.overlay.${layerKey}.ming.b${branchIndex(mingBranch)}`,
            system: 'ZWDS',
            kind: 'PALACE_STAR',
            label: `紫微·${layerLabel}命宫在 ${mingName}(${mingBranch})`.slice(0, 60),
            confidence: 'CONSENSUS',
          },
        ],
        { layer: layer.layerId, branch: mingBranch, palaceName: mingName },
      ),
    );
  }

  return out;
}
