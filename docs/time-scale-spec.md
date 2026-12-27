# 时间尺度与统一历法规范 v1.2（冻结）

> 状态：**已冻结（Frozen）** · 文档版本：v1.2 · 对应实现：`packages/core-time`、`packages/core-calendar`
> 上游依据：`架构方案.md` §三《核心规范 A：时间尺度与统一历法规范》v1.2
> 本文档以**仓库中已落地的代码**为准撰写；凡代码尚未实现者，一律在表中标注「已规定 / 待实现」，不得当作既有能力使用。

---

## 0. 铁律

> **节气判定与时辰 / 换日判定走两条完全分离的时间轨。任何代码不得把真太阳时喂给节气比较器。**

| 轨 | 名称 | 载体 | 消费者 | 允许的输入 |
|:--|:--|:--|:--|:--|
| **轨 A** | 绝对时刻轨 | `UtcInstant`（branded epoch，毫秒） | 节气交节、立春、年/月柱分界、起运精确分钟差、紫微农历换算（`lunarDateByUtc8` 口径） | 仅 `UtcInstant` |
| **轨 B** | 真太阳时轨 | `CivilDateTime`（无时区墙上钟） | 时辰归属、换日归属、真太阳时展示与预警 | `UtcInstant` + 经度 + EoT |

**为什么必须分离**：节气是**天文事件**（太阳黄经），其判定量纲是「地心视太阳黄经」，只能在绝对时刻上求值；时辰与换日是**历法约定**，取决于出生地钟表时与是否启用真太阳时。把真太阳时（一个换算后的墙上钟）送进节气比较器，会让同一时刻的年/月柱随用户是否勾选「真太阳时」而漂移，属于口径污染。

**代码落点**

- 轨 A：全部落在 `packages/core-calendar/src/index.ts`（tyme4ts 1.5.7 为唯一历法真源）。
- 轨 B：全部落在 `packages/core-time/src/true-solar.ts`（`computeTrueSolarTime`）。
- 二者在 `apps/web/src/engine.ts` 中相遇：`effectiveCivil`（轨 B 产物）喂给 `computeBazi` / `computeZwds`；节气判定则由这两者**内部**再次回到轨 A（tyme4ts 的 `SolarTime` 内部以绝对时刻求节气）。

---

## 1. 强类型隔离

```ts
// packages/core-time/src/types.ts
export interface CivilDateTime {
  year: number;   // 1..9999
  month: number;  // 1..12
  day: number;    // 1..31
  hour: number;   // 0..23
  minute: number; // 0..59
  second: number; // 0..59
}

export type UtcInstant = number & { readonly __brand: 'UtcInstant' };

export function asUtcInstant(ms: number): UtcInstant;
export function civilToPseudoUtcMs(dt: CivilDateTime): number; // 「当作 UTC 的墙上钟」毫秒
export function pseudoUtcMsToCivil(ms: number): CivilDateTime;
```

| 规则 | 说明 | 代码落点 |
|:--|:--|:--|
| `UtcInstant` 与 `CivilDateTime` **严禁混用** | 品牌类型（branded type）保证 `number` 不能被当成 `UtcInstant` 直接传入；所有 epoch 入参必须先经 `asUtcInstant()` | `types.ts` |
| `CivilDateTime` **不携带时区** | 它只是钟面读数；其「属于哪个时区」由调用方通过 `TimeLocation.ianaTz` / `tzOverrideOffsetMinutes` 交代 | `types.ts` |
| 真太阳时结果是 `CivilDateTime`，**不得**塞回 epoch | `TrueSolarResult.trueSolarWallClock` 是 `CivilDateTime` | `true-solar.ts` |
| `civilToPseudoUtcMs` 的语义是「墙上钟当 UTC 的假 epoch」 | 仅用于**同一帧内**的偏移换算，不可与真实 UTC epoch 混存 | `types.ts` |

---

## 2. 输入契约（`BirthInput` 等价字段）

规范中的 `BirthInput` 在仓库内有两个等价载体：

