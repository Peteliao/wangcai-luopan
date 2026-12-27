# iztro 2.7.x 差距矩阵（Adapter vs 自研内核）

> 被评估对象：**iztro 2.7.1**（`node_modules/iztro`，`package.json` 版本号 `2.7.1`，类型入口 `node_modules/iztro/lib/index.d.ts`）
> 评估方式：逐条阅读 `lib/**/*.d.ts` 与 `lib/**/*.js`，并在 Node 22 上实测行为；所有「现状」列均为**已验证事实**，不是文档转述。
> 上游依据：`架构方案.md` §一（目录约定 `docs/iztro-gap-matrix.md`）与 §四.4.2（紫微引擎差距矩阵）。

## 0. 结论摘要

| 处置方案 | 需求点数 | 判定 |
|:--|--:|:--|
| **Adapter（基于 iztro 实现）** | 10 | 安星内核、本命盘、运限、大限列表、四化、自化、落宫、时辰索引、星曜表、亮度表 |
| **自研内核（纯 TS 最小内核）** | 2 | 飞星分层状态机（iztro 只有单层查询，无层间状态）、宫干重遁表（iztro 不暴露运限层逐宫宫干） |
| **放弃 / 不做** | 3 | 文言语言包（iztro 无文言，改由本项目语料包承担）、真实 `BirthInput` 的农历解耦（由本项目 `core-calendar` 承担）、节气直出（由 `core-calendar` 承担） |
| **Adapter + 前置校验/配置对齐** | 4 | 假闰月陷阱、年分界口径、时辰索引映射、类型完备性 |

**总体结论：采用 iztro 作为安星内核 Adapter，不魔改其内核。** 详见 `docs/adr/0001-zwds-engine.md`。

---

## 1. 差距矩阵

