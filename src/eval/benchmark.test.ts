import { expect, it, vi } from 'vitest';
import { measure, scanForBenchmark } from './benchmark';
import { BENCHMARK_DOCS } from './benchmarkDocs';
import { Vault } from '../core/vault';
import { residual } from './score';

it('has 40 distinct held-out documents with fully coverable gold labels', () => {
  expect(new Set(BENCHMARK_DOCS.map((doc) => doc.id)).size).toBe(40);
  expect(new Set(BENCHMARK_DOCS.map((doc) => doc.text)).size).toBe(40);
  for (const doc of BENCHMARK_DOCS) {
    const vault = new Vault();
    for (const e of doc.gold) {
      expect(doc.text).toContain(e.text);
      vault.add(e.text, e.type);
    }
    expect(residual(doc.text, vault, doc.gold), doc.id).toEqual([]);
  }
});

it('uses the second model pass only on masked text and scores remaining identifiers', async () => {
  const text = 'Nora Flint met Joris Dane.';
  const gold = [{ type: 'PERSON' as const, text: 'Nora Flint' }, { type: 'PERSON' as const, text: 'Joris Dane' }];
  const generate = vi.fn(async (prompt: string) => JSON.stringify({
    entities: prompt.endsWith(`${text}\n"""`) ? [gold[0]] : [gold[1], { type: 'ORG', text: '[hidden]' }],
  }));
  const scan = await scanForBenchmark(text, generate, true);
  expect(generate.mock.calls[1]?.[0]).toContain('[hidden] met Joris Dane.');
  expect(scan.entities).toEqual(gold);
  const result = await measure([{ id: 'example', text, gold }], 'model', generate, () => {});
  expect(result.directRecallPct).toBe(50);
  expect(result.docsWithResidualIdentifiers).toBe(1);
  expect(result.perType.PERSON?.precisionPct).toBe(100);
});
