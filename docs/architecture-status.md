# 架构实现状态矩阵（诚实版）

> **v0.5 更新（2026-12-27 19:25）· 第 1 批（地基与排盘引擎）P0/P1 修复**：
>
> | 模块 | 修复要点 |
> |:--|:--|
> | `engine.ts` | 轨 A 唯一输入 `utc8WallClock = pseudoUtcMsToCivil(trueSolar.utcInstant + 8h)`，传给 `getCalendarSnapshot` / `getSolarTermBoundary` / `appendSolarTermWarning` / `computeBazi.astroUtc8` / `computeZwds.astroUtc8`；彻底移除缝合怪时间；`parseDate`/`parseTime` 合法性校验 |
> | `core-bazi` | `BaziOptions.astroUtc8`；年柱/月柱/起运严格用轨 A；子时三态重定（SPLIT_23_00 日留当日+LATE_STEM 次日干；WHOLE_AT_23 切次日+次日干；WHOLE_AT_00 留当日+当日干）；月令权重提高；`DAY_MASTER_STRENGTH_NOTE` 去重复；`争合妒合` 仅多透、两干皆藏不计五合；`reverse.ts` 同步新口径 |
> | `core-zwds` | 全局 `astro.config()` 改为单盘 `astro.withOptions({ config })`；显式 `dayDivide`；`overlay.ts` ANNUAL 不覆盖宫干、fetchScope 完整日期；`fly.ts` crossLayerEdges 限定 HUA_SOURCE + 向心自化标记 |
> | `core-time` / `core-calendar` | `Asia/Shanghai` 保留 `-Infinity` 哨兵；source 条件修正；ICU 偏移二次迭代；`isJie` 按最近交节判定 |
> | 测试 | 新增 `test/batch1-regression.test.ts`（8 个 P0 场景）；1900–2100 对拍扩充定向 23:30 / 闰月 1·14·15·16·29 / 节气 ±1 天与 12 个天文台节气基准；全量 **38 文件 / 238 用例通过**，`npm run build` 通过 |
>
> 以下为 **v0.4** 及更早快照；以本表最新段落为准。


> **v0.4 更新（2026-12-27 16:57）· 批签总结（VerdictSlip）+ 六维雷达标签修复**：
>
> | 模块 | 落点 | 要点 |
> |:--|:--|:--|
> | `core-report` | `src/{slip-schema,slip-engine}.ts`、`data/slip-corpus.json`、`scripts/gen-slip-corpus.mjs` | `SlipScope` / `SlipLine` / `VerdictSlip` / `SlipCorpusSchema` + SHA-256 校验；**128 组 7 言句库**（4 scope × 4 韵部 × 4 角色 × 2 语义变体）；FNV-1a 确定性拼签（起承转合，2/4 同韵、3 句仄收）；`canonicalFeatureKey` 规范化无序特征，夫妻签交换 A/B 文本 100% 全等；简繁映射输出；`ReportIR.slips` / `CoupleReportIR.slips` 可选字段向后兼容；复用 `safety.ts` 禁词/空槽滤网与扩展禁断词表 |
> | `core-serialize` | `src/index.ts` | `validatePolishedSlip` / `polishVerdictSlipWithAi`：严格 4 句同字数（5/7 言）、0 禁词、`[ref:...]` 合法，失败自动回退离线签文 |
> | `apps/web` | `VerdictSlipCard.tsx`、`Charts.tsx`、`App.tsx`、`SynastryView.tsx` | 个人「解读报告」顶部「本命总签 / 流年签」、双人「双人合盘」顶部「关系总签 / 今年相处签」；逐句点击证据抽屉、脱敏 PNG 导出、年份切换、BYOK AI 润色；修复双人六维雷达图左右标签裁切（短标签 + 半径 52% + axisName 换行） |
>
> 测试：`packages/core-report/test/slip.test.ts`（8 用例，含 200 单盘 + 200 双盘采样、fast-check 确定性、夫妻对称性、区分度、简繁、AI 后置校验）；原有 209 用例零回归，总计 **36 文件 / 217 用例全绿**，`npm run build` 0 报错。
>
> 以下为 **v0.3 更新**（双人合盘），再下为历史快照；以本表最新段落为准。


> **v0.3 更新（2026-12-27 16:30）· 新增「夫妻与伴侣组合推算（Synastry）」**：
>
> | 模块 | 落点 | 要点 |
> |:--|:--|:--|
> | `packages/core-synastry/` | `src/{types,resolve-person,bazi-synastry,zwds-synastry,period-sync,dimensions,signals,naming,compute,worker,index}.ts` | A/B 各自独立复用 `core-time/calendar/bazi/zwds` 双轨管道；八字喜用/调候双向支持、日主合化状态、日支合冲刑害破暗合、四柱+AUX交叉无向边、配偶星模式中性化、生肖弱参考；紫微命身↔伴侣宫互映/固定地支互叠/有向飞星互化/神煞互映；共享 UTC 游标的 10–30 年双人周期同步（含 Worker 取消契约）；六维关系画像；家庭取名上下文与择日扫描 |
> | `core-bazi` | `src/{types,chart}.ts` | 新增 `favorableElements`（喜用语义别名）、`unfavorableElements`（忌神启发式）、`climateHint` / `climateUseful`（调候），供合盘消费；既有字段语义不变 |
> | `core-rules` | `src/{schema,evaluator}.ts`、`data/synastry-seed-rules.json` | `system:'SYNASTRY'` + `cross` 双盘交叉谓词；16 条双人种子规则（含张力互斥），保留 Zod / 防原型污染 / 四维权限 |
> | `core-report` | `src/{schema,synastry-schema,synastry-report,index}.ts`、`data/sample-couple-pack.json` | `CoupleReportIR` / `CoupleAdviceCard`（actionsForA/B/Together/Avoid + 必带 `party` 的 `evidenceRefs`）；14 张双人忠告卡；反宿命/反挑拨禁词、家暴/自伤前置拦截、张力融合 |
> | `core-storage` | `src/index.ts` | Dexie v2 独立表 `coupleProfiles` → `SavedCoupleProfile`（版本化 + 复盘笔记 + `diffCoupleVersions`），不影响既有 `SavedProfile` |
> | `core-serialize` | `src/index.ts` | `encodeCoupleShare` / `decodeCoupleShare`（`cp1.` CBOR+lz-string 脱敏）、`buildCoupleAiPrompt` / `callCoupleByokAi`（按 A/B/CROSS party 引用校验） |
> | `apps/web` | `SynastryView.tsx`、`synastry.worker.ts`、`Charts.tsx` | 新增「双人合盘」Tab：双人录入/载入已存单人、六维雷达、双人大运同步曲线与逐年表、双视角忠告与证据抽屉、复盘笔记、脱敏分享、姓名联动/择日、BYOK AI 润色 |
>
> 测试：`packages/core-synastry/test/synastry.test.ts`（12 用例，含 fast-check 对称/方向属性、跨时区 DST、节气临界、农历混输、同盘对测、中性模式、16 规则与报告安全、择日、Worker 取消）、`core-storage/test/couple.test.ts`、`core-serialize/test/cbor.test.ts` 扩展；原有 189 用例继续通过。
>
> 另：按用户要求删除「一生运势」页中的“不推算寿命与死期”等文案，反宿命论护栏（只描述阶段倾向、不做宿命判断）保留。
>
> 以下为 **v0.2 更新**，再下为 **v0.1 原始快照**；以本表最新段落为准。


