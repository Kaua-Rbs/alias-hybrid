import { expect, it } from 'vitest';
import { mask } from '../core/mask';
import { Vault } from '../core/vault';
import { GATE_DOCS } from './gateDocs';

it('gold identifiers exist in their document, and a perfect detector scores 100%', () => {
  for (const doc of GATE_DOCS) {
    const vault = new Vault();
    for (const g of doc.gold) {
      expect(doc.text, `${doc.id}: ${g.text}`).toContain(g.text);
      vault.add(g.text, g.type);
    }
    const masked = mask(doc.text, vault);
    for (const g of doc.gold) expect(masked, `${doc.id}: ${g.text} survived masking`).not.toContain(g.text);
  }
});
