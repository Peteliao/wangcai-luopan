import type { BirthInput, UniversalConfig } from '../../core-time/src/birth-input';
import type { BoundaryWarning, CivilDateTime, TrueSolarResult } from '../../core-time/src/types';
import type { CalendarSnapshot } from '../../core-calendar/src';
import type { BaziChart, FiveElement, ZiHourRule, LateZiStemRule, LuckStartMethod, YearDivide } from '../../core-bazi/src';
import type { ZwdsChart, ZwdsLunarOrigin, HuaType } from '../../core-zwds/src';
import type { EvidenceRef, NormalizedSignal } from '../../core-report/src/schema';

export type SynastryParty = 'A' | 'B' | 'CROSS';
export type PersonParty = 'A' | 'B';

export type RelationshipMode = 'MALE_FEMALE' | 'GENERAL_PARTNER' | 'COLLABORATION';
export type RelationshipStage = 'DATING' | 'CONSIDERING_MARRIAGE' | 'MARRIED' | 'REBUILD' | 'CO_PARENTING';
export type FocusTopic = 'COMMUNICATION' | 'FINANCE' | 'FAMILY' | 'TIMING' | 'LIVING' | 'PARENTING';

export interface CouplePersonInput {
  profileId?: string;
  name?: string;
  gender?: 'MALE' | 'FEMALE' | 'UNSPECIFIED';
  birth: BirthInput;
  configOverride?: Partial<UniversalConfig>;
}

export interface CoupleInput {
  personA: CouplePersonInput;
  personB: CouplePersonInput;
  sharedConfig: UniversalConfig;
  relationshipMode: RelationshipMode;
  context?: {
    stage: RelationshipStage;
    focusTopics?: FocusTopic[];
  };
  /** 可选的流派/辅助开关 */
  options?: {
    /** 生年四化互入对方十二宫（默认开启，DEBATED） */
    natalMutagenCross?: boolean;
    /** 命宫干/夫妻宫干飞入对方关键宫（默认关闭，DEBATED） */
    palaceStemFly?: boolean;
    /** 神煞/辅煞互映（默认开启） */
    starMirror?: boolean;
    /** 年柱/纳音/生肖弱权重参考（默认开启，标注弱权重） */
    zodiacAuxiliary?: boolean;
  };
}

export interface ResolvedSynastryPerson {
  party: PersonParty;
  name?: string;
  gender: 'MALE' | 'FEMALE' | 'UNSPECIFIED';
  input: BirthInput;
  config: UniversalConfig;
  civil: CivilDateTime;
  trueSolar?: TrueSolarResult;
  effectiveCivil: CivilDateTime;
  calendar?: CalendarSnapshot;
  bazi?: BaziChart;
  zwds?: ZwdsChart;
  warnings: BoundaryWarning[];
  /** 性别未指定时，大运顺逆按默认口径的说明 */
  configNotes: string[];
  error?: string;
}

export interface AggregatedWarning {
  party: SynastryParty;
  kind: string;
  suggestion: string;
  deltaMinutes?: number;
  thresholdMinutes?: number;
}

/* ---------- 八字合盘 ---------- */

export interface UsefulSupport {
  from: PersonParty;
  to: PersonParty;
  /** -100..100：正值=支持对方喜用，负值=加重对方忌神 */
  score: number;
  level: 'STRONG_SUPPORT' | 'SUPPORT' | 'NEUTRAL' | 'FRICTION' | 'STRONG_FRICTION';
  matchedUseful: FiveElement[];
  matchedUnfavorable: FiveElement[];
  climateBonus: number;
  note: string;
}

export interface DayBranchRelation {
  relation: '六合' | '三合' | '六冲' | '相刑' | '相害' | '相破' | '暗合' | '伏吟' | '无';
  relations: string[];
  score: number;
  note: string;
}

export interface DayStemRelation {
  relation: '天干五合' | '相生' | '相克' | '比和';
  combineStatus?: 'SUCCESS' | 'BOUND' | 'FAILED';
  polarity: '同阴阳' | '异阴阳';
  score: number;
  note: string;
}

export interface CrossPillarRelation {
  id: string;
  kind: 'STEM_COMBINE' | 'STEM_RELATION' | 'BRANCH_RELATION';
  /** 无向边：两端以 canonical 方式存储，交换 A/B 后集合不变 */
  ends: Array<{ party: PersonParty; slot: string; role: 'NATAL' | 'AUX'; pillar: string }>;
  /** 双盘交叉边标记 */
  isCrossChart: true;
  owners: PersonParty[];
  relation: string;
  weight: number;
  confidence: 'CONSENSUS' | 'DEBATED' | 'EXPERIMENTAL';
  note: string;
}

