import { expect, it } from 'vitest';
import { Vault } from '../core/vault';
import { residual } from './score';

it('counts a partly masked name as a miss, and a fully masked one as found', () => {
  const v = new Vault();
  v.add('Victor', 'PERSON');
  const gold = [{ text: 'Victor Lindqvist', type: 'PERSON' as const }];
  expect(residual('Report about Victor Lindqvist.', v, gold)).toEqual(gold);
  v.add('Lindqvist', 'PERSON');
  expect(residual('Report about Victor Lindqvist.', v, gold)).toEqual([]);
});

it('checks every occurrence', () => {
  const v = new Vault();
  v.add('Marie Dupont', 'PERSON');
  const gold = [{ text: 'Dupont', type: 'PERSON' as const }];
  expect(residual('Marie Dupont, then Dupont SA', new Vault(), gold)).toEqual(gold);
  // "Dupont" is linked as a name part, so both the full name and the bare surname are masked.
  expect(residual('Marie Dupont, then Dupont again', v, gold)).toEqual([]);
});
