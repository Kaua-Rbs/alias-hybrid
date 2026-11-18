import { wholeWordRegex } from '../core/mask';
import type { Entity } from '../core/types';
import type { Vault } from '../core/vault';

/**
 * Gold identifiers that are still readable after masking. Strict: every occurrence must be fully covered,
 * so masking "Victor" alone does not earn credit for "Victor Lindqvist" while "Lindqvist" stays visible.
 */
export function residual(text: string, vault: Vault, gold: Entity[]): Entity[] {
  const re = wholeWordRegex(vault.entries().map(([original]) => original));
  const blanked = re ? text.replace(re, (m) => '█'.repeat(m.length)) : text; // same length keeps offsets
  return gold.filter((g) => {
    for (let i = text.indexOf(g.text); i !== -1; i = text.indexOf(g.text, i + 1)) {
      if (/[\p{L}\p{N}]/u.test(blanked.slice(i, i + g.text.length))) return true;
    }
    return false;
  });
}
