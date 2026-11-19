import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LeakError } from '../core/leakcheck';
import { Vault } from '../core/vault';

const generateContentStream = vi.fn();
vi.mock('./models', () => ({ cloud: { generateContentStream: (...a: unknown[]) => generateContentStream(...a) } }));
const { askCloud } = await import('./cloudGate');

const parseFailed = Object.assign(new Error('AI: Failed to parse stream (AI/parse-failed)'), { code: 'parse-failed' });
/** A stream that yields `chunks`, then fails with `error` if given. */
function reply(chunks: string[], error?: Error) {
  async function* stream() {
    for (const c of chunks) yield { text: () => c };
    if (error) throw error;
  }
  const response = error ? Promise.reject(error) : Promise.resolve({ inferenceSource: 'in_cloud' });
  return Promise.resolve({ stream: stream(), response });
}

async function collect(gen: AsyncGenerator<string, unknown>) {
  const out: string[] = [];
  let r = await gen.next();
  for (; !r.done; r = await gen.next()) out.push(r.value);
  return { out, result: r.value };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  generateContentStream.mockReset();
});

it('restarts a stream cut off mid-answer and tells the caller to discard the partial text', async () => {
  const v = new Vault();
  v.add('Marie Dupont', 'PERSON');
  generateContentStream.mockReturnValueOnce(reply(['Half an ans'], parseFailed)).mockReturnValueOnce(reply(['[[PERSON_1]] reported it.']));
  const retries: string[] = [];
  const run = collect(askCloud('Summarise [[PERSON_1]]', v, { onRetry: (n, of) => retries.push(`${n}/${of}`) }));
  await vi.runAllTimersAsync();
  const { out, result } = await run;
  expect(retries).toEqual(['2/3']);
  expect(out.join('').endsWith('Marie Dupont reported it.')).toBe(true);
  expect(result).toEqual({ unknownAliases: [], inferenceSource: 'in_cloud' });
  expect(generateContentStream).toHaveBeenCalledTimes(2);
});

it('gives up after three attempts and does not retry other errors', async () => {
  generateContentStream.mockImplementation(() => reply([], parseFailed));
  const run = collect(askCloud('x', new Vault())).catch((e) => e);
  await vi.runAllTimersAsync();
  expect(await run).toBe(parseFailed);
  expect(generateContentStream).toHaveBeenCalledTimes(3);

  generateContentStream.mockReset().mockImplementation(() => Promise.reject(Object.assign(new Error('bad'), { customErrorData: { status: 400 } })));
  await expect(collect(askCloud('x', new Vault()))).rejects.toThrow('bad');
  expect(generateContentStream).toHaveBeenCalledTimes(1);
});

it('runs the leak check before any call', async () => {
  const v = new Vault();
  v.add('Marie Dupont', 'PERSON');
  await expect(collect(askCloud('Marie Dupont said', v))).rejects.toBeInstanceOf(LeakError);
  expect(generateContentStream).not.toHaveBeenCalled();
});
