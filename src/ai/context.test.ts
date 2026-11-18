import { expect, it } from 'vitest';
import { parseContext } from './context';

const masked = '[[PERSON_1]], the only forklift driver on nights, reported [[PERSON_2]].';

it('keeps verbatim clues and drops invented ones', () => {
  const json = JSON.stringify({ risk: 'high', clues: [
    { text: 'the only forklift driver on nights', kind: 'role', why: 'unique' },
    { text: 'the tall one', kind: 'demographic', why: 'invented' },
    { text: 'nights', kind: 'weather', why: 'bad kind' },
  ] });
  expect(parseContext(json, masked)).toEqual({ risk: 'high', clues: [{ text: 'the only forklift driver on nights', kind: 'role', why: 'unique' }] });
});

it('never reports low risk from a bad or contradictory answer', () => {
  expect(parseContext('nope', masked).risk).toBe('medium');
  expect(parseContext('{"risk":"low","clues":[{"text":"on nights","kind":"schedule","why":""}]}', masked).risk).toBe('medium');
  expect(parseContext('{"risk":"low","clues":[]}', masked).risk).toBe('low');
});
