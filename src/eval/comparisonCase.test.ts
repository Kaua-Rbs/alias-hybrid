import { expect, it } from 'vitest';
import { mask } from '../core/mask';
import { Vault } from '../core/vault';
import { comparisonCase, isRedactedCase } from './comparisonCase';

it('requires three consistent aliases and preserves the facts in the timed trial', () => {
  const vault = new Vault();
  for (const name of comparisonCase.people) vault.add(name, 'PERSON');
  const text = mask(comparisonCase.text, vault);
  expect(isRedactedCase(text)).toBe(true);
  expect(isRedactedCase(text.replace('08:32', '08:33'))).toBe(false);
  expect(isRedactedCase(text.replace('[[PERSON_2]]', '[[PERSON_1]]'))).toBe(false);
  expect(isRedactedCase(text.replaceAll('[[PERSON_2]]', '[[PERSON_1]]'))).toBe(false);
  expect(isRedactedCase(comparisonCase.text)).toBe(false);
});
