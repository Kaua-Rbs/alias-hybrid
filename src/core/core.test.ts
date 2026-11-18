import { describe, expect, it } from 'vitest';
import { chunk } from './chunk';
import { regexDetect } from './detect/regex';
import { assertNoLeak, findLeaks, LeakError } from './leakcheck';
import { mask } from './mask';
import { createRehydrator, rehydrate } from './rehydrate';
import { Vault } from './vault';

describe('regexDetect', () => {
  const types = (s: string) => regexDetect(s).map((e) => `${e.type}:${e.text}`);
  it('finds fixed-shape identifiers', () => {
    expect(types('Mail marie.dupont@acme.fr or call +33 6 12 34 56 78.')).toEqual([
      'EMAIL:marie.dupont@acme.fr', 'PHONE:+33 6 12 34 56 78',
    ]);
    expect(types('IBAN FR76 3000 6000 0112 3456 7890 189, card 4111 1111 1111 1111')).toEqual([
      'ACCOUNT:FR76 3000 6000 0112 3456 7890 189', 'ACCOUNT:4111 1111 1111 1111',
    ]);
    expect(types('SSN 078-05-1120 from 192.168.1.20 see https://intra.acme.fr/case/7.')).toEqual([
      'URL:https://intra.acme.fr/case/7', 'ID_NUMBER:078-05-1120', 'IP:192.168.1.20',
    ]);
  });
  it('ignores dates, amounts and non-Luhn digit runs', () => {
    expect(types('On 2026-03-03 at 14:00 she was paid 48,500.00 EUR, ref 1234 5678 9012 3456.')).toEqual([]);
  });
});

describe('Vault', () => {
  it('gives one person one alias across name forms', () => {
    const v = new Vault();
    const a = v.add('Marie Dupont', 'PERSON');
    expect(a).toBe('[[PERSON_1]]');
    expect(v.add('Marie', 'PERSON')).toBe(a);
    expect(v.add('marie', 'PERSON')).toBe(a);
    expect(v.add('Dr. Marie Dupont', 'PERSON')).toBe(a);
    expect(v.add('Paul Dupont', 'PERSON')).toBe('[[PERSON_2]]');
    expect(v.restore(a)).toBe('Marie Dupont');
    expect(v.size).toBe(2);
  });
  it('upgrades a bare surname to the full name seen later', () => {
    const v = new Vault();
    const a = v.add('Okafor', 'PERSON');
    expect(v.add('Chidi Okafor', 'PERSON')).toBe(a);
    expect(v.restore(a)).toBe('Chidi Okafor');
  });
  it('never masks a name part the user excluded', () => {
    const v = new Vault(new Set(['Will']));
    v.add('Will Hunter', 'PERSON');
    expect(mask('Will Hunter said Hunter will sign. Will?', v)).toBe('[[PERSON_1]] said [[PERSON_1]] will sign. Will?');
  });
  it('keeps types apart', () => {
    const v = new Vault();
    v.add('Dupont', 'PERSON');
    expect(v.add('Dupont SA', 'ORG')).toBe('[[ORG_1]]');
  });
});

describe('mask + rehydrate', () => {
  const v = new Vault();
  v.add('Marie Dupont', 'PERSON');
  v.add('Acme', 'ORG');
  v.add('marie.dupont@acme.fr', 'EMAIL');
  const text = 'Marie Dupont (marie.dupont@acme.fr) left Acme. Marie said Acmex and Mariette stay.';

  it('masks whole words only, longest first', () => {
    expect(mask(text, v)).toBe('[[PERSON_1]] ([[EMAIL_1]]) left [[ORG_1]]. [[PERSON_1]] said Acmex and Mariette stay.');
  });
  it('restores aliases, tolerating dropped brackets', () => {
    expect(rehydrate('Dear [[PERSON_1]], [ORG_1] and PERSON_1 agree. [[PERSON_9]]?', v)).toBe(
      'Dear Marie Dupont, Acme and Marie Dupont agree. [[PERSON_9]]?',
    );
  });
  it('reports unknown aliases', () => {
    const unknown = new Set<string>();
    rehydrate('[[PERSON_9]] and PLAN_B and [[ORG_1]]', v, unknown);
    expect([...unknown]).toEqual(['[[PERSON_9]]']);
  });
  it('streams the same result wherever the chunk boundary falls', () => {
    const answer = 'Dear [[PERSON_1]], thanks. [[ORG_1]] will reply to [EMAIL_1] by FRIDAY. OK';
    const whole = rehydrate(answer, v);
    for (let i = 0; i <= answer.length; i++) {
      const r = createRehydrator(v);
      expect(r.push(answer.slice(0, i)) + r.push(answer.slice(i)) + r.flush()).toBe(whole);
    }
  });
});

describe('leak check', () => {
  const v = new Vault();
  v.add('Marie Dupont', 'PERSON');
  it('passes fully masked text', () => {
    expect(() => assertNoLeak('[[PERSON_1]] reported fraud on 2026-03-03.', v)).not.toThrow();
  });
  it('blocks a vaulted name, including a bare part of it', () => {
    expect(() => assertNoLeak('Tell Dupont we got it.', v)).toThrow(LeakError);
  });
  it('blocks regex identifiers nobody detected, unless explicitly allowed', () => {
    expect(findLeaks('write to x@y.org', v)).toEqual(['x@y.org']);
    expect(findLeaks('write to x@y.org', v, (e) => e.type === 'EMAIL')).toEqual([]);
  });
});

describe('chunk', () => {
  it('returns short text untouched and overlaps long text', () => {
    expect(chunk('a b c')).toEqual(['a b c']);
    const words = Array.from({ length: 25 }, (_, i) => `w${i}`).join(' ');
    const chunks = chunk(words, 10, 2);
    expect(chunks[0]).toBe('w0 w1 w2 w3 w4 w5 w6 w7 w8 w9');
    expect(chunks[1]!.startsWith('w8 w9 w10')).toBe(true);
    expect(chunks.at(-1)!.endsWith('w24')).toBe(true);
    expect(new Set(chunks.join(' ').split(' ')).size).toBe(25);
  });
});
