const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Minimal, escaped Markdown for model answers: headings, bullets, bold, rules and tables. */
export function md(t: string): string {
  const out: string[] = [];
  let table: string[][] = [];
  const cells = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  const flush = () => {
    if (!table.length) return;
    const [head, ...rows] = table;
    out.push(`<div class="table-wrap"><table><thead><tr>${head!.map((c) => `<th scope="col">${c}</th>`).join('')}</tr></thead><tbody>${
      rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
    table = [];
  };
  for (const line of esc(t).split('\n')) {
    if (/^\s*\|.*\|\s*$/.test(line)) {
      if (!/^[\s|:-]+$/.test(line)) table.push(cells(line)); // skip the |---|---| separator
      continue;
    }
    flush();
    const h = line.match(/^#{1,4}\s+(.*)/);
    if (h) out.push(`<h4>${h[1]}</h4>`);
    else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) out.push('<hr>');
    else if (/^\s*([-*•]|\d+[.)])\s+/.test(line)) out.push(`<p class="li">${line.replace(/^\s*[-*]\s+/, '• ')}</p>`);
    else if (line.trim()) out.push(`<p>${line}</p>`);
  }
  flush();
  return out.join('').replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*\*/g, '').replace(/<p>\s*<\/p>/g, '');
}
