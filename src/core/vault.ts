import type { EntityType } from './types';

// Titles and particles are never linked on their own ("Dr", "de").
const NAME_NOISE = new Set(['mr', 'mrs', 'ms', 'miss', 'dr', 'prof', 'mme', 'sir', 'madam', 'de', 'la', 'le', 'van', 'von', 'da', 'di', 'du', 'del', 'der', 'den', 'bin', 'al', 'el']);
const nameParts = (name: string) =>
  name.split(/[\s.,]+/).filter((p) => p.length > 1 && !NAME_NOISE.has(p.toLowerCase()));

/**
 * The alias vault: original identifier <-> stable alias such as [[PERSON_1]].
 * Lives on the device only. Aliases stay stable for the session so multi-turn cloud chat is consistent.
 */
export class Vault {
  private aliasOf = new Map<string, string>(); // exact surface string -> alias (what mask() replaces)
  private canon = new Map<string, string>(); // alias -> text restored by rehydrate()
  private link = new Map<string, string>(); // TYPE:lowercased string or name part -> alias
  private counters = new Map<EntityType, number>();

  /** `exclude`: strings the user marked as "not an identifier". Name parts in it are never masked; callers skip excluded full entities. */
  constructor(private exclude: ReadonlySet<string> = new Set()) {}

  /** Registers an identifier and returns its alias. Reuses the alias of the same person/thing when it can. */
  add(text: string, type: EntityType): string {
    text = text.trim();
    if (!text) throw new Error('Cannot mask an empty string');
    const known = this.aliasOf.get(text);
    if (known) return known;

    const key = (s: string) => `${type}:${s.toLowerCase()}`;
    const parts = type === 'PERSON' ? nameParts(text) : [];
    let alias = this.link.get(key(text));

    if (!alias && parts.length) {
      const partAliases = parts.map((p) => this.link.get(key(p)));
      const first = partAliases[0];
      if (first && partAliases.every((a) => a === first)) {
        alias = first; // "Marie" or "Dr. Marie Dupont" after "Marie Dupont"
      } else {
        // "Marie Dupont" after a bare "Dupont": same person, and the full name becomes what we restore.
        alias = partAliases.find((a) => a && !/\s/.test(this.canon.get(a)!));
        if (alias) this.canon.set(alias, text);
      }
    }
    if (!alias) {
      const n = (this.counters.get(type) ?? 0) + 1;
      this.counters.set(type, n);
      alias = `[[${type}_${n}]]`;
      this.canon.set(alias, text);
    }

    this.aliasOf.set(text, alias);
    this.link.set(key(text), alias);
    // Bare name parts are masked too. Over-masking ("Will you come") is the safe side of this trade.
    for (const p of parts) {
      if (!this.link.has(key(p))) {
        this.link.set(key(p), alias);
        if (!this.aliasOf.has(p) && !this.exclude.has(p)) this.aliasOf.set(p, alias);
      }
    }
    return alias;
  }

  /** Every exact string currently masked, with its alias. */
  entries(): [original: string, alias: string][] {
    return [...this.aliasOf];
  }

  /** The real text behind an alias, or undefined if the alias is unknown. */
  restore(alias: string): string | undefined {
    return this.canon.get(alias);
  }

  /** Number of distinct identifiers held on the device. */
  get size() {
    return this.canon.size;
  }
}
