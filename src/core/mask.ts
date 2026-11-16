import type { Vault } from './vault';

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** One regex matching any of the strings as whole words, longest first. Null when there is nothing to match. */
export function wholeWordRegex(strings: string[]): RegExp | null {
  if (!strings.length) return null;
  const alt = [...strings].sort((a, b) => b.length - a.length).map(escape).join('|');
  return new RegExp(`(?<![\\p{L}\\p{N}_])(?:${alt})(?![\\p{L}\\p{N}_])`, 'gu');
}

/** Replaces every vaulted identifier in the text with its alias. Case-sensitive on purpose ("Mark" vs "mark"). */
export function mask(text: string, vault: Vault): string {
  const map = new Map(vault.entries());
  const re = wholeWordRegex([...map.keys()]);
  return re ? text.replace(re, (m) => map.get(m)!) : text;
}
