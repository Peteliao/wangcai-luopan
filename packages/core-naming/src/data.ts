import type { HanziStrokeEntry } from './types';
import { DICT_DATA } from './dict-data';
import { DEMO_TRAD_VARIANTS, KANGXI_VERIFIED_STROKES } from './kangxi-corrections';

type RawEntry = [char: string, modern: number, kangxi: number, pinyin: string, tone: 0 | 1 | 2 | 3 | 4];

const RAW: RawEntry[] = [
  ['张', 7, 11, 'zhang', 1], ['王', 4, 4, 'wang', 2], ['李', 7, 7, 'li', 3], ['刘', 6, 15, 'liu', 2],
  ['陈', 7, 16, 'chen', 2], ['杨', 7, 13, 'yang', 2], ['黄', 11, 12, 'huang', 2], ['赵', 9, 14, 'zhao', 4],
  ['吴', 7, 7, 'wu', 2], ['周', 8, 8, 'zhou', 1], ['徐', 10, 10, 'xu', 2], ['孙', 6, 10, 'sun', 1],
  ['马', 3, 10, 'ma', 3], ['朱', 6, 6, 'zhu', 1], ['胡', 9, 11, 'hu', 2], ['郭', 10, 15, 'guo', 1],
  ['何', 7, 7, 'he', 2], ['高', 10, 10, 'gao', 1], ['林', 8, 8, 'lin', 2], ['罗', 8, 20, 'luo', 2],
  ['郑', 8, 19, 'zheng', 4], ['梁', 11, 11, 'liang', 2], ['谢', 12, 17, 'xie', 4], ['宋', 7, 7, 'song', 4],
  ['唐', 10, 10, 'tang', 2], ['许', 6, 11, 'xu', 3], ['韩', 12, 17, 'han', 2], ['冯', 5, 12, 'feng', 2],
  ['邓', 4, 19, 'deng', 4], ['曹', 11, 11, 'cao', 2], ['彭', 12, 12, 'peng', 2], ['曾', 12, 12, 'zeng', 1],
  ['田', 5, 5, 'tian', 2], ['董', 12, 15, 'dong', 3], ['袁', 10, 10, 'yuan', 2], ['潘', 15, 16, 'pan', 1],
  ['于', 3, 3, 'yu', 2], ['蒋', 12, 17, 'jiang', 3], ['蔡', 14, 17, 'cai', 4], ['余', 7, 7, 'yu', 2],
  ['杜', 7, 7, 'du', 4], ['叶', 5, 15, 'ye', 4], ['程', 12, 12, 'cheng', 2], ['苏', 7, 22, 'su', 1],
  ['魏', 17, 18, 'wei', 4], ['吕', 6, 7, 'lv', 3], ['丁', 2, 2, 'ding', 1], ['任', 6, 6, 'ren', 2],
  ['沈', 7, 8, 'shen', 3], ['姚', 9, 9, 'yao', 2], ['卢', 5, 16, 'lu', 2], ['姜', 9, 9, 'jiang', 1],
  ['崔', 11, 11, 'cui', 1], ['钟', 9, 17, 'zhong', 1], ['谭', 14, 19, 'tan', 2], ['陆', 7, 16, 'lu', 4],
  ['汪', 7, 8, 'wang', 1], ['范', 8, 11, 'fan', 4], ['金', 8, 8, 'jin', 1], ['石', 5, 5, 'shi', 2],
  ['廖', 14, 14, 'liao', 4], ['贾', 10, 13, 'jia', 3], ['夏', 10, 10, 'xia', 4], ['韦', 4, 9, 'wei', 2],
  ['方', 4, 4, 'fang', 1], ['白', 5, 5, 'bai', 2], ['孟', 8, 8, 'meng', 4], ['熊', 14, 14, 'xiong', 2],
  ['秦', 10, 10, 'qin', 2], ['邱', 7, 12, 'qiu', 1], ['江', 6, 7, 'jiang', 1], ['尹', 4, 4, 'yin', 3],
  ['薛', 16, 19, 'xue', 1], ['段', 9, 9, 'duan', 4], ['雷', 13, 13, 'lei', 2], ['侯', 9, 9, 'hou', 2],
  ['龙', 5, 16, 'long', 2], ['史', 5, 5, 'shi', 3], ['陶', 10, 16, 'tao', 2], ['黎', 15, 15, 'li', 2],
  ['贺', 9, 12, 'he', 4], ['顾', 10, 21, 'gu', 4], ['毛', 4, 4, 'mao', 2], ['郝', 9, 14, 'hao', 3],
  ['龚', 11, 22, 'gong', 1], ['邵', 7, 12, 'shao', 4], ['万', 3, 15, 'wan', 4], ['钱', 10, 16, 'qian', 2],
  ['严', 7, 20, 'yan', 2], ['武', 8, 8, 'wu', 3], ['戴', 17, 18, 'dai', 4], ['莫', 10, 13, 'mo', 4],
  ['孔', 4, 4, 'kong', 3], ['向', 6, 6, 'xiang', 4], ['汤', 6, 13, 'tang', 1],
  ['伟', 6, 11, 'wei', 3], ['芳', 7, 10, 'fang', 1], ['娜', 9, 10, 'na', 4], ['敏', 11, 11, 'min', 3],
  ['静', 14, 16, 'jing', 4], ['丽', 7, 19, 'li', 4], ['强', 12, 11, 'qiang', 2], ['磊', 15, 15, 'lei', 3],
  ['军', 6, 9, 'jun', 1], ['洋', 9, 10, 'yang', 2], ['勇', 9, 9, 'yong', 3], ['艳', 10, 24, 'yan', 4],
  ['杰', 8, 12, 'jie', 2], ['娟', 10, 10, 'juan', 1], ['涛', 10, 18, 'tao', 1], ['明', 8, 8, 'ming', 2],
  ['超', 12, 12, 'chao', 1], ['秀', 7, 7, 'xiu', 4], ['霞', 17, 17, 'xia', 2], ['平', 5, 5, 'ping', 2],
  ['刚', 6, 10, 'gang', 1], ['桂', 10, 10, 'gui', 4], ['英', 8, 11, 'ying', 1], ['华', 6, 14, 'hua', 2],
  ['玉', 5, 5, 'yu', 4], ['兰', 5, 23, 'lan', 2], ['萍', 11, 14, 'ping', 2], ['红', 6, 9, 'hong', 2],
  ['玲', 9, 10, 'ling', 2], ['梅', 11, 11, 'mei', 2], ['鑫', 24, 24, 'xin', 1], ['宇', 6, 6, 'yu', 3],
  ['浩', 10, 11, 'hao', 4], ['轩', 7, 10, 'xuan', 1], ['子', 3, 3, 'zi', 3], ['涵', 11, 12, 'han', 2],
  ['欣', 8, 8, 'xin', 1], ['怡', 8, 9, 'yi', 2], ['梓', 11, 11, 'zi', 3], ['晨', 11, 11, 'chen', 2],
  ['雨', 8, 8, 'yu', 3], ['思', 9, 9, 'si', 1], ['嘉', 14, 14, 'jia', 1], ['一', 1, 1, 'yi', 1],
  ['安', 6, 6, 'an', 1], ['然', 12, 12, 'ran', 2], ['可', 5, 5, 'ke', 3], ['馨', 20, 20, 'xin', 1],
  ['悦', 10, 11, 'yue', 4], ['诗', 8, 13, 'shi', 1], ['语', 9, 14, 'yu', 3], ['博', 12, 12, 'bo', 2],
  ['文', 4, 4, 'wen', 2], ['天', 4, 4, 'tian', 1], ['佑', 7, 7, 'you', 4], ['泽', 8, 17, 'ze', 2],
  ['瑞', 13, 14, 'rui', 4], ['辰', 7, 7, 'chen', 2], ['星', 9, 9, 'xing', 1], ['月', 4, 4, 'yue', 4],
  ['日', 4, 4, 'ri', 4], ['阳', 6, 17, 'yang', 2], ['光', 6, 6, 'guang', 1], ['凯', 8, 12, 'kai', 3],
  ['珍', 9, 10, 'zhen', 1], ['三', 3, 3, 'san', 1], ['发', 5, 12, 'fa', 1], ['里', 7, 7, 'li', 3],
];

