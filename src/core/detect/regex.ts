import type { Entity, EntityType } from '../types';

const luhn = (digits: string) => {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1 && (d *= 2) > 9) d -= 9;
    sum += d;
  }
  return sum % 10 === 0;
};
const digitCount = (s: string) => s.replace(/\D/g, '').length;

// Order matters: each match is blanked out so a later, looser pattern (phone) can't re-match inside it.
const DETECTORS: { type: EntityType; re: RegExp; ok?: (m: string) => boolean }[] = [
  { type: 'EMAIL', re: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g },
  { type: 'URL', re: /\bhttps?:\/\/[^\s<>"')\]]+|\bwww\.[^\s<>"')\]]+/g },
  { type: 'ACCOUNT', re: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?\b/g }, // IBAN
  { type: 'ACCOUNT', re: /\b\d(?:[ -]?\d){12,18}\b/g, ok: (m) => luhn(m.replace(/\D/g, '')) }, // payment card
  { type: 'ID_NUMBER', re: /\b\d{3}-\d{2}-\d{4}\b/g }, // US SSN
  { type: 'ID_NUMBER', re: /\b[12] ?\d{2} ?(?:0[1-9]|1[0-2]) ?\d{2} ?\d{3} ?\d{3} ?\d{2}\b/g }, // French NIR
  { type: 'IP', re: /\b(?:\d{1,3}\.){3}\d{1,3}\b/g },
  { type: 'PHONE', re: /(?<![\w.])\+?\(?\d[\d ().-]{7,}\d\b/g, ok: (m) => digitCount(m) >= 9 && digitCount(m) <= 15 },
];

/** Deterministic detectors for identifiers with a fixed shape. Instant, and also reused by the leak check. */
export function regexDetect(text: string): Entity[] {
  const found = new Map<string, Entity>();
  let rest = text;
  for (const { type, re, ok } of DETECTORS) {
    rest = rest.replace(re, (m) => {
      if (ok && !ok(m)) return m;
      const clean = m.replace(/[.,;:]+$/, ''); // trailing sentence punctuation is not part of the identifier
      found.set(clean, { text: clean, type });
      return ' '.repeat(m.length);
    });
  }
  return [...found.values()];
}
