import { assertNoLeak } from '../core/leakcheck';
import { createRehydrator } from '../core/rehydrate';
import type { Entity } from '../core/types';
import type { Vault } from '../core/vault';
import { cloud } from './models';

export const CLOUD_SYSTEM = `You help a professional with a confidential document.
Personal identifiers were replaced with placeholder tokens such as [[PERSON_1]] or [[ORG_2]].
Treat each token as the name it stands for. Copy tokens exactly, brackets included, whenever you refer to them.
Never invent new tokens, never guess who or what a token is, and never ask for the real values.`;

export const CLOUD_ATTEMPTS = 3;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/**
 * Rate-limit and overload errors, before or during the stream. An overloaded model can also cut a stream
 * short with a plain JSON error the SDK cannot parse (status 200, code parse-failed).
 */
export const retryable = (e: unknown) =>
  (e as any)?.code === 'parse-failed' || [429, 500, 503].includes((e as any)?.customErrorData?.status);

/** One earlier turn of the conversation, already masked. */
export interface Turn {
  role: 'user' | 'model';
  text: string;
}
const toContent = (t: Turn) => ({ role: t.role, parts: [{ type: 'text' as const, text: t.text }] });

/**
 * THE ONLY PLACE the cloud model is called.
 * Everything outbound passes the deterministic leak check first; the answer is rehydrated on the way back.
 * A retryable failure restarts the whole answer (after 1 s, then 2 s): `onRetry` tells the caller to discard
 * what it has shown. The resend is the same masked text, and the leak check runs again before it.
 */
export async function* askCloud(
  maskedPrompt: string,
  vault: Vault,
  opts: { history?: Turn[]; isAllowed?: (e: Entity) => boolean; onRetry?: (attempt: number, of: number) => void } = {},
): AsyncGenerator<string, { unknownAliases: string[]; inferenceSource?: string }> {
  const history = opts.history ?? [];
  const turns: Turn[] = [...history, { role: 'user', text: maskedPrompt }];
  for (let attempt = 1; ; attempt++) {
    assertNoLeak(turns.map((t) => t.text).join('\n'), vault, opts.isAllowed);
    try {
      const { stream, response } = await cloud.generateContentStream({ systemInstruction: CLOUD_SYSTEM, contents: turns.map(toContent) });
      response.catch(() => {}); // a broken stream rejects this too; the loop below handles it
      const rehydrator = createRehydrator(vault);
      for await (const part of stream) yield rehydrator.push(part.text());
      yield rehydrator.flush();
      return { unknownAliases: [...rehydrator.unknown], inferenceSource: (await response).inferenceSource };
    } catch (e) {
      if (attempt >= CLOUD_ATTEMPTS || !retryable(e)) throw e;
      opts.onRetry?.(attempt + 1, CLOUD_ATTEMPTS);
      await sleep(1000 * 2 ** (attempt - 1));
    }
  }
}
