# ADR-0001：紫微斗数引擎采用 iztro Adapter + 自研 OverlayLayer / 飞星状态机

- **状态**：已接受
- **日期**：2026-12-27
- **决策人**：定朔仪架构组
- **相关文档**：`docs/iztro-gap-matrix.md`、`架构方案.md` §四.4.2

---

## 背景

紫微斗数引擎（`packages/core-zwds`）需要输出：十二宫与主辅杂曜、亮度、生年四化与自化、大限/流年运限、宫干重遁结果，以及本项目特有的**分层飞化状态机**（本命 → 大限 → 流年，逐层追踪「忌转忌」「禄随忌走」等有向关系）。

候选路径有三条：

1. 全新自研纯 TS 紫微内核；
2. 直接魔改 iztro 2.7.1 的内部实现；
3. 以 iztro 为 **Adapter**（数据来源），在本项目侧自研 `OverlayLayer` 与飞星分层状态机。

对 iztro 2.7.1 的实测评估（详见 `docs/iztro-gap-matrix.md`）结论是：安星内核、本命盘、运限、四化、自化、落宫查询**全部可用**；但**运限层逐宫宫干（宫干重遁表）**与**跨层飞化状态机**两项 iztro 不提供，且**没有任何方式**通过公共 API 取得。

同时实测发现两个高危陷阱：

- **假闰月静默不报错**：`astro.byLunar('2024-1-1', …, isLeapMonth=true, …)` 在 2024 年（无闰月）**不抛错**，返回与 `isLeapMonth=false` 完全相同的盘。用户会看到一个「看起来正常」的错盘。
- **年分界口径默认不一致**：iztro 的 `Config.yearDivide` 默认 `'normal'`（正月初一分界），而本项目八字默认 `yearDivide='LI_CHUN'`（立春换年柱）。实测 `astro.bySolar('1900-01-31', …)` 的寅宫干为 `戊`（庚年五虎遁），而立春口径应为 `丙`（己年五虎遁）；`2067-02-04` 同理。

---

## 决策

**采用路径 3：iztro 作为 Adapter，并在本项目侧自研 `OverlayLayer` 与飞星分层状态机。**

具体约定：

### 1. iztro 只做「安星内核 + 单层查询」

允许使用的公共 API：

| 用途 | API |
|:--|:--|
| 排盘 | `astro.withOptions({ type:'solar', dateStr, timeIndex, gender, fixLeap, language, config })` |
| 四化表 | `util.getMutagensByHeavenlyStem(stem)` |
| 运限取数 | `astrolabe.horoscope(date, timeIndex)`、`decadalList()`、`yearlyList()`、`monthlyList()` |
| 宫位查询 | `astrolabe.palace(name)`（**必须**经此路径取宫，详见下） |
| 落宫查询 | `palace.mutagedPlaces()`（固定 4 元组：禄/权/科/忌） |

### 2. 本项目侧自研

| 模块 | 落点 | 职责 |
|:--|:--|:--|
| `OverlayLayer` | `packages/core-zwds/src/overlay.ts` | 必含 `mingBranchIndex`、`palaceNameByBranch`、`palaceStemSource`（`'NATAL' \| 'LAYER_REDERIVED'`）、`siHuaStem`、`mutagenStars`、`transitStars`；另含 `palaceStemByBranch`、`flyTargets`、`siHuaSourceBranch`、`bodyBranch` |
| 飞星分层状态机 | `packages/core-zwds/src/fly.ts` | 类型化有向边 `FlyEdge { id, from, to, layer, huaType, direction, priority, conditionFlags }`；`FlyState { edges, jiToJiChains, luFollowsJi, crossLayerEdges }`；层序 `NATAL → DECADAL → ANNUAL` 固定；四化优先级 禄 100 > 忌 90 > 权 80 > 科 60 |
| 双盘时间游标 | `packages/core-zwds/src/cursor.ts` | `ActiveTimeCursor`（UTC 时刻 + 虚岁 + 八字周岁起运轴 ↔ 紫微虚岁大限轴并列映射） |

### 3. 假闰月必须前置校验（硬性要求）

紫微排盘的农历输入**不得**直接交给 `astro.byLunar`。调用链必须为：

```
BirthInput(calendar='LUNAR')
  → core-calendar.lunarToSolar(...)          // 严格校验：getLeapMonth() !== month → throw INVALID_LEAP_MONTH
  → core-calendar.solarToLunar(...)          // 复核
  → core-zwds → astro.withOptions({ type:'solar', … })
```

即：**统一走公历入口 `bySolar`/`withOptions({type:'solar'})`，农历只作为输入形式，不作为排盘入口。** 这样假闰月在进入 iztro 之前就被拦下。

### 4. 年分界必须显式对齐

每次排盘**必须**显式传入：

```ts
config: { yearDivide: 'exact', horoscopeDivide: 'exact' }
```

`yearDivide:'exact'` = 立春分割，与本项目八字默认 `LI_CHUN` 一致；`horoscopeDivide:'exact'` 使运限分界同样以立春为准。**不得依赖 iztro 全局默认。**（✅ 已落实：`packages/core-zwds/src/iztro-config.ts` 统一设置，`src/chart.ts` 与 `src/overlay.ts` 均在排盘前调用。）

> 该约定由 `test/cross-check-zwds/cross-check.ts` 强制：对每个采样盘断言「寅宫宫干 = 五虎遁(年干)」且「宫干自寅宫起连续十干」。若有人把配置退回 `'normal'`，对拍会在 `1900-01-31`、`2067-02-04` 等日期立刻报 MAJOR 差异。

### 5. `mutagedPlaces()` 的取宫约束

