import {
  Element, FiveGridItem, HanziStrokeEntry, LuckLevel,
  Mod80Rule, TraditionalVariant, WuGeResult,
} from './types';

const ELEMENT_CN: Record<Element, string> = {
  WOOD: '木', FIRE: '火', EARTH: '土', METAL: '金', WATER: '水',
};

const ELEMENT_ORDER: Record<Element, number> = {
  WOOD: 0, FIRE: 1, EARTH: 2, METAL: 3, WATER: 4, // 相生顺环: +1
};

/** 常见康熙部首与现代简体笔画差异速查（用于 UI 提示与字库校验，完整数据来自懒加载 dictVersion） */
export const KANGXI_RADICAL_ADJUST_NOTE: Record<string, { kangxi: number; note: string }> = {
  '氵': { kangxi: 4, note: '作“水”计 4 画' },
  '扌': { kangxi: 4, note: '作“手”计 4 画' },
  '艹': { kangxi: 6, note: '作“艸”计 6 画' },
  '忄': { kangxi: 4, note: '作“心”计 4 画' },
  '王': { kangxi: 5, note: '作“玉”斜玉旁计 5 画' },
  '礻': { kangxi: 5, note: '作“示”计 5 画' },
  '衤': { kangxi: 6, note: '作“衣”计 6 画' },
  '辶': { kangxi: 7, note: '作“辵”计 7 画' },
  '阝(左)': { kangxi: 8, note: '左耳旁作“阜”计 8 画' },
  '阝(右)': { kangxi: 7, note: '右耳旁作“邑”计 7 画' },
  '月(肉)': { kangxi: 6, note: '肉月旁作“肉”计 6 画（如明为 4 画，胜为 6 画）' },
  '犭': { kangxi: 4, note: '作“犬”计 4 画' },
};

/** 81 数理尾数 → 五行 */
export function numberToElement(n: number): Element {
  const d = ((n % 10) + 10) % 10;
  if (d === 1 || d === 2) return 'WOOD';
  if (d === 3 || d === 4) return 'FIRE';
  if (d === 5 || d === 6) return 'EARTH';
  if (d === 7 || d === 8) return 'METAL';
  return 'WATER';
}

/**
 * 81 数理折算（保留 81 本身为“还原之数”，严禁把 81 误模成 1！）
 * - SUBTRACT_80（主流）：while (n > 81) n -= 80  → 81→81, 82→2, 161→81
 * - DIRECT_MOD_80：n > 80 ? (n % 80 || 80) : n  → 80→80, 81→1, 82→2
 */
export function reduceTo81(raw: number, rule: Mod80Rule = 'SUBTRACT_80'): number {
  if (raw <= 0) return 1;
  if (rule === 'DIRECT_MOD_80') {
    return raw > 80 ? (raw % 80 || 80) : raw;
  }
  let n = raw;
  while (n > 81) n -= 80;
  return n;
}

/** 判断五格元素 A 对 B 的生克关系 */
export function elementRelation(a: Element, b: Element): 'GENERATE' | 'SAME' | 'OVERCOME' | 'DRAINED' | 'OVERCOMED' {
  const diff = (ELEMENT_ORDER[b] - ELEMENT_ORDER[a] + 5) % 5;
  if (diff === 0) return 'SAME';
  if (diff === 1) return 'GENERATE';  // a 生 b
  if (diff === 2) return 'OVERCOME';  // a 克 b
  if (diff === 3) return 'OVERCOMED'; // b 克 a
  return 'DRAINED';                   // b 生 a（a 泄给 b）
}

const LUCK_SCORE: Record<LuckLevel, number> = {
  DA_JI: 100, JI: 85, BAN_JI: 65, XIONG: 30,
};

