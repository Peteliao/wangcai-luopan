import type { HuaType, OverlayLayerId } from './chart';
import type { OverlayLayer } from './overlay';

/** 飞化方向：正向飞化 / 自化（回流） */
export type FlyDirection = 'FORWARD' | 'BACKWARD';

/** 类型化有向边：一条边 = 某宫宫干所化之四化，飞向落宫 */
export interface FlyEdge {
  id: string;
  /** 起点宫名或分支 */
  from: string;
  /** 落宫宫名或分支 */
  to: string;
  layer: OverlayLayerId;
  huaType: HuaType;
  direction: FlyDirection;
  priority: number;
  conditionFlags: string[];
}

export interface FlyState {
  edges: FlyEdge[];
  /** 忌转忌链：忌 → 忌 的有向路径（元素为边的 id，长度 ≥ 2 才算成链） */
  jiToJiChains: string[][];
  /** 禄随忌走：某个禄被某个忌影响 */
  luFollowsJi: Array<{ luBranch: string; jiBranch: string }>;
  /** 层间相互影响的边 */
  crossLayerEdges: FlyEdge[];
}

/** 层的稳定顺序，保证状态机输出确定性 */
export const LAYER_ORDER: readonly OverlayLayerId[] = ['NATAL', 'DECADAL', 'ANNUAL'];

/** 四化优先级：禄 100 > 忌 90 > 权 80 > 科 60（忌优先用于风险追踪） */
export const HUA_PRIORITY: Record<HuaType, number> = {
  禄: 100,
  忌: 90,
  权: 80,
  科: 60,
};

function layerRank(layerId: OverlayLayerId): number {
  const i = LAYER_ORDER.indexOf(layerId);
  return i >= 0 ? i : LAYER_ORDER.length;
}

function isOppositeBranch(from: string, to: string, branchOrder: string[]): boolean {
  const a = branchOrder.indexOf(from);
  const b = branchOrder.indexOf(to);
  if (a < 0 || b < 0) return false;
  return Math.abs(a - b) === 6;
}

/**
 * 提取本层的忌转忌链。
 * 「忌 → 忌」的飞化构成一张每宫至多一条出边的有向图，
 * 这里按连通分量取极大路径：每个分量只出一条链，纯环取环上最小分支为起点，
 * 输出顺序按分支序号（子基）确定，保证确定性。
 */
function extractJiChains(layerEdges: FlyEdge[], branchOrder: string[]): string[][] {
  const jiEdges = new Map<string, FlyEdge>();
  for (const e of layerEdges) {
    if (e.huaType !== '忌') continue;
    if (!jiEdges.has(e.from)) jiEdges.set(e.from, e);
  }
  if (jiEdges.size === 0) return [];

  const rank = (b: string): number => branchOrder.indexOf(b);

  // 并查集：把「忌 → 忌」相连的宫归入同一分量
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    const p = parent.get(x);
    if (p === undefined) {
      parent.set(x, x);
      return x;
    }
    if (p === x) return x;
    const root = find(p);
    parent.set(x, root);
    return root;
  };
  const union = (a: string, b: string): void => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };
  for (const [from, e] of jiEdges) {
    find(from);
    find(e.to);
    union(from, e.to);
  }

  const components = new Map<string, string[]>();
  for (const b of branchOrder) {
    if (!jiEdges.has(b)) continue;
    const root = find(b);
    const list = components.get(root) ?? [];
    list.push(b);
    components.set(root, list);
  }

  const roots = [...components.keys()].sort((x, y) => {
    const lx = components.get(x) ?? [];
    const ly = components.get(y) ?? [];
    const rx = lx.length ? rank(lx[0]) : Number.MAX_SAFE_INTEGER;
    const ry = ly.length ? rank(ly[0]) : Number.MAX_SAFE_INTEGER;
    return rx - ry;
  });

  const chains: string[][] = [];
  for (const root of roots) {
    const nodes = components.get(root) ?? [];
    if (nodes.length === 0) continue;

    // 分量内的入度（用于找链首）
    const inDegree = new Map<string, number>();
    for (const n of nodes) inDegree.set(n, 0);
    for (const n of nodes) {
      const e = jiEdges.get(n);
      if (e && inDegree.has(e.to)) inDegree.set(e.to, (inDegree.get(e.to) ?? 0) + 1);
    }

    let head = nodes.filter(n => (inDegree.get(n) ?? 0) === 0).sort((a, b) => rank(a) - rank(b))[0];
    if (head === undefined) {
      // 纯环：沿边走一圈找出环上节点，取最小分支为起点
      const seen = new Set<string>();
      let cur = nodes[0];
      while (!seen.has(cur)) {
        seen.add(cur);
        const e = jiEdges.get(cur);
        if (!e) break;
        cur = e.to;
      }
      const cycleNodes = new Set<string>();
      let c = cur;
      while (!cycleNodes.has(c)) {
        cycleNodes.add(c);
        const e = jiEdges.get(c);
        if (!e) break;
        c = e.to;
      }
      head = [...cycleNodes].sort((a, b) => rank(a) - rank(b))[0];
    }
    if (head === undefined) continue;

    // 自链首出发的极大路径（闭环时保留收尾边）
    const chain: string[] = [];
    const seenBranches = new Set<string>([head]);
    let cur = head;
    for (;;) {
      const e = jiEdges.get(cur);
      if (!e) break;
      if (seenBranches.has(e.to)) {
        chain.push(e.id);
        break;
      }
      chain.push(e.id);
      seenBranches.add(e.to);
      cur = e.to;
    }
    // 忌转忌至少要两段（忌 → 忌）才成立
    if (chain.length >= 2) chains.push(chain);
  }
  return chains;
}

