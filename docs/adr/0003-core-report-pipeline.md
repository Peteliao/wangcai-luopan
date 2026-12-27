# ADR-0003：core-report 五阶段离线管线与「AI 只能润色成品」的硬约束

- **状态**：已接受
- **日期**：2026-12-27
- **决策人**：定朔仪架构组
- **相关文档**：`架构方案.md` §六、`packages/core-report/**`、`packages/core-serialize/src/index.ts`

---

## 背景

产品要求「**完全不接 AI（纯离线）**也能生成结构清晰、无自相矛盾、语气克制且具象可执行的完整测算报告与行动忠告」；接入 AI 后，AI 只能基于已完成的 `ReportIR` 做个性化润色，**严禁绕过引擎自由发挥**。

同时，原始输入来自三个互相独立、且各自带不确定性的体系：

- 八字（`core-bazi`）：四柱、十神、旺衰启发式、合化判定；
- 紫微（`core-zwds`）：十二宫、四化、自化、飞化边；
- 规则包（`core-rules`）：声明式格局判定，可能命中互斥冲突；
- 边界预警（`core-time`）：时辰/换日临界，可能改变整盘可信度。

这些信号之间**会互相矛盾**。典型场景：同一 `WEALTH` 领域，一条信号说「财星透显、宜进取」（OPPORTUNITY，权重 85），另一条说「比劫争财、慎破耗」（RISK，权重 80）。若直接拼接，用户看到的报告就是「前面说发财、后面说破财」，不仅无用，而且损害可信度。

---

## 决策

### 1. 五阶段固定管线

```
[1] 信号归一化 Signal Normalizer
    八字 / 紫微 / 规则包 / 取名打分 / 边界预警 → 统一的 NormalizedSignal[]
    主题桶 Domain：CORE_SELF | CAREER | WEALTH | RELATIONSHIP | FAMILY
                   | WELLNESS_HABIT | LEARNING | SOCIAL | TIMING_DECADE
                   | TIMING_YEAR | NAMING
    每条信号必须带：polarity(OPPORTUNITY/RISK/NEUTRAL) + weight(0..100)
                    + tags[] + evidenceRefs[](≥1) + 可选 tensionGroup

[2] 冲突检测与张力融合 Conflict Synthesizer
    • 同 Domain 内 OPPORTUNITY 与 RISK 同 tensionGroup（或 conflictsWithTags 互指）
      → 触发 TENSION_PAIR 模板，输出「优势 + 伴随风险 + 平衡支点」
    • 无冲突 → 合并去重，按 priority 选主论 + 辅证
    • 双盘互参 → CONVERGENT（同向印证，置信度提升）
                 / DIVERGENT（各有侧重，如实并列）/ SINGLE
    • 阶段姿态 posture：ADVANCE | BUILD | CONSOLIDATE | CAUTION

[3] 忠告与行动建议映射 Advice Engine
    消费合成后的信号簇，匹配声明式 AdviceCard 模板（由 contentPackVersion 管理）
    • 从「现象陈述」转成 Do / Don't 可执行动作
    • 时间粒度：LIFELONG / DECADE / ANNUAL / MONTHLY / IMMEDIATE
    • 每条忠告强制挂载 evidenceRefs[]（可点击反查）

[4] 离线确定性文稿渲染 Template Composer
    • 槽位填充 Strict：缺变量 → 降级跳过该卡并记入 skippedCards，
      绝不输出 {{undefined}} / NaN / null
    • 句式多样化变体轮换（防巴纳姆套话）
    • 文风预设：MODERN_PLAIN | PSYCHOLOGY | CLASSIC

[5] 双重安全护栏 Safety & Tone Guardrails
    • 禁词 / 禁断拦截 + 绝对化语气降级（softeningRules）
    • 边界预警联动：命盘处于时辰/节气临界点 → 开篇置顶「定盘提示」
    • 高危心理文本**本地前置拦截**（先于任何 LLM 调用）
```

落点：`packages/core-report/src/synthesizer.ts`（阶段 1–5 主体）、`packages/core-report/src/safety.ts`（阶段 5 与 AI 后置校验）、`packages/core-report/src/schema.ts`（Zod 契约）。

### 2. AI 只能润色成品 `ReportIR`，不得绕过引擎

**输入**：已完成冲突融合与证据挂载的 `ReportIR` + 用户**主动勾选**的现实背景（年龄段、职业状态、想咨询的问题）。

**硬约束**（`packages/core-serialize/src/index.ts` 的 `buildAiPrompt` + `validateAiOutput`）：

| 约束 | 落地 |
|:--|:--|
| 提示词内列出**允许的 refId 全集** | `collectEvidenceRefIds(ir)` 展开为 `允许的 refId：…` |
| 要求模型用 `[ref:refId]` 标注依据 | 提示词显式约束 |
| 禁止虚构星曜/神煞/年份/格局 | 提示词显式约束 |
| **后置校验**：出现不存在的 refId → `hallucinatedRefs` | `validateAiOutput` |
| **后置校验**：命中禁词表 → `forbiddenHits` | `validateAiOutput` |
| **后置校验**：出现 `{{` / `undefined` / `NaN` / `null` → 判失败 | `hasTemplateArtifact` |
| 用户可对比「离线确定性版」与「AI 个性化版」 | 两版并存渲染，AI 版标记降级 |

**AI 版与离线版的地位**：离线版是**基准**；AI 版只是其上的可替换表达层。AI 不可用时，报告必须完整可用——这是产品的硬要求，不是降级方案。