| 需求点 | iztro 2.7.x 现状（已验证） | 差距描述 | 处置方案 | 风险与缓解 | 状态 |
|:--|:--|:--|:--|:--|:--|
| **安星内核** | `astro.bySolar(solarDateStr, timeIndex, gender, fixLeap, language)` / `astro.byLunar(lunarDateStr, timeIndex, gender, isLeapMonth, fixLeap, language)`；另有 `astro.withOptions(option)` 支持单盘配置覆盖 | 无实质差距。核心安星（紫微/天府定位、十四主星、辅星杂曜、亮度、四化）完整可用 | **Adapter** | 依赖 `lunar-lite` + `lunar-typescript` + `dayjs` + `i18next` 四个传递依赖；已随包安装，无额外动作 | **已满足** |
| **农历入口与假闰月静默不报错陷阱** | `byLunar` 的 `isLeapMonth` 参数文档明写「当月没有闰月时不生效」；实测 `astro.byLunar('2024-1-1', 0, '男', true, true, 'zh-CN')` **不报错**，返回与 `isLeapMonth=false` 完全相同的盘（`2024-02-10`）；而 2023 确有闰二月时，`isLeapMonth=true`（→2023-03-22）与 `false`（→2023-02-20）结果不同 | **高危**：假闰月输入会被静默按平月排盘，用户看到的是一个"看起来正常"但完全错误的盘 | **Adapter + 前置校验**（本项目 `core-calendar.lunarToSolar` 在调用 iztro 前先做 `LunarYear.getLeapMonth()` 比对，不匹配直接抛 `INVALID_LEAP_MONTH`） | 风险：调用方绕过 `core-calendar` 直连 iztro。<br>缓解：紫微入口只暴露一个内部函数，禁止外部直调 `astro.byLunar`；对拍脚本 `test/cross-check-zwds/` 持续回归 | **部分满足**（库本身不满足，已由本项目兜住） |
| **节气直出 API** | 全库检索 `SolarTerm`/`solarTerm`/`getTerm`/`节气` **零命中**；`lib/` 下无任何节气时间接口。`Config.yearDivide='exact'`（立春分割）虽内部使用立春，但**不暴露立春时刻** | 拿不到节气瞬时，无法做「节前 / 节后」精确分界与临界预警 | **放弃（由本项目 core-calendar 承担）**：`core-calendar` 以 tyme4ts 1.5.7 为唯一历法真源，直接提供 `SolarTerm` 时刻 | 风险：两套历法（iztro 的 lunar-lite vs 本项目 tyme4ts）在边界日期可能不一致。<br>缓解：`test/cross-check-zwds/` 已把「紫微农历输入日」与「tyme4ts 农历日」逐日对拍 | **不满足**（但本项目已用 core-calendar 补齐） |
| **农历覆盖范围** | 传递依赖 `lunar-lite@0.2.9` 的 `convertor.js` 注释明写：「公历转农历，年份需要在【1900~2100】之间，并且日期必须在 1900-1-31 之后」。实测 `astro.bySolar('1900-01-30', …)` **不抛错**，但 `1899-12-31` / `2101-01-01` 同样不抛错——即**越界日期不会报错，只会返回错误农历** | 1900-01-31 之前与 2100-12-31 之后无可靠农历；且越界**静默** | **Adapter + 输入域约束**：本项目只在 `core-calendar` 支持域内调用 iztro，并在 UI 限制日期选择范围 | 风险：用户输入 1899 年。<br>缓解：前端日期控件限制 `min=1900-01-31`；`core-calendar` 侧另行校验 | **部分满足** |
| **本命盘** | `astro.bySolar(...)` 返回 `FunctionalAstrolabe`：`palaces[12]`（`index/name/isBodyPalace/isOriginalPalace/heavenlyStem/earthlyBranch/majorStars/minorStars/adjectiveStars/changsheng12/boshi12/jiangqian12/suiqian12/decadal/ages`）、`soul/body/fiveElementsClass/earthlyBranchOfSoulPalace/earthlyBranchOfBodyPalace/zodiac/sign/chineseDate/lunarDate/solarDate/time/timeRange` | 无实质差距；信息量充足 | **Adapter** | 风险：字段命名与本项目 `LifeDomain` 体系无对应关系。<br>缓解：Adapter 层做一次显式映射（本项目 `packages/core-zwds/src/chart.ts` 的 `ZwdsChart` / `ZwdsPalace`） | **已满足** |
| **运限（大限 / 年运）horoscope** | `astrolabe.horoscope(date?, timeIndex?)` → `IFunctionalHoroscope`，含 `decadal / age / yearly / monthly / daily / hourly` 六个 `HoroscopeItem`；另有 `decadalList()`（实测长度 12）、`yearlyList(indexOrName)`（实测长度 10）、`monthlyList(year, fixLeap?)`（实测 12/13/14 项）、`agePalace()`、`palace(name, scope)`、`surroundPalaces(name, scope)`、`hasHoroscopeMutagen(...)` | 单层运限查询能力完整；但**运限层与本命层之间的跨层关系**（层间相互影响、忌转忌、禄随忌走）库内**没有**状态机 | **Adapter 取数 + 自研状态机**：运限数据用 iztro 取，`OverlayLayer` 与飞星分层状态机自研（见下一行） | 风险：跨层边界的流派解释差异大。<br>缓解：状态机只输出**类型化有向边**（`layer/huaType/direction/priority/conditionFlags`）与可解释路径，不输出断语；Phase 2 须经专家抽检 | **部分满足**（数据已满足，状态机自研） |
| **宫干重遁** | 本命宫干：`Palace.heavenlyStem`（实测 1990-06-15 寅宫为 `戊`）。运限层：仅给出**该运限的天干**（`HoroscopeItem.heavenlyStem`，如大限 `己`）与 `palaceNames[]`（十二宫在新层的宫名），**没有**逐宫的运限宫干表 | 缺少「运限层每一宫的宫干」这一飞化必需量；宫干重遁必须由消费方自行推导 | **自研内核（轻量）**：在 `packages/core-zwds/src/overlay.ts` 实现 `OverlayLayer.palaceStemByBranch` 与 `palaceStemSource`（`'NATAL' \| 'LAYER_REDERIVED'`） | 风险：重遁规则（宫干序列起点、三合局顺逆）各家有异。<br>缓解：`palaceStemSource` 显式标注来源，UI 可显示"本命宫干 / 本层重遁"，避免把推导结果伪装成原始盘面 | **不满足**（自研） |
| **四化与自化** | 生年四化：`Palace.hasMutagen(m)` / `notHaveMutagen(m)`，星曜 `Star.mutagen` 字段。自化：`Palace.selfMutaged(m[])` / `selfMutagedOneOf()` / `notSelfMutaged()`。四化表可自定义：`Config.mutagens`（`Partial<Record<HeavenlyStemName, StarName[]>>`），亦可经 `util.getMutagensByHeavenlyStem(stem)` 读取默认表 | 本命层四化与自化查询能力完整 | **Adapter**（取数） | 风险：`mutagens` 表可被全局改写导致盘面漂移。<br>缓解：配置以单盘 `config` 覆盖传入（`astro.withOptions`），不污染全局 | **已满足** |
| **飞星所需的宫干与落宫信息** | `Palace.mutagedPlaces()` 返回**固定 4 元组**（禄/权/科/忌各自的落宫），顺序固定；但实测 `astrolabe.palaces[0].mutagedPlaces()` **抛错**「mutagedPlaces requires an associated astrolabe.」，必须经 `astrolabe.palace('命宫')` 取到的宫对象调用才成功 | 落宫信息可得，但取用方式有陷阱（必须走 `astrolabe.palace(name)`）；且**自化/宫干重遁**的落宫需自研推导 | **Adapter 取落宫 + 自研推导层**：落宫用 `mutagedPlaces()`，宫干飞化落点自研 | 风险：踩到 `mutagedPlaces` 的「未关联星盘」抛错。<br>缓解：统一封装 `palaceOf(astrolabe, name)`，禁止直接遍历 `astrolabe.palaces` 调该方法 | **部分满足** |
| **时辰索引** | `timeIndex` 取值 **0..12**：0=早子时、1=丑 … 11=亥、12=晚子时。`util.timeToIndex(hour)` 实测：`23 → 12`、`0 → 0`、`11 → 6`、`12 → 6` | 索引本身可用；但**本项目的子时三态**（`SPLIT_23_00` / `WHOLE_AT_23` / `WHOLE_AT_00`）与 iztro 的 `dayDivide` 配置（默认 `'forward'`）是两套口径，需显式对齐 | **Adapter + 口径映射**：本项目 `core-zwds/src/chart.ts` 的 `timeIndexFromHour` 固定 `23 → 12`；三态开关落地后须同步 iztro 的 `dayDivide` | 风险：紫微与八字在晚子时上不一致（八字默认 `SPLIT_23_00`+`LATE_STEM`，紫微默认 `dayDivide='forward'`）。<br>缓解：对拍脚本 `test/cross-check-zwds/` 的 3 057 个晚子时样本已验证八字侧口径；紫微侧需在子时三态开关落地后补一轮专项对拍 | **部分满足** |
| **年分界口径（对八字的连带影响）** | `Config.yearDivide` 默认 **`'normal'`（正月初一分界）**，`'exact'` 为立春分割；`horoscopeDivide` 同理默认 `'normal'`；`ageDivide` 默认 `'normal'`；`dayDivide` 默认 `'forward'`；`algorithm` 默认 `'default'`（另有 `'zhongzhou'` 中州派） | **默认口径与八字不一致**：本项目八字默认 `yearDivide='LI_CHUN'`（立春换年柱）。实测 `astro.bySolar('1900-01-31', …)` 寅宫干为 `戊`（正月初一年干庚 → 五虎遁戊寅），而立春口径应为 `丙`；`2067-02-04` 同理得 `庚` 而非 `壬` | **Adapter + 显式配置对齐**：紫微排盘必须传 `config: { yearDivide: 'exact', horoscopeDivide: 'exact' }` | 风险：漏配即产生**整年错位**的紫微盘（不易被察觉）。<br>缓解：`test/cross-check-zwds/cross-check.ts` 已用 `astro.withOptions({ …, config: { yearDivide:'exact', horoscopeDivide:'exact' } })` 做逐盘校验，并对「寅宫干 = 五虎遁(年干) + 宫干自寅起连续十干」做结构断言（74 个采样盘） | **已满足**（Adapter 已强制对齐：`packages/core-zwds/src/iztro-config.ts`，缺陷已修复并加回归测试） |
| **文言 / 语言包** | `LANGUAGES = ['en-US','ja-JP','ko-KR','zh-CN','zh-TW','vi-VN']`，共 6 种；**无文言 / 古典中文**。星曜别名、亮度、宫名、地支等均有各语言包 | 缺文言（典籍风格）输出 | **放弃 iztro 侧**：文言/典籍风格由本项目 `core-report` 的文风预设（`CLASSIC`）+ 语料包承担，iztro 只负责星名数据 | 风险：星名在文言文风下需要额外映射表。<br>缓解：`core-report` 语料包维护「星名 → 文言表述」映射，与 iztro 语言包解耦 | **不满足**（外部依赖不可解，转由本项目承担） |
| **TypeScript 类型完备性** | 类型整体完备且已随包发布（`lib/**/*.d.ts`）：`IFunctionalAstrolabe`、`IFunctionalPalace`、`IFunctionalHoroscope`、`IFunctionalStar`、`Plugin` 扩展点、`Config` / `Option` / `AstrolabeParam` 等。缺口：① `Astrolabe.gender` / `chineseDate` / `time` 等为宽泛 `string` 而非字面量联合；② `Palace.decadal` 的 `Decadal` 与 `HoroscopeItem` 的 `decadal` 类型不同（前者有 `range`/stem/branch，后者有 `palaceNames`/`mutagen`/`stars`）；③ `mutagedPlaces()` 存在运行期抛错而类型系统不表达；④ `IFunctionalHoroscope.astrolabe` 为循环引用，JSON 化需 `toJSON()` | 类型质量足以支撑 Adapter，无需 fork `.d.ts` | **Adapter**（不自建类型副本，只在 Adapter 层做一次收窄） | 风险：`string` 宽类型导致拼写错误不能被编译期发现。<br>缓解：Adapter 层定义 `ZwdsChart` / `ZwdsPalace` 收窄类型（本项目已实现），并在 CI 加类型断言测试 | **部分满足** |
| **bundle 体积** | `dist/iztro.min.js` = **501 071 B（≈489 KiB）**；gzip **153 930 B（≈150 KiB）**；brotli **123 808 B（≈121 KiB）** | 体积可接受，不构成自研理由 | **Adapter**（随 `core-zwds` 静态引入；后续可改为动态 `import()` 做懒加载） | 风险：首屏包体膨胀。<br>缓解：Phase 3 将 `core-zwds` 改为路由级懒加载；`core-calendar` 保持 PWA 预缓存 | **已满足** |
| **运行性能** | 实测 `astro.bySolar` 单次 ≈ **28.7 ms**（Node 22，含 i18n 上下文切换） | 单盘够快，但 1900–2100 全量对拍不可逐日调用 | **Adapter**（对拍脚本中按采样步长调用） | 风险：误把 iztro 放进逐日热路径导致卡顿。<br>缓解：`test/cross-check-zwds/` 中 iztro 采样步长设为 1 000 天（全量仅 74 盘，约 2 秒） | **已满足** |
| **中州派 / 天地人盘** | `Config.algorithm: 'default' \| 'zhongzhou'`；`Option.astroType: 'heaven' \| 'earth' \| 'human'`；`astro.rearrangeAstrolable({ from, astrolable, option })` | 超出现有需求，但可作为多流派扩展位保留 | **Adapter（暂不启用）** | 风险：无 | **已满足**（暂不启用） |