> **v0.2 收尾更新（2026-12-27 15:45）**：本轮按 `架构方案.md` 补齐了剩余清单中的大部分条目，逐项落点如下（仍保留未完成项，见文末「v0.2 后仍未完成」）：
>
> | 原清单 # | 事项 | 本轮状态 | 落点 |
> |:--|:--|:--|:--|
> | 2 | 香港 1946–1979 DST 记录 | ✅ 已生成并入 | `scripts/gen-regional-tz.mjs` → `packages/core-time/src/generated/regional-transitions.ts`；`core-time/test/regional-tz.test.ts` |
> | 3 | 澳门 / 新马 / 上海 1919·1940s 覆写段 | ✅ 已并入 | 同上（`Asia/Macau`、`Asia/Singapore`、`Asia/Kuala_Lumpur`、`Asia/Shanghai` 1900–1986） |
> | 4 | `known-diffs.json` 登记流程与首条示例 | ⚠️ 仍为空表（当前零差异，无 CRITICAL 可登记） | `test/cross-check-zwds/known-diffs.json` |
> | 5 | `fast-check` 属性测试 | ✅ 已完成（6 个属性用例） | `test/property/properties.test.ts` |
> | 6 | Worker `CANCEL` 消息与取消契约 | ✅ 已完成 | `packages/core-naming/src/worker.ts`（CANCEL / CANCELLED / 客户端句柄）；`core-naming/test/worker-cancel.test.ts` |
> | 7 | 海外 tzdata 分片懒加载 | ✅ 已完成（纽约/伦敦/东京/悉尼 1900–2100） | `packages/core-time/src/generated/overseas/*`、`packages/core-time/src/tz-shards.ts`；应用层切城市时预加载 |
> | 8 | 节气临界预警统一下沉 | ✅ 已完成 | `packages/core-time/src/true-solar.ts` 的 `appendSolarTermWarning`，引擎改调该出口 |
> | 9 | 独立 `BirthInput` 类型 | ✅ 已完成 | `packages/core-time/src/birth-input.ts`；`core-storage` 复用 |
> | 10 | 规则求值 `maxRuleSteps=500` / `timeoutMs=50ms` | ✅ 已完成 | `packages/core-rules/src/evaluator.ts`；`core-rules/test/limits.test.ts` |
> | 11 | 版本差异体验（旧快照 / 新版重算高亮） | ✅ 已完成 | `core-storage` 的 `diffProfileVersions` / `diffReportSnapshots` + `apps/web` 版本核对面板 |
> | 12 | BYOK Key `sessionStorage` + CSP + XSS 提示 | ✅ 已完成 | `apps/web/src/Panels.tsx`、`apps/web/index.html`（CSP meta） |
> | 13 | 紫微 `lunarOrigin` / `ziHourRule` 三态 | ✅ 已完成 | `packages/core-zwds/src/chart.ts`（`resolveZwdsInput`、`computeZwds` 第 4 参）；`core-zwds/test/options.test.ts`；UI 已接通 |
> | 14 | 双盘日期不同步徽章 | ✅ 已完成 | `apps/web/src/engine.ts` 的 `chartDateMismatch` + `App.tsx` 徽章 |
> | 15 | 南半球开关 + 实验性标注 | ✅ 已完成（按纬度自动判定 + 预警） | `core-time/src/true-solar.ts`（`SOUTHERN_HEMISPHERE`）、`App.tsx` 徽章、城市新增悉尼 |
> | 16 | 飞化状态机专家抽检基线 | ⚠️ 部分完成（自动化基线已生成；**人工专家签字待完成**） | `docs/expert-review/zwds-fly-spotcheck.md` |
> | 17 | SVG 飞化连线 + `ResizeObserver` + ECharts | ✅ 已完成 | `apps/web/src/App.tsx` 的 `ZwdsGrid`（SVG 覆盖层 + ResizeObserver）、`apps/web/src/Charts.tsx`（ECharts 按需动态 import：六维雷达 + 大运曲线） |
> | 18 | 取名「二胎辈分联动」「公司/笔名」 | ✅ 已完成 | `core-naming` 的 `generateBrandNames` + `generateNames` 的 `fixedChars/bannedChars` 接通 UI；`core-naming/test/worker-cancel.test.ts` |
> | 19 | 语料包扩充 / `zh-Hant` 语料包 | ⚠️ 部分完成 | 简体包升至 `0.4.0`（禁词扩至 7 条覆盖 8 类禁断）；新增 `zh-Hant` 语料包（11 领域各 1 张，共 11 张）`packages/core-report/data/sample-content-pack-hant.json`；千条规则未做 |
> | 20 | 盲测 20 份真实命盘区分度 | ✅ 已完成 | `test/quality/real-chart-discrimination.test.ts`（真实命盘经完整引擎管线） |
> | 21 | ECharts 雷达图 / 运势曲线（按需加载） | ✅ 已完成 | `apps/web/src/Charts.tsx`（`import('echarts')` 代码分割，产物 echarts 独立 chunk） |
> | 22 | 验盘笔记复盘 UI | ✅ 已完成 | `apps/web/src/Panels.tsx` 的 `FeedbackPanel` → `appendFeedback` |
> | 23 | 取名字库扩展至 3 500–8 105 字并懒加载 | ⬜ 未完成（仍为 `dict-demo-2` 演示规模） | 见文末 |
> | 24 | 真实 BYOK 调用 + 离线/AI 并列渲染 | ✅ 已完成 | `core-serialize` 的 `callByokAi` + `Panels.tsx` 的 `AiPolishPanel`（校验失败自动回退离线文本） |
> | 25 | 合盘 / 择日扩展 | ⬜ 未完成 | 见文末 |
> | 26 | CBOR 序列化替代 JSON 分享 | ✅ 已完成（`c1.` 前缀，兼容旧 JSON 令牌） | `packages/core-serialize/src/cbor.ts`；`core-serialize/test/cbor.test.ts` |
> | 27 | Tailwind 化 / 三快照分离测试 | ⚠️ 部分完成 | 三快照分离 ✅ `test/snapshot/{engine,rules,report}.snapshot.test.ts`；Tailwind ⬜ 仍为手写 CSS |
>
> 同时新增：隐私与合规说明弹窗、脱敏分享链接 Hash 自动解析展示、`zh-Hant` 报告语种切换、`packages/core-report/test/hant-pack.test.ts`。
>
> ### v0.2 后仍未完成（如实记录）
>
> | 事项 | 现状 | 原因 |
> |:--|:--|:--|
> | 取名字库规模（规范 3 500–8 105 字、懒加载分片、诗词库扩容） | 仍为 353 条内联演示字库 `dict-demo-2` | 需要权威字表/笔画/拼音数据源与分片构建流程，非本轮可安全伪造 |
> | 规则包千条级扩充 | 仍为 30 条种子规则 | 规则内容需领域专家逐条校订 |
> | 语料包千条级 + zh-Hant 全量 29 卡 | zh-Hans 29 卡；zh-Hant 11 卡（每领域 1 卡） | 繁体全量翻译需人工审校 |
> | 合盘 / 择日扩展 | 无实现 | 需新增独立包与规范 |
> | Tailwind CSS 迁移 | 仍为手写 CSS（`apps/web/src/styles.css`） | 视觉体系已成型，迁移收益低、回归风险高 |
> | 专家人工抽检签字 | 自动化基线 + 复核表已就绪，待专家签署 | 需真实领域专家参与，不冒充完成 |
> | `known-diffs.json` 首条示例 | 空表（当前对拍零差异） | 无可登记差异；登记流程与 Zod 门禁已存在 |
>
> 以下为 **v0.1 原始快照（2026-12-27 12:03）**，保留作历史对照；其中被上表覆盖的条目以本表为准。


