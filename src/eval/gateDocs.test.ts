import { expect, it } from 'vitest';
import { Vault } from '../core/vault';
import { GATE_DOCS } from './gateDocs';
import { residual } from './score';

it('gold identifiers exist in their document, and a perfect detector leaves nothing readable', () => {
  for (const doc of GATE_DOCS) {
    const vault = new Vault();
    for (const g of doc.gold) {
      expect(doc.text, `${doc.id}: ${g.text}`).toContain(g.text);
      vault.add(g.text, g.type);
    }
    expect(residual(doc.text, vault, doc.gold), doc.id).toEqual([]);
  }
});
