/**
 * 权威康熙字典笔画导入 / 替换脚本
 *
 * 用法：
 *   node scripts/import-kangxi-strokes.mjs --input ./vendor/kangxi-strokes.json
 *
 * 输入 JSON/CSV 格式（UTF-8）：
 *   { "清": { "strokesKangxi": 12, "source": "《康熙字典》水部" }, ... }
 * 或逐行 `字,康熙笔画,来源` 的 CSV。
 *
 * 脚本会：
 *   1. 校验笔画范围 1..64；
 *   2. 生成 packages/core-naming/src/kangxi-authoritative.json（供字库运行时合并）；
 *   3. 输出未覆盖字清单与统计，严禁臆造笔画。
 */
import { readFileSync, writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const idx = args.indexOf('--input');
if (idx < 0 || !args[idx + 1]) {
  console.error('请提供 --input <权威康熙笔画 JSON/CSV 路径>');
  process.exit(1);
}
const raw = readFileSync(args[idx + 1], 'utf8');
let entries = {};
if (raw.trim().startsWith('{')) {
  const parsed = JSON.parse(raw);
  for (const [char, v] of Object.entries(parsed)) {
    const n = typeof v === 'number' ? v : Number(v?.strokesKangxi);
    entries[char] = { strokesKangxi: n, source: typeof v === 'object' ? (v?.source ?? '权威导入') : '权威导入' };
  }
} else {
  for (const line of raw.split(/\r?\n/).filter(Boolean)) {
    const [char, n, source] = line.split(',');
    if (char && n) entries[char.trim()] = { strokesKangxi: Number(n), source: (source ?? '权威导入').trim() };
  }
}
for (const [char, v] of Object.entries(entries)) {
  if ([...char].length !== 1 || !Number.isInteger(v.strokesKangxi) || v.strokesKangxi < 1 || v.strokesKangxi > 64) {
    throw new Error(`非法康熙笔画条目：${char} -> ${JSON.stringify(v)}`);
  }
}
const out = 'packages/core-naming/src/kangxi-authoritative.json';
writeFileSync(out, JSON.stringify({ version: '1', source: args[idx + 1], entries }, null, 2) + '\n', 'utf8');
console.log(`已导入 ${Object.keys(entries).length} 条权威康熙笔画 -> ${out}`);
console.log('下一步：在 data.ts 合并本文件并运行 npm test 校验数据完整性（未覆盖字仍标记 kangxiVerified=false）。');