---

## 2. 「魔改内核超 2 处即自研」的触发条件

`架构方案.md` §四.4.2 规定：**若需魔改 iztro 内核超过 2 处，则直接自研最小纯 TS 内核，并把 iztro 留作 CI 对拍源。**

### 2.1 当前计数：魔改 **0** 处

所有差异均通过**Adapter 层**消化，未触碰 iztro 内部：

| 差异 | 消化方式 | 是否魔改内核 |
|:--|:--|:--|
| 假闰月静默不报错 | 调用前用 `core-calendar` 前置校验 | 否 |
| 年分界默认 `'normal'` | 排盘时传 `config.yearDivide='exact'` | 否 |
| 运限层无逐宫宫干 | 自研 `OverlayLayer.palaceStemByBranch` | 否 |
| 无跨层飞化状态机 | 自研 `FlyEdge` / `FlyState` 状态机 | 否 |
| 无文言语言包 | 由 `core-report` 文风预设承担 | 否 |
| `mutagedPlaces()` 抛错陷阱 | Adapter 统一封装取宫方式 | 否 |

### 2.2 触发条件（满足任意一条即启动自研最小内核）

1. 需要修改 iztro **内部**安星公式或宫位次序（而非传配置）；
2. 需要 iztro **未暴露**的内部量（如宫干重遁的中间态、飞化优先级序）；
3. 需要在 iztro 盘面对象上挂**本项目专属**的图层语义且无法在 Adapter 层无损表达；
4. 魔改点累计 **> 2 处**。