> 快照日期：**2026-12-27** · 基准文档：`架构方案.md`（v2.1 Final，§一 ~ §九）
> 判定口径：
> - **已完成** = 代码存在且可被验证（有测试或可执行路径）。
> - **部分完成** = 主体存在，但规范要求的若干子项缺失或口径未接通；本表逐条写明「已有 / 缺什么」。
> - **未开始** = 仓库中找不到对应实现。
> 证据列一律给出**可点击的文件路径**；标注「无」表示该能力没有代码落点。
> 本文档不描述「计划中」的功能，除非规范明确把它写成「已规定 / 待实现」。

---

## §一 总体分层架构与 Monorepo 目录

| 目录 / 包 | 状态 | 证据 | 备注 |
|:--|:--:|:--|:--|
| `apps/web`（React 19 + TS Strict + Vite） | ✅ 已完成 | `apps/web/src/App.tsx`、`apps/web/src/engine.ts`、`apps/web/package.json` | 5 个 Tab：总览 / 八字排盘 / 紫微星盘 / 解读报告 / 取名测名 |
| `packages/core-time` | ✅ 已完成 | `packages/core-time/src/{types,historical-tz,eot,true-solar}.ts` | 历史 DST 覆写、Meeus EoT、真太阳时双轨 |
| `packages/core-calendar` | ✅ 已完成 | `packages/core-calendar/src/{index,solar-term}.ts` | `CALENDAR_VERSION='tyme4ts@1.5.7+cal-1'`；农历严格校验 + 节气临界判定（`SOLAR_TERM_THRESHOLD_MINUTES=30`） |
| `packages/core-bazi` | ✅ 已完成 | `packages/core-bazi/src/{chart,ganzhi,zi-hour,transforms,auxiliary,luck,reverse,signals}.ts` | 四柱 + 三态子时 + 合化 + 大运 + 反推候选集 |
| `packages/core-zwds` | ✅ 已完成 | `packages/core-zwds/src/{chart,overlay,fly,cursor,signals}.ts` | iztro Adapter + `OverlayLayer` + 飞星状态机 + `ActiveTimeCursor` |
| `packages/core-rules` | ✅ 已完成 | `packages/core-rules/src/{schema,evaluator,facts,apply,loader}.ts` | 30 条种子格局（`packages/core-rules/data/seed-rules.json`） |
| `packages/core-naming` | ✅ 已完成 | `packages/core-naming/src/{dict-data,pool,generator,worker,kangxi-wuge,phonetics}.ts` | 六维评分 + MMR + Worker 协议 |
| `packages/core-report` | ✅ 已完成 | `packages/core-report/src/{schema,synthesizer,safety,checksum}.ts` | 五阶段管线 + 安全滤网（语料包 `core-default-hans@0.3.0`，29 张卡） |
| `packages/core-serialize` | ✅ 已完成 | `packages/core-serialize/src/index.ts` | AI Prompt 构建 + 引用校验 + lz-string 脱敏分享 |
| `packages/core-storage` | ✅ 已完成 | `packages/core-storage/src/index.ts` | Dexie + localStorage 兜底 + `feedbackNotes` |
| `docs/time-scale-spec.md` | ✅ 已完成 | `docs/time-scale-spec.md` | 冻结 v1.2 |
| `docs/iztro-gap-matrix.md` | ✅ 已完成 | `docs/iztro-gap-matrix.md` | 18 行差距矩阵，逐条实测 |
| `docs/adr/0001-zwds-engine.md` | ✅ 已完成 | `docs/adr/0001-zwds-engine.md` | 另含 `0002`（双轨）、`0003`（报告管线） |
| `test/golden/` | ✅ 已完成 | `test/golden/{time-scale-boundary,calendar-leap-month,naming-wuge-variant}.test.ts` | 21 个断言用例；子时三态用例由 `core-bazi` 自有测试覆盖 |
| `test/cross-check-zwds/` | ✅ 已完成 | `test/cross-check-zwds/{cross-check.ts,cross-check.test.ts,known-diffs.schema.ts,known-diffs.json}` | 1900–2100 全量对拍，当前零差异 |
| PWA 预缓存（应用壳） | ✅ 已完成 | `apps/web/public/sw.js`、`apps/web/public/manifest.webmanifest`、`apps/web/src/main.tsx` | 手写 SW，非 workbox |

---

## §二 技术栈选型

