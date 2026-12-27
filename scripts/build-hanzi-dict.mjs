#!/usr/bin/env node
/**
 * 离线构建权威汉字字典（v2）：apps/web/public/data/hanzi-dict-v2.json
 *
 * 数据源（全部离线本地 vendor/hanzi/；缺失时自动下载一次）：
 *  1. 《通用规范汉字表》一/二/三级共 8105 字（shengdoushi/common-standard-chinese-characters-table）
 *  2. 台湾《常用国字标准字体表》4808 字（ButTaiwan/cjktables）
 *  3. Unicode 官方 Unihan_IRGSources.txt (kRSUnicode) / Unihan_Variants.txt (kTraditionalVariant)
 *     / Unihan_DictionaryLikeData.txt (kTotalStrokes)
 *  4. pinyin-pro (MIT) 拼音与声调 + opencc-js (Apache-2.0) 简繁映射
 *
 * 康熙姓名学笔画算法（严禁直接拿 kTotalStrokes 冒充）：
 *  简体字 → 规范繁体字 T → Unihan kRSUnicode(radIdx.residual)
 *  → KANGXI_RADICAL_FULL_STROKES[radIdx] + residualStrokes
 *
 * 用法：node scripts/build-hanzi-dict.mjs [--no-download]
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { gzipSync } from 'node:zlib';
import { pinyin } from 'pinyin-pro';
import OpenCC from 'opencc-js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const VENDOR = resolve(ROOT, 'vendor/hanzi');
const UNIHAN_DIR = resolve(VENDOR, 'unihan');
const OUT = resolve(ROOT, 'apps/web/public/data/hanzi-dict-v2.json');
const DICT_VERSION = 'hanzi-dict-v2@1.0.0';

/* ===================== 1. 214 康熙部首本字全画映射表 ===================== */
const KANGXI_RADICALS =
  '一丨丶丿乙亅二亠人儿入八冂冖冫几凵刀力勹匕匚匸十卜卩厂厶又口囗土士夂夊夕大女子宀寸小尢尸屮山巛工己巾干幺广廴廾弋弓彐彡彳心戈戶手支攴文斗斤方无日曰月木欠止歹殳毋比毛氏气水火爪父爻爿片牙牛犬玄玉瓜瓦甘生用田疋疒癶白皮皿目矛矢石示禸禾穴立竹米糸缶网羊羽老而耒耳聿肉臣自至臼舌舛舟艮色艸虍虫血行衣襾見角言谷豆豕豸貝赤走足身車辛辰辵邑酉釆里金長門阜隸隹雨青非面革韋韭音頁風飛食首香馬骨高髟鬥鬯鬲鬼魚鳥鹵鹿麥麻黃黍黑黹黽鼎鼓鼠鼻齊齒龍龜龠';

// 与 Unihan kTotalStrokes 逐一核对过的 214 部首本字全画数
const KANGXI_RADICAL_FULL_STROKES = '1,1,1,1,1,1,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,5,5,5,5,5,5,5,5,5,5,5,5,5,5,5,5,5,5,5,4,5,5,5,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,8,8,8,8,17,8,8,8,8,9,9,9,9,9,9,9,9,9,9,9,10,10,10,10,10,10,10,10,11,11,11,11,11,11,12,12,12,12,13,13,13,13,14,14,15,16,16,17'.split(',').map(Number);
if ([...KANGXI_RADICALS].length !== 214 || KANGXI_RADICAL_FULL_STROKES.length !== 214) {
  throw new Error('214 康熙部首表长度错误');
}