| 规范字段 | 实际类型 / 位置 | 说明 |
|:--|:--|:--|
| `localDateTime`（可选秒数） | `BirthForm` 的 `date` + `time`（`apps/web/src/engine.ts`）<br>持久化形态：`SavedProfile.input.localDateTime`（`packages/core-storage/src/index.ts`） | 公历或农历输入解析后的墙上钟；秒数默认 0 |
| `calendar: 'GREGORIAN' \| 'LUNAR'` | `BirthForm.calendar` / `SavedProfile.input.calendar` | 二选一，决定是否走 §3 的农历解耦链路 |
| `lunarLeap` | `BirthForm.lunarLeap` / `SavedProfile.input.lunarLeap` | 仅 `calendar='LUNAR'` 时有效 |
| `dstFold?: 0 \| 1` | `BirthForm.dstFold`；持久化时落在 `SavedProfile.configSnapshot.dstFold` | 回拨重叠窗口的消歧；`0`=首次（夏令时），`1`=二次（标准时） |
| `location.precision` | `TimeLocation.precision`：`'CITY' \| 'HOSPITAL' \| 'MAP_PICK' \| 'MANUAL'` | **决定预警阈值**：见 §7 |
| `location.lat` / `location.lon` | `TimeLocation.lat` / `.lon` | 经纬度（度，东经为正） |
| `location.ianaTz` | `TimeLocation.ianaTz` | IANA 时区名，用于历史覆写表命中与 ICU 兜底 |
| `location.tzOverrideOffsetMinutes?` | `TimeLocation.tzOverrideOffsetMinutes` | 手动覆盖偏移；一旦提供，**完全旁路**历史覆写表与 ICU |
| `gender` | `BirthForm.gender` | 仅影响起运顺逆与紫微安身宫 |

> `BirthInput` 作为一个独立命名的类型目前**尚未**在仓库中出现（规范已规定，待实现）。当前等价入口是 `apps/web/src/engine.ts` 的 `BirthForm` 与 `packages/core-storage/src/index.ts` 的 `SavedProfile['input']`。

---

## 3. `calendar='LUNAR'` 输入解耦

```
农历输入 (year, month, day, isLeap)
  └─ core-calendar.lunarToSolar(year, month, day, isLeap)
       · 严格校验：isLeap=true 时先校验 LunarYear.getLeapMonth() === month
       · 非法闰月 → throw INVALID_LEAP_MONTH:{year}-{month}
       · 月份越界 → throw INVALID_LUNAR_MONTH:{year}-{month}
       · 日越界   → throw INVALID_LUNAR_DAY:{year}-{month}-{day}
  └─ 得到当地 CivilDateTime（公历年月日 + 用户输入的时分秒）
  └─ 历史时区 / DST 覆写（或 ICU 兜底）→ UtcInstant
```

**关键约束**

| 约束 | 内容 | 落点 |
|:--|:--|:--|
| 隐含 `BEIJING_UTC8` | 农历 → 公历的换算按**标准农历（UTC+8）**执行 | `core-calendar/src/index.ts` |
| **不叠加** `LOCAL_CIVIL` | 不得再叠加一次「当地经度偏移」去修正农历日期 | `core-calendar/src/index.ts` |
| 严格校验前置 | 假闰月必须**报错**，不得静默降级为平月 | `lunarToSolar()` 的 `getLeapMonth()` 比对 |

> 对拍证据：`test/golden/calendar-leap-month.test.ts`（2023 闰二月存在、1990 闰五月存在、2024 无闰月必须抛错）。

---

## 4. 轨 A 与轨 B

### 4.1 轨 A：绝对时刻

| 用途 | 实现 |
|:--|:--|
| 节气交节 / 立春 | `core-calendar` → tyme4ts `SolarTime.getTerm()` / `SolarTerm.getJulianDay().getSolarTime()` |
| 年柱分界 | 立春（`LI_CHUN`）/ 农历正月初一（`LUNAR_NEW_YEAR`），见 §6 |
| 月柱分界 | 十二节（立春→寅 … 大雪→子、小寒→丑） |
| 起运精确分钟差 | `core-bazi/src/luck.ts` 的 `365.2422` 口径用 `SolarTerm.getJulianDay().getSolarTime().subtract(solarTime)` 求真实天数差 |
| 农历换算 | `core-calendar` 内部统一按 UTC+8 标准农历 |

**tyme4ts 节气年份口径（易踩坑）**：`SolarTerm.fromName(Y, '冬至')` 返回的是 **Y-1 年 12 月**的冬至（冬至开子月，库把子月归到次年）；其余 23 个节气名与自然年一一对应。`test/cross-check-zwds/cross-check.ts` 中以 `termIndexYear()` 显式处理。

### 4.2 轨 B：真太阳时

核心恒等式（`packages/core-time/src/true-solar.ts`）：

```
LMST (Local Mean Solar Time) = UtcInstant + lon × 4 min
TST  (True Solar Time)       = LMST + EoT
```

| 量 | 公式 | 备注 |
|:--|:--|:--|
| `standardWallClock` | `UtcInstant + standardOffsetMinutes × 60_000` | 该时段**标准偏移**（不含 DST）对应的墙上钟 |
| `longitudeDeltaMinutes` | `lon × 4 − standardOffsetMinutes` | 经度时差；喀什约 −176 分钟，台北日治期约 −54 分钟 |
| `eotMinutes` | `getEquationOfTimeMinutes(UtcInstant)` | Meeus《Astronomical Algorithms》Ch. 25 低精度太阳轨道 + Eq. 28.3，**1900–2100 区间误差约 ±30 秒** |
| `trueSolarWallClock` | `pseudoUtcMsToCivil(UtcInstant + lon×4min + EoT)` | 结果是 `CivilDateTime`，禁止回灌 epoch |