| 选型 | 状态 | 证据 / 缺口 |
|:--|:--|:--|
| TS（Strict）+ React 19 + Vite | ✅ 已完成 | `tsconfig.json`（`strict: true`）、`apps/web/package.json`（react ^19） |
| `tyme4ts` 锁定版本 | ✅ 已完成 | `packages/core-calendar/package.json`（`"tyme4ts": "1.5.7"`），版本串暴露为 `CALENDAR_VERSION` |
| `iztro` v2.7.x | ✅ 已完成 | `packages/core-zwds/package.json`（`"iztro": "2.7.1"`） |
| 华语历史 DST 覆写表 | ⚠️ 部分完成 | `packages/core-time/src/historical-tz.ts`：大陆 1986–1991、台湾 1937–1979、香港 1941–1945 **已实现**；**缺** 1946–1979 香港逐年记录、澳门/新马、大陆 1919/1940s（见 §三） |
| 离线省市经纬度 | ✅ 已完成 | `apps/web/src/engine.ts` 的 `CITIES`（10 个城市预设，含喀什、纽约、台北、香港） |
| 懒加载海外 `tzdata` | ⬜ 未开始 | 现状为运行时 ICU 兜底 `getIcuOffsetMinutes()`；无 tzdata 分片包 |
| Tailwind CSS | ⬜ 未开始 | 现状为手写 CSS：`apps/web/src/styles.css` |
| 原生 SVG / Canvas + `ResizeObserver` | ⬜ 未开始 | 紫微盘与命例网格均用 DOM 元素排布（`apps/web/src/App.tsx`），无 SVG/Canvas 渲染层、无 `ResizeObserver` |
| ECharts（按需） | ⬜ 未开始 | 无依赖；雷达图 / 运势曲线未实现 |
| Dexie.js（IndexedDB） | ✅ 已完成 | `packages/core-storage/src/index.ts`；无 IndexedDB 时回落 `localStorage` |
| `lz-string` | ✅ 已完成 | `packages/core-serialize/src/index.ts` 的 `encodeShare` / `decodeShare` |
| CBOR | ⬜ 未开始 | 分享编码现为 `lz-string.compressToEncodedURIComponent` + JSON |
| `zod` | ✅ 已完成 | 语料包 / 规则包 / 已知差异表全部走 Zod 强校验 |
| Vitest | ✅ 已完成 | `vitest.config.ts`；20 个测试文件 / 153 个用例全绿 |
| `fast-check` 属性测试 | ⬜ 未开始 | 未安装、无 `test/property/**` |
| Web Worker（强类型消息协议 + 任务取消 ID） | ⚠️ 部分完成 | `packages/core-naming/src/worker.ts`：消息协议强类型且带 `id`，但**只有** `GENERATE` 一种消息类型，**没有** `CANCEL` 消息类型，任务取消契约未定义 |

---

## §三 时间尺度规范 v1.2

| 规范条款 | 状态 | 证据 / 缺口 |
|:--|:--|:--|
| 铁律：双轨分离 | ✅ 已完成 | `packages/core-time/src/true-solar.ts`（轨 B）与 `packages/core-calendar/src/index.ts`（轨 A）；真太阳时结果为 `CivilDateTime`，不回灌 epoch |
| 强类型隔离（`UtcInstant` / `CivilDateTime`） | ✅ 已完成 | `packages/core-time/src/types.ts`（branded type + `asUtcInstant`） |
| `calendar='LUNAR'` 输入解耦 | ✅ 已完成 | `packages/core-calendar/src/index.ts` 的 `lunarToSolar`；非法闰月抛 `INVALID_LEAP_MONTH`，不叠加 `LOCAL_CIVIL` |
| 轨 A / 轨 B 公式与 `standardOffsetMinutes` 仅展示 | ✅ 已完成 | `packages/core-time/src/true-solar.ts`：`LMST = utc + lon×4min`、`TST = LMST + EoT`；`longitudeDeltaMinutes = lon×4 − standardOffsetMinutes` |
| EoT 精度 ±30 秒（Meeus Ch.25 / Eq.28.3） | ✅ 已完成 | `packages/core-time/src/eot.ts`；基准点实测误差 ≤ 15 秒（`test/golden/time-scale-boundary.test.ts`） |
| 华语历史 DST 覆写表 | ⚠️ 部分完成 | 已实现见 §二；**缺** 1946–1979 香港（生成脚本 `scripts/gen-hk-tz.ts` 就位但 `vendor/tzdata` 未入库）、澳门/新马、大陆 1919/1940s |
| 空洞 / 回拨建模（`NON_EXISTENT_DST_TIME` / `AMBIGUOUS_DST_TIME` + `dstFold`） | ✅ 已完成 | `packages/core-time/src/historical-tz.ts`；`dstFold` 0/1 分别取 540 / 480 |
| 八字开关 `yearDivide` / `ziHourRule` / `lateZiStemRule` / `luckStartMethod` | ✅ 已完成 | `packages/core-bazi/src/types.ts`（`BaziOptions`）、`src/zi-hour.ts`、`src/luck.ts`；`packages/core-bazi/test/chart.test.ts` 覆盖；**UI 已接通**（`apps/web/src/engine.ts` 的 `BirthForm` 透传 + `apps/web/src/App.tsx` 的下拉选择） |
| 应用层 `useTrueSolar` / `trueSolarAffectsDate` | ✅ 已完成 | `apps/web/src/engine.ts`（`BirthForm.useTrueSolar` / `.trueSolarAffectsDate`） |
| 紫微开关 `lunarOrigin` | ⬜ 未开始 | 现状等价 `BEIJING_UTC8`；`LOCAL_CIVIL` / `TST_DATE` 无实现 |
| 紫微开关 `ziHourRule` | ⚠️ 部分完成 | `packages/core-zwds/src/chart.ts` 仅有固定映射 `timeIndexFromHour`（23→12），**未**接入三态开关 |
| 取名 `naming.zodiacYearDivide` | ⬜ 未开始 | `packages/core-naming` 未消费年分界口径 |
| 预警阈值（CITY 30 分钟 / HOSPITAL·MAP_PICK·MANUAL 15 分钟） | ✅ 已完成 | `packages/core-time/src/true-solar.ts` |
| 节气临界 30 分钟阈值 | ✅ 已完成 | `packages/core-calendar/src/solar-term.ts`（`getSolarTermBoundary` / `SOLAR_TERM_THRESHOLD_MINUTES=30`）+ `packages/core-time/src/types.ts` 的 `'SOLAR_TERM'` 预警类型 + `apps/web/src/engine.ts` 产出；判定输入取**当地标准时间**（轨 A），符合铁律 |
| `boundaryWarnings[]` 持久化 | ✅ 已完成 | `packages/core-storage/src/index.ts` 的 `BoundaryWarningSnapshot`；`apps/web/src/App.tsx` 写入 |
| 预警非阻塞 + 「约」标注 | ✅ 已完成 | `apps/web/src/engine.ts` 的 `boundaryNotice` → `ReportIR.boundaryNotice` |
| 双盘日期不同步徽章 | ⬜ 未开始 | 八字与紫微共用同一 `effectiveCivil`，条件当前不可能触发；徽章组件不存在 |
| 南半球「实验性 / 传统无定论」标注 | ⬜ 未开始 | 无南半球开关，也无该标注 |