### 3. 安全与合规红线（写死在代码里，不依赖语料包自觉）

| 红线 | 落地 |
|:--|:--|
| 禁输出恐吓断语（克夫/克妻/绝后/短命/大凶必死/注定离婚/一定破产/犯太岁必遭灾） | 语料包 `forbiddenPatterns` 正则 + `findForbiddenHits`；命中即**跳过该卡**（不降级输出） |
| 不得给出病名诊断与停药建议 | 同上（禁词表 + 措辞约束） |
| 不得推荐具体股票/币种/房产买卖 | 同上 |
| 不得给出法律诉讼胜负保证 | 同上 |
| 绝不诱导购买法事/开光符咒/改运商品 | 同上 |
| 高危心理文本本地前置拦截 | `checkUserQueryCrisis`；类别 `SELF_HARM` / `ACUTE_MEDICAL` / `SEVERE_CRISIS`；命中后**不进入任何排盘解读或 LLM 调用**，直接呈现专业求助渠道 |
| 原型污染防护 | `assertNoPrototypePollution`（拦截 `__proto__` / `constructor` / `prototype`），规则包与语料包加载前执行 |
| 规则求值沙箱限流 | `maxDepth=12`、`maxSteps=50 000`、ReDoS 防护 `safeCompileRegex`（长度上限 80 且拒绝嵌套量量词） |
| 内容包完整性 | `checksumSha256` 校验不通过直接拒绝加载（fail-fast） |

---

## 备选方案与放弃理由

| 备选 | 放弃理由 |
|:--|:--|
| **直接让 LLM 生成整篇报告** | ① 无法离线；② 无法保证无空槽位与无禁词；③ 无法保证证据可溯源；④ 同一盘面每次输出不同，破坏「可复现」。 |
| **模板渲染 + 事后正则清洗** | 后置清洗无法处理「语义自相矛盾」（发财 vs 破财），而矛盾恰恰是结构性问题，必须在**合成阶段**解决。 |
| **让 LLM 参与冲突融合** | 融合必须**确定性**：同一份信号集合必须产出同一份 `ReportIR`，否则「离线版 vs AI 版对比」失去意义，且无法被快照测试覆盖。 |
| **把安全护栏交给提示词约束** | 提示词可被绕过；禁词拦截、危机拦截必须在**本地代码**中先于 LLM 执行。 |
| **跳过离线版，只做 AI 版** | 违反产品核心定位（Local-First、零上传、隐私不出端）。 |
| **用单一「综合分数」代替分领域报告** | 无法满足「行动忠告可执行」的要求；用户需要的是「在事业上具体做什么」，不是一个分数。 |

---

## 后果与风险

### 正面后果

| 后果 | 说明 |
|:--|:--|
| 离线可用 | 不填任何 API Key 也能拿到完整报告 + 行动清单 + 证据链 |
| 无自相矛盾 | 张力融合在结构层面保证「同一领域不同时输出正反断语」 |
| 可溯源 | 每条忠告 ≥1 条 `evidenceRefs`，UI 可点击反查 |
| 可测试 | 输出是结构化 `ReportIR`，可做快照、可做统计（无空槽位 / 0 禁词 / 证据非空 / 张力融合命中率） |
| AI 风险可控 | AI 只能在成品上改写表达，且被 refId 校验 + 禁词校验 + 槽位校验三重拦截 |

### 风险与缓解

| 风险 | 等级 | 缓解 |
|:--|:--:|:--|
| 语料包 `forbiddenPatterns` 覆盖不全，漏过恐吓措辞 | **高** | 质量门禁测试（`packages/core-report/test/quality.test.ts`）对 500 个采样盘断言 0 禁词命中；新增禁用词须同步补测试样本 |
| 张力融合模板覆盖不足，矛盾仍以「两条并列卡片」形式漏出 | 中 | 冲突检测以 `tensionGroup` 兜底（而非只靠模板声明）；质量测试断言「冲突组合必走 `tensionNote`」 |
| 证据非空但**证据不相关**（形式合规、实质误导） | 中 | `evidenceRefs[].label` 必填且长度受限；UI 强制展示可点击溯源；Phase 2 引入专家抽检 |
| 巴纳姆化（不同盘面 Top 5 高度雷同） | 中 | 盲测区分度检查（20 份典型命盘）；文风变体轮换；`score` 由 priority + weight 计算而非固定 |
| 绝对化语气（“必然/注定”）混入文案 | 中 | `softeningRules` 强制降级 + `hasTemplateArtifact` 兜底 |
| LLM 幻觉出不存在的神煞但未带 `[ref:...]` | 低 | 提示词强约束 + 后置校验；无法完全杜绝的残余风险在 UI 上以「AI 版」标签明示 |
| 语料包版本漂移导致历史命例无法复现 | 低 | `ReportIR.contentPackVersion` + `SavedProfile.versions.contentPackVersion` 版本化；旧版本按快照查看 |

---

## 触发变更的条件

1. 需要让 LLM 参与**信号归一化**或**冲突融合**阶段（此时本 ADR 的确定性前提失效，须重新论证）；
2. 需要移除「无空槽位」或「证据非空」中的任一硬约束；
3. 需要让安全护栏从本地代码下沉到提示词或仅依赖语料包正则；
4. 需要把高危心理拦截从前置改为后置（即允许请求先到达 LLM）；
5. 需要引入「离线确定性版与 AI 版不一致时以 AI 版为准」的策略。