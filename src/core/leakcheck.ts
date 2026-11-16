import { regexDetect } from './detect/regex';
import { wholeWordRegex } from './mask';
import type { Entity } from './types';
import type { Vault } from './vault';

export class LeakError extends Error {
  constructor(public leaks: string[]) {
    super(`Blocked: ${leaks.length} identifier(s) would have left the device`);
  }
}

/**
 * Identifiers still present in an outbound payload: any vaulted string, plus anything the
 * regex detectors recognise that the user or policy did not explicitly allow.
 */
export function findLeaks(payload: string, vault: Vault, isAllowed: (e: Entity) => boolean = () => false): string[] {
  const vaulted = wholeWordRegex(vault.entries().map(([original]) => original));
  const leaks = new Set<string>(vaulted ? (payload.match(vaulted) ?? []) : []);
  for (const e of regexDetect(payload)) if (!isAllowed(e)) leaks.add(e.text);
  return [...leaks];
}

/** The last line of defence before the cloud. Deterministic: no model involved. */
export function assertNoLeak(payload: string, vault: Vault, isAllowed?: (e: Entity) => boolean) {
  const leaks = findLeaks(payload, vault, isAllowed);
  if (leaks.length) throw new LeakError(leaks);
}