// 214 部首五行映射（按 radIdx 直接查表，O=WOOD F=FIRE E=EARTH M=METAL W=WATER）
const RADICAL_ELEMENT_GROUPS = {
  O: '2,5,6,9,10,11,29,43,45,50,51,52,54,55,56,57,58,60,63,64,65,75,82,87,90,91,92,94,97,100,103,109,115,118,119,120,124,127,129,140,145,153,165,168,174,177,178,179,182,183,186,190,198,199,200,202,214',
  F: '3,8,25,26,34,35,36,37,42,59,61,66,67,72,73,86,89,104,105,117,135,139,141,143,155,162,180,185,187,189,191,193,196,204',
  E: '1,7,14,17,24,27,28,30,31,32,33,40,41,44,46,49,53,71,77,93,96,98,99,101,102,108,112,113,114,116,121,123,125,126,130,131,133,134,136,138,142,144,146,151,154,156,157,158,161,163,166,170,171,188,192,201,210',
  M: '4,12,13,16,18,19,20,21,22,23,48,62,68,69,76,78,79,106,107,110,111,122,132,147,148,149,159,160,167,169,172,181,184,206,207,209,211',
  W: '15,38,39,47,70,74,80,81,83,84,85,88,95,128,137,150,152,164,173,175,176,194,195,197,203,205,208,212,213',
};
const RADICAL_ELEMENTS = new Array(214);
for (const [code, list] of Object.entries(RADICAL_ELEMENT_GROUPS)) {
  for (const raw of list.split(',')) {
    const idx = Number(raw);
    if (idx < 1 || idx > 214 || RADICAL_ELEMENTS[idx - 1]) throw new Error(`部首五行映射冲突: ${idx}`);
    RADICAL_ELEMENTS[idx - 1] = code;
  }
}
if (RADICAL_ELEMENTS.filter(Boolean).length !== 214) {
  throw new Error(`214 部首五行映射缺失: ${RADICAL_ELEMENTS.map((x, i) => x ? null : i + 1).filter(Boolean).join(',')}`);
}
const CODE_TO_ELEMENT = { O: 'WOOD', F: 'FIRE', E: 'EARTH', M: 'METAL', W: 'WATER' };

/* ===================== 2. 手工纠偏与例外 ===================== */
/** 拼音人工纠偏覆盖表（优先于 pinyin-pro） */
const PINYIN_OVERRIDES = {
  清: 'qing1', 拓: 'tuo4', 乐: 'le4', 朝: 'zhao1', 藏: 'cang2',
  行: 'xing2', 长: 'chang2', 重: 'zhong4', 得: 'de2', 地: 'di4',
  的: 'de5', 了: 'le5', 和: 'he2', 为: 'wei2', 华: 'hua2',
};

/** 不适宜自动起名推荐池的字（测名仍可查笔画与拼音） */
const UNSUITABLE_CHARS = new Set([
  ...'妲私沼沧殡殓棺墓柩疯傻蠢拙劣陋卑贱淫秽妖孽魔鬼魅尸骸毒瘤癌痢疾瘫痪',
  ...'凶恶煞劫匪盗贼奸诈骗贪污赌嫖娼妓囚罪犯刑诛戮杀伐毙丧哀悼哭泣',
  ...'屄屌肏屌屣龌龊',
]);

/** 少量康熙字典与 Unihan 首选繁体不同的笔画纠偏（须有明确依据） */
const STROKE_OVERRIDES = {
  蕴: 22, // 康熙正字「蘊」140.16 = 6+16（Unihan 首列「藴」140.15=21）
};

/** 首选繁体字形（用于康熙笔画计算）：默认取 Unihan 非自身首列变体，下列字保留简体本字口径 */
const PREFERRED_TRAD = {
  里: '里',   // 里=7（另有 裏/裡=13）
  云: '云',   // 云=4（另有 雲=12）
  松: '松',   // 松=8（另有 鬆=18）
  乐: '乐',   // 乐=5（另有 樂=15）
  干: '干',   // 干=3（另有 乾=11 / 幹=13）
  发: '發',   // 发默认按「發」12 画（另有 髮=15）
  宁: '寧',   // 宁按「寧」14 画
  蕴: '蘊',   // 蕴按「蘊」22 画
};