/** 传统 81 数理吉凶索引（完整 1..81，严格无漏项，不再对缺失项兜底 65 分） */
export const DEFAULT_81_LUCK_MAP: Record<number, { luck: LuckLevel; title: string }> = {
  1: { luck: 'DA_JI', title: '太极之数' }, 2: { luck: 'XIONG', title: '两仪之数' },
  3: { luck: 'DA_JI', title: '三才之数' }, 4: { luck: 'XIONG', title: '四象之数' },
  5: { luck: 'DA_JI', title: '五行之数' }, 6: { luck: 'DA_JI', title: '六爻之数' },
  7: { luck: 'JI', title: '七政之数' }, 8: { luck: 'JI', title: '八卦之数' },
  9: { luck: 'XIONG', title: '大成之数' }, 10: { luck: 'XIONG', title: '终结之数' },
  11: { luck: 'DA_JI', title: '旱苗逢雨' }, 12: { luck: 'XIONG', title: '掘井无泉' },
  13: { luck: 'DA_JI', title: '春日牡丹' }, 14: { luck: 'XIONG', title: '破兆' },
  15: { luck: 'DA_JI', title: '福寿' }, 16: { luck: 'DA_JI', title: '厚重' },
  17: { luck: 'BAN_JI', title: '刚强' }, 18: { luck: 'DA_JI', title: '铁镜重磨' },
  19: { luck: 'XIONG', title: '多难' }, 20: { luck: 'XIONG', title: '屋下藏金' },
  21: { luck: 'DA_JI', title: '明月中天' }, 22: { luck: 'XIONG', title: '秋草逢霜' },
  23: { luck: 'DA_JI', title: '壮丽' }, 24: { luck: 'DA_JI', title: '掘藏得金' },
  25: { luck: 'JI', title: '荣俊' }, 26: { luck: 'BAN_JI', title: '变怪' },
  27: { luck: 'BAN_JI', title: '增长' }, 28: { luck: 'XIONG', title: '阔水浮萍' },
  29: { luck: 'JI', title: '智谋' }, 30: { luck: 'BAN_JI', title: '非运' },
  31: { luck: 'DA_JI', title: '春日花开' }, 32: { luck: 'DA_JI', title: '宝马金鞍' },
  33: { luck: 'DA_JI', title: '旭日升天' }, 34: { luck: 'XIONG', title: '破家' },
  35: { luck: 'DA_JI', title: '高楼望月' }, 36: { luck: 'BAN_JI', title: '波澜重叠' },
  37: { luck: 'DA_JI', title: '猛虎出林' }, 38: { luck: 'BAN_JI', title: '磨铁成针' },
  39: { luck: 'DA_JI', title: '富贵荣华' }, 40: { luck: 'BAN_JI', title: '退安' },
  41: { luck: 'DA_JI', title: '有德' }, 42: { luck: 'BAN_JI', title: '博识多能' },
  43: { luck: 'XIONG', title: '散财破产' }, 44: { luck: 'XIONG', title: '烦闷' },
  45: { luck: 'DA_JI', title: '顺风' }, 46: { luck: 'XIONG', title: '载宝沉舟' },
  47: { luck: 'DA_JI', title: '点石成金' }, 48: { luck: 'DA_JI', title: '古松立鹤' },
  49: { luck: 'BAN_JI', title: '转变' }, 50: { luck: 'BAN_JI', title: '一成一败' },
  51: { luck: 'BAN_JI', title: '沉浮' }, 52: { luck: 'DA_JI', title: '达眼' },
  53: { luck: 'XIONG', title: '曲卷难星' }, 54: { luck: 'XIONG', title: '石上栽花' },
  55: { luck: 'XIONG', title: '外美内苦' }, 56: { luck: 'XIONG', title: '浪里行舟' },
  57: { luck: 'JI', title: '日照春松' }, 58: { luck: 'BAN_JI', title: '晚行遇月' },
  59: { luck: 'XIONG', title: '寒蝉悲风' }, 60: { luck: 'XIONG', title: '无谋' },
  61: { luck: 'JI', title: '牡丹芙蓉' }, 62: { luck: 'XIONG', title: '基础虚弱' },
  63: { luck: 'DA_JI', title: '舟归平海' }, 64: { luck: 'XIONG', title: '骨肉分离' },
  65: { luck: 'DA_JI', title: '巨流归海' }, 66: { luck: 'XIONG', title: '暗淡不明' },
  67: { luck: 'DA_JI', title: '通达' }, 68: { luck: 'DA_JI', title: '顺风吹帆' },
  69: { luck: 'XIONG', title: '动摇' }, 70: { luck: 'XIONG', title: '残菊逢霜' },
  71: { luck: 'BAN_JI', title: '石上金花' }, 72: { luck: 'XIONG', title: '先甘后苦' },
  73: { luck: 'BAN_JI', title: '志高力微' }, 74: { luck: 'XIONG', title: '沉沦' },
  75: { luck: 'BAN_JI', title: '守则可安' }, 76: { luck: 'XIONG', title: '离散' },
  77: { luck: 'BAN_JI', title: '先苦后甜' }, 78: { luck: 'BAN_JI', title: '晚景渐安' },
  79: { luck: 'XIONG', title: '门户虽立' }, 80: { luck: 'XIONG', title: '遁吉' },
  81: { luck: 'DA_JI', title: '万物回春' },
};

export interface CalculateWuGeOptions {
  strokeDict: Map<string, HanziStrokeEntry>;
  /** 用户对繁简一对多字确认的繁体写法，如 { '发': '發' } */
  confirmedTraditional?: Record<string, string>;
  strokeMode?: 'KANGXI' | 'MODERN';
  mod80Rule?: Mod80Rule;
  luckMap?: Record<number, { luck: LuckLevel; title: string }>;
}

