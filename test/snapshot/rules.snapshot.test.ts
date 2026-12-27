import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { computeBazi } from '../../packages/core-bazi/src/index';
import { computeZwds } from '../../packages/core-zwds/src/index';
import { parseRulePack } from '../../packages/core-rules/src/loader';
import { collectAllFacts } from '../../packages/core-rules/src/facts';
import { evaluateRulePackDetailed } from '../../packages/core-rules/src/evaluator';
import { buildBaziSignals } from '../../packages/core-bazi/src/signals';
import { buildZwdsSignals } from '../../packages/core-zwds/src/index';

const pack = parseRulePack(readFileSync(new URL('../../packages/core-rules/data/seed-rules.json', import.meta.url), 'utf8'));

/** 快照 2/3：规则判定快照（命中/压制规则 id），改报告措辞不影响本快照 */
describe('snapshot · 规则判定', () => {
  it('固定命例规则命中与压制', () => {
    const civil = { year: 1990, month: 6, day: 15, hour: 8, minute: 30, second: 0 };
    const bazi = computeBazi(civil, 'FEMALE');
    const zwds = computeZwds(civil, 'FEMALE', 2026);
    const signals = [...buildBaziSignals(bazi, 2026), ...buildZwdsSignals(zwds)];
    const facts = collectAllFacts(bazi, 2026, zwds, signals);
    const res = evaluateRulePackDetailed(facts, pack);
    expect({
      fired: res.fired.map(f => f.rule.id),
      suppressed: res.suppressed,
    }).toMatchSnapshot();
  });
});