**为什么真太阳时用天文恒等式而不用 `standardMeridian`**：`standardMeridian` 是「行政上的标准经线」（大陆 120°E、台湾 121.5°E、日治期 135°E…），随历史政权与政区变更而变，会把「时区行政改革」错误地折算成「天文学上太阳位置变了」。`LMST = UTC + lon × 4min` 只依赖出生地**真实经度**，对标准经线变更完全免疫。`standardOffsetMinutes` 因此**降级为纯展示用途**（UI 上拆解「钟表时间 / 标准时间 / 真太阳时」三栏），绝不参与任何真太阳时运算。

**交叉验证证据**：`test/golden/time-scale-boundary.test.ts` 中台北 `1945-07-01`（日治 JST）用例断言真太阳时**不再额外偏 +1 小时**。

### 4.3 双轨并列输出

`TrueSolarResult` 同时给出：

| 字段 | 含义 |
|:--|:--|
| `utcInstant` | 轨 A 绝对时刻 |
| `appliedOffsetMinutes` / `standardOffsetMinutes` / `dstOffsetMinutes` | 实际 / 标准 / 夏令时增量 |
| `civilWallClock` | 用户输入的钟面时间（原始 `CivilDateTime`） |
| `standardWallClock` | 当地标准时墙上钟 |
| `trueSolarWallClock` | 真太阳时墙上钟 |
| `crossDayVsCivil` | 真太阳时与**输入钟面时间**是否跨日 |
| `crossDayVsStandard` | 真太阳时与**当地标准时**是否跨日 |
| `crossHourBranch` | 真太阳时与当地标准时的**时辰索引**是否不同 |
| `tzSource` | `'MANUAL_OVERRIDE' \| 'BUILTIN_HISTORICAL' \| 'ICU_FALLBACK'` |
| `dstAnomaly?` | `'AMBIGUOUS_DST_TIME'`（空洞态直接返回 `resolutionError`，不产出 result） |
| `boundaryWarnings[]` | 见 §7 |
| `precisionNote` | 固定文案「约（EoT 误差约 ±30 秒；受出生地实际经纬度与出生记录精度影响）」 |

---

## 5. 华语历史时区 / DST 覆写表

实现：`packages/core-time/src/historical-tz.ts` 的 `HISTORICAL_TRANSITIONS`。
算法为**精确区间匹配求解器**：对表内每个时段，用该时段的 `offsetMinutes` 反算候选 UTC，再检验候选是否落在该时段的 `[起始, 下一段起始)` 区间内。命中 1 条 → `OK`；命中 0 条 → `NON_EXISTENT_DST_TIME`（春季空洞）；命中 ≥2 条 → `AMBIGUOUS_DST_TIME`（秋季回拨），由 `dstFold` 选取。

> **注意**：本表为**华语核心区**（大陆 / 台湾 / 香港）的手工覆写表，与 IANA tzdb 在这几个时区的记录一致；**海外地区一律走 ICU 兜底**（`getIcuOffsetMinutes()`），ICU 结果带 `note` 提示核对极端年份偏移。

### 5.1 `Asia/Shanghai`（大陆）

| 生效时刻（当地钟面） | 生效时刻（UTC） | applied | standard | dst | 标签 |
|:--|:--|--:|--:|--:|:--|
| −∞ 起 | — | 480 | 480 | 0 | CST |
| 1986-05-04 02:00 | 1986-05-03 18:00:00Z | 540 | 480 | 60 | CDT |
| 1986-09-14 02:00 | 1986-09-13 17:00:00Z | 480 | 480 | 0 | CST |
| 1987-04-12 02:00 | 1987-04-11 18:00:00Z | 540 | 480 | 60 | CDT |
| 1987-09-13 02:00 | 1987-09-12 17:00:00Z | 480 | 480 | 0 | CST |
| 1988-04-17 02:00 | 1988-04-16 18:00:00Z | 540 | 480 | 60 | CDT |
| 1988-09-11 02:00 | 1988-09-10 17:00:00Z | 480 | 480 | 0 | CST |
| 1989-04-16 02:00 | 1989-04-15 18:00:00Z | 540 | 480 | 60 | CDT |
| 1989-09-17 02:00 | 1989-09-16 17:00:00Z | 480 | 480 | 0 | CST |
| 1990-04-15 02:00 | 1990-04-14 18:00:00Z | 540 | 480 | 60 | CDT |
| 1990-09-16 02:00 | 1990-09-15 17:00:00Z | 480 | 480 | 0 | CST |
| 1991-04-14 02:00 | 1991-04-13 18:00:00Z | 540 | 480 | 60 | CDT |
| 1991-09-15 02:00 | 1991-09-14 17:00:00Z | 480 | 480 | 0 | CST |

