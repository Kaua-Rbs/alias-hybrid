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
  it('drops dates, times and amounts the model mislabels, but never a person', () => {
    const doc = 'On 10 March at 2am June paid £400 at 12 Mill Lane in March 2026.';
    const json = JSON.stringify({ entities: [
      { text: '10 March', type: 'ADDRESS' }, { text: 'On 10 March', type: 'ADDRESS' }, { text: '2am', type: 'ID_NUMBER' },
      { text: '£400', type: 'ID_NUMBER' }, { text: 'in March 2026', type: 'ADDRESS' }, { text: 'March 2026', type: 'ADDRESS' }, { text: 'June', type: 'PERSON' },
      { text: '12 Mill Lane', type: 'ADDRESS' },
    ] });
    expect(parseEntities(json, doc).map((e) => e.text)).toEqual(['June', '12 Mill Lane']);
  });
  it('merges model and regex results; works with regex only', async () => {
    const doc = 'Marie wrote from m@x.org';
    const gen = async () => '{"entities":[{"text":"Marie","type":"PERSON"}]}';
    expect((await detect(doc, gen)).map((e) => e.type).sort()).toEqual(['EMAIL', 'PERSON']);
    expect((await detect(doc, null)).map((e) => e.type)).toEqual(['EMAIL']);
  });
});
