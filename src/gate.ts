// Day-1 kill gate: measures on-device detection recall and speed. Throwaway UI; becomes the benchmark page later.
import { detect } from './ai/detector';
import { detector, deviceAvailability } from './ai/models';
import { mask } from './core/mask';
import type { Entity } from './core/types';
import { Vault } from './core/vault';
import { GATE_DOCS } from './eval/gateDocs';
import { residual } from './eval/score';

const $ = (id: string) => document.getElementById(id)!;
const generate = async (prompt: string) => (await detector.generateContent(prompt)).response.text();
const wordCount = (s: string) => s.split(/\s+/).length;

async function scan(text: string, useModel: boolean) {
  const t0 = performance.now();
  const entities = await detect(text, useModel ? generate : null);
  const vault = new Vault();
  for (const e of entities) vault.add(e.text, e.type);
  return { entities, vault, masked: mask(text, vault), seconds: (performance.now() - t0) / 1000 };
}

const refreshStatus = async () => ($('status').textContent = await deviceAvailability());
refreshStatus();

$('prepare').onclick = async () => {
  try {
    await detector.initializeDeviceModel((p) => ($('status').textContent = `downloading ${Math.round(p * 100)}%`));
  } catch (e) {
    $('status').textContent = `failed: ${e}`;
    return;
  }
  refreshStatus();
};

$('scan').onclick = async () => {
  $('masked').textContent = 'Scanning…';
  try {
    const r = await scan(($('input') as HTMLTextAreaElement).value, true);
    $('scanTime').textContent = `${r.seconds.toFixed(1)} s, ${r.vault.size} identifiers`;
    $('masked').textContent = `${r.masked}\n\n${r.entities.map((e) => `${e.type}: ${e.text}`).join('\n')}`;
  } catch (e) {
    $('masked').textContent = `Failed: ${e}`;
  }
};

$('run').onclick = async () => {
  const summary = $('summary');
  summary.textContent = 'Running…';
  type Tally = { found: number; total: number };
  const settings = { 'regex only': false, 'regex + model': true };
  const result: Record<string, unknown> = { chrome: navigator.userAgent, at: new Date().toISOString() };

  for (const [name, useModel] of Object.entries(settings)) {
    const byType: Record<string, Tally> = {};
    const missed: string[] = [];
    const extras: string[] = [];
    let seconds = 0;
    let docsStillNamingSomeone = 0;
    try {
      for (const doc of GATE_DOCS) {
        summary.textContent = `Running "${name}" on ${doc.id}…`;
        const r = await scan(doc.text, useModel);
        seconds += r.seconds;
        // End-to-end recall: a gold identifier counts as found only when no part of it is left readable.
        const left = residual(doc.text, r.vault, doc.gold);
        if (left.some((g) => g.type === 'PERSON')) docsStillNamingSomeone++;
        for (const g of doc.gold) {
          const t = (byType[g.type] ??= { found: 0, total: 0 });
          t.total++;
          if (left.includes(g)) missed.push(`${doc.id}: ${g.type} ${g.text}`);
          else t.found++;
        }
        const isGold = (e: Entity) => doc.gold.some((g) => g.text.includes(e.text) || e.text.includes(g.text));
        extras.push(...r.entities.filter((e) => !isGold(e)).map((e) => `${doc.id}: ${e.type} ${e.text}`));
      }
    } catch (e) {
      summary.textContent = `"${name}" failed: ${e}`;
      return;
    }
    // Speed is measured on one long document: eight short calls mostly measure per-call overhead.
    const long = GATE_DOCS.map((d) => d.text).join('\n\n');
    const longSeconds = (await scan(long, useModel)).seconds;
    const pct = (t?: Tally) => (t ? Math.round((100 * t.found) / t.total) : null);
    result[name] = {
      recallPct: Object.fromEntries(Object.entries(byType).map(([k, t]) => [k, pct(t)])),
      secondsPer1000Words: +((longSeconds / wordCount(long)) * 1000).toFixed(1),
      secondsPerShortDoc: +(seconds / GATE_DOCS.length).toFixed(1),
      docsStillNamingSomeone: `${docsStillNamingSomeone} of ${GATE_DOCS.length}`,
      missed,
      extras,
    };
  }

  const model = result['regex + model'] as any;
  // Blueprint section 9: 90%+ go; 75-90% go with mandatory review; below that, or too slow, stop.
  const person = model.recallPct.PERSON;
  const fast = model.secondsPer1000Words < 20;
  const verdict = !fast || person < 75 ? 'STOP: see blueprint section 9.' : person < 90 ? 'GO, with mandatory review.' : 'GO';
  summary.textContent = `PERSON recall ${person}%, ${model.secondsPer1000Words} s per 1,000 words, ${model.docsStillNamingSomeone} documents still name someone. ${verdict}`;
  summary.className = verdict.startsWith('STOP') ? 'bad' : '';
  $('json').hidden = false;
  $('json').textContent = JSON.stringify(result, null, 2);
};
