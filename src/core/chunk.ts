/** Splits text into overlapping windows of words so each fits the on-device context (9,216 tokens in + out). */
export function chunk(text: string, maxWords = 1000, overlap = 100): string[] {
  const tokens = text.split(/(\s+)/); // words at even indexes, whitespace at odd: joins back losslessly
  const words = Math.ceil(tokens.length / 2);
  if (words <= maxWords) return [text];
  const chunks: string[] = [];
  for (let start = 0; start < words; start += maxWords - overlap) {
    chunks.push(tokens.slice(start * 2, (start + maxWords) * 2 - 1).join(''));
    if (start + maxWords >= words) break;
  }
  return chunks;
}
