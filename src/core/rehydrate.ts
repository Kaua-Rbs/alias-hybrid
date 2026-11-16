import type { Vault } from './vault';

// Tolerant: cloud models sometimes drop a bracket or both ("[PERSON_1]", "PERSON_1").
const ALIAS = /\[{0,2}([A-Z][A-Z_]*_\d+)\]{0,2}/g;
// A chunk tail that could still grow into an alias ("[[PER", "[[PERSON_1]", "PERSON_1" before more digits).
const PARTIAL_TAIL = /\[{0,2}[A-Z][A-Z_]*\d*\]?$|\[{1,2}$/;

/** Puts real identifiers back. Unknown aliases are left as they are and reported. */
export function rehydrate(text: string, vault: Vault, unknown?: Set<string>): string {
  return text.replace(ALIAS, (m, name: string) => {
    const original = vault.restore(`[[${name}]]`);
    if (original === undefined && m.startsWith('[')) unknown?.add(m);
    return original ?? m;
  });
}

/** Streaming version: holds back a chunk tail that may be half an alias until the rest arrives. */
export function createRehydrator(vault: Vault) {
  let held = '';
  const unknown = new Set<string>();
  return {
    unknown,
    push(chunk: string): string {
      const text = held + chunk;
      const cut = text.match(PARTIAL_TAIL)?.index ?? text.length;
      held = text.slice(cut);
      return rehydrate(text.slice(0, cut), vault, unknown);
    },
    flush(): string {
      const out = rehydrate(held, vault, unknown);
      held = '';
      return out;
    },
  };
}