---

## §四 核心规范 B：三大推算引擎

### §四.4.1 `core-bazi`

| 需求点 | 状态 | 证据 |
|:--|:--|:--|
| 干支整数编码、O(1) 模运算 | ✅ 已完成 | `packages/core-bazi/src/ganzhi.ts` |
| `BaziSlot.role`（NATAL/LUCK_DECADE/FLOW_YEAR/FLOW_MONTH/FLOW_DAY/AUX） | ✅ 已完成 | `packages/core-bazi/src/types.ts` 的 `SlotRole` |
| 独立合化判定（`transform.status`: SUCCESS/BOUND/FAILED，含月令、透干、争合妒合） | ✅ 已完成 | `packages/core-bazi/src/transforms.ts`（`analyzeTransforms`、`TransformResult`） |
| 反推公历 `Candidate[]` + 置信度 | ✅ 已完成 | `packages/core-bazi/src/reverse.ts`（`reverseInferSolarDate`）；`packages/core-bazi/test/reverse.test.ts` |
| 旺衰量化标注「启发式参考」 | ✅ 已完成 | `packages/core-bazi/src/types.ts` 的 `DAY_MASTER_STRENGTH_NOTE` + `dayMasterStrengthNote` |
| 胎元 / 命宫 / 身宫（归 AUX） | ✅ 已完成 | `packages/core-bazi/src/auxiliary.ts` |
| 大运序列 | ✅ 已完成 | `packages/core-bazi/src/luck.ts`（`buildLuckPillars`） |
| 子时三态 + 晚子时干两态 | ✅ 已完成 | `packages/core-bazi/src/zi-hour.ts`（由 `core-bazi` 自有测试覆盖，**不在** `test/golden/` 内） |

### §四.4.2 `core-zwds`

| 需求点 | 状态 | 证据 |
|:--|:--|:--|
| 依 Phase 0 差距矩阵产出 ADR | ✅ 已完成 | `docs/adr/0001-zwds-engine.md`、`docs/iztro-gap-matrix.md` |
| 假闰月前置校验 | ✅ 已完成 | `packages/core-calendar/src/index.ts` 的 `lunarToSolar`；紫微统一走公历入口，不直调 `astro.byLunar` |
| `OverlayLayer` 必含五要素（`mingBranchIndex`/`palaceNameByBranch`/`palaceStemSource`/`siHuaStem`/`mutagenStars`/`transitStars`） | ✅ 已完成 | `packages/core-zwds/src/overlay.ts`；`packages/core-zwds/test/overlay.test.ts`（18 用例） |
| 飞化升级为类型化有向边 + 分层状态机（`layer`/`huaType`/`direction`/`priority`/`conditionFlags`），受控追踪忌转忌 / 禄随忌走 | ✅ 已完成 | `packages/core-zwds/src/fly.ts`（`FlyEdge`/`FlyState`/`extractJiChains`） |
| 双盘共享 `ActiveTimeCursor`（UTC），八字周岁起运轴 ↔ 紫微虚岁大限轴并列映射 | ✅ 已完成 | `packages/core-zwds/src/cursor.ts`（`buildActiveTimeCursor`） |
| 「魔改超 2 处即自研」逃生舱 | ✅ 已完成（成文） | `docs/adr/0001-zwds-engine.md` §决策 6；**当前魔改计数 = 0** |
| Phase 2「本命 + 大限」飞星并经专家抽检 | ⚠️ 部分完成 | 代码已具备本命/大限/流年三层；**专家抽检未做**（无抽检记录、无人工基线） |
| 年分界与八字对齐（`yearDivide:'exact'`） | ✅ 已完成 | `packages/core-zwds/src/iztro-config.ts` 的 `ensureIztroYearDivide()`：排盘前统一 `astro.config({ yearDivide:'exact', horoscopeDivide:'exact' })`（立春分割），`src/chart.ts` 与 `src/overlay.ts` 均已调用；回归测试 `apps/web/test/engine.test.ts`「aligns the ziwei year division with the bazi Li Chun boundary」锁定 2024-02-06（立春后·正月初一前）两盘同取甲辰年 |

### §四.4.3 `core-naming`

| 需求点 | 状态 | 证据 |
|:--|:--|:--|
| 懒加载版本化字库（`dictVersion`） | ⚠️ 部分完成 | `packages/core-naming/src/dict-data.ts` 有 `DICT_VERSION='dict-demo-2'`；**但**字库为**内联 TS 数组**（`DICT_DATA`），未做懒加载分片；实测 `DICT_DATA` **353 行**，远低于规范的 3 500–8 105 字 |
| 简繁映射，繁简一对多由用户确认字形 | ✅ 已完成 | `packages/core-naming/src/types.ts` 的 `tradVariants` + `packages/core-naming/src/kangxi-wuge.ts` 的 `pendingVariantConfirm`；`test/golden/naming-wuge-variant.test.ts` |
| 现代与康熙笔画 | ✅ 已完成 | `packages/core-naming/src/data.ts`（`strokesModern` / `strokesKangxi`）+ `kangxi-wuge.ts` 的部首修正表 |
| 多音字带声调拼音 | ✅ 已完成 | `packages/core-naming/src/phonetics.ts`（`parsePinyinSyllable`，含 jqx+u→ü、iu/ui/un 还原、舌尖元音区分） |
| 字形结构 | ⚠️ 部分完成 | 以**偏旁五行**近似（`radicalElement`），无独立的字形结构（笔画布局/部件）数据 |
| 常用度 | ✅ 已完成 | `packages/core-naming/src/dict-data.ts` 的 `commonality`（0..100） |
| 三分法五行（偏旁 / 字义 / 音律） | ✅ 已完成 | `dict-data.ts` 的 `radicalElement` / `meaningElement` + `soundElementOf(pinyin)` |
| 生肖部首表 | ⚠️ 部分完成 | `generator.ts` 的 `NameCharacter.zodiacRadical` 字段存在（可选），但**未见成表的生肖部首数据** |
| 古典诗词 2 字组合索引 | ⚠️ 部分完成 | `dict-data.ts` 有 `POEM_INDEX`（实测 **34** 条）与 `CHAR_POEM`，规模为演示级 |
| 81 数理 / 三才表 | ✅ 已完成 | `packages/core-naming/src/kangxi-wuge.ts`（`DEFAULT_81_LUCK_MAP`、`reduceTo81` 两种折算规则、三才生克） |
| 谐音负面词库 | ✅ 已完成 | `packages/core-naming/src/phonetics.ts`（滑窗 + 口音模糊降级为 WARN） |
| 高频重名预警库 | ✅ 已完成 | `packages/core-naming/src/dict-data.ts` 的 `HIGH_FREQUENCY_NAME_WARNLIST`（实测 **22** 条） |
| 严禁「缺什么补什么」 | ✅ 已完成 | `packages/core-naming/src/worker.ts` 与 `generator.ts`：无喜用神时只做音律与五格排序，不臆造喜用 |
| Worker 漏斗：诊断 → 单字预剪枝 → 组合硬过滤 → 六维加权评分 → MMR 重排 | ✅ 已完成 | `packages/core-naming/src/generator.ts`（`rerankMMR`、`DEFAULT_MMR_LAMBDA=0.75`、`MMR_SHORTLIST_MAX=120`）、`src/worker.ts` |
| 智能起名 / 姓名测算 / 改名对比 / 二胎辈分联动 / 公司笔名扩展 | ⚠️ 部分完成 | 智能起名与姓名测算（`generateNames`）**已有**；**改名对比已实现**（`packages/core-naming/src/generator.ts` 的 `compareNames`，返回 `rank` / `deltaToBest`，`apps/web/src/engine.ts` 已调用）；**二胎辈分联动**（辈分字 `GENERATION_CHARS` 已有但未接联动）与**公司/笔名扩展**未见独立实现 |
| AI 仅负责流行梗 / 方言 / 外语谐音复核与诗意赏析 | ⬜ 未开始 | 无相关调用点 |

