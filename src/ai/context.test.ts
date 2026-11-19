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

it('distinguishes a failed context check from a low-risk finding', () => {
  expect(parseContext('nope', masked)).toBeNull();
  expect(parseContext('{"risk":"low"}', masked)).toBeNull();
  expect(parseContext('{"risk":"high","clues":[]}', masked)).toBeNull();
  expect(parseContext('{"risk":"low","clues":[{"text":"invented","kind":"role","why":""}]}', masked)).toBeNull();
  expect(parseContext('{"risk":"low","clues":[{"text":"on nights","kind":"schedule","why":""}]}', masked)?.risk).toBe('medium');
  expect(parseContext('{"risk":"low","clues":[]}', masked)?.risk).toBe('low');
});

it('drops clues that are only a date or an already-masked token', () => {
  const text = 'Since January [[PERSON_1]] worked on [[ADDRESS_2]], the only forklift driver, in March.';
  const json = JSON.stringify({ risk: 'high', clues: [
    { text: 'Since January', kind: 'date', why: '' },
    { text: 'in March.', kind: 'date', why: '' },
    { text: 'on [[ADDRESS_2]]', kind: 'location', why: '' },
    { text: 'the only forklift driver', kind: 'role', why: 'unique' },
  ] });
  expect(parseContext(json, text)?.clues.map((c) => c.text)).toEqual(['the only forklift driver']);
  const onlyEmpty = JSON.stringify({ risk: 'high', clues: [{ text: 'Since January', kind: 'date', why: '' }] });
  expect(parseContext(onlyEmpty, text)).toEqual({ risk: 'high', clues: [] }); // risk is never lowered
});
