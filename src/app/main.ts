import { askCloud } from '../ai/cloudGate';
import { contextPrompt, parseContext, type ContextCheck } from '../ai/context';
import { detect } from '../ai/detector';
import { contextChecker, detector, deviceAvailability, localTask } from '../ai/models';
import { TASK_LABELS, taskPrompt } from '../ai/tasks';
import { LeakError } from '../core/leakcheck';
import { mask, wholeWordRegex } from '../core/mask';
import { decide } from '../core/policy/engine';
import { DEFAULT_POLICY, TASKS, type Decision, type Route, type Task } from '../core/policy/types';
import { estimateTokens, type Entity, type EntityType } from '../core/types';
import { Vault } from '../core/vault';
import { watchPolicy } from '../firebase/policy';
import { SAMPLES } from './samples';
import './style.css';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const secs = (t0: number) => ((performance.now() - t0) / 1000).toFixed(1);

const s = {
  phase: 'edit' as 'edit' | 'scanning' | 'review',
  text: '',
  entities: [] as Entity[],
  excluded: new Set<string>(), // strings the user marked as "not an identifier"
  context: null as ContextCheck | null,
  contextBusy: false,
  contextStale: false,
  generalised: new Map<string, string>(), // clue phrase -> safer phrase, applied to outbound text
  kept: new Set<string>(), // clues the user chose to keep as written
  locked: false,
  task: 'summarise' as Task,
  policy: DEFAULT_POLICY,
  device: 'unavailable' as Awaited<ReturnType<typeof deviceAvailability>>,
  running: false,
};
const deviceReady = () => s.device === 'available';

// ---------- derived state ----------

function buildVault(): Vault {
  const v = new Vault(s.excluded);
  for (const e of s.entities) if (!s.excluded.has(e.text) && s.policy.entities[e.type] !== 'keep') v.add(e.text, e.type);
  return v;
}

/** Exactly the text the cloud would receive for the document. */
function outbound(v: Vault): string {
  let text = mask(s.text, v);
  for (const [from, to] of s.generalised) text = text.split(from).join(to);
  return text;
}

const openClues = () => (s.context?.clues ?? []).filter((c) => !s.generalised.has(c.text) && !s.kept.has(c.text));

/** A clue that still blocks the cloud. After any change, a high-risk verdict holds until the device re-checks. */
const blockingClue = () => openClues()[0]?.text ?? (s.contextStale ? s.context?.clues[0]?.text : undefined);

function decision(v: Vault, masked: string): Decision {
  const types = new Set(s.entities.filter((e) => !s.excluded.has(e.text)).map((e) => e.type));
  return decide(
    {
      deviceAvailable: deviceReady(),
      online: navigator.onLine,
      locked: s.locked,
      task: s.task,
      entityTypes: [...types],
      maskedCount: v.size,
      tokens: estimateTokens(masked),
      contextRisk: s.context?.risk ?? 'unknown',
      openClue: blockingClue(),
    },
    s.policy,
  );
}

// ---------- rendering ----------

const DEVICE_LABEL = {
  available: ['ok', 'On-device model ready'],
  downloadable: ['warn', 'On-device model not downloaded'],
  downloading: ['warn', 'Downloading on-device model…'],
  unavailable: ['bad', 'No on-device model: reduced protection'],
} as const;

const ROUTE_LABEL: Record<Route, string> = {
  local: 'On this device',
  'masked-cloud': 'Masked, then cloud',
  reduced: 'Pattern-masked, then cloud',
  refuse: 'Not run',
};

function render() {
  document.body.dataset.phase = s.phase;
  const [tone, label] = DEVICE_LABEL[s.device];
  $('device').className = `pill ${tone}`;
  $('device').textContent = label;
  $('device').title = s.device === 'unavailable' ? 'Use Chrome on desktop with the on-device model (Gemini Nano) enabled.' : '';
  $('prepare').hidden = s.device !== 'downloadable';
  $('policyInfo').textContent = `Policy “${s.policy.pack}” (Remote Config) · context risk → ${s.policy.contextRisk}`;
  $('scan').toggleAttribute('disabled', s.phase === 'scanning');
  $('scanHelp').hidden = s.phase !== 'edit' || s.device !== 'unavailable';
  renderTasks();

  if (s.phase !== 'review') {
    $('route').innerHTML = '';
    $<HTMLButtonElement>('run').disabled = true;
    $('run').textContent = s.phase === 'scanning' ? 'Scanning…' : 'Scan a document first';
    return;
  }
  const v = buildVault();
  const masked = outbound(v);
  const d = decision(v, masked);
  renderSource(v);
  renderOutbound(v, masked, d);
  renderContext();
  renderRoute(d);
}