/** 一对多繁体字义提示（按繁体字形键值精确匹配） */
const VARIANT_HINT_BY_TRAD = {
  發: '發财、出發', 髮: '頭髮、毛髮', 里: '乡里、邻里', 裏: '表裏、裏外', 裡: '裏面、這裡',
  干: '干戈、干涉', 乾: '乾坤、乾渴', 幹: '树干、幹部', 松: '松树', 鬆: '鬆散、放鬆',
  云: '云朵、说话', 雲: '雲彩、雲霧', 宁: '安宁、宁可', 寧: '寧靜、寧願',
  蕴: '蕴藏', 藴: '蘊藏', 蘊: '蘊含、底蘊', 锐: '锐利', 銳: '銳利、銳意', 鋭: '銳利（异体）',
  面: '面孔、当面', 麵: '麵條、麵粉', 后: '前后、君主', 後: '後面、後代',
  斗: '斗量、北斗', 鬥: '鬥爭、戰鬥', 台: '高台、台榭', 臺灣: '臺灣', 檯: '檯面', 颱: '颱風',
  复: '回复、往复', 複: '複雜、複習', 復: '復興、恢復', 汇: '汇合', 彙: '彙總、彙編',
  钟: '钟声、警钟', 鍾: '鍾愛、鍾情', 风: '风声', 風: '風度、風景',
};

/* ===================== 3. 黄金康熙笔画校验（≥50 字） ===================== */
const GOLDEN = [
  ['海', 11], ['清', 12], ['芳', 10], ['瑞', 14], ['扬', 13], ['怡', 9],
  ['宁', 14], ['泽', 17], ['王', 4], ['飞', 9], ['鸿', 17], ['鹏', 19],
  ['锐', 15], ['锋', 15], ['润', 16], ['洁', 16], ['蕴', 22], ['琳', 13], ['琪', 13],
  ['发', 12], ['里', 7], ['建', 9], ['国', 11], ['湖', 13], ['波', 9],
  ['雪', 11], ['云', 4], ['风', 9], ['松', 8], ['柏', 9], ['花', 10],
  ['乐', 5], ['心', 4], ['爱', 13], ['善', 12], ['美', 9], ['明', 8],
  ['浩', 11], ['涵', 12], ['梓', 11], ['晨', 11], ['思', 9], ['嘉', 14],
  ['安', 6], ['然', 12], ['诗', 13], ['语', 14], ['博', 12], ['文', 4],
  ['天', 4], ['辰', 7], ['星', 9], ['月', 4], ['光', 6], ['凯', 12],
  ['珍', 10], ['静', 16], ['涛', 18], ['杰', 12], ['艳', 24], ['兰', 23],
  ['伟', 11], ['强', 11], ['华', 14], ['龙', 16], ['谢', 17], ['韩', 17],
];

const GOLDEN_VARIANTS = [
  ['发', [['發', 12], ['髮', 15]]],
  ['里', [['里', 7], ['裏', 13]]],
  ['干', [['干', 3], ['乾', 11], ['幹', 13]]],
  ['宁', [['宁', 5], ['寧', 14]]],
];

/* ===================== 4. 数据加载 ===================== */
const SOURCES = [
  ['Unihan.zip', 'https://www.unicode.org/Public/UCD/latest/ucd/Unihan.zip'],
  ['level-1.txt', 'https://raw.githubusercontent.com/shengdoushi/common-standard-chinese-characters-table/master/level-1.txt'],
  ['level-2.txt', 'https://raw.githubusercontent.com/shengdoushi/common-standard-chinese-characters-table/master/level-2.txt'],
  ['level-3.txt', 'https://raw.githubusercontent.com/shengdoushi/common-standard-chinese-characters-table/master/level-3.txt'],
  ['edu_standard_1.txt', 'https://raw.githubusercontent.com/ButTaiwan/cjktables/master/taiwan/standard/edu_standard_1.txt'],
];

function download(url, dest) {
  execFileSync('curl', ['-fsSL', '--max-time', '90', '-o', dest, url], { stdio: 'inherit' });
}

