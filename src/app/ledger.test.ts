import { expect, it } from 'vitest';
import { Vault } from '../core/vault';
import { withheldByType } from './ledger';

it('counts each alias once without retaining identifiers', () => {
  const vault = new Vault();
  vault.add('Piper Fenwick', 'PERSON');
  vault.add('Fenwick', 'PERSON');
  vault.add('piper@example.test', 'EMAIL');
  expect(withheldByType(vault)).toEqual({ PERSON: 1, EMAIL: 1 });
});
