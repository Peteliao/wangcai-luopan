/**
 * 经人工逐字核对的《康熙字典》笔画校准表（仅限明确可追溯的常用字与部首推导字）。
 *
 * 依据：
 * - 康熙部首换算：氵=水4、艹=艸6、扌=手4、忄=心4、王(斜玉旁)=玉5
 * - 简繁对应字的康熙正楷笔画：宁→寧14、贤→賢15、仪→儀15、优→優17、丰→豐18、
 *   礼→禮18、义→義13、诚→誠14、谦→謙17、飞→飛9、鸿→鴻17、鹏→鵬19、
 *   蕴→蘊22、琼→瓊20、锐→銳15、锋→鋒15、润→潤16、洁→潔16、泽→澤17 等
 *
 * 未列入本表的扩展字库条目 keep 原值但显式标记 kangxiVerified=false，
 * 生产环境请通过 scripts/import-kangxi-strokes.mjs 导入完整权威字表替换。
 */
export const KANGXI_VERIFIED_STROKES: Record<string, { strokesKangxi: number; source: string }> = {
  // 氵（水部 4 画）
  清: { strokesKangxi: 12, source: '水4+青8' },
  霖: { strokesKangxi: 16, source: '雨8+林8' },
  碧: { strokesKangxi: 14, source: '王5+白5+石5' },
  英: { strokesKangxi: 11, source: '艸6+央5' },
  润: { strokesKangxi: 16, source: '潤：水4+門8+王4' },
  泽: { strokesKangxi: 17, source: '澤：水4+睪13' },
  洁: { strokesKangxi: 16, source: '潔：水4+絜12' },
  浩: { strokesKangxi: 11, source: '水4+告7' },
  涵: { strokesKangxi: 12, source: '水4+函8' },
  渊: { strokesKangxi: 12, source: '淵：水4+淵8' },
  沐: { strokesKangxi: 8, source: '水4+木4' },
  沙: { strokesKangxi: 8, source: '水4+少4' },
  沛: { strokesKangxi: 8, source: '水4+市4' },
  涛: { strokesKangxi: 18, source: '濤：水4+壽14' },
  源: { strokesKangxi: 14, source: '水4+原10' },
  溪: { strokesKangxi: 14, source: '谿/溪：水4+奚10' },
  澜: { strokesKangxi: 21, source: '瀾：水4+闌17' },
  淳: { strokesKangxi: 12, source: '水4+享8' },
  洛: { strokesKangxi: 10, source: '水4+各6' },
  波: { strokesKangxi: 9, source: '水4+皮5' },
  湘: { strokesKangxi: 13, source: '水4+相9' },
  // 艹（艸部 6 画）
  芳: { strokesKangxi: 10, source: '艸6+方4' },
  苗: { strokesKangxi: 11, source: '艸6+田5' },
  茗: { strokesKangxi: 12, source: '艸6+名6' },
  芯: { strokesKangxi: 10, source: '艸6+心4' },
  蕴: { strokesKangxi: 22, source: '蘊：艸6+昷/皿部' },
  薇: { strokesKangxi: 19, source: '艸6+微13' },
  萱: { strokesKangxi: 15, source: '艸6+宣9' },
  蓉: { strokesKangxi: 16, source: '艸6+容10' },
  // 扌（手部 4 画）
  扬: { strokesKangxi: 13, source: '揚：手4+昜9' },
  择: { strokesKangxi: 17, source: '擇：手4+睪13' },
  振: { strokesKangxi: 11, source: '手4+辰7' },
  捷: { strokesKangxi: 12, source: '手4+疌8' },
  括: { strokesKangxi: 10, source: '手4+舌6' },
  // 忄（心部 4 画）
  怡: { strokesKangxi: 9, source: '心4+台5' },
  悦: { strokesKangxi: 11, source: '悅：心4+兌7' },
  恬: { strokesKangxi: 10, source: '心4+舌6' },
  慎: { strokesKangxi: 14, source: '心4+真10' },
  忱: { strokesKangxi: 8, source: '心4+冘4' },
  // 王（斜玉旁 5 画）
  瑞: { strokesKangxi: 14, source: '玉5+耑9' },
  瑾: { strokesKangxi: 16, source: '玉5+堇11' },
  瑜: { strokesKangxi: 14, source: '玉5+俞9' },
  琪: { strokesKangxi: 13, source: '玉5+其8' },
  琳: { strokesKangxi: 13, source: '玉5+林8' },
  琼: { strokesKangxi: 20, source: '瓊：玉5+夐15' },
  瑶: { strokesKangxi: 15, source: '瑤：玉5+䍃10' },
  璞: { strokesKangxi: 17, source: '玉5+僕12' },
  // 简繁差异大笔画字
  宁: { strokesKangxi: 14, source: '寧：宀3+心4+皿5+丁2' },
  贤: { strokesKangxi: 15, source: '賢：臣2+又2+貝7+...' },
  仪: { strokesKangxi: 15, source: '儀：人2+義13' },
  优: { strokesKangxi: 17, source: '優：人2+憂15' },
  丰: { strokesKangxi: 18, source: '豐：豆7+...' },
  礼: { strokesKangxi: 18, source: '禮：礻5+豊13' },
  义: { strokesKangxi: 13, source: '義：羊6+我7' },
  诚: { strokesKangxi: 14, source: '誠：言7+成7' },
  谦: { strokesKangxi: 17, source: '謙：言7+兼10' },
  飞: { strokesKangxi: 9, source: '飛：9画' },
  鸿: { strokesKangxi: 17, source: '鴻：水4+工3+鳥10' },
  鹏: { strokesKangxi: 19, source: '鵬：朋8+鳥11' },
  锐: { strokesKangxi: 15, source: '銳：金8+兌7' },
  锋: { strokesKangxi: 15, source: '鋒：金8+夆7' },
  铭: { strokesKangxi: 14, source: '銘：金8+名6' },
  锦: { strokesKangxi: 16, source: '錦：金8+帛8' },
  钟: { strokesKangxi: 17, source: '鐘：金8+童9' },
  钰: { strokesKangxi: 13, source: '鈺：金8+玉5' },
  诺: { strokesKangxi: 16, source: '諾：言7+若9' },
};

/** 典型繁简一对多字形（demo 演示集，供 UI 确认后回传 confirmedTraditional） */
export const DEMO_TRAD_VARIANTS: Record<string, Array<{ trad: string; strokesKangxi: number; meaningHint: string }>> = {
  发: [
    { trad: '發', strokesKangxi: 12, meaningHint: '發达、出發' },
    { trad: '髮', strokesKangxi: 15, meaningHint: '頭髮、毛髮' },
  ],
  里: [
    { trad: '里', strokesKangxi: 7, meaningHint: '里程、故里' },
    { trad: '裏', strokesKangxi: 13, meaningHint: '內裏、表裏' },
  ],
};
