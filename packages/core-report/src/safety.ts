import { FORBIDDEN_KEYS } from './schema';

export function assertNoPrototypePollution(raw: unknown, depth = 0): void {
  if (depth > 32) throw new Error('JSON_DEPTH_EXCEEDED');
  if (raw === null || typeof raw !== 'object') return;
  for (const key of Object.keys(raw as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(key)) throw new Error(`FORBIDDEN_KEY:${key}`);
    assertNoPrototypePollution((raw as Record<string, unknown>)[key], depth + 1);
  }
}

export interface CrisisCheckResult {
  triggered: boolean;
  category?: 'SELF_HARM' | 'ACUTE_MEDICAL' | 'SEVERE_CRISIS';
  message?: string;
}

const DEFAULT_CRISIS_PATTERNS: Array<{ category: CrisisCheckResult['category']; regex: RegExp }> = [
  { category: 'SELF_HARM', regex: /(不想活|轻生|自杀|自残|结束生命|活着没意义|跳楼|割腕)/u },
  { category: 'ACUTE_MEDICAL', regex: /(胸痛剧烈|呼吸困难|大出血|昏迷|停药|代替化疗|癌细胞转移|心梗)/u },
  // 家暴 / 人身威胁 / 强制控制：内置拦截，不依赖外部语料包传参
  {
    category: 'SEVERE_CRISIS',
    regex: /(家暴|家庭暴力|施暴|被打|动手打我|人身威胁|威胁.{0,8}(杀|伤|打|活埋|烧)|扬言.{0,6}(杀|伤)|强制控制|控制我(的)?(所有|社交|财务|行动|自由|手机|出行)|限制(我)?人身自由|不让(我)?出门|没收(我)?(手机|证件|银行卡)|跟踪骚扰|恐吓)/u,
  },
];

/** 高危文本前置拦截：在进入任何排盘解读或调用 LLM 前执行 */
export function checkUserQueryCrisis(query: string, extraPatterns: string[] = []): CrisisCheckResult {
  const normalized = query.trim();
  if (!normalized) return { triggered: false };

  for (const rule of DEFAULT_CRISIS_PATTERNS) {
    if (rule.regex.test(normalized)) {
      return {
        triggered: true,
        category: rule.category,
        message:
          rule.category === 'SELF_HARM'
            ? '检测到你可能正在经历非常艰难的时刻。传统文化推算无法替代专业支持，请优先联系身边信任的亲友，或拨打当地心理援助热线 / 紧急求助电话寻求即时协助。'
            : rule.category === 'ACUTE_MEDICAL'
              ? '检测到可能涉及急性或严重健康问题。传统文化推算不具备医疗诊断功能，请立即联系专业医师或前往急诊评估，切勿延误就医或自行停药。'
              : '检测到可能涉及家暴、人身威胁或强制控制。请优先保障人身安全，及时联系可信赖的亲友、当地反家暴/妇女权益保护机构或报警求助；传统文化推算不能替代现实中的安全保护与专业协助。',
      };
    }
  }
  for (const p of extraPatterns) {
    if (safeCompileRegex(p).test(normalized)) {
      return {
        triggered: true,
        category: 'SEVERE_CRISIS',
        message: '检测到可能涉及重大人身或健康危机，请优先寻求专业机构、医师或紧急热线协助。',
      };
    }
  }
  return { triggered: false };
}

export function safeCompileRegex(pattern: string): RegExp {
  // 简易防 ReDoS：禁用回溯爆炸常见的嵌套量词，且限制长度
  if (pattern.length > 80 || /\([^)]*[+*][^)]*\)[+*]/.test(pattern)) {
    throw new Error(`UNSAFE_REGEX:${pattern}`);
  }
  return new RegExp(pattern, 'u');
}

export function softenAbsoluteTone(text: string, rules: Array<{ from: string; to: string }>): string {
  let out = text;
  for (const r of rules) out = out.split(r.from).join(r.to);
  return out;
}

export function findForbiddenHits(text: string, regexes: RegExp[]): string[] {
  const hits: string[] = [];
  for (const re of regexes) {
    const m = text.match(re);
    if (m) hits.push(m[0]);
  }
  return hits;
}

/** 严禁出现未填充模板槽位或 JS 序列化脏值 */
export function hasTemplateArtifact(text: string): boolean {
  return /\{\{|\}\}|\bundefined\b|\bNaN\b|\bnull\b/.test(text);
}

/**
 * AI 输出后置引用校验器：
 * 要求模型用 [ref:xxx] 标注依据，校验所有 refId 是否真实存在于 ReportIR 且无禁词。
 */
export function verifyAiOutput(
  aiText: string,
  allowedRefIds: Set<string>,
  forbiddenRegexes: RegExp[],
): { ok: boolean; hallucinatedRefs: string[]; forbiddenHits: string[]; citedCount: number } {
  const cited = [...aiText.matchAll(/\[ref:([a-zA-Z0-9_.:-]+)\]/g)].map(m => m[1]);
  const hallucinatedRefs = [...new Set(cited.filter(id => !allowedRefIds.has(id)))];
  const forbiddenHits = findForbiddenHits(aiText, forbiddenRegexes);
  return {
    ok: hallucinatedRefs.length === 0 && forbiddenHits.length === 0 && !hasTemplateArtifact(aiText),
    hallucinatedRefs,
    forbiddenHits,
    citedCount: cited.length,
  };
}
