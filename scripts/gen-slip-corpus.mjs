/** 生成批签句库 packages/core-report/data/slip-corpus.json（含 SHA-256 校验和） */
import { writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';


const HANT_PAIRS = '蕴蘊 长長 气氣 扬揚 锋鋒 势勢 铺鋪 开開 万萬 静靜 进進 稳穩 从從 须須 将將 锐銳 担擔 轻輕 归歸 处處 烦煩 环環 宁寧 余餘 见見 惧懼 岁歲 云雲 敛斂 养養 阔闊 远遠 划劃 节節 经經 积積 发發 叶葉 暂暫 图圖 宽寬 门門 盘盤 机機 会會 来來 临臨 额額 决決 华華 缓緩 贵貴 话話 语語 争爭 胜勝 论論 启啟 务務 当當 劳勞 骛騖 设設 据據 旧舊 业業 线線 压壓 叠疊 刚剛 飞飛 济濟 参參 说說 体體 让讓 质質 听聽 陈陳 调調 齐齊 问問 对對 愿願 执執 携攜 后後 补補 谈談 复復 绪緒 频頻 举舉 标標 项項 错錯 动動 筹籌 议議 关關 题題 辩辯 轨軌 趋趨 辔轡 计計 观觀 账賬 户戶 攒攢 营營 风風 韵韻 签簽 诗詩 证證';
const HANT_MAP = new Map();
for (const pair of HANT_PAIRS.split(' ')) HANT_MAP.set(pair[0], pair[1]);
const toHant = (text) => [...text].map(c => HANT_MAP.get(c) ?? c).join('');

const verses = [];
const V = (scope, role, text, semanticTags, rhymeGroup) => {
  verses.push({ id: `v.${verses.length + 1}.${scope.toLowerCase()}.${role.toLowerCase()}`, scope, role, text, semanticTags, ...(rhymeGroup ? { rhymeGroup } : {}) });
};
const add = (scope, rg, arr) => {
  for (const [role, text, tags] of arr) V(scope, role, text, tags, role === 'ZHUAN' ? undefined : rg);
};

add('NATAL','ang',[
 ['QI','厚土藏金底蕴长',['BUILD']],['QI','清和入局气宇扬',['ADVANCE']],
 ['CHENG','锋芒收束待风光',['BUILD']],['CHENG','顺势铺开万里疆',['ADVANCE']],
 ['ZHUAN','且借静水流深力',['BUILD']],['ZHUAN','莫因急进失方向',['ADVANCE']],
 ['HE','稳步开局莫急忙',['BUILD']],['HE','从容落子自彰扬',['ADVANCE']],
]);
add('NATAL','ing',[
 ['QI','心藏丘壑志自明',['BUILD']],['QI','风急须将舵守定',['CAUTION','PRESSURE']],
 ['CHENG','细磨利器待时行',['BUILD']],['CHENG','担重方知步要轻',['PRESSURE']],
 ['ZHUAN','先收散念归一处',['BUILD']],['ZHUAN','逢烦先退三分省',['CAUTION','PRESSURE']],
 ['HE','小步成环自可宁',['BUILD']],['HE','留得余力见澄清',['CAUTION']],
]);
add('NATAL','ao',[
 ['QI','根深不惧岁寒高',['BUILD']],['QI','乘风振翼上云遥',['ADVANCE']],
 ['CHENG','敛锋养锐待春韶',['BUILD']],['CHENG','新程渐阔意气豪',['ADVANCE']],
 ['ZHUAN','先固本源再望远',['BUILD']],['ZHUAN','行前先把界限划',['CAUTION']],
 ['HE','循序渐进自登高',['BUILD']],['HE','稳握节奏渡潮高',['ADVANCE']],
]);
add('NATAL','an',[
 ['QI','静水涵光意自安',['BUILD']],['QI','久经风雨心仍安',['CONSOLIDATE']],
 ['CHENG','厚积薄发端可攀',['BUILD']],['CHENG','收束枝叶归本端',['CONSOLIDATE']],
 ['ZHUAN','先收浮躁守一段',['BUILD']],['ZHUAN','逢歧暂歇再重判',['CONSOLIDATE']],
 ['HE','徐图渐进自宽安',['BUILD']],['HE','守正从容岁月宽',['CONSOLIDATE']],
]);
add('ANNUAL','ang',[
 ['QI','新岁逢时气象扬',['ADVANCE']],['QI','岁序更新底蕴长',['BUILD']],
 ['CHENG','借势开门见景光',['ADVANCE']],['CHENG','稳守基盘待景光',['CONSOLIDATE']],
 ['ZHUAN','机会来临先核量',['ADVANCE']],['ZHUAN','大额决策宜暂放',['CAUTION']],
 ['HE','顺势推进莫慌忙',['ADVANCE']],['HE','留足退路自安常',['CAUTION']],
]);
add('ANNUAL','ing',[
 ['QI','流年清朗路自明',['ADVANCE']],['QI','风来缓步意须宁',['CONSOLIDATE']],
 ['CHENG','贵人引路共前行',['ADVANCE']],['CHENG','分歧须将话语轻',['TENSION']],
 ['ZHUAN','先分主次莫争胜',['ADVANCE']],['ZHUAN','冷静一天再论定',['TENSION']],
 ['HE','小步落子自清明',['ADVANCE']],['HE','留白守信得长宁',['TENSION']],
]);
add('ANNUAL','ao',[
 ['QI','岁华顺势上登高',['ADVANCE']],['QI','养精蓄锐待春韶',['BUILD']],
 ['CHENG','新机渐启意气豪',['ADVANCE']],['CHENG','繁务当前莫自劳',['CAUTION']],
 ['ZHUAN','聚焦一事莫旁骛',['ADVANCE']],['ZHUAN','风控先设戒轻躁',['CAUTION']],
 ['HE','稳握节律任远遥',['ADVANCE']],['HE','缓行留白自清高',['CAUTION']],
]);
add('ANNUAL','an',[
 ['QI','和风入岁意自安',['ADVANCE']],['QI','事繁须把心放宽',['PRESSURE']],
 ['CHENG','步步有据可登攀',['ADVANCE']],['CHENG','旧业深耕端自宽',['CONSOLIDATE']],
 ['ZHUAN','先核底线再落判',['ADVANCE']],['ZHUAN','压力叠加宜暂缓',['PRESSURE']],
 ['HE','顺时积累岁岁安',['ADVANCE']],['HE','守稳节奏得宽安',['PRESSURE']],
]);
add('RELATIONSHIP','ang',[
 ['QI','两心相照底蕴长',['HARMONY']],['QI','刚柔相遇各飞扬',['TENSION']],
 ['CHENG','互济同舟见景光',['HARMONY']],['CHENG','节奏参差须共商',['TENSION']],
 ['ZHUAN','把期待说具体处',['HARMONY']],['ZHUAN','分歧先停各退让',['TENSION']],
 ['HE','留白守信自安常',['HARMONY']],['HE','磨合见真意更扬',['TENSION']],
]);
add('RELATIONSHIP','ing',[
 ['QI','两星相映各分明',['HARMONY']],['QI','气质相殊须共听',['TENSION']],
 ['CHENG','刚柔互济亦同行',['HARMONY']],['CHENG','偶有风波意自宁',['TENSION']],
 ['ZHUAN','各陈所需不遮掩',['HARMONY']],['ZHUAN','冷静一宵再论定',['TENSION']],
 ['HE','留白守信自长宁',['HARMONY']],['HE','相扶相谅见清明',['TENSION']],
]);
add('RELATIONSHIP','ao',[
 ['QI','双影临风意自高',['HARMONY']],['QI','各有来路势自遥',['TENSION']],
 ['CHENG','同心共把岁月韶',['HARMONY']],['CHENG','步调不齐须共调',['TENSION']],
 ['ZHUAN','先问对方真所愿',['HARMONY']],['ZHUAN','争执暂歇戒轻躁',['TENSION']],
 ['HE','相携稳步共登高',['HARMONY']],['HE','磨合之后见清韶',['TENSION']],
]);
add('RELATIONSHIP','an',[
 ['QI','并肩看水意自安',['HARMONY']],['QI','各自根系本自端',['TENSION']],
 ['CHENG','互补相扶路更宽',['HARMONY']],['CHENG','界限谈明心自宽',['TENSION']],
 ['ZHUAN','每月复盘两件事',['HARMONY']],['ZHUAN','情绪起时先暂缓',['TENSION']],
 ['HE','和而不同岁岁安',['HARMONY']],['HE','留足余地两心宽',['TENSION']],
]);
add('COUPLE_ANNUAL','ang',[
 ['QI','同频今岁气象扬',['ADVANCE','SYNC_HIGH']],['QI','同舟今岁遇风霜',['MUTUAL_PRESSURE','CAUTION']],
 ['CHENG','共举新猷见景光',['ADVANCE','SYNC_HIGH']],['CHENG','一稳一扶共渡长',['ONE_SUPPORT']],
 ['ZHUAN','共同目标先列项',['ADVANCE','SYNC_HIGH']],['ZHUAN','高杠杆事宜暂放',['MUTUAL_PRESSURE','CAUTION']],
 ['HE','同步前行莫慌忙',['ADVANCE','SYNC_HIGH']],['HE','错峰缓行自安常',['MUTUAL_PRESSURE','CAUTION']],
]);
add('COUPLE_ANNUAL','ing',[
 ['QI','今岁双星并耀明',['ADVANCE','SYNC_HIGH']],['QI','流年引动话须听',['RELATIONSHIP_FOCUS','TENSION']],
 ['CHENG','同向筹谋共赴行',['ADVANCE','SYNC_HIGH']],['CHENG','一方托底一方宁',['ONE_SUPPORT']],
 ['ZHUAN','预算分工先议定',['ADVANCE','SYNC_HIGH']],['ZHUAN','关系议题少辩胜',['RELATIONSHIP_FOCUS','TENSION']],
 ['HE','携手落子自清明',['ADVANCE','SYNC_HIGH']],['HE','多留对话得长宁',['RELATIONSHIP_FOCUS','TENSION']],
]);
add('COUPLE_ANNUAL','ao',[
 ['QI','双轨同趋意气豪',['ADVANCE','SYNC_HIGH']],['QI','并辔逢坡莫自劳',['MUTUAL_PRESSURE','CAUTION']],
 ['CHENG','共拓新程向远遥',['ADVANCE','SYNC_HIGH']],['CHENG','稳者分担劳者陶',['ONE_SUPPORT']],
 ['ZHUAN','年度计划先定稿',['ADVANCE','SYNC_HIGH']],['ZHUAN','压力叠加戒轻躁',['MUTUAL_PRESSURE','CAUTION']],
 ['HE','同频稳步共登高',['ADVANCE','SYNC_HIGH']],['HE','错峰留白意自高',['MUTUAL_PRESSURE','CAUTION']],
]);
add('COUPLE_ANNUAL','an',[
 ['QI','今岁同舟意自安',['ADVANCE','SYNC_HIGH']],['QI','关系关口宜细观',['RELATIONSHIP_FOCUS','TENSION']],
 ['CHENG','互补合力路更宽',['ADVANCE','SYNC_HIGH']],['CHENG','一肩稳住一肩安',['ONE_SUPPORT']],
 ['ZHUAN','共同账户先核判',['ADVANCE','SYNC_HIGH']],['ZHUAN','分歧当日莫积攒',['RELATIONSHIP_FOCUS','TENSION']],
 ['HE','同向经营岁岁安',['ADVANCE','SYNC_HIGH']],['HE','留白相谅两心宽',['RELATIONSHIP_FOCUS','TENSION']],
]);

for (const v of verses) {
  if ([...v.text].length !== 7) throw new Error(`Bad length: ${v.text}`);
}

const titleRules = [
 {id:'t.natal.build',scopes:['NATAL'],semanticTags:['BUILD'],priority:700,signTitle:'厚积待发',toneTag:'蓄势之象',classicGrade:'中平 · 蓄势',hantTitle:'厚積待發',hantToneTag:'蓄勢之象'},
 {id:'t.natal.advance',scopes:['NATAL'],semanticTags:['ADVANCE'],priority:720,signTitle:'顺势展卷',toneTag:'顺遂之象',classicGrade:'上平 · 顺遂',hantTitle:'順勢展卷',hantToneTag:'順遂之象'},
 {id:'t.natal.consolidate',scopes:['NATAL'],semanticTags:['CONSOLIDATE'],priority:680,signTitle:'稳中有进',toneTag:'守成之象',classicGrade:'中平 · 蓄势',hantTitle:'穩中有進',hantToneTag:'守成之象'},
 {id:'t.natal.caution',scopes:['NATAL'],semanticTags:['CAUTION','PRESSURE'],priority:690,signTitle:'缓步守心',toneTag:'审慎之象',classicGrade:'稳守 · 审慎',hantTitle:'緩步守心',hantToneTag:'審慎之象'},
 {id:'t.annual.advance',scopes:['ANNUAL'],semanticTags:['ADVANCE','SYNC_HIGH'],priority:720,signTitle:'乘风有度',toneTag:'推进之象',classicGrade:'上平 · 顺遂',hantTitle:'乘風有度',hantToneTag:'推進之象'},
 {id:'t.annual.build',scopes:['ANNUAL'],semanticTags:['BUILD'],priority:690,signTitle:'蓄力待时',toneTag:'蓄势之象',classicGrade:'中平 · 蓄势',hantTitle:'蓄力待時',hantToneTag:'蓄勢之象'},
 {id:'t.annual.tension',scopes:['ANNUAL'],semanticTags:['TENSION','CONSOLIDATE'],priority:700,signTitle:'稳桨渡澜',toneTag:'磨合之象',classicGrade:'中平 · 磨合',hantTitle:'穩槳渡瀾',hantToneTag:'磨合之象'},
 {id:'t.annual.caution',scopes:['ANNUAL'],semanticTags:['CAUTION','PRESSURE'],priority:710,signTitle:'留白慢行',toneTag:'审慎之象',classicGrade:'稳守 · 审慎',hantTitle:'留白慢行',hantToneTag:'審慎之象'},
 {id:'t.rel.harmony',scopes:['RELATIONSHIP'],semanticTags:['HARMONY'],priority:720,signTitle:'双星同轨',toneTag:'互补之象',classicGrade:'上平 · 顺遂',hantTitle:'雙星同軌',hantToneTag:'互補之象'},
 {id:'t.rel.tension',scopes:['RELATIONSHIP'],semanticTags:['TENSION'],priority:730,signTitle:'磨合见真',toneTag:'互补磨合之象',classicGrade:'中平 · 磨合',hantTitle:'磨合見真',hantToneTag:'互補磨合之象'},
 {id:'t.rel.consolidate',scopes:['RELATIONSHIP'],semanticTags:['CONSOLIDATE'],priority:690,signTitle:'和而不同',toneTag:'守衡之象',classicGrade:'中平 · 磨合',hantTitle:'和而不同',hantToneTag:'守衡之象'},
 {id:'t.rel.caution',scopes:['RELATIONSHIP'],semanticTags:['CAUTION','PRESSURE'],priority:700,signTitle:'留白相守',toneTag:'审慎之象',classicGrade:'稳守 · 审慎',hantTitle:'留白相守',hantToneTag:'審慎之象'},
 {id:'t.ca.advance',scopes:['COUPLE_ANNUAL'],semanticTags:['ADVANCE','SYNC_HIGH'],priority:730,signTitle:'同频共举',toneTag:'同频之象',classicGrade:'上平 · 顺遂',hantTitle:'同頻共舉',hantToneTag:'同頻之象'},
 {id:'t.ca.support',scopes:['COUPLE_ANNUAL'],semanticTags:['ONE_SUPPORT'],priority:710,signTitle:'相扶一程',toneTag:'托底之象',classicGrade:'中平 · 蓄势',hantTitle:'相扶一程',hantToneTag:'托底之象'},
 {id:'t.ca.pressure',scopes:['COUPLE_ANNUAL'],semanticTags:['MUTUAL_PRESSURE','CAUTION'],priority:720,signTitle:'并辔缓行',toneTag:'共守之象',classicGrade:'稳守 · 审慎',hantTitle:'並轡緩行',hantToneTag:'共守之象'},
 {id:'t.ca.focus',scopes:['COUPLE_ANNUAL'],semanticTags:['RELATIONSHIP_FOCUS','TENSION'],priority:740,signTitle:'对话生明',toneTag:'沟通之象',classicGrade:'中平 · 磨合',hantTitle:'對話生明',hantToneTag:'溝通之象'},
];

const plainTemplates = [
 {scope:'NATAL',semanticTags:['BUILD'],priority:700,template:'命局底色偏于沉淀与积累，优势在吸收与复盘，主要变量是启动节奏与对外表达；长期重心是先做小闭环，再逐步放大输出。',hant:'命局底色偏於沉澱與積累，優勢在吸收與復盤，主要變量是啟動節奏與對外表達；長期重心是先做小閉環，再逐步放大輸出。'},
 {scope:'NATAL',semanticTags:['ADVANCE'],priority:720,template:'命局结构契合当前推进节奏，优势与资源较易形成合力；主要变量在于保持收支与精力的边界，长期重心是把机会沉淀为可复用的能力。',hant:'命局結構契合當前推進節奏，優勢與資源較易形成合力；主要變量在於保持收支與精力的邊界，長期重心是把機會沉澱為可複用的能力。'},
 {scope:'NATAL',semanticTags:['CONSOLIDATE'],priority:680,template:'命局呈现优势与张力并存的格局，适合在稳住基本盘的同时打磨方法；主要变量是节奏与预期管理，长期重心在于把分歧规则化。',hant:'命局呈現優勢與張力並存的格局，適合在穩住基本盤的同時打磨方法；主要變量是節奏與預期管理，長期重心在於把分歧規則化。'},
 {scope:'NATAL',semanticTags:['CAUTION','PRESSURE'],priority:690,template:'命局压力与责任信号较为集中，优势是承担与执行；主要变量是恢复节律与边界，长期重心是先稳住作息与现金流，再谈扩张。',hant:'命局壓力與責任信號較為集中，優勢是承擔與執行；主要變量是恢復節律與邊界，長期重心是先穩住作息與現金流，再談擴張。'},
 {scope:'ANNUAL',semanticTags:['ADVANCE'],priority:720,template:'{{year}} 年阶段信号偏顺，机会与协作窗口相对活跃；主要变量在于避免同时启动过多高杠杆计划，行动重心是把重要事项拆成可验证的小步。',hant:'{{year}} 年階段信號偏順，機會與協作窗口相對活躍；主要變量在於避免同時啟動過多高槓桿計劃，行動重心是把重要事項拆成可驗證的小步。'},
 {scope:'ANNUAL',semanticTags:['BUILD'],priority:690,template:'{{year}} 年适合蓄力与打磨底层能力，外部节奏未必急促；主要变量是持续输出而非囤积准备，行动重心是固定频率交付与复盘。',hant:'{{year}} 年適合蓄力與打磨底層能力，外部節奏未必急促；主要變量是持續輸出而非囤積準備，行動重心是固定頻率交付與複盤。'},
 {scope:'ANNUAL',semanticTags:['TENSION','CONSOLIDATE'],priority:700,template:'{{year}} 年存在推进与磨合并行的信号，机会与摩擦可能同源；主要变量是沟通与时序安排，行动重心是提前约定边界与冷静机制。',hant:'{{year}} 年存在推進與磨合並行的信號，機會與摩擦可能同源；主要變量是溝通與時序安排，行動重心是提前約定邊界與冷靜機制。'},
 {scope:'ANNUAL',semanticTags:['CAUTION','PRESSURE'],priority:710,template:'{{year}} 年压力或变动信号相对集中，宜放慢决策节奏；主要变量是情绪与预算缓冲，行动重心是守住睡眠、现金流与关键关系。',hant:'{{year}} 年壓力或變動信號相對集中，宜放慢決策節奏；主要變量是情緒與預算緩衝，行動重心是守住睡眠、現金流與關鍵關係。'},
 {scope:'RELATIONSHIP',semanticTags:['HARMONY'],priority:720,template:'双方结构以互补与默契为主要底色，容易在长期目标上形成合力；主要变量是保留各自空间，经营重心在于把理解落到固定沟通与共同仪式。',hant:'雙方結構以互補與默契為主要底色，容易在長期目標上形成合力；主要變量是保留各自空間，經營重心在於把理解落到固定溝通與共同儀式。'},
 {scope:'RELATIONSHIP',semanticTags:['TENSION'],priority:730,template:'关系呈现吸引与摩擦同源的特征，成长价值与日常磨合成本并存；主要变量是节奏差异与表达方式，经营重心在于把分歧提前规则化而非靠忍耐。',hant:'關係呈現吸引與摩擦同源的特徵，成長價值與日常磨合成本並存；主要變量是節奏差異與表達方式，經營重心在於把分歧提前規則化而非靠忍耐。'},
 {scope:'RELATIONSHIP',semanticTags:['CONSOLIDATE'],priority:690,template:'双方相处总体平稳但仍有议题需要协商，优势在于愿意共同调整；主要变量是责任与边界分配，经营重心是定期复盘分工与期待。',hant:'雙方相處總體平穩但仍有議題需要協商，優勢在於願意共同調整；主要變量是責任與邊界分配，經營重心是定期覆盤分工與期待。'},
 {scope:'RELATIONSHIP',semanticTags:['CAUTION','PRESSURE'],priority:700,template:'压力期彼此容易放大情绪反应，关系韧性需要刻意维护；主要变量是恢复空间与求助机制，经营重心是先稳住沟通秩序再处理分歧。',hant:'壓力期彼此容易放大情緒反應，關係韌性需要刻意維護；主要變量是恢復空間與求助機制，經營重心是先穩住溝通秩序再處理分歧。'},
 {scope:'COUPLE_ANNUAL',semanticTags:['ADVANCE','SYNC_HIGH'],priority:730,template:'{{year}} 年双方节奏同频，适合推进共同计划与关系议题；主要变量是避免同时做过多重大变动，相处重心是把年度目标与预算写清楚。',hant:'{{year}} 年雙方節奏同頻，適合推進共同計劃與關係議題；主要變量是避免同時做過多重大變動，相處重心是把年度目標與預算寫清楚。'},
 {scope:'COUPLE_ANNUAL',semanticTags:['ONE_SUPPORT'],priority:710,template:'{{year}} 年一方阶段更稳、另一方承压较明显，适合明确互助分工；主要变量是付出与回馈是否平衡，相处重心是让支持被看见、让需求被说清。',hant:'{{year}} 年一方階段更穩、另一方承壓較明顯，適合明確互助分工；主要變量是付出與回饋是否平衡，相處重心是讓支持被看見、讓需求被說清。'},
 {scope:'COUPLE_ANNUAL',semanticTags:['MUTUAL_PRESSURE','CAUTION'],priority:720,template:'{{year}} 年双方信号同步偏紧，容易在外界压力下产生争执；主要变量是错峰决策与情绪缓冲，相处重心是留足冷静期与预算余地。',hant:'{{year}} 年雙方信號同步偏緊，容易在外界壓力下產生爭執；主要變量是錯峰決策與情緒緩衝，相處重心是留足冷靜期與預算餘地。'},
 {scope:'COUPLE_ANNUAL',semanticTags:['RELATIONSHIP_FOCUS','TENSION'],priority:740,template:'{{year}} 年流年引动关系宫位，适合主动安排深度沟通或讨论关系推进；主要变量是表达方式与期待澄清，相处重心是多对话、少猜测。',hant:'{{year}} 年流年引動關係宮位，適合主動安排深度溝通或討論關係推進；主要變量是表達方式與期待澄清，相處重心是多對話、少猜測。'},
];

const adviceTemplates = [
 {scope:'NATAL',semanticTags:['BUILD'],priority:700,template:'先做一个可交付的小闭环，再谈扩张',hant:'先做一個可交付的小閉環，再談擴張'},
 {scope:'NATAL',semanticTags:['ADVANCE'],priority:720,template:'把当前机会沉淀为可复用的方法',hant:'把當前機會沉澱為可複用的方法'},
 {scope:'NATAL',semanticTags:['CONSOLIDATE'],priority:680,template:'先把分歧规则化，再推进下一步',hant:'先把分歧規則化，再推進下一步'},
 {scope:'NATAL',semanticTags:['CAUTION','PRESSURE'],priority:690,template:'先守住作息与现金流，重大决定留冷静期',hant:'先守住作息與現金流，重大決定留冷靜期'},
 {scope:'ANNUAL',semanticTags:['ADVANCE'],priority:720,template:'把年度重点拆成季度可验证的小步',hant:'把年度重點拆成季度可驗證的小步'},
 {scope:'ANNUAL',semanticTags:['BUILD'],priority:690,template:'固定频率交付，用真实反馈校准方向',hant:'固定頻率交付，用真實回饋校準方向'},
 {scope:'ANNUAL',semanticTags:['TENSION','CONSOLIDATE'],priority:700,template:'提前约定边界与冷静期，再谈合作',hant:'提前約定邊界與冷靜期，再談合作'},
 {scope:'ANNUAL',semanticTags:['CAUTION','PRESSURE'],priority:710,template:'少做高杠杆决定，先留预算与恢复空间',hant:'少做高槓桿決定，先留預算與恢復空間'},
 {scope:'RELATIONSHIP',semanticTags:['HARMONY'],priority:720,template:'把默契落到固定沟通与共同仪式',hant:'把默契落到固定溝通與共同儀式'},
 {scope:'RELATIONSHIP',semanticTags:['TENSION'],priority:730,template:'把分歧提前规则化，冲突先暂停再复盘',hant:'把分歧提前規則化，衝突先暫停再覆盤'},
 {scope:'RELATIONSHIP',semanticTags:['CONSOLIDATE'],priority:690,template:'每季度复盘一次分工与情绪支持',hant:'每季度覆盤一次分工與情緒支持'},
 {scope:'RELATIONSHIP',semanticTags:['CAUTION','PRESSURE'],priority:700,template:'先稳住沟通秩序，必要时寻求专业支持',hant:'先穩住溝通秩序，必要時尋求專業支持'},
 {scope:'COUPLE_ANNUAL',semanticTags:['ADVANCE','SYNC_HIGH'],priority:730,template:'共同写清年度目标与预算，再同步推进',hant:'共同寫清年度目標與預算，再同步推進'},
 {scope:'COUPLE_ANNUAL',semanticTags:['ONE_SUPPORT'],priority:710,template:'明确互助分工，让付出与回馈都可见',hant:'明確互助分工，讓付出與回饋都可見'},
 {scope:'COUPLE_ANNUAL',semanticTags:['MUTUAL_PRESSURE','CAUTION'],priority:720,template:'错峰做重大决定，保留冷静期与缓冲金',hant:'錯峰做重大決定，保留冷靜期與緩衝金'},
 {scope:'COUPLE_ANNUAL',semanticTags:['RELATIONSHIP_FOCUS','TENSION'],priority:740,template:'主动安排一次深度对话，少猜测多确认',hant:'主動安排一次深度對話，少猜測多確認'},
];

const corpus = {
  schemaVersion: 1, corpusId: 'core-verdict-slip-hans', version: '0.1.0', checksumSha256: '',
  verses: verses.map(v => ({ ...v, hant: toHant(v.text) })), titleRules, plainTemplates, adviceTemplates,
  disclaimer: '象意诗签 · 辅助觉察，非吉凶定论',
  hantDisclaimer: '象意詩簽 · 輔助覺察，非吉凶定論',
};
corpus.checksumSha256 = createHash('sha256').update(JSON.stringify({ ...corpus, checksumSha256: '' }, null, 2)).digest('hex');
writeFileSync('packages/core-report/data/slip-corpus.json', JSON.stringify(corpus, null, 2) + '\n');
console.log('verses', verses.length, 'checksum', corpus.checksumSha256);
console.log('unique chars', [...new Set(verses.map(v => [...v.text]).flat())].join(''));
