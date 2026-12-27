import { astro } from 'iztro';

/**
 * iztro 的年界口径对齐。
 *
 * iztro 默认 `yearDivide: 'normal'`，即以**农历正月初一**换年；
 * 而 core-bazi 的年柱以**立春**换年。若不对齐，正月初一至立春之间出生的盘，
 * 紫微与八字会整体错开一个干支年（命宫、命主、五行局随之全错）。
 *
 * 这里把 iztro 固定为 `yearDivide: 'exact'`（按交节/立春换年），与八字一致。
 * 注：`astro.config` 是 iztro 的全局配置，必须在每次构造盘之前设置。
 */
export function ensureIztroYearDivide(): void {
  // yearDivide      : 年界按立春（与八字一致）
  // horoscopeDivide : 运限分界同样按立春，避免运限层与本命层口径分裂
  astro.config({ yearDivide: 'exact', horoscopeDivide: 'exact' });
}
