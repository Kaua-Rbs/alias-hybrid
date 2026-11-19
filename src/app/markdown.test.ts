import { expect, it } from 'vitest';
import { md } from './markdown';

it('renders tables, rules and bold, escapes HTML and drops stray markers', () => {
  const html = md('**Parties**\n\n| Party | Role |\n| :--- | :--- |\n| Lena <b> | Witness |\n---\n**');
  expect(html).toBe('<p><strong>Parties</strong></p><div class="table-wrap"><table><thead><tr><th scope="col">Party</th><th scope="col">Role</th></tr></thead>'
    + '<tbody><tr><td>Lena &#60;b&#62;</td><td>Witness</td></tr></tbody></table></div><hr>');
});
