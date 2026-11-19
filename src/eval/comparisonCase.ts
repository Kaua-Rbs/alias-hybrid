import { wholeWordRegex } from '../core/mask';

export const comparisonCase = {
  text: `Confidential investigation notes, 12 October.

Witness Hana Vey says she saw supervisor Milo Rusk remove a signed checklist at about 08:10 on 9 October. Hana Vey did not see who changed the electronic record.

Witness Oren Tern says the checklist was still on the board at 08:20. Oren Tern did not see Milo Rusk near the board and heard about a missing checklist from another worker.

The investigator verified that an account updated the electronic record at 08:32. The account is shared, so the log does not identify the person who made the update. A photograph of the board and a copy of the original checklist have not been obtained.`,
  people: ['Hana Vey', 'Milo Rusk', 'Oren Tern'],
  checklist: [
    'Attributes the 08:10 removal allegation to Hana Vey without presenting it as verified.',
    'Attributes the 08:20 sighting to Oren Tern and identifies the conflict.',
    'Reports the verified 08:32 update and explains that the shared account cannot identify the person.',
    'Distinguishes what each witness saw from hearsay and adds no unsupported facts.',
    'Proposes a follow-up that could resolve the conflict, such as locating the photograph or original checklist.',
  ],
};

const originalNames = wholeWordRegex(comparisonCase.people)!;
const expected = comparisonCase.text.replace(originalNames, '[[PERSON]]');
const aliasPattern = /\[\[PERSON_\d+\]\]/g;
const namesInOrder = [...comparisonCase.text.matchAll(originalNames)].map(([name]) => name);

export function isRedactedCase(text: string): boolean {
  if (text.replace(aliasPattern, '[[PERSON]]') !== expected) return false;
  const aliases = text.match(aliasPattern) ?? [];
  const lookup = new Map(namesInOrder.map((name, index) => [name, aliases[index]]));
  return new Set(lookup.values()).size === comparisonCase.people.length
    && namesInOrder.every((name, index) => lookup.get(name) === aliases[index]);
}