---

## §五 核心规范 C：`core-rules`

| 需求点 | 状态 | 证据 |
|:--|:--|:--|
| Zod Discriminated Union 区分 `zwds.*` / `bazi.*` 条件 | ✅ 已完成 | `packages/core-rules/src/schema.ts` 的 `RuleConditionSchema`（`hasTag`/`hasAnyTag`/`hasAllTags`/`not`/`all`/`any`/`atLeast`） |
| `all` / `any` / `not` / `atLeast` | ✅ 已完成 | 同上 |
| 每条规则必含 `id`/`schemaVersion`/`system`/`schools`/`priority`/`conflictsWith`/`confidence`/`source` | ✅ 已完成 | `packages/core-rules/src/schema.ts` 的 `RuleSchema` |
| 安全沙箱：拦截 `__proto__`/`constructor`/`prototype` | ✅ 已完成 | `packages/core-report/src/safety.ts` 的 `assertNoPrototypePollution`，由 `evaluator.ts` 在求值前调用 |
| 禁 `eval` / `Function` | ✅ 已完成 | 求值器为纯解释执行，无动态代码求值（`packages/core-rules/src/evaluator.ts`） |
| `maxDepth=12` | ✅ 已完成 | `packages/core-rules/src/evaluator.ts`（`DEFAULT_LIMITS.maxDepth`） |
| `maxSteps=50 000` | ✅ 已完成 | 同上（`maxSteps`） |
| `maxRuleSteps=500`、`timeoutMs=50ms` | ⬜ 未开始 | 规范另列的两个限流维度未实现（现为单一 `maxSteps` 预算） |
| 规则包 SHA-256 校验和 + 迁移函数 | ✅ 已完成 | `packages/core-rules/src/loader.ts`（`migrateRulePack` / `verifyRulePackChecksum`）+ `packages/core-report/src/checksum.ts` |
| 30 条跨流派种子格局（15 八字 + 15 紫微）零 Hack 验证 | ⚠️ 部分完成 | `packages/core-rules/data/seed-rules.json` 共 **30 条**，覆盖 `BAZI` 与 `ZWDS` 两种 system；**逐条 15/15 配比未在数据中显式声明**，且未见「零 Hack」的形式化验证记录 |
| 扩至千条级 | ⬜ 未开始 | 30 条 |

---

## §六 核心规范 D：`core-report`

| 需求点 | 状态 | 证据 |
|:--|:--|:--|
| ① 信号归一化（统一 `NormalizedSignal` + 11 个主题桶） | ✅ 已完成 | `packages/core-report/src/schema.ts`（`NormalizedSignalSchema` / `LifeDomainSchema`）；生产方：`core-bazi/src/signals.ts`、`core-zwds/src/signals.ts`、`core-rules/src/apply.ts` |
| ② 冲突检测与张力融合（`TENSION_PAIR`、CONVERGENT/DIVERGENT、四种 posture） | ✅ 已完成 | `packages/core-report/src/synthesizer.ts`（`buildDomainBuckets` / `computeCrossSystemStatus` / `computePosture`） |
| ③ 忠告映射（Do/Don't、分时间粒度、强制 `evidenceRefs`） | ✅ 已完成 | `synthesizer.ts` 的 `renderCard`（`requiredSlots` 缺失即跳过；`EMPTY_EVIDENCE` 即跳过） |
| ④ 离线确定性文稿渲染（Strict 槽位、句式变体、三种文风） | ✅ 已完成 | `synthesizer.ts`（`interpolate` 缺槽即跳过并记入 `skippedCards`）；文风 `MODERN_PLAIN`/`PSYCHOLOGY`/`CLASSIC` |
| ⑤ 双重安全护栏（禁词 + 绝对化降级 + 边界预警置顶） | ✅ 已完成 | `packages/core-report/src/safety.ts`（`findForbiddenHits`/`softenAbsoluteTone`/`hasTemplateArtifact`）+ `synthesizer.ts` 的 `boundaryNotice` |
| `ReportIR` / `AdviceCard` / `EvidenceRef` 契约 | ✅ 已完成 | `packages/core-report/src/schema.ts` |
| 断语转译词典（禁恐吓 → 建设性赋能） | ⚠️ 部分完成 | 语料包 `forbiddenPatterns` **5 条**正则（`packages/core-report/data/sample-content-pack.json`）；`softeningRules` 存在。规范列举的 8 类禁断未逐条枚举 |
| 禁止越界领域（病名/停药/荐股/诉讼胜负/改运商品） | ⚠️ 部分完成 | 依赖上述 5 条正则；专项禁词条目未细分 |
| 高危心理文本本地前置拦截 | ✅ 已完成 | `packages/core-report/src/safety.ts` 的 `checkUserQueryCrisis`（`SELF_HARM` / `ACUTE_MEDICAL` / `SEVERE_CRISIS`）；`apps/web/src/App.tsx` 在输入框即触发 |
| 去巴纳姆化可读性 | ⚠️ 部分完成 | 句式变体与绑定触发特征已实现；「20 份盲测区分度检查」未见实现 |
| AI 个性化润色层（ReportIR 输入 + `[refId]` 约束 + 后置校验器） | ✅ 已完成 | `packages/core-serialize/src/index.ts`（`buildAiPrompt` / `validateAiOutput`）；`packages/core-report/src/safety.ts` 的 `verifyAiOutput`（同构实现） |
| 离线版 vs AI 版并列对比 | ⚠️ 部分完成 | 演示版校验与降级提示已有（`apps/web/src/App.tsx` 的「演示 AI 引用校验器」）；**真正的 BYOK 调用与双版并列渲染未实现** |