function renderTasks() {
  $('tasks').replaceChildren(
    ...TASKS.map((t) => {
      const b = document.createElement('button');
      b.textContent = TASK_LABELS[t];
      b.className = `task${t === s.task ? ' on' : ''}`;
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(t === s.task));
      b.onclick = () => {
        s.task = t;
        $('question').hidden = t !== 'ask';
        render();
      };
      return b;
    }),
  );
}

/** The raw document with every hidden string highlighted. Click a highlight to unmask or re-mask it. */
function renderSource(v: Vault) {
  const alias = new Map(v.entries());
  const re = wholeWordRegex([...alias.keys(), ...s.excluded]);
  const box = $('source');
  box.replaceChildren();
  let last = 0;
  for (const m of re ? s.text.matchAll(re) : []) {
    box.append(s.text.slice(last, m.index));
    const a = alias.get(m[0]);
    const chip = document.createElement('span');
    chip.className = a ? `chip t-${a.slice(2, a.lastIndexOf('_'))}` : 'chip off';
    chip.textContent = m[0];
    chip.dataset.text = m[0];
    chip.title = a ? `Hidden as ${a}. Click if this is not an identifier.` : 'Not hidden. Click to hide it again.';
    chip.tabIndex = 0;
    chip.setAttribute('role', 'button');
    box.append(chip);
    last = m.index + m[0].length;
  }
  box.append(s.text.slice(last));
}

function renderOutbound(v: Vault, masked: string, d: Decision) {
  const sends = d.route === 'masked-cloud' || d.route === 'reduced';
  $('outScope').textContent = sends ? 'Masked text only' : 'Nothing is sent';
  $('outScope').className = `scope ${sends ? 'cloud' : 'local'}`;
  $('outSummary').innerHTML = `<strong>${v.size}</strong> identifier${v.size === 1 ? '' : 's'} held on this device · about ${estimateTokens(masked)} tokens of masked text${
    sends ? ' would be sent for this task.' : '. <strong>For this task, nothing leaves the device.</strong>'
  }`;
  let html = esc(masked);
  for (const c of openClues()) html = html.split(esc(c.text)).join(`<mark class="clue">${esc(c.text)}</mark>`);
  html = html.replace(/\[\[([A-Z_]+)_\d+\]\]/g, (m, type: string) => `<span class="alias t-${type}">${m}</span>`);
  $('outbound').innerHTML = html;
  $('outbound').classList.toggle('dim', !sends);
}

function renderContext() {
  const box = $('context');
  if (!deviceReady()) {
    box.innerHTML = '<p class="risk r-unknown">Context check needs the on-device model. Read the masked text yourself: could a coworker still tell who this is?</p>';
    return;
  }
  if (s.contextBusy || !s.context) {
    box.innerHTML = '<p class="risk r-unknown">Checking on this device whether context still points to someone…</p>';
    return;
  }
  const { risk, clues } = s.context;
  const label = { low: 'Low', medium: 'Medium', high: 'High' }[risk];
  box.innerHTML = `<p class="risk r-${risk}"><strong>${label} re-identification risk from context.</strong> ${
    clues.length ? 'Names are hidden, but these phrases can still point to a person:' : 'No identifying context found.'
  }${s.contextStale ? ' <button class="link" data-act="recheck">Masking changed: check again</button>' : ''}</p>`;
  const list = document.createElement('ul');
  list.className = 'clues';
  const item = (html: string, clue: string, actionsHtml: string) => {
    const li = document.createElement('li');
    li.innerHTML = html;
    const actions = document.createElement('span');
    actions.className = 'clue-actions';
    actions.dataset.clue = clue;
    actions.innerHTML = actionsHtml;
    li.append(actions);
    list.append(li);
  };
  for (const c of clues.filter((c) => !s.generalised.has(c.text))) {
    item(
      `<q>${esc(c.text)}</q> <span class="kind">${c.kind}${c.why ? ` · ${esc(c.why)}` : ''}</span>`,
      c.text,
      s.kept.has(c.text)
        ? 'Kept as written <button class="link" data-act="undo">Undo</button>'
        : [...s.generalised.values()].some((to) => to.includes(c.text)) // already a rewrite: no rewrite chains
          ? '<button class="ghost" data-act="keep">Keep</button>'
          : '<button data-act="generalise">Generalise</button> <button class="ghost" data-act="keep">Keep</button>',
    );
  }
  // Rewrites stay listed after a re-check replaces the clues, so the user can always see and undo them.
  for (const [from, to] of s.generalised)
    item(`<span class="kind">Rewritten on this device</span> <q>${esc(from)}</q> → <q>${esc(to)}</q>`, from, '<button class="link" data-act="undo">Undo</button>');
  if (list.children.length) box.append(list);
}

