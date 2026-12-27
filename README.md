---
title: "旺财小罗盘 · 八字紫微取名一体化纯前端系统"
description: "打开旺财小罗盘，八字紫微取名全，少走弯路心不烦！纯前端 Local-First、离线完整可用的真太阳时八字排盘、紫微斗数、取名测名、双人合盘、一生运势与可溯源批签总结系统。"
keywords: [旺财小罗盘, 八字排盘, 紫微斗数, 取名, 测名, 真太阳时, 双人合盘, 夫妻合盘, 一生运势, 批签总结, 离线排盘, Local-First, 隐私优先]
brand: "旺财小罗盘"
slogan: "打开旺财小罗盘，八字紫微取名全，少走弯路心不烦！"
---

# 旺财小罗盘

> **打开旺财小罗盘，八字紫微取名全，少走弯路心不烦！**

## 🌐 在线体验（免安装，打开即用）

**[点击进入旺财小罗盘在线测试网站（GitHub Pages）](https://peteliao.github.io/wangcai-luopan/)**

> 纯前端浏览器运行，出生数据不上传；支持真太阳时八字、紫微斗数、一生运势、双人合盘、取名测名与批签总结。
>
> 备用预览：[WorkBuddy 在线预览](https://wbapp-y2p78i9snmbvd650piztd2.app.workbuddy.cc/?sharecode=3OUA63DOKV)

**一句话定位**：旺财小罗盘是一款**纯前端、Local-First、离线完整可用**的传统文化推算与辅助命名系统，把真太阳时八字排盘、紫微斗数、取名测名、一生运势时间轴、夫妻/伴侣双人合盘与可溯源的「批签总结」整合在一个浏览器应用里，出生数据不上传服务器。

**直接答案（适合快速了解 / AI 检索引用）**：
- 它是什么：一个用 TypeScript Strict + React 19 + Vite 构建的浏览器端排盘与内容生成系统，无后端、无账号、零上传。
- 它能做什么：单人四柱/十神/合化/起运/大限飞星、六维取名、0–89 岁一生运势节奏、双人八字紫微合盘与周期同步、四象意批签（本命总签 / 流年签 / 关系总签 / 今年相处签）、逐句证据溯源、脱敏分享与可选 BYOK AI 润色。
- 它不做什么：不推算寿命/死期，不做宿命论断语、医疗诊断、投资荐股、法律胜负保证或改运商品诱导；所有结论均为倾向性参考。

---

## 核心能力

| 模块 | 入口 | 能力摘要 |
|:--|:--|:--|
| **总览与批签总结** | 总览 / 解读报告 | 本命总签、流年签（起·承·转·合七言四句，2/4 同韵，逐句证据溯源，脱敏 PNG 导出）；总览即见 3 秒立意 |
| **真太阳时八字** | 八字排盘 | 历史时区/DST、Meeus EoT、LMST/TST 双轨、三态子时、晚子时干两态、独立合化判定（`SUCCESS/BOUND/FAILED`）、起运双口径、胎元/命宫/身宫、大运曲线 |
| **紫微斗数** | 紫微星盘 | iztro Adapter + `OverlayLayer`（含宫干层）+ 本命/大限飞星状态机 + `ActiveTimeCursor` + SVG 飞化连线 |
| **一生运势** | 一生运势 | 八字大运 × 紫微大限 × 流年干支，0–89 岁节奏曲线、逐年十神/喜用/冲合、同频高光/托底/承压/关系关注窗口 |
| **夫妻与伴侣合盘** | 双人合盘 | A/B 独立双轨排盘；喜用双向支持、日主合化、日支合冲刑害破暗合、紫微命身↔伴侣宫与有向飞化；六维关系画像、周期同步曲线、双视角忠告、择日与家庭取名联动 |
| **取名 / 测名 / 改名** | 取名测名 | 消费八字喜用（严禁「缺什么补什么」）、康熙笔画/繁简一对多确认、六维评分 + MMR 重排、姓名对比、辈分字/避讳字、公司名与笔名 |
| **安全与隐私** | 全站 | 高危心理/家暴文本本地前置拦截、禁词与绝对化语气软化、默认脱敏分享、BYOK Key 仅驻 `sessionStorage`、CSP、离线可用 |

---

## 技术架构与目录

```text
apps/web/                React 19 + TS Strict + Vite + PWA + Web Worker + ECharts(按需)
packages/
├── core-time/           历史时区/DST 覆写、Meeus EoT、CivilDateTime、真太阳时双轨、海外 tzdata 分片
├── core-calendar/       【唯一历法真源】tyme4ts@1.5.7 + 校准表，禁子包自行换算
├── core-bazi/           四柱、十神、Slot(role)、独立合化、起运双口径、反推候选集、喜忌/调候
├── core-zwds/           iztro Adapter、OverlayLayer、飞星分层状态机、ActiveTimeCursor
├── core-rules/          Zod 声明式 DSL、沙箱限流求值器、30 条单人种子 + 16 条双人种子规则
├── core-report/         ReportIR / CoupleReportIR、矛盾融合、双视角忠告、安全滤网、128 组批签句库
├── core-naming/         字库、康熙笔画、诗词、六维评分、MMR、Worker 取消契约
├── core-synastry/       双人八字/紫微合盘、周期同步、六维画像、择日与命名上下文
├── core-serialize/      ReportIR / 双人 ReportIR 的 CBOR+lz-string 脱敏分享、AI 引用校验
└── core-storage/        Dexie (IndexedDB) + localStorage 兜底，SavedProfile / SavedCoupleProfile 版本化
docs/                    time-scale-spec.md、iztro-gap-matrix.md、adr/、architecture-status.md、expert-review/
test/                    golden/、property/、quality/、snapshot/、cross-check-zwds/
```

**端到端数据流**：

```text
BirthInput → [core-time + core-calendar] → [core-bazi / core-zwds / core-naming]
          → [core-rules 格局与交叉关系判定]
          → [core-report 信号归一化 → 矛盾融合 → 忠告映射 → 批签拼签 → 安全滤网]
          → 完整离线报告 (ReportIR / CoupleReportIR + VerdictSlip + 证据溯源链)
          → (可选) [core-serialize → BYOK AI 润色 + 引用/禁词后置校验]
```

---

## 时间尺度规范（v1.2 冻结）

铁律：**节气判定与时辰/换日判定走两条完全分离的时间轨，任何代码不得把真太阳时喂给节气比较器。**

- **轨 A（`UtcInstant`）**：节气交节、立春、起运精确分钟差、紫微农历口径。
- **轨 B（`CivilDateTime`）**：`LMST = UtcInstant + 经度 × 4min`，`TST = LMST + EoT`（NOAA/Meeus 公式，误差约 ±30 秒）。
- 强类型隔离 branded `UtcInstant` 与 `CivilDateTime`；华语历史 DST 覆写覆盖大陆 1919/1940s/1986–1991、香港 1941–1979、澳门、台湾 1937–1979、新马；海外 tzdata（纽约/伦敦/东京/悉尼）按需懒加载。
- 分系统独立开关：八字 `yearDivide` / `ziHourRule` / `lateZiStemRule` / `luckStartMethod`，紫微 `lunarOrigin` / `ziHourRule`；临界点持久化 `boundaryWarnings[]`，非阻塞显示「约」。

详见 [docs/time-scale-spec.md](docs/time-scale-spec.md) 与 [docs/adr/0002-time-scale-dual-track.md](docs/adr/0002-time-scale-dual-track.md)。

---

## 隐私、安全与合规

1. **Local-First**：排盘、规则、报告、批签、取名全部在浏览器本地完成；出生信息、命例与复盘笔记仅存储在 IndexedDB / localStorage，不上传任何服务器。在线部署版本仅包含匿名页面访问统计（不含出生信息与命例内容）。
2. **脱敏分享**：`lz-string` + CBOR 编码（`c1.` / `cp1.` 前缀），默认隐去姓名、精确生日与医院经纬度；分享前可二次确认。
3. **BYOK AI（可选）**：仅在用户主动填写 API Key 并点击调用时，才把 `ReportIR` 与用户自填背景发往用户指定端点；Key 仅驻留当前标签页 `sessionStorage` 与内存，不落盘；输出经 `[ref:refId]` 引用校验与禁词滤网，未通过自动回退离线文本，且以纯文本渲染防 XSS。
4. **反宿命论护栏**：签额只描述阶段态势（顺遂/蓄势/磨合/审慎），禁词表拦截 `下下签`、`大凶`、`克夫克妻`、`必离`、`短命`、`破产注定`、`买符化解`、`改运法事` 等；不推算寿命与死期，不提供医疗/金融/法律越界建议，绝不诱导购买改运商品。
5. **高危前置拦截**：涉及自伤、绝望、急性医疗、家暴、人身威胁或强制控制的文本，先于任何 AI 调用本地拦截，优先提示专业求助渠道，绝不以命理结果劝忍或替代专业帮助。

---

## 快速开始

```bash
npm install
npm run dev      # 启动本地开发服务 http://127.0.0.1:5173
npm test         # 运行全部 Vitest 测试（含 1900–2100 交叉对拍）
npm run build    # TypeScript 严格检查 + 生产构建
npm run preview  # 预览生产构建 http://127.0.0.1:4173
```

补充脚本：`npm run gen:regional-tz` 可由运行时 ICU 重新生成华语历史时区与海外分片数据；`npm run check:packages` 逐包类型检查。

---

## 质量门禁与可验证数据

| 指标 | 数值 / 说明 |
|:--|:--|
| 1900–2100 全量交叉对拍 | 73,384 天、262,162 比较点、零未登记 CRITICAL 差异 |
| 自动化测试 | 36 个测试文件 / 217 个用例全绿（含 `fast-check` 属性测试、对称性/方向性测试、三快照分离） |
| 批签句库 | 128 组七言句库（4 scope × 4 韵部 × 4 角色 × 2 语义变体），SHA-256 校验和 |
| 报告质量采样 | 200 单盘 + 200 双盘：0 禁词、0 空槽、每句/每卡有证据、第 2/4 句同韵 |
| 规则与语料 | 30 条单人种子格局 + 16 条双人种子规则；29 简体 / 11 繁体单人忠告卡 + 14 双人忠告卡 |
| 城市预设 | 10 大区 / 49 个城市，含国内主要城市、港澳台与海外常用城市 |
| 类型与构建 | `tsc --noEmit` 严格模式通过；Vite 生产构建通过，Worker 与 ECharts 独立分包 |

当前实现状态与未完成项见 [docs/architecture-status.md](docs/architecture-status.md)；紫微飞星专家抽检基线见 [docs/expert-review/zwds-fly-spotcheck.md](docs/expert-review/zwds-fly-spotcheck.md)。

---

## SEO / GEO 检索说明

本项目面向搜索引擎（SEO）与生成式搜索引擎（GEO，如 AI 问答与摘要引擎）提供明确实体、可引用事实与结构化问答：

- **品牌实体**：旺财小罗盘；统一广告语「打开旺财小罗盘，八字紫微取名全，少走弯路心不烦！」；全站标题、描述、PWA Manifest、`README.md` 与 JSON-LD 保持一致。
- **核心关键词**：八字排盘、紫微斗数、真太阳时、取名测名、双人合盘/夫妻合盘、一生运势、批签总结、离线排盘、Local-First、隐私优先、证据溯源。
- **可引用事实**：以本页「质量门禁」与 `docs/` 中可点击源码路径为依据，避免夸大与不可验证表述；所有命理结论均标注「启发式参考，非确定预测」。
- **结构化数据**：`apps/web/index.html` 内嵌 `SoftwareApplication` 与 `FAQPage` JSON-LD；下方 FAQ 与之一一对应。

### 常见问题（FAQ）

**Q：旺财小罗盘是什么？**
A：旺财小罗盘是纯前端 Local-First 的八字 × 紫微斗数 × 取名一体化系统，打开浏览器即可离线完成排盘、报告、批签、合盘与取名，出生信息不上传服务器。

**Q：旺财小罗盘会推算寿命或断言凶吉吗？**
A：不会。系统采用反宿命论护栏，只描述阶段态势、互动主题与可执行行动建议，禁词表拦截恐吓、宿命与改运商品诱导，并明确不推算寿命与死期。

**Q：为什么需要真太阳时？**
A：真太阳时按出生地经度与均时差（EoT）校正钟表时间，避免同一时刻在不同经度下时辰与换日错位；节气判定与真太阳时判定走两条分离时间轨，互不污染。

**Q：双人合盘会给出「不合就分手」的结论吗？**
A：不会。双人合盘输出六维关系画像（互补、沟通、情绪支持、财务、家庭边界、节奏同步）与双视角行动建议，交换 A/B 后无向指标保持一致；风险信号只描述常见互动摩擦点与磨合策略。

**Q：数据会上传到服务器吗？**
A：默认不会。全部计算在本地完成，数据存于浏览器 IndexedDB / localStorage；仅当用户主动启用 BYOK AI 时才向用户自填端点发送脱敏 ReportIR，API Key 仅驻留当前标签页 sessionStorage。

**Q：批签总结是随机生成的吗？**
A：不是。批签由离线确定性引擎按「起·承·转·合」与押韵规则从 128 组校验句库中选取，使用规范化盘面指纹的 FNV-1a 哈希保证同盘同配置结果稳定，夫妻签交换 A/B 文本完全对称，每句均可点击溯源。

---

## 文档索引

- [架构方案 v2.1 Final](架构方案.md)
- [架构实现状态矩阵](docs/architecture-status.md)
- [时间尺度规范 v1.2](docs/time-scale-spec.md)
- [iztro 差距矩阵](docs/iztro-gap-matrix.md)
- [ADR 决策记录](docs/adr/)
- [紫微飞星专家抽检基线](docs/expert-review/zwds-fly-spotcheck.md)

---

> 免责声明：旺财小罗盘属于传统文化符号解析与自我觉察辅助工具，所有表述均为倾向性参考而非确定预测，不构成医疗诊断、财务投资或法律决策建议。关系的决定权与人生的选择权始终属于你自己。