---

## §七 版本化、安全隐私与验盘闭环

| 需求点 | 状态 | 证据 |
|:--|:--|:--|
| `SavedProfile` 结构（含 `versions` 五个版本字段 + `boundaryWarnings` + `feedbackNotes`） | ✅ 已完成 | `packages/core-storage/src/index.ts` |
| 「按旧版快照查看」 vs 「按新版重算并高亮差异」 | ⬜ 未开始 | 无版本差异比对逻辑 |
| BYOK API Key 仅驻留内存 / `sessionStorage` + 严格 CSP + XSS 提示 | ⬜ 未开始 | 无 API Key 存储代码；无 CSP 响应头配置 |
| `lz-string` URL Hash 脱敏分享（隐去精确生日与地点） | ✅ 已完成 | `packages/core-serialize/src/index.ts` 的 `encodeShare`（仅保留结构字段） |
| 全站合规免责声明 + 零上传隐私政策 | ⚠️ 部分完成 | `ReportIR.safetyDisclaimer` 存在；**独立的隐私政策页面未实现** |
| 包体积分级：海外 tzdata / 规则包 JSON / 取名字库 / 诗词库 / 语料包懒加载 + IndexedDB 缓存 | ⬜ 未开始 | 均以**静态内联**形式打包（字库为 TS 数组、语料包 JSON 静态 import） |

---

## §八 测试体系与门禁

| 需求点 | 状态 | 证据 |
|:--|:--|:--|
| 1900–2100 交叉对拍脚本，`Date.UTC` 循环，断言 `stats.days >= 73000` | ✅ 已完成 | `test/cross-check-zwds/cross-check.ts`；实测 **73 384 天**、262 162 比较点、耗时 ~28 s |
| 节气基准独立校验天文台历表（`Date.UTC(...) - 8h`），±5 分钟 | ✅ 已完成 | `cross-check.ts` 的 `PUBLISHED_TERMS`（7 项：2024 立春/春分/夏至/秋分/冬至、2025 立春/冬至），实测最大偏差 15 秒 |
| `known-diffs.json` 受 Zod 门禁管控，新增未登记 CRITICAL 直接 fail CI | ✅ 已完成 | `test/cross-check-zwds/known-diffs.schema.ts` + `known-diffs.json`；当前登记表为空（零未登记 CRITICAL） |
| `fast-check` 属性测试（任意合法时间不崩、甲子连续模 60、主星守恒、每宫干必出 4 化、飞化边守恒、畸形规则/语料包不死循环/不污染原型） | ⬜ 未开始 | `fast-check` 未安装 |
| Golden 边界集（上海 03:30/02:30/09-14 01:30、香港 1941-11-15/1942-06-15、台北 1945-07-01/1946-05-10/1955-06-15、纽约跨春节、喀什 00:30 跨日、非法闰月报错、EoT ±30s、繁简一对多笔画） | ✅ 已完成 | `test/golden/`（21 用例）；**早晚子时三态 × 晚子时干两态**由 `packages/core-bazi/test/chart.test.ts` 覆盖（未放入 `test/golden/`） |
| 报告质量测试：500 采样盘无空槽位 / 0 禁词 / 每卡 ≥1 合法 evidence / 冲突走 `tensionNote` / 高危关键词 100% 拦截 | ✅ 已完成 | `packages/core-report/test/quality.test.ts`（4 用例） |
| 盲测 20 份命盘区分度检查 | ⬜ 未开始 | 无 |
| AI 后置校验器单测（伪造 `[refId]` + 恐吓词输出） | ✅ 已完成 | `packages/core-report/src/safety.ts` 的 `verifyAiOutput` + `packages/core-serialize/test/serialize.test.ts` |
| 专家抽检 + 三快照分离（引擎 / 规则 / 文稿） | ⬜ 未开始 | 无快照测试目录、无抽检记录 |

---

## §九 最终落地路线图

### Phase 0：地基冻结

| 交付项 | 状态 | 证据 |
|:--|:--|:--|
| 冻结 `time-scale-spec.md v1.2` | ✅ 已完成 | `docs/time-scale-spec.md` |
| 跑通 1900–2100 对拍脚本与 `known-diffs.json` | ✅ 已完成 | `test/cross-check-zwds/` |
| 填实 `iztro-gap-matrix.md` 并落 `ADR-0001` | ✅ 已完成 | `docs/iztro-gap-matrix.md`、`docs/adr/0001-zwds-engine.md` |
| 华语历史 DST 覆写表与 Golden 用例进 CI | ⚠️ 部分完成 | 覆写表缺 1946–1979 香港等段（见 §三）；Golden 已进 CI |

### Phase 1：最小闭环

| 交付项 | 状态 | 证据 |
|:--|:--|:--|
| Monorepo（core-time / core-calendar / core-bazi / core-zwds / core-storage 全版本字段） | ✅ 已完成 | 全部包已建立；`SavedProfile.versions` 五字段齐备 |
| Worker 取消契约 | ⬜ 未开始 | `packages/core-naming/src/worker.ts` 只有 `GENERATE` |
| `fast-check` 属性测试 | ⬜ 未开始 | 未安装 |

### Phase 2：深度内核与离线解读

| 交付项 | 状态 | 证据 |
|:--|:--|:--|
| 八字独立合化引擎 + 反推候选集 | ✅ 已完成 | `core-bazi/src/transforms.ts`、`src/reverse.ts` |
| 紫微 `OverlayLayer`（含宫干层）+ 本命/大限飞星状态机（**专家抽检**） | ⚠️ 部分完成 | 代码已完成；专家抽检未做 |
| `core-rules` 跑通 30 条种子格局 | ✅ 已完成 | `packages/core-rules/data/seed-rules.json`（30 条），`packages/core-rules/test/rules.test.ts`（16 用例） |
| `core-report` MVP（信号归一化 + 矛盾融合 + 首批忠告卡 + 安全滤网 + 证据溯源点击） | ✅ 已完成 | `packages/core-report/**`；证据点击 UI 见 `apps/web/src/App.tsx` 的 `EvidenceChips` + 弹窗 |
| 双盘时间游标 | ✅ 已完成 | `packages/core-zwds/src/cursor.ts` |
| SVG / Canvas 连线 | ⬜ 未开始 | 无 SVG/Canvas 渲染层 |

### Phase 3：全能生态与个性化

