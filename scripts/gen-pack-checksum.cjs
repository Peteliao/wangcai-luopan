const fs=require('fs');const crypto=require('crypto');
const p=JSON.parse(fs.readFileSync('packages/core-report/data/sample-content-pack.json','utf8'));

const card=(id,domain,horizon,req,priority,posture,copy,doActs,avoidActs,extra={})=>({
  id, domain, horizon,
  trigger:{ requiredTags:req, minTotalWeight:extra.minW??25, ...(extra.tensionTags?{tensionTags:extra.tensionTags}:{}) , ...(extra.requirePolarityTension?{requirePolarityTension:true}:{}) },
  priority,
  defaultPosture:posture,
  styleVariants:{ MODERN_PLAIN:{ headline:copy.h, observation:copy.o, ...(copy.t?{tensionTemplate:copy.t}:{}) } },
  actionsDo:doActs,
  actionsAvoid:avoidActs,
  tags:extra.tags??[]
});

const NEW=[
card('timing.decadal_fly_ji','TIMING_DECADE','DECADE',['zwds.decadal_fly.ji'],780,'CAUTION',
 {h:'大限飞忌落宫，该主题在本十年需要提前设防',
  o:'大限宫干飞出的化忌落入本命某宫（飞星口径），表示该宫主题在本个大限被放大并持续消耗；问题多在过程管理，而不在单点事件。'},
 ['为该主题设定周期性的检查节点（每月或每季），用固定指标而不是临场感受判断进展',
  '提前把该主题相关的关键交付拆成可交接的模块，避免个人成为唯一瓶颈'],
 ['避免在飞忌主题上临时加码投入，用增加工时来掩盖结构性问题']),
card('timing.ji_to_ji_chain','TIMING_DECADE','DECADE',['zwds.ji_to_ji'],880,'CAUTION',
 {h:'忌转忌成链：同一主题会自我放大并向下游传导',
  o:'本命与大限层同时出现连续相接的化忌链（飞星状态机判定），意味着某个反复出现的议题正在向下游环节传递压力，若只处理末端症状，成本会不断上升。',
  t:'这类链最危险的地方在于它看起来像"最近才变差"，实际上上游的成因早已存在，只是被下游放大了。'},
 ['从链首宫位开始复盘，而不是从最难受的末端末端开始救火',
  '为链上每个环节各设一个可观测的中间指标，让传导在途中被看见'],
 ['避免把连锁反应当成多个独立小问题分别处理，那样成本会叠加且难以收敛']),
card('wealth.lu_follows_ji','WEALTH','DECADE',['zwds.lu_follows_ji'],850,'CONSOLIDATE',
 {h:'禄随忌走：赚钱通道与漏损通道同源',
  o:'飞星状态机检测到禄位受到忌链牵动（飞星口径），提示收入与支出往往由同一条路径产生：越依赖某类资源、人脉或杠杆，越容易在高点同时放大收益与敞口。',
  t:'这不是"不要做"，而是同一条通道需要两条规则：一条放大收益，一条无条件限制损失。'},
 ['为高收益通道预先写好退出线与最大回撤容忍度，并设定不依赖情绪的执行时点',
  '把"带来机会的人"与"管理资金的人"分开，避免同一角色同时握有资源与风控'],
 ['避免在收益连续走好时扩大单一渠道占比或追加杠杆'],
 {tensionTags:['zwds.lu_follows_ji'],requirePolarityTension:true,minW:30,tags:['财务','飞星']}),
card('timing.decadal_fly_lu','TIMING_DECADE','DECADE',['zwds.decadal_fly.lu'],700,'ADVANCE',
 {h:'大限飞禄落宫，本十年有明确的资源入口',
  o:'大限宫干飞出的化禄落入本命某宫（飞星口径），表示该宫主题在本个大限具备资源与机会优势；优势能否兑现，取决于是否在窗口期内把它做成可复用的资产。'},
 ['为该主题设定一个十年尺度的代表作或里程碑，避免机会停留在口头层面',
  '把窗口期内的资源优先投入到可沉淀的能力与关系上'],
 ['避免因临时便利而把机会消耗在一次性收益上']),
];

const existing=new Set(p.cards.map(c=>c.id));
for(const c of NEW){ if(!existing.has(c.id)) p.cards.push(c); }
p.version='0.3.0';
const canonical=JSON.stringify({...p,checksumSha256:''},null,2);
p.checksumSha256=crypto.createHash('sha256').update(canonical,'utf8').digest('hex');
fs.writeFileSync('packages/core-report/data/sample-content-pack.json',JSON.stringify(p,null,2)+'\n');
console.log('cards='+p.cards.length+' version='+p.version+' sha256='+p.checksumSha256);
