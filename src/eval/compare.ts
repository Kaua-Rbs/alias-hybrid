import { askCloud } from '../ai/cloudGate';
import { detector, deviceAvailability, localTask } from '../ai/models';
import { taskPrompt } from '../ai/tasks';
import { mask, wholeWordRegex } from '../core/mask';
import { Vault } from '../core/vault';
import { scanForBenchmark } from './benchmark';
import { comparisonCase, isRedactedCase } from './comparisonCase';
import '../app/style.css';
import './evaluation.css';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const editor = $<HTMLTextAreaElement>('redaction');
const manual = $<HTMLButtonElement>('manual');
const assisted = $<HTMLButtonElement>('assisted');
const generate = $<HTMLButtonElement>('generate');
const reveal = $<HTMLButtonElement>('reveal');
const briefs = $('briefs');
const vault = new Vault();
for (const name of comparisonCase.people) vault.add(name, 'PERSON');
const masked = mask(comparisonCase.text, vault);
$('case').textContent = comparisonCase.text;
$('outbound').textContent = masked;

let ready = false;
let trial: { mode: 'Manual' | 'Assisted'; start: number } | null = null;
const completed = new Set<string>();
function updateControls() {
  manual.disabled = !!trial || completed.has('Manual');
  assisted.disabled = !!trial || !ready || completed.has('Assisted');
  $('trial').hidden = !trial;
}

void deviceAvailability().then((status) => {
  ready = status === 'available';
  $('model-status').textContent = ready ? 'On-device model ready.' : 'Open Alias and prepare the on-device model, then reload this page.';
  generate.disabled = !ready;
  updateControls();
}).catch(() => {
  $('model-status').textContent = 'Could not check model availability. Reload to try again.';
  updateControls();
});

async function startTrial(mode: 'Manual' | 'Assisted') {
  const current = { mode, start: performance.now() };
  trial = current;
  editor.value = '';
  $<HTMLButtonElement>('finish').disabled = true;
  updateControls();
  $('timing').textContent = mode === 'Assisted' ? 'Scanning the case on this device…' : 'Manual timer running.';
  try {
    let text = comparisonCase.text;
    if (mode === 'Assisted') {
      const { vault: detected } = await scanForBenchmark(text, async (prompt) => (await detector.generateContent(prompt)).response.text());
      text = mask(text, detected);
    }
    if (trial !== current) return;
    editor.value = text;
    editor.focus();
    $<HTMLButtonElement>('finish').disabled = false;
    $('timing').textContent = `${mode} timer running.`;
  } catch {
    if (trial !== current) return;
    trial = null;
    $('timing').textContent = 'The on-device scan failed. Try the assisted trial again.';
    updateControls();
  }
}
const nameParts = comparisonCase.people.flatMap((name) => name.split(' '));
const namePattern = new RegExp(wholeWordRegex(nameParts)!.source, 'giu');
manual.onclick = () => void startTrial('Manual');
assisted.onclick = () => void startTrial('Assisted');
$('cancel').onclick = () => {
  trial = null;
  $('timing').textContent = 'Trial cancelled.';
  updateControls();
};
$('finish').onclick = () => {
  if (!trial) return;
  const text = editor.value.trim();
  const residual = [...text.matchAll(namePattern)].length;
  if (!text || residual) {
    $('timing').textContent = text ? `${residual} name occurrences still visible. Review before finishing.` : 'Keep the case text and replace its names.';
    return;
  }
  if (!isRedactedCase(text)) {
    $('timing').textContent = 'Keep the original wording and use a distinct, consistent token such as [[PERSON_1]] for each name.';
    return;
  }
  const item = document.createElement('li');
  item.textContent = `${trial.mode} · ${((performance.now() - trial.start) / 1000).toFixed(1)} s`;
  $('times').append(item);
  completed.add(trial.mode);
  trial = null;
  $('timing').textContent = '';
  updateControls();
};

type Brief = { source: 'On-device' | 'Masked cloud'; text: string };

generate.onclick = async () => {
  generate.disabled = true;
  briefs.hidden = reveal.hidden = reveal.disabled = true;
  briefs.replaceChildren();
  $('revealed').textContent = '';
  $('generation').textContent = 'Generating both briefs…';
  try {
    const local = (await localTask.generateContent(taskPrompt('summarise', comparisonCase.text))).response.text();
    let cloud = '';
    const stream = askCloud(taskPrompt('summarise', masked), vault);
    for (let chunk = await stream.next(); !chunk.done; chunk = await stream.next()) cloud += chunk.value;
    const results: Brief[] = [{ source: 'On-device', text: local }, { source: 'Masked cloud', text: cloud }];
    if (crypto.getRandomValues(new Uint8Array(1))[0]! < 128) results.reverse();
    const scores = results.map((result, index) => {
      const label = index === 0 ? 'Brief A' : 'Brief B';
      const article = document.createElement('article');
      const title = document.createElement('h3');
      title.textContent = label;
      const answer = document.createElement('div');
      answer.className = 'doc brief-text';
      answer.textContent = result.text;
      const fieldset = document.createElement('fieldset');
      const legend = document.createElement('legend');
      legend.textContent = `${label} checklist`;
      fieldset.append(legend);
      const checks = comparisonCase.checklist.map((criterion, i) => {
        const row = document.createElement('label');
        const select = document.createElement('select');
        select.add(new Option('Unscored', ''));
        select.add(new Option('Yes', 'yes'));
        select.add(new Option('No', 'no'));
        row.append(select, `${i + 1}. ${criterion}`);
        fieldset.append(row);
        return select;
      });
      article.append(title, answer, fieldset);
      briefs.append(article);
      return { label, checks, source: result.source };
    });
    briefs.onchange = () => {
      reveal.disabled = scores.some(({ checks }) => checks.some((check) => !check.value));
    };
    reveal.onclick = () => {
      for (const { checks } of scores) for (const check of checks) check.disabled = true;
      $('revealed').textContent = scores.map(({ label, source, checks }) =>
        `${label} · ${source} · ${checks.filter((check) => check.value === 'yes').length}/${checks.length}`,
      ).join(' | ');
      reveal.disabled = true;
    };
    briefs.hidden = reveal.hidden = false;
    $('generation').textContent = 'Score each brief before revealing where it ran.';
  } catch (error) {
    $('generation').textContent = `Comparison failed: ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    generate.disabled = false;
  }
};