> 1986 空洞 = `1986-05-04 02:00 → 03:00`（该钟面读数不存在）→ `NON_EXISTENT_DST_TIME`。
> 1986 回拨重叠 = `1986-09-14 01:00 → 02:00`（钟面读数出现两次）→ `AMBIGUOUS_DST_TIME`，`dstFold=0` → +540，`dstFold=1` → +480。
> 1986 年之后无覆写记录 → 一律按 CST +480 处理（**待补**：1919 地方时、1940s 等历史段尚未录入）。

### 5.2 `Asia/Taipei`（台湾）

| 生效时刻（当地钟面） | 生效时刻（UTC） | applied | standard | dst | 标签 | 备注 |
|:--|:--|--:|--:|--:|:--|:--|
| −∞ 起 | — | 480 | 480 | 0 | CST | |
| 1937-10-01 00:00 | 1937-09-30 16:00:00Z | 540 | 540 | 0 | JST | 日治中央标准时；**是标准时，不是夏令时**（dst=0） |
| 1945-09-21 01:00 | 1945-09-20 16:00:00Z | 480 | 480 | 0 | CST | 战后恢复 CST |
| 1946-05-15 00:00 | 1946-05-14 16:00:00Z | 540 | 480 | 60 | CDT | **1946 公报未载具体钟点，按 IANA 惯例取 00:00 起算** |
| 1946-10-01 00:00 | 1946-09-30 15:00:00Z | 480 | 480 | 0 | CST | |
| 1947-04-15 00:00 | 1947-04-14 16:00:00Z | 540 | 480 | 60 | CDT | |
| 1947-11-01 00:00 | 1947-10-31 15:00:00Z | 480 | 480 | 0 | CST | |
| 1948-05-01 00:00 | 1948-04-30 16:00:00Z | 540 | 480 | 60 | CDT | |
| 1948-10-01 00:00 | 1948-09-30 15:00:00Z | 480 | 480 | 0 | CST | |
| 1949-05-01 00:00 | 1949-04-30 16:00:00Z | 540 | 480 | 60 | CDT | |
| 1949-10-01 00:00 | 1949-09-30 15:00:00Z | 480 | 480 | 0 | CST | |
| 1950-05-01 00:00 | 1950-04-30 16:00:00Z | 540 | 480 | 60 | CDT | |
| 1950-10-01 00:00 | 1950-09-30 15:00:00Z | 480 | 480 | 0 | CST | |
| 1951-05-01 00:00 | 1951-04-30 16:00:00Z | 540 | 480 | 60 | CDT | |
| 1951-10-01 00:00 | 1951-09-30 15:00:00Z | 480 | 480 | 0 | CST | |
| 1952-03-01 00:00 | 1952-02-29 16:00:00Z | 540 | 480 | 60 | CDT | |
| 1952-11-01 00:00 | 1952-10-31 15:00:00Z | 480 | 480 | 0 | CST | |
| 1953-04-01 00:00 | 1953-03-31 16:00:00Z | 540 | 480 | 60 | CDT | |
| 1953-11-01 00:00 | 1953-10-31 15:00:00Z | 480 | 480 | 0 | CST | |
| 1954-04-01 00:00 | 1954-03-31 16:00:00Z | 540 | 480 | 60 | CDT | |
| 1954-11-01 00:00 | 1954-10-31 15:00:00Z | 480 | 480 | 0 | CST | |
| 1955-04-01 00:00 | 1955-03-31 16:00:00Z | 540 | 480 | 60 | CDT | |
| 1955-10-01 00:00 | 1955-09-30 15:00:00Z | 480 | 480 | 0 | CST | |
| 1956-04-01 00:00 | 1956-03-31 16:00:00Z | 540 | 480 | 60 | CDT | |
| 1956-10-01 00:00 | 1956-09-30 15:00:00Z | 480 | 480 | 0 | CST | |
| 1957-04-01 00:00 | 1957-03-31 16:00:00Z | 540 | 480 | 60 | CDT | |
| 1957-10-01 00:00 | 1957-09-30 15:00:00Z | 480 | 480 | 0 | CST | |
| 1958-04-01 00:00 | 1958-03-31 16:00:00Z | 540 | 480 | 60 | CDT | |
| 1958-10-01 00:00 | 1958-09-30 15:00:00Z | 480 | 480 | 0 | CST | |
| 1959-04-01 00:00 | 1959-03-31 16:00:00Z | 540 | 480 | 60 | CDT | |
| 1959-10-01 00:00 | 1959-09-30 15:00:00Z | 480 | 480 | 0 | CST | |
| 1960-06-01 00:00 | 1960-05-31 16:00:00Z | 540 | 480 | 60 | CDT | |
| 1960-10-01 00:00 | 1960-09-30 15:00:00Z | 480 | 480 | 0 | CST | |
| 1961-06-01 00:00 | 1961-05-31 16:00:00Z | 540 | 480 | 60 | CDT | |
| 1961-10-01 00:00 | 1961-09-30 15:00:00Z | 480 | 480 | 0 | CST | |
| 1974-04-01 00:00 | 1974-03-31 16:00:00Z | 540 | 480 | 60 | CDT | |
| 1974-10-01 00:00 | 1974-09-30 15:00:00Z | 480 | 480 | 0 | CST | |
| 1975-04-01 00:00 | 1975-03-31 16:00:00Z | 540 | 480 | 60 | CDT | |
| 1975-10-01 00:00 | 1975-09-30 15:00:00Z | 480 | 480 | 0 | CST | |
| 1979-07-01 00:00 | 1979-06-30 16:00:00Z | 540 | 480 | 60 | CDT | |
| 1979-10-01 00:00 | 1979-09-30 15:00:00Z | 480 | 480 | 0 | CST | |

