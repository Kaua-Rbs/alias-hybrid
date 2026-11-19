import { expect, it } from 'vitest';
import { mask } from './mask';
import { readableSuspects } from './readable';
import { Vault } from './vault';

const doc = `I want to report Victor Lindqvist. Since January Victor has asked us to backdate notes.
Tomasz Wójcik says victor told the Regional Office. Halden Freight denies it. On Monday March We met.`;

it('flags missed names and differently written name parts, not sentence starts or dates', () => {
  const v = new Vault();
  v.add('Victor Lindqvist', 'PERSON');
  v.add('Halden Freight', 'ORG');
  const out = mask(doc, v);
  expect(readableSuspects(out, v)).toEqual([
    { text: 'victor', why: 'name-part' },
    { text: 'Tomasz Wójcik', why: 'capitalised' },
    { text: 'Regional Office', why: 'capitalised' },
  ]);
});

it('skips strings the investigator marked as not an identifier', () => {
  const v = new Vault();
  expect(readableSuspects('Ask Regional Office.', v, new Set(['Regional Office']))).toEqual([]);
});
