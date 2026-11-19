import type { Route } from '../core/policy/types';
import type { Vault } from '../core/vault';

interface RequestMetadata {
  time: string;
  route: Exclude<Route, 'refuse'>;
  ruleId: string;
  withheld: Record<string, number>;
  milliseconds: number;
  inputTokens: number;
  outcome: 'Completed' | 'Failed' | 'Blocked';
}

function openLedger(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('alias-ledger', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('requests', { autoIncrement: true });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export function withheldByType(vault: Vault): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const alias of new Set(vault.entries().map(([, token]) => token))) {
    const type = alias.slice(2, alias.lastIndexOf('_'));
    counts[type] = (counts[type] ?? 0) + 1;
  }
  return counts;
}

export async function appendRequest(entry: RequestMetadata): Promise<void> {
  const db = await openLedger();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction('requests', 'readwrite');
      transaction.objectStore('requests').add(entry);
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

export async function listRequests(): Promise<RequestMetadata[]> {
  const db = await openLedger();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction('requests').objectStore('requests').getAll();
      request.onsuccess = () => resolve(request.result.reverse() as RequestMetadata[]);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}