### 5.3 `Asia/Hong_Kong`（香港）

| 生效时刻（当地钟面） | 生效时刻（UTC） | applied | standard | dst | 标签 | 备注 |
|:--|:--|--:|--:|--:|:--|:--|
| −∞ 起 | — | 480 | 480 | 0 | HKT | |
| 1941-06-15 03:00 | 1941-06-14 19:00:00Z | 540 | 480 | 60 | HKST | 战时夏令时 |
| 1941-10-01 04:00 | 1941-09-30 19:00:00Z | 510 | 480 | 30 | HKWT | 香港冬令时 **+8:30** |
| 1941-12-25 09:00（UTC） | 1941-12-25 09:00:00Z | 540 | 540 | 0 | JST | **日占期 JST +9；不同史料对当日具体切换钟点略有出入，IANA 记 09:00 UTC（约午后 17:30），当日出生应标预警** |
| 1945-11-18 02:00 | 1945-11-17 17:00:00Z | 480 | 480 | 0 | HKT | 战后恢复 HKT |

> **待补**：1946–1979 香港逐年 DST 记录需由 `scripts/gen-hk-tz.ts` 从锁定版 IANA tzdata `asia` 生成后并入本表（`package.json` 的 `gen:hk-tz` 脚本已就位，但 `vendor/tzdata` 尚未入库）。当前该段落在 ICU 兜底路径之前会被命中表尾段的 +480，因此 1946–1979 的香港 DST **未被正确建模**——这是一个已知待办，Phase 0 收尾项。

### 5.4 未建模地区

| 地区 | 现状 |
|:--|:--|
| 澳门、新马 | 规范已列入，**表内未实现**（走 ICU 兜底） |
| 大陆 1919 地方时、1940s | 规范已列入，**表内未实现** |
| 海外（纽约、伦敦、东京等） | 一律 `ICU_FALLBACK`；`getIcuOffsetMinutes()` 用 `Intl.DateTimeFormat` 反算偏移，候选仅 1 条，`dstOffsetMinutes` 恒为 0（**DST 信息在兜底路径中丢失**，属已知缺陷） |

---

## 6. 分系统独立开关

### 6.1 八字

| 开关 | 取值 | 实现状态 | 落点 |
|:--|:--|:--|:--|
| `yearDivide` | `'LI_CHUN'`（默认）/ `'LUNAR_NEW_YEAR'` | ✅ **已实现**（引擎 + UI） | `packages/core-bazi/src/chart.ts` + `types.ts`（`BaziOptions.yearDivide`）；`apps/web/src/engine.ts` 的 `BirthForm.yearDivide` 透传，`App.tsx` 提供下拉选择 |
| `useTrueSolar` | `true` / `false` | ✅ **已实现**（应用层） | `apps/web/src/engine.ts`（`BirthForm.useTrueSolar`），默认 `true` |
| `trueSolarAffectsDate` | `true` / `false` | ✅ **已实现**（应用层） | `apps/web/src/engine.ts`：`true` → `effectiveCivil = trueSolarWallClock`；`false` → 只替换时分秒、保留原日期 |
| `ziHourRule` | `'SPLIT_23_00'`（默认）/ `'WHOLE_AT_23'` / `'WHOLE_AT_00'` | ✅ **已实现**（引擎 + UI） | `packages/core-bazi/src/zi-hour.ts`（`resolveZiHour`）；`apps/web/src/engine.ts` 的 `BirthForm.ziHourRule` 透传，`App.tsx` 提供下拉选择 |
| `lateZiStemRule` | `'LATE_STEM'`（默认）/ `'EARLY_STEM'` | ✅ **已实现**（引擎 + UI） | `packages/core-bazi/src/zi-hour.ts`（`lateZiHourStemSource`）；`apps/web/src/engine.ts` 的 `BirthForm.lateZiStemRule` 透传，`App.tsx` 提供下拉选择 |
| `luckStartMethod` | `'3D_1Y'`（默认）/ `'365.2422'` | ✅ **已实现**（引擎 + UI） | `packages/core-bazi/src/luck.ts`（`computeLuckStart`）；`apps/web/src/engine.ts` 的 `BirthForm.luckStartMethod` 透传，`App.tsx` 提供下拉选择 |

