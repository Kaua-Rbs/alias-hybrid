import { assertNoLeak } from '../core/leakcheck';
import { createRehydrator } from '../core/rehydrate';
import type { Entity } from '../core/types';
import type { Vault } from '../core/vault';
import { cloud } from './models';

export const CLOUD_SYSTEM = `You help a professional with a confidential document.
Personal identifiers were replaced with placeholder tokens such as [[PERSON_1]] or [[ORG_2]].
Treat each token as the name it stands for. Copy tokens exactly, brackets included, whenever you refer to them.
Never invent new tokens, never guess who or what a token is, and never ask for the real values.`;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const retryable = (e: unknown) => [429, 503].includes((e as any)?.customErrorData?.status);

/** Retries rate-limit and overload errors with exponential backoff (1 s, 2 s, 4 s). */
async function withRetry<T>(call: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await call();
    } catch (e) {
      if (attempt >= 3 || !retryable(e)) throw e;
      await sleep(1000 * 2 ** attempt);
    }
  }
}

/** One earlier turn of the conversation, already masked. */
export interface Turn {
  role: 'user' | 'model';
  text: string;
}
const toContent = (t: Turn) => ({ role: t.role, parts: [{ type: 'text' as const, text: t.text }] });

/**
 * THE ONLY PLACE the cloud model is called.
 * Everything outbound passes the deterministic leak check first; the answer is rehydrated on the way back.
 */
export async function* askCloud(
  maskedPrompt: string,
  vault: Vault,
  opts: { history?: Turn[]; isAllowed?: (e: Entity) => boolean } = {},
): AsyncGenerator<string, { unknownAliases: string[]; inferenceSource?: string }> {
  const history = opts.history ?? [];
  const turns: Turn[] = [...history, { role: 'user', text: maskedPrompt }];
  assertNoLeak(turns.map((t) => t.text).join('\n'), vault, opts.isAllowed);

  const { stream, response } = await withRetry(() =>
    cloud.generateContentStream({ systemInstruction: CLOUD_SYSTEM, contents: turns.map(toContent) }),
  );
  const rehydrator = createRehydrator(vault);
  for await (const part of stream) yield rehydrator.push(part.text());
  yield rehydrator.flush();
  return { unknownAliases: [...rehydrator.unknown], inferenceSource: (await response).inferenceSource };
}
