import { describe, expect, it } from 'vitest';
import { detect, parseEntities } from './detector';

describe('detector', () => {
  it('drops malformed, unknown-type and hallucinated entities', () => {
    const json = JSON.stringify({ entities: [
      { text: 'Marie', type: 'PERSON' }, { text: 'Zed', type: 'PERSON' }, { text: 'Marie', type: 'ALIEN' }, { text: 7 },
    ] });
    expect(parseEntities(json, 'Marie called.')).toEqual([{ text: 'Marie', type: 'PERSON' }]);
    expect(parseEntities('not json', 'Marie')).toEqual([]);
  });
  it('merges model and regex results; works with regex only', async () => {
    const doc = 'Marie wrote from m@x.org';
    const gen = async () => '{"entities":[{"text":"Marie","type":"PERSON"}]}';
    expect((await detect(doc, gen)).map((e) => e.type).sort()).toEqual(['EMAIL', 'PERSON']);
    expect((await detect(doc, null)).map((e) => e.type)).toEqual(['EMAIL']);
  });
});