### 6.2 紫微

| 开关 | 取值 | 实现状态 | 落点 |
|:--|:--|:--|:--|
| `lunarOrigin` | `'BEIJING_UTC8'` / `'LOCAL_CIVIL'` / `'TST_DATE'`（实验性） | ⬜ **已规定 / 待实现** | 现状：`packages/core-zwds/src/chart.ts` 以 `astro.bySolar(dateStr, …)` 直接使用 `effectiveCivil` 的公历年月日，等价于 `'BEIJING_UTC8'` 口径 |
| `useTrueSolar` | `true` / `false` | ✅ **已实现**（与八字共用 `effectiveCivil`） | `apps/web/src/engine.ts` |
| `trueSolarAffectsDate` | `true` / `false` | ✅ **已实现**（与八字共用 `effectiveCivil`） | `apps/web/src/engine.ts` |
| `ziHourRule` | 三态 | ⚠️ **部分实现**：紫微侧目前只有固定映射 `timeIndexFromHour(hour)`（`23` → `12` 晚子时），**未**接入八字的三态开关 | `packages/core-zwds/src/chart.ts` |

### 6.3 取名

| 开关 | 取值 | 实现状态 | 落点 |
|:--|:--|:--|:--|
| `naming.zodiacYearDivide` | 默认跟随 `bazi.yearDivide` | ⬜ **已规定 / 待实现** | 现状：`packages/core-naming` 消费 `core-bazi` 的喜用神，但**尚未**消费年分界口径 |
| 喜用神来源 | `core-bazi` 的喜用/调候/忌神 | ✅ **已实现**（禁止「缺什么补什么」） | `packages/core-naming`、`apps/web/src/engine.ts` |

---

## 7. 预警与标注

### 7.1 阈值

| 阈值 | 值 | 适用 |
|:--|--:|:--|
| 节气临界 | **30 分钟** | 规范规定（`架构方案.md` §三）；**已实现**：`packages/core-calendar/src/solar-term.ts` 的 `SOLAR_TERM_THRESHOLD_MINUTES = 30` + `getSolarTermBoundary()`，由 `apps/web/src/engine.ts` 产出 `SOLAR_TERM` 预警 |
| 时辰 / 换日临界 · `precision='CITY'` | **30 分钟** | `packages/core-time/src/true-solar.ts`：`location.precision === 'CITY' ? 30 : 15` |
| 时辰 / 换日临界 · `precision ∈ {HOSPITAL, MAP_PICK, MANUAL}` | **15 分钟** | 同上 |
| EoT 精度声明 | **±30 秒**（1900–2100） | `packages/core-time/src/eot.ts` 文件头注释 + `TrueSolarResult.precisionNote` |
| 非法闰月 | 抛错，不设阈值 | `core-calendar.lunarToSolar` |

> 规范 §三提到的「节气 30min」阈值**已落地**：判定由 `core-calendar/src/solar-term.ts` 的 `getSolarTermBoundary(dt)` 承担，输入取 **`trueSolar.standardWallClock`（当地标准时间，轨 A）**，而非真太阳时——这正是铁律「真太阳时严禁喂给节气比较器」在代码中的直接体现（`apps/web/src/engine.ts` 的注释亦明确写出该约束）。

### 7.2 `boundaryWarnings[]`

```ts
export type BoundaryWarningKind =
  | 'HOUR_BRANCH'
  | 'DAY_ROLLOVER'
  | 'SOLAR_TERM'
  | 'NON_EXISTENT_DST_TIME'
  | 'AMBIGUOUS_DST_TIME';

export interface BoundaryWarning {
  kind: BoundaryWarningKind;
  deltaMinutes?: number;
  thresholdMinutes?: number;
  affectedSystems: ('BAZI' | 'ZWDS' | 'NAMING')[];
  suggestion: string;
}
```