### 2.3 自研内核的最小范围（预置，触发时启用）

- 十二宫定位（紫微/天府 + 五行局）+ 主星安星表；
- 宫干序列（寅宫起连续十干 + 五虎遁）与宫干重遁；
- 生年四化与自化；
- **不含**：辅星杂曜全表、流曜、运限全套。

iztro 保留为 CI 对拍源：由 `test/cross-check-zwds/` 承担。

---

## 3. 对拍基线（实测）

`test/cross-check-zwds/cross-check.test.ts` 于 1900-01-31 ~ 2100-12-31 全量运行，当前基线：

| 指标 | 数值 |
|:--|--:|
| 覆盖天数 | **73 384**（断言 ≥ 73 000，防假绿灯） |
| 总比较点 | 262 162 |
| 八字柱比较 | 188 704 |
| 完整四柱采样 | 41 936（每 7 天一次） |
| 农历往返校验 | 73 384（逐日） |
| 节气基准校验 | 7（天文台公布值，±5 分钟） |
| iztro 宫盘结构校验 | 74（每 1 000 天一次） |
| 晚子时样本 | 3 057 |
| 差异 | **CRITICAL 0 / MAJOR 0 / MINOR 0** |
| 未登记 CRITICAL | **0** |

> 该基线同时锁定了 §1 中「年分界口径」一行：若把 iztro 的 `yearDivide` 退回 `'normal'`，1900-01-31 与 2067-02-04 两个采样盘会立刻报 `IZTRO_PALACE_STEM` MAJOR 差异。

---

## 4. 参考

- iztro 类型定义：`node_modules/iztro/lib/index.d.ts`、`lib/astro/*.d.ts`、`lib/data/types/*.d.ts`、`lib/star/*.d.ts`
- iztro 默认配置：`node_modules/iztro/lib/astro/config.js`（`yearDivide:'normal'`、`horoscopeDivide:'normal'`、`ageDivide:'normal'`、`dayDivide:'forward'`、`algorithm:'default'`）
- 农历覆盖范围：`node_modules/lunar-lite/lib/convertor.js`（注释：1900~2100，且需 1900-1-31 之后）
- 决策记录：`docs/adr/0001-zwds-engine.md`