export interface BaziSynastry {
  supportAtoB: UsefulSupport;
  supportBtoA: UsefulSupport;
  supportPattern: 'BIDIRECTIONAL' | 'ONE_WAY' | 'MUTUAL_DRAIN' | 'NEUTRAL';
  supportPatternNote: string;
  dayStem: DayStemRelation;
  dayBranch: DayBranchRelation;
  crossRelations: CrossPillarRelation[];
  spouseStarNote: string[];
  zodiacAuxiliary: {
    weight: 'WEAK';
    yearBranchRelation: string;
    nayinRelation: string;
    note: string;
  };
  elementProfile: {
    aDominant: FiveElement[];
    bDominant: FiveElement[];
    aUseful: FiveElement[];
    bUseful: FiveElement[];
    aUnfavorable: FiveElement[];
    bUnfavorable: FiveElement[];
    climateNote: string;
  };
}

/* ---------- 紫微合盘 ---------- */

export interface ZwdsPalaceMirror {
  party: PersonParty;
  partnerPalace: string;
  partnerBranch: string;
  ownPalaceName: string;
  ownBranch: string;
  stars: string[];
}

export interface ZwdsCrossAspect {
  direction: 'A_TO_B' | 'B_TO_A' | 'BOTH';
  aspect: 'MING_SPOUSE' | 'SPOUSE_SPOUSE' | 'SHEN_SPOUSE';
  resonance: 'RESONANCE' | 'COMPLEMENT' | 'TENSION' | 'NEUTRAL';
  score: number;
  fromStars: string[];
  toStars: string[];
  note: string;
}

export interface ZwdsFlyEdge {
  id: string;
  fromParty: PersonParty;
  toParty: PersonParty;
  sourcePalace: string;
  sourceStem: string;
  huaType: HuaType;
  star: string;
  targetPalace: string;
  targetBranch: string;
  layer: 'NATAL_MUTAGEN' | 'PALACE_FLY';
  confidence: 'DEBATED';
  note: string;
}

export interface ZwdsSynastry {
  crossAspects: ZwdsCrossAspect[];
  palaceMirrors: ZwdsPalaceMirror[];
  flyEdges: ZwdsFlyEdge[];
  starMirror: Array<{ star: string; party: PersonParty; palace: string; note: string }>;
  keyPalaceSummary: {
    aMingStars: string[];
    aSpouseStars: string[];
    bMingStars: string[];
    bSpouseStars: string[];
  };
}

/* ---------- 六维关系画像 ---------- */

export type SynastryDimension =
  | 'COMPLEMENTARITY' | 'COMMUNICATION' | 'EMOTION_SUPPORT'
  | 'FINANCE_SYNERGY' | 'FAMILY_BOUNDARY' | 'TIMING_SYNC';

export interface DimensionScore {
  key: SynastryDimension;
  label: string;
  /** 0..100 倾向指数，不是“合婚总分” */
  score: number;
  summary: string;
  evidence: EvidenceRef[];
}

/* ---------- 周期同步 ---------- */

export type SyncWindowKind = 'SYNC_HIGH' | 'ONE_SUPPORT' | 'MUTUAL_PRESSURE' | 'RELATIONSHIP_FOCUS' | 'NEUTRAL';

export interface SyncYear {
  year: number;
  /** 共享时间游标（UTC 年份区间） */
  utcStart: string;
  utcEnd: string;
  ageA: number;
  ageB: number;
  pillarA: string;
  tenGodA: string;
  scoreA: number;
  pillarB: string;
  tenGodB: string;
  scoreB: number;
  decadalA?: string;
  decadalB?: string;
  window: SyncWindowKind;
  tags: string[];
  note: string;
}

export interface PeriodSyncResult {
  fromYear: number;
  toYear: number;
  heuristicNote: string;
  years: SyncYear[];
  windows: Array<{ kind: SyncWindowKind; label: string; fromYear: number; toYear: number; note: string }>;
  summary: string;
}

/* ---------- 姓名联动 / 择日 ---------- */

export interface CoupleNamingContext {
  fatherUsefulElements: FiveElement[];
  motherUsefulElements: FiveElement[];
  mergedUsefulElements: FiveElement[];
  /** 父母姓名中的字自动列入宝宝取名避讳字 */
  avoidChars: string[];
  climateNotes: string[];
  parentsProvidedNames: boolean;
}

export interface CandidateDate {
  date: string;
  weekday: string;
  dayGanzhi: string;
  score: number;
  reasons: string[];
  flags: string[];
  /** 民俗参考，非确定吉凶 */
  disclaimer: string;
}

/* ---------- 顶层结果 ---------- */

export interface SynastryResult {
  input: CoupleInput;
  resolvedA: ResolvedSynastryPerson;
  resolvedB: ResolvedSynastryPerson;
  warnings: AggregatedWarning[];
  configConsistency: {
    sameDayDivide: boolean;
    sameLunarOrigin: boolean;
    sameZiHourRule: boolean;
    note: string;
  };
  bazi: BaziSynastry;
  zwds: ZwdsSynastry;
  dimensions: DimensionScore[];
  periodSync: PeriodSyncResult;
  signals: NormalizedSignal[];
  namingContext: CoupleNamingContext;
  heuristicNote: string;
  generatedAt: string;
}