| kind | 触发条件 | 产出字段 |
|:--|:--|:--|
| `AMBIGUOUS_DST_TIME` | `resolveHistoricalTz` 返回 `AMBIGUOUS_DST_TIME`（回拨重叠） | `suggestion` = 求解器的 warning 文案；`affectedSystems=['BAZI','ZWDS']` |
| `HOUR_BRANCH` | 真太阳时距最近时辰交界 **< 阈值** | `deltaMinutes`（一位小数）、`thresholdMinutes`、`affectedSystems=['BAZI','ZWDS']` |
| `DAY_ROLLOVER` | 真太阳时**跨日**（`crossDayVsStandard`）**或**距 00:00 换日边界 < 阈值 | `deltaMinutes`、`thresholdMinutes`、`affectedSystems=['BAZI','ZWDS']` |
| `SOLAR_TERM` | 出生时刻距最近交节 < **30 分钟**（在 `apps/web/src/engine.ts` 层产出，而非 `core-time` 内） | `deltaMinutes`、`thresholdMinutes=30`、`affectedSystems=['BAZI','ZWDS']`；判定输入为**当地标准时间**（轨 A），确保年柱/月柱归属口径不受真太阳时开关影响 |
| `NON_EXISTENT_DST_TIME` | 春季空洞 | **当前不在 `boundaryWarnings[]` 中产出**：`computeTrueSolarTime` 直接返回 `resolutionError`，上层（`apps/web/src/engine.ts`）转成 `ComputeResult.error` |

**时辰交界定义**：`hourBranchIndex(dt) = floor(((hour + 1) mod 24) / 2)`，即 0=子（23:00–00:59）、1=丑（01:00–02:59）… 11=亥（21:00–22:59）。交界点落在**奇数整点**（01:00 / 03:00 / … / 23:00），`distanceToNearestHourBranchMinutes` 以此计算最近距离。

**持久化**：`apps/web/src/App.tsx` 的 `handleSave()` 把 `trueSolar.boundaryWarnings[]` 映射为 `SavedProfile.boundaryWarnings[]`（`packages/core-storage/src/index.ts` 的 `BoundaryWarningSnapshot`），随命例入库。

### 7.3 非阻塞展示

- 预警**不阻塞**排盘：命中阈值时结果照常产出，仅在 UI 上标注「约」。
- `apps/web/src/App.tsx` 的总览面板以 `warn-box` 区块列出 `kind` 与 `suggestion`；报告侧由 `apps/web/src/engine.ts` 合成 `boundaryNotice`，在 `ReportIR.boundaryNotice` 中置顶，文案形如「定盘提示：… 以下忠告仅供参考。」

### 7.4 双盘日期不同步徽章

- **规范**：当八字盘与紫微盘采用的**日期**不一致时，必须显式挂出徽章，不得静默。
- **现状**：八字与紫微**共用同一个 `effectiveCivil`**（`apps/web/src/engine.ts`），因此两者日期恒同，徽章条件当前**不可能触发**。
- 引擎层已具备判据：`TrueSolarResult.crossDayVsStandard` 与 `DAY_ROLLOVER.suggestion`（其文案明确提示「请留意八字与紫微的 `trueSolarAffectsDate` 开关口径」）。
- ⬜ **待实现**：`lunarOrigin='LOCAL_CIVIL' / 'TST_DATE'`（§6.2）落地后，才会出现两盘日期分歧，届时需补徽章组件。

### 7.5 南半球开关

- **规范**：南半球相关推算必须显式标注「**实验性 / 传统无定论**」。
- ⬜ **已规定 / 待实现**：当前 `TimeLocation.lat` 允许负值（`Kashgar` 之外无南半球城市预设），但**尚无**南半球专用开关，也**尚无**该标注。
- 建议落点：在 `TimeLocation` 增加 `hemisphere?: 'NORTH' | 'SOUTH'`，并在报告 `ReportIR` 头部挂「实验性 / 传统无定论」标记。

---

## 8. 版本变更记录

### v1.1 → v1.2