function renderRoute(d: Decision) {
  $('route').className = `route r-${d.route}`;
  $('route').innerHTML = `<div class="route-head"><span class="badge">${ROUTE_LABEL[d.route]}</span><span class="rule" title="Policy rule that decided">${d.ruleId}</span></div><p>${esc(d.reason)}</p>`;
  const run = $<HTMLButtonElement>('run');
  run.disabled = s.running || d.route === 'refuse';
  run.textContent = s.running
    ? 'Running…'
    : d.route === 'refuse'
      ? 'Cannot run'
      : d.route === 'local'
        ? 'Run on this device'
        : 'Approve and send masked text';
}

/** Minimal, escaped Markdown for model answers: headings, bullets, bold. */
function md(t: string): string {
  return esc(t)
    .split('\n')
    .map((line) => {
      const h = line.match(/^#{1,4}\s+(.*)/);
      if (h) return `<h4>${h[1]}</h4>`;
      if (/^\s*([-*•]|\d+[.)])\s+/.test(line)) return `<p class="li">${line.replace(/^\s*[-*]\s+/, '• ')}</p>`;
      return line.trim() ? `<p>${line}</p>` : '';
    })
    .join('')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
}

// ---------- actions ----------

const setStatus = (msg: string) => ($('scanStatus').textContent = msg);

function reviewHint() {
  if (!deviceReady())
    return 'Pattern scan only. Select and hide names, health details and other identifiers you find.';
  return 'Check the highlights. Click one if it is not an identifier. Select anything that was missed and press “Hide selected text”.';
}

async function scan() {
  s.text = $<HTMLTextAreaElement>('input').value.trim();
  if (!s.text) return setStatus('Paste a document or pick a sample first.');
  Object.assign(s, { phase: 'scanning', context: null, contextStale: false });
  s.excluded.clear();
  s.generalised.clear();
  s.kept.clear();
  clearAnswer();
  render();
  const t0 = performance.now();
  try {
    const generate = deviceReady() ? async (p: string) => (await detector.generateContent(p)).response.text() : null;
    s.entities = await detect(s.text, generate, (done, total) => setStatus(`Finding identifiers on this device… part ${done} of ${total}`));
  } catch (e) {
    s.phase = 'edit';
    render();
    return setStatus(`Scan failed on this device: ${(e as Error).message}`);
  }
  s.phase = 'review';
  setStatus(`Found ${s.entities.length} identifiers in ${secs(t0)} s, on this device. ${reviewHint()}`);
  render();
  await checkContext();
}

async function checkContext() {
  if (!deviceReady()) return;
  s.contextBusy = true;
  render();
  const masked = outbound(buildVault());
  try {
    s.context = parseContext((await contextChecker.generateContent(contextPrompt(masked))).response.text(), masked);
  } catch {
    s.context = { risk: 'medium', clues: [] }; // the check failed: never claim the text is safe
  }
  s.contextBusy = false;
  s.contextStale = false;
  render();
}

const normalise = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