export function calculateWuGe(
  surname: string,
  givenName: string,
  opts: CalculateWuGeOptions,
): WuGeResult {
  const sChars = [...surname.trim()];
  const gChars = [...givenName.trim()];
  if (sChars.length < 1 || sChars.length > 2) throw new Error('SURNAME_LENGTH_MUST_BE_1_OR_2');
  if (gChars.length < 1 || gChars.length > 2) throw new Error('GIVEN_NAME_LENGTH_MUST_BE_1_OR_2');

  const mode = opts.strokeMode ?? 'KANGXI';
  const modRule = opts.mod80Rule ?? 'SUBTRACT_80';
  const luckMap = opts.luckMap ?? DEFAULT_81_LUCK_MAP;
  const pendingVariantConfirm: Array<{ char: string; variants: TraditionalVariant[] }> = [];

  const getStroke = (ch: string): number => {
    const entry = opts.strokeDict.get(ch);
    if (!entry) throw new Error(`CHAR_NOT_IN_STROKE_DICT:${ch}`);
    if (mode === 'MODERN') return entry.strokesModern;

    if (entry.tradVariants && entry.tradVariants.length > 1) {
      const picked = opts.confirmedTraditional?.[ch];
      const matched = entry.tradVariants.find(v => v.trad === picked);
      if (matched) return matched.strokesKangxi;
      // 未确认时先按默认首选算，但明确回传待确认清单供 UI 弹窗核对！
      pendingVariantConfirm.push({ char: ch, variants: entry.tradVariants });
    }
    return entry.strokesKangxi;
  };

  const sS = sChars.map(getStroke);
  const gS = gChars.map(getStroke);

  // 标准五格四式公式
  let tianRaw: number, renRaw: number, diRaw: number, waiRaw: number, zongRaw: number;
  if (sS.length === 1 && gS.length === 1) {
    // 单姓单名：(A, B)
    tianRaw = sS[0] + 1;
    renRaw = sS[0] + gS[0];
    diRaw = gS[0] + 1;
    zongRaw = sS[0] + gS[0];
    waiRaw = 2; // 单姓单名假借上下各 1 画固定为 2
  } else if (sS.length === 1 && gS.length === 2) {
    // 单姓双名：(A, B, C)
    tianRaw = sS[0] + 1;
    renRaw = sS[0] + gS[0];
    diRaw = gS[0] + gS[1];
    zongRaw = sS[0] + gS[0] + gS[1];
    waiRaw = gS[1] + 1;
  } else if (sS.length === 2 && gS.length === 1) {
    // 复姓单名：(A1, A2, B)
    tianRaw = sS[0] + sS[1];
    renRaw = sS[1] + gS[0];
    diRaw = gS[0] + 1;
    zongRaw = sS[0] + sS[1] + gS[0];
    waiRaw = sS[0] + 1;
  } else {
    // 复姓双名：(A1, A2, B, C)
    tianRaw = sS[0] + sS[1];
    renRaw = sS[1] + gS[0];
    diRaw = gS[0] + gS[1];
    zongRaw = sS[0] + sS[1] + gS[0] + gS[1];
    waiRaw = sS[0] + gS[1];
  }

  const mkItem = (name: FiveGridItem['name'], raw: number): FiveGridItem => {
    const normalized = reduceTo81(raw, modRule);
    const info = luckMap[normalized] ?? { luck: 'BAN_JI' as LuckLevel };
    return { name, raw, normalized, element: numberToElement(normalized), luck: info.luck, title: info.title };
  };

  const tian = mkItem('天格', tianRaw);
  const ren = mkItem('人格', renRaw);
  const di = mkItem('地格', diRaw);
  const wai = mkItem('外格', waiRaw);
  const zong = mkItem('总格', zongRaw);

  const tianToRen = elementRelation(tian.element, ren.element);
  const renToDi = elementRelation(ren.element, di.element);
  const relScore = (r: ReturnType<typeof elementRelation>) =>
    r === 'GENERATE' || r === 'SAME' ? 50 : r === 'DRAINED' ? 38 : r === 'OVERCOME' ? 28 : 15;
  const harmonyScore = relScore(tianToRen) + relScore(renToDi);

  // 五格权重：人格 30% + 总格 25% + 地格 20% + 外格 10% + 三才 15%（天格为姓氏先天不可改，不计吉凶惩罚）
  const totalScore = Math.round(
    LUCK_SCORE[ren.luck] * 0.30 +
    LUCK_SCORE[zong.luck] * 0.25 +
    LUCK_SCORE[di.luck] * 0.20 +
    LUCK_SCORE[wai.luck] * 0.10 +
    harmonyScore * 0.15,
  );

  return {
    surnameChars: sChars,
    givenChars: gChars,
    surnameStrokes: sS,
    givenStrokes: gS,
    grids: { tian, ren, di, wai, zong },
    sanCai: {
      elements: [tian.element, ren.element, di.element],
      code: `${ELEMENT_CN[tian.element]}${ELEMENT_CN[ren.element]}${ELEMENT_CN[di.element]}`,
      tianToRen,
      renToDi,
      harmonyScore,
    },
    pendingVariantConfirm,
    totalScore,
  };
}