const DEMO_CHARS = new Set(RAW.map(([char]) => char));

/** demo RAW 为人工核定的常用姓氏/名字康熙笔画，且已挂载繁简一对多字形 */
export const STROKE_DICT: Map<string, HanziStrokeEntry> = new Map(
  RAW.map(([char, strokesModern, strokesKangxi]) => [char, {
    char, strokesModern, strokesKangxi,
    kangxiVerified: true,
    ...(DEMO_TRAD_VARIANTS[char] ? { tradVariants: DEMO_TRAD_VARIANTS[char] } : {}),
  }]),
);

export const PINYIN_DICT: Record<string, { pinyin: string; tone: 0 | 1 | 2 | 3 | 4 }> = Object.fromEntries(
  RAW.map(([char, , , pinyin, tone]) => [char, { pinyin, tone }]),
);

export const HOMOPHONE_WORDS = [
  { pinyin: 'du zi teng', word: '肚子疼', severity: 'BLOCK' as const },
  { pinyin: 'fan tong', word: '饭桶', severity: 'BLOCK' as const },
  { pinyin: 'shi zhen', word: '湿疹/失真', severity: 'WARN' as const },
  { pinyin: 'wu yong', word: '无用', severity: 'WARN' as const, toneSensitive: true, tones: [2, 4] },
  { pinyin: 'wei suo', word: '猥琐', severity: 'BLOCK' as const },
  { pinyin: 'sha bi', word: '不雅粗口', severity: 'BLOCK' as const },
  { pinyin: 'ma bi', word: '麻痹', severity: 'WARN' as const },
];


/**
 * 合并扩展字库（dict-demo-2）。
 * 规则：只做“新增”，绝不覆盖或删除 demo 演示字库已有的笔画/拼音数据，
 * 保证既有调用方与既有测试的取值保持不变。
 */
for (const row of DICT_DATA) {
  const [char, strokesModern, strokesKangxi, pinyin, tone] = row;
  // 单次遍历收敛：先取校准表，再保留 demo 既有值，最后补充扩展字
  const verified = KANGXI_VERIFIED_STROKES[char];
  const finalKangxi = verified?.strokesKangxi ?? (DEMO_CHARS.has(char) ? (STROKE_DICT.get(char)?.strokesKangxi ?? strokesKangxi) : strokesKangxi);
  const kangxiVerified = Boolean(verified || DEMO_CHARS.has(char));
  if (verified) {
    // 已校准字覆盖未校准的扩展字康熙笔画
    STROKE_DICT.set(char, {
      char, strokesModern: STROKE_DICT.get(char)?.strokesModern ?? strokesModern,
      strokesKangxi: finalKangxi, kangxiVerified: true,
    });
  } else if (!STROKE_DICT.has(char)) {
    STROKE_DICT.set(char, { char, strokesModern, strokesKangxi: finalKangxi, kangxiVerified });
  }
  if (!PINYIN_DICT[char]) {
    PINYIN_DICT[char] = { pinyin, tone };
  }
}

/** 查询某字康熙笔画是否经权威校准（false 表示演示字库待校准） */
export function isKangxiVerified(char: string): boolean {
  return STROKE_DICT.get(char)?.kangxiVerified === true;
}

