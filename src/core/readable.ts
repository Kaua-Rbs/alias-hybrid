import { wholeWordRegex } from './mask';
import type { Vault } from './vault';

/** A string in the outgoing text that may still identify someone. A hint for review, never a guarantee. */
export interface Suspect {
  text: string;
  why: 'name-part' | 'capitalised';
}

const CALENDAR = /^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*$|^(?:mon|tues|wednes|thurs|fri|satur|sun)day$/i;
// Capitalised only because they start a sentence or a header line.
const LEADING = new Set(['The', 'A', 'An', 'When', 'Since', 'In', 'On', 'At', 'But', 'And', 'He', 'She', 'They', 'We', 'I', 'It',
  'This', 'That', 'Her', 'His', 'Their', 'Please', 'Hello', 'Hi', 'Dear', 'Subject', 'From', 'To', 'Re', 'After', 'Before', 'If',
  'As', 'So', 'Then', 'Our', 'My', 'Your', 'Also', 'Today', 'Yesterday', 'Witness', 'Note', 'Case']);
const CAPITALISED_RUN = /\p{Lu}[\p{Ll}'’-]+(?:[ \t]+\p{Lu}[\p{Ll}'’-]+)+/gu;

/**
 * Finds what the review should look at twice in text that is about to leave the device:
 * parts of masked names written another way ("victor" after "Victor Lindqvist") and runs of
 * capitalised words that look like a name the scan missed ("Tomasz Wójcik").
 */
export function readableSuspects(text: string, vault: Vault, ignore: ReadonlySet<string> = new Set()): Suspect[] {
  const found = new Map<string, Suspect>();
  const add = (t: string, why: Suspect['why']) => {
    if (!found.has(t) && ![...ignore].some((i) => t.includes(i))) found.set(t, { text: t, why });
  };

  const parts = vault.entries()
    .filter(([, alias]) => alias.startsWith('[[PERSON_'))
    .flatMap(([original]) => original.split(/[\s.,]+/))
    .filter((p) => p.length > 2);
  const re = wholeWordRegex([...new Set(parts)]);
  if (re) for (const m of text.matchAll(new RegExp(re.source, 'giu'))) add(m[0], 'name-part');

  for (const m of text.matchAll(CAPITALISED_RUN)) {
    // Split at month and weekday names, drop sentence-start words, keep runs of two or more words.
    for (const run of m[0].split(/[ \t]+/).reduce<string[][]>((runs, w) => {
      if (CALENDAR.test(w)) runs.push([]);
      else runs.at(-1)!.push(w);
      return runs;
    }, [[]])) {
      while (run.length && LEADING.has(run[0]!)) run.shift();
      if (run.length >= 2) add(run.join(' '), 'capitalised');
    }
  }
  return [...found.values()];
}