| 交付项 | 状态 | 证据 |
|:--|:--|:--|
| 扩充千条级规则包 | ⬜ 未开始 | 现 30 条 |
| 多文风语料包 | ⚠️ 部分完成 | 文风预设 3 种已有；语料包仅 `zh-Hans`（29 张卡），无 `zh-Hant` 语料包 |
| `core-naming` 取名 / 测名 / 改名子系统 | ⚠️ 部分完成 | 取名 + 测名 + 改名对比（`compareNames`）已有；字库仅演示规模（`DICT_DATA` 353 行 vs 规范 3 500–8 105 字） |
| BYOK AI 个性化润色 + 引用校验器 + 心理高危拦截 | ⚠️ 部分完成 | 引用校验器 + 心理高危拦截已完成；**BYOK 真实调用未实现** |
| ECharts 雷达图 / 运势曲线 | ⬜ 未开始 | 无依赖 |
| 验盘笔记复盘 | ⚠️ 部分完成 | `SavedProfile.feedbackNotes` + `appendFeedback()` 已有；**UI 未接入** |
| 脱敏 `lz-string` 分享 | ✅ 已完成 | `packages/core-serialize/src/index.ts` |
| 合盘 / 择日扩展 | ⬜ 未开始 | 无实现 |

---

## 剩余工作清单

### Phase 0（收尾，建议最先处理）

| # | 事项 | 影响 | 落点 |
|:--|:--|:--|:--|
| 1 | ~~**紫微 Adapter 显式传 `config: { yearDivide:'exact', horoscopeDivide:'exact' }`**~~ | ✅ **已修复**（原缺陷：紫微盘整年错位，且用户不易察觉） | 已改为 `packages/core-zwds/src/iztro-config.ts` 统一设置，并加回归测试 |
| 2 | 生成并并入 1946–1979 香港 DST 记录 | 该时段香港出生盘面错误 | 跑 `npm run gen:hk-tz`（`scripts/gen-hk-tz.ts`），需先入库 `vendor/tzdata` |
| 3 | 补录澳门 / 新马 / 大陆 1919 & 1940s 覆写段 | 相应时段偏移错误 | `packages/core-time/src/historical-tz.ts` |
| 4 | `known-diffs.json` 建立登记流程与首条示例条目 | 新增 CRITICAL 时无参照 | `test/cross-check-zwds/known-diffs.json` |

### Phase 1

| # | 事项 | 落点 |
|:--|:--|:--|
| 5 | 引入 `fast-check` 并补属性测试（甲子连续模 60、主星守恒、每宫干必出 4 化、飞化边守恒、畸形规则不死循环） | `test/property/**` |
| 6 | 定义 Worker `CANCEL` 消息类型与取消契约 | `packages/core-naming/src/worker.ts` |
| 7 | 海外 `tzdata` 分片懒加载替换 ICU 兜底（同时补回 DST 信息） | `packages/core-time/src/historical-tz.ts` |
| 8 | 把 `SOLAR_TERM` 节气临界判定从应用层下沉到 `core-time`，与时辰/换日预警统一出口 | `packages/core-time/src/true-solar.ts` |
| 9 | 抽取独立命名的 `BirthInput` 类型，统一 `BirthForm` 与 `SavedProfile['input']` | `packages/core-time/src/birth-input.ts` |
| 10 | 规则求值补 `maxRuleSteps=500` 与 `timeoutMs=50ms` | `packages/core-rules/src/evaluator.ts` |
| 11 | 版本差异体验：「按旧版快照查看」vs「按新版重算并高亮差异」 | `apps/web/src/App.tsx`、`packages/core-storage` |
| 12 | BYOK API Key 的 `sessionStorage` 驻留 + CSP + XSS 提示 | `apps/web/src/**` |

### Phase 2

| # | 事项 | 落点 |
|:--|:--|:--|
| 13 | 紫微 `lunarOrigin` 三态（`BEIJING_UTC8` / `LOCAL_CIVIL` / `TST_DATE`）与 `ziHourRule` 三态接入 | `packages/core-zwds/src/chart.ts` |
| 14 | 双盘日期不同步徽章 | `apps/web/src/App.tsx` |
| 15 | 南半球开关 + 「实验性 / 传统无定论」标注 | `packages/core-time/src/types.ts`、`core-report` |
| 16 | 飞化状态机的**专家抽检**基线（Phase 2 退出硬门禁） | 新建 `docs/expert-review/` |
| 17 | 原生 SVG / Canvas 连线渲染 + `ResizeObserver` | `apps/web/src/**` |
| 18 | 取名「二胎辈分联动」「公司/笔名」（「改名对比」已由 `compareNames` 实现） | `packages/core-naming/src/generator.ts` |
| 19 | 语料包扩充至千条级规则 + `zh-Hant` 语料包 | `packages/core-rules/data/`、`packages/core-report/data/` |
| 20 | 盲测 20 份命盘区分度检查脚本 | `test/quality/` |

### Phase 3

| # | 事项 | 落点 |
|:--|:--|:--|
| 21 | ECharts 雷达图 / 运势曲线（按需加载） | `apps/web/**` |
| 22 | 验盘笔记复盘 UI 接入 | `apps/web/src/App.tsx` |
| 23 | 取名字库扩展至 3 500–8 105 字并改为懒加载分片 | `packages/core-naming/src/dict-data.ts` |
| 24 | 真实 BYOK 调用与「离线版 / AI 版」并列渲染 | `packages/core-serialize`、`apps/web/**` |
| 25 | 合盘 / 择日扩展 | 新包 |
| 26 | CBOR 序列化替代 JSON（分享码体积） | `packages/core-serialize` |
| 27 | Tailwind 化 / 三快照分离测试 | `apps/web/src/styles.css`、`test/snapshot/**` |

---

## 附：本快照的已知不确定性

| 项 | 说明 |
|:--|:--|
| 并行开发 | `packages/core-bazi`、`packages/core-zwds`、`packages/core-naming`、`packages/core-time`、`packages/core-calendar` 在本文档撰写期间仍由其他 agent 扩展，本表按 **2026-12-27 12:03** 的文件状态判定（已包含 `core-calendar/src/solar-term.ts`、应用层八字开关与 `compareNames` 的落地）；后续变更需重刷本表。 |
| 类型检查 | 快照时 `npx tsc --noEmit` **通过（EXIT=0）**。撰写期间 `packages/core-time` 曾有一次中间态（`TrueSolarResult` 导出短暂缺失）导致全仓报错，已由该包所属 agent 修复；本表与 `docs/time-scale-spec.md` 已按修复后的接口重刷。 |
| 未实测项 | 「语料包禁词的完整覆盖度」「生肖部首表是否存在成表数据」为静态阅读推断，未逐项清点。已实测：字库 353 行、`POEM_INDEX` 34 条、重名预警 22 条、语料包 29 张卡 / 5 条禁词 / 2 条危机词。 |