实测 `astrolabe.palaces[0].mutagedPlaces()` 会抛「requires an associated astrolabe」。因此：

- 落宫查询**必须**经 `astrolabe.palace(palaceName)` 取到的宫对象调用；
- 禁止直接遍历 `astrolabe.palaces` 调用该方法；
- Adapter 层统一封装取宫入口，不向业务层暴露裸 `astrolabe.palaces`。

### 6. 逃生舱：魔改超 2 处即自研内核

若出现下列任一情形，**立即**停止在 iztro 上魔改，转为自研最小纯 TS 内核，并把 iztro 留作 **CI 对拍源**：

1. 需要修改 iztro **内部**安星公式或宫位次序（而非传配置）；
2. 需要 iztro **未暴露**的内部量；
3. 需要在 iztro 盘面对象上挂本项目专属图层语义且无法在 Adapter 层无损表达；
4. 魔改点累计 **> 2 处**。

自研内核的最小范围预置为：十二宫定位 + 主星安星 + 宫干序列/重遁 + 生年四化与自化；**不含**辅星杂曜全表、流曜、运限全套。

---

## 备选方案与放弃理由

| 备选 | 放弃理由 |
|:--|:--|
| **全新自研纯 TS 紫微内核** | 安星表、辅星杂曜表、亮度表、运限全套是数千条静态数据，重建成本高且无差异化收益；iztro 的这部分实现已被实测验证可用（对拍零差异）。自研只保留为逃生舱方案（见「决策 §6」）。 |
| **直接魔改 iztro 内核** | ① iztro 以 `lunar-lite` 为农历底层，无公开的节气直出 API，无法在其内部插入「节前/节后」精确分界；② 魔改将失去 `npm i iztro` 即可升级的能力；③ 一旦 fork，每次上游修复都要手工回合。改为在 Adapter 层消化差异，魔改计数保持 0。 |
| **完全自研飞化** | 飞化/自化的门派差异极大（宫干重遁起点、三合局顺逆、飞化优先级），不存在唯一「正确答案」。自研唯一正确路径是：输出**类型化有向边与可解释路径**，把「是否采信」交给规则层与专家抽检，而不是硬编码成断语。 |
| **放弃紫微体系** | 与产品定位「八字 × 紫微 × 取名」不符，且双盘同向印证（CONVERGENT）是 `core-report` 冲突融合机制的重要输入，缺紫微则该机制退化。 |
| **以「飞星全靠 iztro」实现** | 实测 iztro 只提供**单宫**的 `mutagedPlaces()` 与 `fliesTo()` / `selfMutaged()` 查询，**没有**跨层（本命→大限→流年）的边集合与链式追踪，无法满足 `架构方案.md` §四.4.2 对「分层状态机」的要求。 |

---

## 后果与风险

### 正面后果

| 后果 | 说明 |
|:--|:--|
| 口径对齐可验证 | 年分界、假闰月两类高危问题由 `test/cross-check-zwds/` 逐日/采样对拍锁定，不再依赖人工记忆 |
| 保留上游升级能力 | 不 fork，iztro 可按版本号直接升级 |
| 飞化语义可解释 | `FlyEdge` 是**结构化数据**而非断语，可被 `core-rules` 消费、可被 UI 画成 SVG 连线、可被专家抽检 |
| 逃生舱明确 | 「超 2 处即自研」写成硬性触发条件，避免无止境魔改 |

### 风险与缓解

| 风险 | 等级 | 缓解 |
|:--|:--:|:--|
| 漏配 `yearDivide:'exact'` 导致紫微整年错位，且不易察觉 | ~~**高**~~ → **已缓解** | ✅ **已落实**：`packages/core-zwds/src/iztro-config.ts` 的 `ensureIztroYearDivide()` 在每次排盘前强制设置 `{ yearDivide:'exact', horoscopeDivide:'exact' }`；对拍脚本仍强制校验寅宫宫干；并新增跨系统回归测试 `apps/web/test/engine.test.ts`（2024-02-06 立春后·正月初一前，两盘同取甲辰年） |
| 假闰月绕过 `core-calendar` 直连 iztro | **高** | 紫微入口只暴露一个内部函数；禁止外部直调 `astro.byLunar`；`apps/web` 侧统一经 `engine.computeAll` |
| `mutagedPlaces()` 运行期抛错 | 中 | Adapter 统一封装取宫入口；类型层收窄 |
| 跨层飞化的门派解释争议 | 中 | 状态机只输出边与路径，不断语；Phase 2 须经专家抽检才能上线 |
| iztro 单盘 28.7 ms，被误放入逐日热路径 | 中 | 对拍中 iztro 采样步长 1 000 天；生产路径只在用户交互时排单盘 |
| iztro 升级改变默认配置 | 低 | 对拍脚本会在升级后立刻暴露口径漂移 |
| 传递依赖 `lunar-lite` 与 `core-calendar` 的 tyme4ts 农历在边界日不一致 | 低 | `test/cross-check-zwds/` 逐日对拍农历往返；一旦出现 MAJOR 差异须登记 `known-diffs.json` |

---

## 触发变更的条件

以下任一条件成立时，本 ADR 须重新评估（状态改为「已取代」并新建 ADR）：

1. 魔改 iztro 内核的需求累计达到 **3 处**；
2. `core-zwds` 需要 iztro 完全未提供的**盘面量**（且 Adapter 层无法推导）；
3. iztro 上游停止维护或出现不可接受的破坏性升级；
4. 对拍脚本连续两次运行出现 **CRITICAL** 差异且无法通过配置对齐消除；
5. 紫微成为核心卖点，需要逐流派精确可复核的安星过程（此时自研内核的性价比反超）。