function ensureData(noDownload) {
  mkdirSync(VENDOR, { recursive: true });
  mkdirSync(UNIHAN_DIR, { recursive: true });
  const needed = ['Unihan_IRGSources.txt', 'Unihan_Variants.txt', 'Unihan_DictionaryLikeData.txt'];
  const missingUnihan = needed.filter(f => !existsSync(resolve(UNIHAN_DIR, f)));
  for (const [file, url] of SOURCES) {
    if (file === 'Unihan.zip' && missingUnihan.length === 0) continue; // 已解压则无需保留/下载压缩包
    const dest = resolve(VENDOR, file);
    if (!existsSync(dest)) {
      if (noDownload) throw new Error(`缺少离线数据 ${dest}（请勿传 --no-download）`);
      console.log(`[下载] ${file} ...`);
      download(url, dest);
    }
  }
  for (const f of missingUnihan) {
    if (noDownload) throw new Error(`缺少解压数据 ${f}`);
    console.log(`[解压] ${f} ...`);
    execFileSync('unzip', ['-o', '-q', resolve(VENDOR, 'Unihan.zip'), f, '-d', UNIHAN_DIR], { stdio: 'inherit' });
  }
}

function readCharList(file, formatter) {
  const text = readFileSync(resolve(VENDOR, file), 'utf8');
  const out = [];
  for (const raw of text.split(/\r?\n/)) {
    const ch = formatter(raw);
    if (ch && [...ch].length === 1) out.push(ch);
  }
  return out;
}

function parseUnihan(file, field) {
  const map = new Map();
  const text = readFileSync(resolve(UNIHAN_DIR, file), 'utf8');
  for (const line of text.split('\n')) {
    const [cp, key, value] = line.split('\t');
    if (key !== field || !cp?.startsWith('U+')) continue;
    const code = parseInt(cp.slice(2), 16);
    if (code >= 0 && code <= 0x10ffff) map.set(String.fromCodePoint(code), value.trim());
  }
  return map;
}

/** kRSUnicode: "85.7" / "167'.7" / "96.-1" → { radIdx, residual } */
function parseRS(rs) {
  const m = /^(\d+)'?\.([\d-]+)(?:\..*)?$/.exec(rs ?? '');
  if (!m) return null;
  return { radIdx: Number(m[1]), residual: Number(m[2]) };
}

function strokesFromRS(rs) {
  const p = parseRS(rs);
  if (!p) return null;
  const base = KANGXI_RADICAL_FULL_STROKES[p.radIdx - 1];
  if (!base) return null;
  const strokes = base + p.residual;
  return strokes >= 1 && strokes <= 64 ? strokes : null;
}

function cpOf(ch) {
  return 'U+' + ch.codePointAt(0).toString(16).toUpperCase();
}

