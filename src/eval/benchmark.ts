import { detect } from '../ai/detector';
import { mask } from '../core/mask';
import { ENTITY_TYPES, type Entity, type EntityType } from '../core/types';
import { Vault } from '../core/vault';
import type { GoldDoc } from './gateDocs';
import { residual } from './score';

type Generate = NonNullable<Parameters<typeof detect>[1]>;
type Pass = 'patterns' | 'model' | 'double-check';
export const PASSES: Record<Pass, string> = {
  patterns: 'Regex only',
  model: 'Regex + model',
  'double-check': 'Regex + model + double check',
};

export async function scanForBenchmark(text: string, generate: Generate | null, doubleCheck = false) {
  const start = performance.now();
  const entities = await detect(text, generate);
  const vault = new Vault();
  for (const e of entities) vault.add(e.text, e.type);
  if (doubleCheck && generate) {
    const secondInput = mask(text, vault).replace(/\[\[[A-Z_]+_\d+\]\]/g, '[hidden]');
    const seen = new Set(entities.map((e) => e.text));
    for (const e of await detect(secondInput, generate)) {
      if (!seen.has(e.text) && !e.text.includes('[hidden]') && text.includes(e.text)) {
        entities.push(e);
        vault.add(e.text, e.type);
      }
    }
  }
  return { entities, vault, seconds: (performance.now() - start) / 1000 };
}

const empty = () => ({ gold: 0, covered: 0, predicted: 0, matched: 0 });
const direct = new Set<EntityType>(['PERSON', 'EMAIL', 'PHONE', 'ADDRESS', 'ID_NUMBER']);
const percent = (part: number, whole: number) => whole ? +((100 * part) / whole).toFixed(1) : null;
const isExact = (a: Entity, b: Entity) => a.type === b.type && a.text === b.text;

export async function measure(docs: GoldDoc[], pass: Pass, generate: Generate, progress: (done: number) => void) {
  const counts = Object.fromEntries(ENTITY_TYPES.map((type) => [type, empty()])) as Record<EntityType, ReturnType<typeof empty>>;
  let seconds = 0;
  let words = 0;
  let docsWithResidualIdentifiers = 0;
  let docsStillNamingSomeone = 0;
  for (const [index, doc] of docs.entries()) {
    progress(index);
    const result = await scanForBenchmark(doc.text, pass === 'patterns' ? null : generate, pass === 'double-check');
    seconds += result.seconds;
    words += doc.text.trim().split(/\s+/).length;
    const left = residual(doc.text, result.vault, doc.gold);
    if (left.length) docsWithResidualIdentifiers++;
    if (left.some((e) => e.type === 'PERSON')) docsStillNamingSomeone++;
    for (const e of doc.gold) {
      counts[e.type].gold++;
      if (!left.includes(e)) counts[e.type].covered++;
    }
    for (const e of result.entities) {
      counts[e.type].predicted++;
      if (doc.gold.some((g) => isExact(g, e))) counts[e.type].matched++;
    }
  }
  const perType = Object.fromEntries(ENTITY_TYPES.map((type) => {
    const row = counts[type];
    return [type, { ...row, recallPct: percent(row.covered, row.gold), precisionPct: percent(row.matched, row.predicted) }];
  }));
  const directTypes = ENTITY_TYPES.filter((type) => direct.has(type));
  return {
    seconds: +seconds.toFixed(2),
    secondsPer1000Words: +((seconds / words) * 1000).toFixed(2),
    directRecallPct: percent(
      directTypes.reduce((n, type) => n + counts[type].covered, 0),
      directTypes.reduce((n, type) => n + counts[type].gold, 0),
    ),
    docsWithResidualIdentifiers,
    docsStillNamingSomeone,
    perType,
  };
}