| # | 变更 | 动机 | 落点 |
|:--|:--|:--|:--|
| 1 | **真太阳时改用天文恒等式** `LMST = UTC + lon×4min`、`TST = LMST + EoT`，不再经由 `standardMeridian` | `standardMeridian` 随政区变更（台湾日治 +9）会污染真太阳时 | `packages/core-time/src/true-solar.ts` |
| 2 | `standardOffsetMinutes` **降级为纯展示量**，不参与真太阳时运算 | 区分「行政时区」与「天文位置」 | 同上 |
| 3 | 引入 **branded `UtcInstant`**，与 `CivilDateTime` 强隔离 | 杜绝 epoch 与墙上钟混用 | `packages/core-time/src/types.ts` |
| 4 | 时区/DST **空洞与重叠显式建模**：`NON_EXISTENT_DST_TIME` / `AMBIGUOUS_DST_TIME` + `dstFold` | 旧实现对 1986 年空洞静默偏移一小时 | `packages/core-time/src/historical-tz.ts` |
| 5 | 预警阈值**按出生地精度分档**：CITY 30 分钟 / HOSPITAL·MAP_PICK·MANUAL 15 分钟 | 医院出生记录可信度高于城市 | `packages/core-time/src/true-solar.ts` |
| 6 | 预警**非阻塞化**并落库为 `boundaryWarnings[]` | 临界盘面仍需给出可读结果，并可在命例中复现 | `packages/core-storage/src/index.ts` |
| 7 | 农历入口**严格校验**（假闰月抛 `INVALID_LEAP_MONTH`），且**不叠加** `LOCAL_CIVIL` | 避免假闰月静默降级 | `packages/core-calendar/src/index.ts` |
| 8 | 双轨显式分离：轨 A 只吃 `UtcInstant`，轨 B 只吃 `CivilDateTime` | 防止真太阳时污染节气比较 | `packages/core-time/**` |
| 9 | 引入**华语历史时区/DST 覆写表**（大陆 1986–1991、台湾 1937–1979、香港 1941–1945） | 浏览器 ICU 无法表达 1940s 亚太历史偏移 | `packages/core-time/src/historical-tz.ts` |
| 10 | 紫微 `lunarOrigin` / 取名 `naming.zodiacYearDivide` 等**分系统开关**成文 | 明确各体系口径可独立切换 | §6（本版仍多为「已规定 / 待实现」） |
| 11 | 明确 **EoT 误差 ±30 秒** 与 `precisionNote` 固定文案 | 让「约」的来源可追溯 | `packages/core-time/src/eot.ts` |

### v1.2 冻结时遗留的已知缺口（不在本版修复范围）

| 缺口 | 影响 | 建议处置 |
|:--|:--|:--|
| 1946–1979 香港 DST 未建模 | 该时段香港 DST 出生盘面错误 | Phase 0 收尾：跑 `npm run gen:hk-tz` 生成并并入表 |
| 澳门 / 新马 / 大陆 1919–1940s 未建模 | 相应时段偏移错误 | 同上，按 IANA tzdata 补录 |
| ICU 兜底路径丢失 DST 信息 | 海外城市 `dstOffsetMinutes` 恒为 0，真太阳时少算 DST 增量 | Phase 1：引入懒加载 tzdata 分片（`getIcuOffsetMinutes` 改为带 DST 的分片查询） |
| 节气临界阈值由**应用层**（`apps/web/src/engine.ts`）而非 `core-time` 产出 | 纯 `core-time` 消费者拿不到 `SOLAR_TERM` 预警 | Phase 1：把该判定下沉到 `core-time`，与时辰/换日预警统一出口 |
| `BirthInput` 无独立命名类型 | 输入契约散落在 `BirthForm` 与 `SavedProfile['input']` | Phase 1：抽取 `packages/core-time/src/birth-input.ts` 统一 |
| 南半球开关与「实验性」标注缺失 | 南半球场景无提示 | Phase 2 |

---

## 9. 附录：规范条款 → 实现位置对照

| 规范条款（`架构方案.md` §三） | 实现 | 测试 |
|:--|:--|:--|
| 铁律：双轨分离 | `core-time/src/true-solar.ts` + `core-calendar/src/index.ts` | `test/cross-check-zwds/`（日柱/时柱独立推导与节气基准校验） |
| 强类型隔离 | `core-time/src/types.ts` | `tsc --noEmit` 严格模式 |
| `calendar='LUNAR'` 解耦 | `core-calendar/src/index.ts` | `test/golden/calendar-leap-month.test.ts` |
| 轨 A / 轨 B 公式 | `core-time/src/true-solar.ts`、`core-time/src/eot.ts` | `test/golden/time-scale-boundary.test.ts` |
| 华语历史 DST 覆写表 | `core-time/src/historical-tz.ts` | `test/golden/time-scale-boundary.test.ts` |
| 分系统开关 | `core-bazi/src/types.ts`、`apps/web/src/engine.ts` | `packages/core-bazi/test/chart.test.ts` |
| 预警与标注 | `core-time/src/true-solar.ts`、`core-calendar/src/solar-term.ts`、`apps/web/src/engine.ts`、`core-storage/src/index.ts` | `test/golden/time-scale-boundary.test.ts`、`packages/core-calendar/test/calendar.test.ts`、`apps/web/test/engine.test.ts` |