/**
 * 由各叠加层构建飞星状态机。
 * 规则：
 * 1. 每宫的宫干起四化，落宫由受化星所在之宫决定，形成有向边；
 * 2. 忌落在某宫、而该宫又发忌，即为「忌转忌」，链长（边数）≥ 2 才成立；
 * 3. 忌链所涉之宫上的禄，视为「禄随忌走」；
 * 4. 某层的宫被别层的忌引动，该宫发出的四化边视为层间相互影响。
 */
export function buildFlyState(layers: OverlayLayer[]): FlyState {
  const ordered = [...layers].sort((a, b) => layerRank(a.layerId) - layerRank(b.layerId));

  const edges: FlyEdge[] = [];
  const edgesByLayer = new Map<OverlayLayerId, FlyEdge[]>();
  const usedIds = new Set<string>();

  for (const layer of ordered) {
    const layerEdges: FlyEdge[] = [];
    for (const t of layer.flyTargets) {
      const selfHua = t.sourceBranch === t.branch;
      const flags: string[] = [layer.layerId];
      const targetName = layer.palaceNameByBranch[t.branch];
      if (targetName === '命宫') flags.push('IS_MING');
      if (t.branch === layer.bodyBranch) flags.push('IS_BODY');
      if (selfHua) flags.push('SELF_HUA');
      if (t.sourceBranch === layer.siHuaSourceBranch) flags.push('HUA_SOURCE');
      if (isOppositeBranch(t.sourceBranch, t.branch, layer.branchOrder)) {
        flags.push('OPPOSITE_HUA');
        const mingBranch = layer.branchOrder[layer.mingBranchIndex];
        // 向心自化：对宫宫干飞入本命宫（落宫为命宫）
        if (mingBranch && t.branch === mingBranch) flags.push('INWARD_SELF_HUA');
      }

      const baseId = `${layer.layerId}:${t.hua}:${t.sourceBranch}->${t.branch}`;
      let id = baseId;
      let n = 1;
      while (usedIds.has(id)) {
        id = `${baseId}#${n}`;
        n += 1;
      }
      usedIds.add(id);

      layerEdges.push({
        id,
        from: t.sourceBranch,
        to: t.branch,
        layer: layer.layerId,
        huaType: t.hua,
        // 自化即四化回到本宫，方向记为 BACKWARD
        direction: selfHua ? 'BACKWARD' : 'FORWARD',
        priority: HUA_PRIORITY[t.hua],
        conditionFlags: flags,
      });
    }
    edges.push(...layerEdges);
    edgesByLayer.set(layer.layerId, layerEdges);
  }

  // —— 忌转忌链（同层内：忌落宫若自身又发忌，即成链）——
  const jiToJiChains: string[][] = [];
  const chainsByLayer = new Map<OverlayLayerId, string[][]>();
  for (const layer of ordered) {
    const layerEdges = edgesByLayer.get(layer.layerId) ?? [];
    const maximal = extractJiChains(layerEdges, layer.branchOrder);
    chainsByLayer.set(layer.layerId, maximal);
    jiToJiChains.push(...maximal);
  }

  // —— 禄随忌走：忌链触及的禄（禄落宫被忌冲，或禄发宫被忌引动）——
  const luFollowsJi: Array<{ luBranch: string; jiBranch: string }> = [];
  const seenLuJi = new Set<string>();
  for (const layer of ordered) {
    const layerEdges = edgesByLayer.get(layer.layerId) ?? [];
    const chains = chainsByLayer.get(layer.layerId) ?? [];
    if (chains.length === 0) continue;
    const edgeById = new Map(layerEdges.map(e => [e.id, e]));
    for (const lu of layerEdges.filter(e => e.huaType === '禄')) {
      for (const chain of chains) {
        const chainEdges = chain.map(id => edgeById.get(id)).filter((e): e is FlyEdge => !!e);
        // 忌落入禄落宫
        const hitTarget = chainEdges.find(e => e.to === lu.to);
        if (hitTarget) {
          const key = `${lu.to}|${hitTarget.to}`;
          if (!seenLuJi.has(key)) {
            seenLuJi.add(key);
            luFollowsJi.push({ luBranch: lu.to, jiBranch: hitTarget.to });
          }
          continue;
        }
        // 禄发宫被忌引动
        const hitSource = chainEdges.find(e => e.to === lu.from);
        if (hitSource) {
          const key = `${lu.to}|${hitSource.to}`;
          if (!seenLuJi.has(key)) {
            seenLuJi.add(key);
            luFollowsJi.push({ luBranch: lu.to, jiBranch: hitSource.to });
          }
        }
      }
    }
  }

  // —— 层间相互影响：别层的忌落到本层发出四化的宫上，本层该宫的飞化被引动 ——
  const crossLayerEdges: FlyEdge[] = [];
  ordered.forEach((layer, i) => {
    const layerEdges = edgesByLayer.get(layer.layerId) ?? [];
    for (const e of layerEdges) {
      const touched = ordered.some((other, j) => {
        if (i === j) return false;
        const otherEdges = edgesByLayer.get(other.layerId) ?? [];
        // 仅由 HUA_SOURCE（生年 / 大限命宫所发之忌）引动，避免 48 条边全盘误亮
        return otherEdges.some(f =>
          f.huaType === '忌' && f.to === e.from && f.conditionFlags.includes('HUA_SOURCE'),
        );
      });
      if (touched) crossLayerEdges.push(e);
    }
  });

  return { edges, jiToJiChains, luFollowsJi, crossLayerEdges };
}