async function generalise(clue: string) {
  const prompt = `A phrase in a workplace report can identify a person from context. Rewrite it so it fits many people:
drop what makes it unique (only, first, new), exact shifts, exact dates and times, specific sites or teams.
Keep any [[...]] tokens exactly as they are. Reply with the rewritten phrase only.

Examples:
"the only forklift driver on the night shift" -> "a warehouse employee"
"came back from a six-month secondment to the Lyon office on 3 March" -> "had recently returned to the site"
"on 10 March, at around 2am" -> "one night in March"
"the new payroll lead" -> "a member of the finance staff"

Phrase: "${clue}"`;
  try {
    const raw = (await localTask.generateContent(prompt)).response.text().trim().split('\n')[0] ?? '';
    const out = raw.replace(/^.*->\s*/, '').replace(/^["“'*]+|["”'*.]+$/g, '').trim();
    if (!out || normalise(out).includes(normalise(clue)) || normalise(clue) === normalise(out))
      setStatus(`The device could not make “${clue}” less specific. Edit the text, or keep the case on this device.`);
    else s.generalised.set(clue, out);
  } catch (e) {
    setStatus(`Could not generalise on this device: ${(e as Error).message}`);
  }
  await checkContext(); // the device confirms the new text before the route may change
}

function clearAnswer() {
  $('answer').innerHTML = '';
  $('answerMeta').textContent = '';
}

async function run() {
  const v = buildVault();
  const masked = outbound(v);
  const d = decision(v, masked);
  if (d.route === 'refuse') return;
  const question = $<HTMLInputElement>('question').value.trim();
  if (s.task === 'ask' && !question) return setStatus('Type your question first.');
  s.running = true;
  clearAnswer();
  render();
  const t0 = performance.now();
  let text = '';
  const show = (chunk: string) => {
    text += chunk;
    $('answer').innerHTML = md(text);
  };
  try {
    if (d.route === 'local') {
      const { stream, response } = await localTask.generateContentStream(taskPrompt(s.task, s.text, question));
      for await (const c of stream) show(c.text());
      const source = (await response).inferenceSource;
      $('answerMeta').textContent = `${source === 'on_device' ? 'Ran on this device' : `Ran: ${source}`} · ${secs(t0)} s · nothing was sent.`;
    } else {
      const gen = askCloud(taskPrompt(s.task, masked, mask(question, v)), v, { isAllowed: (e) => s.excluded.has(e.text) });
      let r = await gen.next();
      for (; !r.done; r = await gen.next()) show(r.value);
      const { inferenceSource, unknownAliases } = r.value;
      $('answerMeta').textContent = `${inferenceSource === 'in_cloud' ? 'Ran in the cloud' : `Ran: ${inferenceSource}`} · ${secs(t0)} s · ${v.size} identifiers withheld, names restored on this device.${
        unknownAliases.length ? ` Unknown tokens in the answer: ${unknownAliases.join(', ')}.` : ''
      }`;
    }
  } catch (e) {
    $('answerMeta').textContent =
      e instanceof LeakError
        ? `Blocked before sending: ${e.leaks.join(', ')} would have left the device. Hide them, or click them in the document to confirm they are not identifiers.`
        : `Failed: ${(e as Error).message}`;
  }
  s.running = false;
  render();
}

// ---------- wiring ----------

$('samples').replaceChildren(
  ...SAMPLES.map((sample) => {
    const b = document.createElement('button');
    b.className = 'sample';
    b.innerHTML = `<strong>${esc(sample.label)}</strong><span>${esc(sample.hint)}</span>`;
    b.onclick = () => {
      $<HTMLTextAreaElement>('input').value = sample.text;
      s.phase = 'edit';
      s.locked = false;
      $<HTMLInputElement>('lock').checked = false;
      clearAnswer();
      setStatus('');
      render();
    };
    return b;
  }),
);

$('scan').onclick = scan;
$('edit').onclick = () => {
  s.phase = 'edit';
  setStatus('');
  render();
};
$('run').onclick = run;
$<HTMLInputElement>('lock').onchange = (e) => {
  s.locked = (e.target as HTMLInputElement).checked;
  render();
};

function toggleChip(target: EventTarget | null) {
  const text = (target as HTMLElement | null)?.closest<HTMLElement>('.chip')?.dataset.text;
  if (!text) return;
  if (s.excluded.has(text)) s.excluded.delete(text);
  else s.excluded.add(text);
  if (s.context) s.contextStale = true;
  render();
}
$('source').onclick = (e) => toggleChip(e.target);
$('source').onkeydown = (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    toggleChip(e.target);
  }
};

$('maskSel').onmousedown = (e) => e.preventDefault(); // keep the text selection when the button is pressed
$('maskSel').onclick = () => {
  const sel = window.getSelection()?.toString().trim() ?? '';
  if (sel.length < 2 || !s.text.includes(sel)) return setStatus('Select the missed text in the document first.');
  s.excluded.delete(sel);
  s.entities.push({ text: sel, type: $<HTMLSelectElement>('maskType').value as EntityType });
  if (s.context) s.contextStale = true;
  window.getSelection()?.removeAllRanges();
  render();
};

$('context').onclick = (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-act]');
  if (!btn) return;
  const clue = btn.closest<HTMLElement>('[data-clue]')?.dataset.clue ?? '';
  const act = btn.dataset.act;
  if (act === 'recheck') return void checkContext();
  if (act === 'generalise') {
    btn.disabled = true;
    btn.textContent = 'Generalising on device…';
    return void generalise(clue);
  }
  if (act === 'keep') s.kept.add(clue);
  if (act === 'undo') {
    if (s.generalised.delete(clue)) return void checkContext();
    s.kept.delete(clue);
  }
  render();
};

$('prepare').onclick = async () => {
  $<HTMLButtonElement>('prepare').disabled = true;
  try {
    await detector.initializeDeviceModel((p) => ($('device').textContent = `Downloading on-device model… ${Math.round(p * 100)}%`));
  } catch (e) {
    setStatus(`Download failed: ${(e as Error).message}`);
  }
  s.device = await deviceAvailability();
  render();
};

addEventListener('online', render);
addEventListener('offline', render);
watchPolicy((policy) => {
  s.policy = policy;
  render();
});
deviceAvailability().then((d) => {
  s.device = d;
  render();
});
render();