/* ===================== 5. 生成 ===================== */
function main() {
  const noDownload = process.argv.includes('--no-download');
  ensureData(noDownload);

  // 校验 214 部首本字全画与 Unihan kTotalStrokes 一致
  const totalStrokes = parseUnihan('Unihan_DictionaryLikeData.txt', 'kTotalStrokes') || new Map();
  const irsRs = parseUnihan('Unihan_IRGSources.txt', 'kRSUnicode');
  const irsTotal = parseUnihan('Unihan_IRGSources.txt', 'kTotalStrokes');
  for (const [total, src] of [[totalStrokes, 'DictionaryLikeData'], [irsTotal, 'IRGSources']]) {
    for (let i = 0; i < 214; i++) {
      const ch = [...KANGXI_RADICALS][i];
      const expected = Number(total.get(ch));
      if (!Number.isFinite(expected)) continue; // 该表未收录此部首时以 IRGSources 为准
      if (expected !== KANGXI_RADICAL_FULL_STROKES[i]) {
        throw new Error(`部首 ${i + 1} ${ch} 全画不匹配 ${src}：表=${KANGXI_RADICAL_FULL_STROKES[i]} Unihan=${expected}`);
      }
    }
  }

  const rsUnicode = irsRs;
  const kTradVariant = parseUnihan('Unihan_Variants.txt', 'kTraditionalVariant');
  const cnToTw = OpenCC.Converter({ from: 'cn', to: 'tw' });

  const level1 = readCharList('level-1.txt', s => s.trim());
  const level2 = readCharList('level-2.txt', s => s.trim());
  const level3 = readCharList('level-3.txt', s => s.trim());
  const taiwan = readCharList('edu_standard_1.txt', s => {
    const line = s.trim();
    if (!line || line.startsWith('#')) return '';
    return line.split('\t')[0].trim();
  });
  const set1 = new Set(level1), set2 = new Set(level2), set3 = new Set(level3), setTw = new Set(taiwan);
  console.log(`[字表] 一级 ${level1.length} / 二级 ${level2.length} / 三级 ${level3.length} / 台湾 ${taiwan.length}`);

  const allChars = new Set([...level1, ...level2, ...level3, ...taiwan]);
  // 补充黄金字与既有 demo 常用字，保证任何历史字段不丢失
  for (const [ch] of GOLDEN) allChars.add(ch);
  for (const ch of Object.keys(PINYIN_OVERRIDES)) allChars.add(ch);

  const entries = [];
  const tradVariants = {};
  const polyphonic = {};
  const strokeOf = new Map();

  for (const ch of allChars) {
    const pyList = pinyin(ch, { multiple: true, toneType: 'num', type: 'array' })
      .map(s => s.trim().toLowerCase())
      .filter(s => /^[a-zv]+[0-5]$/.test(s));
    if (PINYIN_OVERRIDES[ch]) {
      const idx = pyList.indexOf(PINYIN_OVERRIDES[ch]);
      if (idx > 0) pyList.splice(idx, 1);
      pyList.unshift(PINYIN_OVERRIDES[ch]);
    }
    if (!pyList.length) continue;
    const primaryPy = pyList[0].replace('ü', 'v');
    if (pyList.length > 1) polyphonic[ch] = pyList.map(s => s.replace('ü', 'v'));

    // 繁体候选：Unihan kTraditionalVariant + opencc-js 合并去重
    const variantSet = new Set();
    const unihanTrad = (kTradVariant.get(ch) ?? '').split(/\s+/).filter(Boolean)
      .map(u => String.fromCodePoint(parseInt(u.slice(2), 16)))
      .filter(t => [...t].length === 1);
    for (const t of unihanTrad) variantSet.add(t);
    const cc = cnToTw(ch);
    if ([...cc].length === 1) variantSet.add(cc);
    variantSet.add(ch); // 自身恒为候选（里/干/云/松等不变字形）

    const variants = [...variantSet].map(t => {
      const rs = rsUnicode.get(t) ?? rsUnicode.get(ch);
      let strokesKangxi = strokesFromRS(rs);
      if (!strokesKangxi) {
        strokesKangxi = Number(totalStrokes.get(t) ?? irsTotal.get(t) ?? 0) || null;
      }
      if (!strokesKangxi) return null;
      const rad = parseRS(rs);
      return { trad: t, strokesKangxi, radIdx: rad?.radIdx ?? 0 };
    }).filter(Boolean);

    // 首选繁体 T：优先显式指定，其次 Unihan 非自身首列变体；无变体则用自身
    const firstNonSelf = unihanTrad.find(t => t !== ch);
    const preferredTrad = PREFERRED_TRAD[ch] ?? (firstNonSelf ?? ch);
    let primary = variants.find(v => v.trad === preferredTrad)
      ?? variants.find(v => v.trad === ch)
      ?? variants[0];
    if (!primary) continue;

    let strokesKangxi = STROKE_OVERRIDES[ch] ?? primary.strokesKangxi;
    if (ch === '里') { strokesKangxi = 7; primary = { trad: '里', strokesKangxi: 7, radIdx: 166 }; }
    const radIdx = primary.radIdx || parseRS(rsUnicode.get(ch))?.radIdx || 0;
    let strokesModern = Number(totalStrokes.get(ch) ?? irsTotal.get(ch) ?? 0);
    if (!strokesModern) strokesModern = strokesKangxi;

    const nonSelf = variants.filter(v => v.trad !== ch);
    const ambiguous = nonSelf.length > 1 || (nonSelf.length === 1 && PREFERRED_TRAD[ch]);
    if (ambiguous) {
      tradVariants[ch] = variants.map(v => [
        v.trad,
        v.strokesKangxi,
        VARIANT_HINT_BY_TRAD[v.trad] ?? `繁体字形「${v.trad}」`,
      ]);
    }
    strokeOf.set(ch, strokesKangxi);

    const commonLevel = UNSUITABLE_CHARS.has(ch) ? 3 : set1.has(ch) ? 0 : set2.has(ch) || setTw.has(ch) ? 1 : set3.has(ch) ? 2 : 2;
    const radicalElement = CODE_TO_ELEMENT[RADICAL_ELEMENTS[radIdx - 1]] ?? 'EARTH';
    // 意象与性别：建库期给中性/文雅默认，运行时由既有 DEMO_META / DICT_DATA 精修覆盖
    const genderCode = 0; // 0=NEUTRAL 1=MALE 2=FEMALE
    // 紧凑行：[字, 康熙, 现代, 拼音+调, radIdx, 常用度级, 偏旁五行码, 性别码, 字义五行码]
    const elementCodes = { WOOD: 'O', FIRE: 'F', EARTH: 'E', METAL: 'M', WATER: 'W' };
    entries.push([
      ch, strokesKangxi, strokesModern, primaryPy, radIdx,
      commonLevel, elementCodes[radicalElement], genderCode, elementCodes[radicalElement],
    ]);
  }

  /* ---- 黄金断言：失败直接退出，绝不产出文件 ---- */
  const byChar = new Map(entries.map(e => [e[0], e]));
  let goldenCount = 0;
  for (const [ch, expected] of GOLDEN) {
    const e = byChar.get(ch);
    if (!e || e[1] !== expected) {
      console.error(`[黄金断言失败] ${ch}: 期望 ${expected} 画，实际 ${e ? e[1] : '缺失'}`);
      process.exit(1);
    }
    goldenCount++;
  }
  for (const [ch, expectedVariants] of GOLDEN_VARIANTS) {
    const vs = tradVariants[ch] ?? [];
    for (const [trad, sk] of expectedVariants) {
      const hit = vs.find(v => v[0] === trad && v[1] === sk);
      if (!hit) {
        console.error(`[黄金变体断言失败] ${ch} -> ${trad}(${sk})，实际 ${JSON.stringify(vs)}`);
        process.exit(1);
      }
      goldenCount++;
    }
  }
  // 关键部首五行断言（真实 radIdx 映射，而非整字正则）
  for (const [ch, el] of [['海', 'WATER'], ['清', 'WATER'], ['芳', 'WOOD'], ['瑞', 'EARTH'], ['怡', 'FIRE'], ['琳', 'EARTH'], ['铭', 'METAL']]) {
    const e = byChar.get(ch);
    const got = CODE_TO_ELEMENT[e?.[6]];
    if (got !== el) { console.error(`[部首五行断言失败] ${ch}: 期望 ${el} 实际 ${got}`); process.exit(1); }
    goldenCount++;
  }
  console.log(`[黄金断言] ${goldenCount} 项全部通过`);

  const payload = {
    dictVersion: DICT_VERSION,
    generatedAt: '2026-12-27',
    sources: ['通用规范汉字表(8105)', '常用國字標準字體表(4808)', 'Unihan kRSUnicode/kTraditionalVariant/kTotalStrokes', 'pinyin-pro', 'opencc-js'],
    radicalElements: RADICAL_ELEMENTS.join(''),
    entries,
    tradVariants,
    polyphonic,
  };
  const checksumSha256 = createHash('sha256').update(JSON.stringify({ ...payload, checksumSha256: '' })).digest('hex');
  const finalJson = JSON.stringify({ ...payload, checksumSha256 });
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, finalJson, 'utf8');
  const gzipBytes = gzipSync(Buffer.from(finalJson, 'utf8')).length;
  console.log(`[产出] ${OUT}`);
  console.log(`[统计] 收录 ${entries.length} 字 | JSON ${(Buffer.byteLength(finalJson) / 1024).toFixed(1)} KB | gzip ${(gzipBytes / 1024).toFixed(1)} KB | checksum ${checksumSha256}`);
  if (gzipBytes > 500 * 1024) {
    console.error('[体积超限] gzip > 500 KB');
    process.exit(1);
  }
}

main();
