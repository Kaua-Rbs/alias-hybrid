import { askCloud } from '../ai/cloudGate';
import { contextPrompt, parseContext, type ContextCheck } from '../ai/context';
import { detect } from '../ai/detector';
import { contextChecker, detector, deviceAvailability, localTask } from '../ai/models';
import { TASK_LABELS, taskPrompt } from '../ai/tasks';
import { LeakError } from '../core/leakcheck';
import { mask, wholeWordRegex } from '../core/mask';
import { decide } from '../core/policy/engine';
import { readableSuspects } from '../core/readable';
import { DEFAULT_POLICY, TASKS, type Decision, type Route, type Task } from '../core/policy/types';
import { estimateTokens, type Entity, type EntityType } from '../core/types';
import { Vault } from '../core/vault';
import { watchPolicy } from '../firebase/policy';
import { appendRequest, listRequests, withheldByType } from './ledger';
import { md } from './markdown';
import { SAMPLES } from './samples';
import './style.css';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const secs = (t0: number) => ((performance.now() - t0) / 1000).toFixed(1);

const answerPreview = $('answer');
const answerContent = $('answerContent');
const expandAnswer = $('expandAnswer');
const resultReader = $<HTMLDialogElement>('resultReader');

const s = {
  phase: 'edit' as 'edit' | 'scanning' | 'review',
  text: '',
  entities: [] as Entity[],
  excluded: new Set<string>(), // strings the user marked as "not an identifier"
  contextReview: null as { text: string; result: ContextCheck | 'checking' | 'failed' } | null,
  generalised: new Map<string, string>(), // clue phrase -> safer phrase, applied to outbound text
  kept: new Set<string>(), // clues the user chose to keep as written
  dismissed: new Set<string>(), // readable strings the user confirmed are not identifiers
  locked: false,
  task: 'summarise' as Task,
  policy: DEFAULT_POLICY,
  device: 'checking' as Awaited<ReturnType<typeof deviceAvailability>> | 'checking' | 'check-failed',
  running: false,
  answer: '', // the last completed answer, names restored
  scanSeconds: '',
  caseLabel: '', // sample name, or empty for pasted text
  releasedAt: '',
  lastRun: '', // route, task and preview of the last completed run, to tell a repeat send from a new one
};
const deviceReady = () => s.device === 'available';
const devicePending = () => !deviceReady() && s.device !== 'unavailable';
const contextResult = () => {
  const result = s.contextReview?.result;
  return typeof result === 'object' ? result : null;
};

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

const questionInput = () => $<HTMLInputElement>('question').value.trim();
const maskedQuestion = (v: Vault) => s.task === 'ask' ? mask(questionInput(), v) : '';
const reviewText = (document: string, question: string) => question ? `Question: ${question}\n\n${document}` : document;
const openClues = () => (contextResult()?.clues ?? []).filter((c) => !s.generalised.has(c.text) && !s.kept.has(c.text));
const sendsToCloud = (d: Decision) => d.route === 'masked-cloud' || d.route === 'reduced';
const suspects = (v: Vault, preview: string) => readableSuspects(preview, v, new Set([...s.dismissed, ...s.excluded]));

const CHECK_CONTEXT = 'Check context before sending';
function approvalHold(d: Decision, preview: string, v: Vault): string | null {
  if (!sendsToCloud(d)) return null;
  const readable = suspects(v, preview).length;
  if (readable) return `Resolve ${readable} readable name${readable === 1 ? '' : 's'} first`;
  if (devicePending()) return 'Wait for the on-device model';
  if (!deviceReady()) return null;
  if (s.contextReview?.result === 'checking') return 'Checking context…';
  if (s.contextReview?.text !== preview) return CHECK_CONTEXT;
  return s.contextReview.result === 'failed' ? 'Context check failed' : null;
}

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
      contextRisk: contextResult()?.risk ?? 'unknown',
      openClue: openClues()[0]?.text,
    },
    s.policy,
  );
}

// ---------- rendering ----------

const DEVICE_LABEL = {
  checking: ['warn', 'Checking on-device model…'],
  'check-failed': ['bad', 'Could not check the on-device model'],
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
  $('prepare').hidden = s.device !== 'downloadable' && s.device !== 'check-failed';
  $('prepare').textContent = s.device === 'check-failed' ? 'Retry model check' : 'Download on-device model';
  $('policyInfo').textContent = `Routing policy “${s.policy.pack}”, from Remote Config. Identifying context ${
    s.policy.contextRisk === 'local' ? 'keeps a case on this device' : 'shows a warning'}.`;
  $('scan').toggleAttribute('disabled', s.phase === 'scanning' || devicePending());
  $('scan').textContent = devicePending() && s.device !== 'check-failed' ? 'Waiting for the on-device model…' : 'Scan for identifiers';
  for (const sample of $('samples').querySelectorAll('button')) sample.disabled = s.phase === 'scanning';
  $('scanHelp').hidden = s.phase !== 'edit' || s.device !== 'unavailable';

  if (s.phase !== 'review') {
    $('caseLabel').hidden = true;
    shownRoute = '';
    shownTokens = new Map();
    $('route').innerHTML = '';
    delete $('route').dataset.html;
    $<HTMLButtonElement>('run').disabled = true;
    $('run').textContent = s.phase === 'scanning' ? 'Scanning…' : 'Scan a document first';
    return;
  }
  const v = buildVault();
  renderSource(v);
  renderReview(v);
  const words = s.text.split(/\s+/).filter(Boolean).length;
  $('caseLabel').hidden = false;
  $('caseLabel').textContent = `${s.caseLabel || 'Pasted case'} · ${words} words${s.caseLabel ? ' · fictional' : ''}`;
  $('reviewStatus').textContent = `${v.size} identifier${v.size === 1 ? '' : 's'} hidden${
    s.scanSeconds ? ` · scanned in ${s.scanSeconds} s on this device` : ''}. ${reviewHint()}`;
}

function renderReview(v: Vault) {
  const document = outbound(v);
  const preview = reviewText(document, maskedQuestion(v));
  const d = decision(v, preview);
  const hold = approvalHold(d, preview, v);
  renderOutbound(v, preview, d, hold);
  renderContext(document, preview, v);
  renderRoute(d, hold, preview, v);
}

function mountTasks() {
  $('tasks').replaceChildren(
    ...TASKS.map((t) => {
      const label = document.createElement('label');
      label.className = 'task';
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = 'task';
      input.checked = t === s.task;
      input.onchange = () => {
        s.task = t;
        $('questionField').hidden = t !== 'ask';
        render();
      };
      label.append(input, TASK_LABELS[t]);
      return label;
    }),
  );
}

/** The raw document with every hidden string highlighted. Click a highlight to unmask or re-mask it. */
function renderSource(v: Vault) {
  const alias = new Map(v.entries());
  const re = wholeWordRegex([...alias.keys(), ...s.excluded]);
  const box = $('source');
  const active = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('#source .chip');
  box.replaceChildren();
  let focus: HTMLElement | undefined;
  let last = 0;
  for (const m of re ? s.text.matchAll(re) : []) {
    box.append(s.text.slice(last, m.index));
    const a = alias.get(m[0]);
    const chip = document.createElement('span');
    chip.className = a ? `chip t-${a.slice(2, a.lastIndexOf('_'))}` : 'chip off';
    chip.textContent = m[0];
    chip.dataset.text = m[0];
    chip.dataset.offset = String(m.index);
    if (active?.dataset.offset === chip.dataset.offset) focus = chip;
    chip.title = a ? `Hidden as ${a}. Click if this is not an identifier.` : 'Not hidden. Click to hide it again.';
    chip.tabIndex = 0;
    chip.setAttribute('role', 'button');
    chip.setAttribute('aria-pressed', String(Boolean(a)));
    box.append(chip);
    last = m.index + m[0].length;
  }
  box.append(s.text.slice(last));
  focus?.focus({ preventScroll: true });
}

function renderOutbound(v: Vault, masked: string, d: Decision, hold: string | null) {
  const sends = sendsToCloud(d);
  $('outScope').textContent = sends ? 'Leaves this device' : 'Nothing is sent';
  $('outScope').className = `scope ${sends ? 'cloud' : 'local'}`;
  const done = s.lastRun === runKey(d, masked);
  const released = sends && done;
  const pressed = done && !$('stamp').classList.contains('landed'); // only the moment a run lands
  $('stamp').hidden = sends && !done;
  $('stamp').className = `stamp ${released ? 'released' : 'withheld'}${done ? ' landed' : ''}${pressed ? ' press' : ''}`;
  $('stamp').innerHTML = released
    ? `Released<small>${esc(s.releasedAt)} · masked copy</small>`
    : `Not sent<small>${done ? `Ran on this device · ${esc(s.releasedAt)}` : 'Stays on this device'}</small>`;
  const words = masked.split(/\s+/).filter(Boolean).length;
  $('outSummary').innerHTML = `<strong>${v.size}</strong> identifier${v.size === 1 ? '' : 's'} withheld on this device. ${
    sends ? `This copy, ${words} words, is what the cloud would receive.` : '<strong>For this task, nothing leaves the device.</strong>'
  }`;
  let html = esc(masked);
  if (s.contextReview?.text === masked) {
    for (const c of openClues()) html = html.split(esc(c.text)).join(`<mark class="clue">${esc(c.text)}</mark>`);
  }
  const readable = sends ? suspects(v, masked) : [];
  const re = wholeWordRegex(readable.map((r) => esc(r.text)));
  if (re) html = html.replace(re, (m) => `<mark class="readable">${m}</mark>`);
  // Bars ink in only where the mask just changed: tokens that appear more often than in the last render.
  const counts = new Map<string, number>();
  for (const [m] of masked.matchAll(/\[\[[A-Z_]+_\d+\]\]/g)) counts.set(m, (counts.get(m) ?? 0) + 1);
  const fresh = new Set([...counts].filter(([t, n]) => n > (shownTokens.get(t) ?? 0)).map(([t]) => t));
  shownTokens = counts;
  html = bars(html, v, fresh);
  $('outbound').innerHTML = html;
  $('readable').hidden = !readable.length;
  $('readable').innerHTML = readable.length
    ? `<p><strong>${readable.length} possible name${readable.length === 1 ? '' : 's'} still readable.</strong> Hide ${readable.length === 1 ? 'it' : 'each one'}, or confirm it is not an identifier.</p><ul>${readable
      .map((r) => `<li data-text="${esc(r.text)}"><q>${esc(r.text)}</q> <button data-act="hide">Hide as person</button> <button class="ghost" data-act="dismiss">Not an identifier</button></li>`)
      .join('')}</ul>`
    : '';
  $('outbound').classList.toggle('dim', !sends);
}

/** Each token becomes a labelled bar ("PERSON 2"); hovering decodes it, on this device only. Takes escaped HTML. */
let shownTokens = new Map<string, number>();
const bars = (html: string, v: Vault, fresh?: ReadonlySet<string>) =>
  html.replace(/\[\[([A-Z_]+)_(\d+)\]\]/g, (m, type: string, n: string) =>
    `<span class="alias t-${type}${fresh?.has(m) ? ' ink' : ''}" title="${esc(v.restore(m) ?? '')} · sent as ${m}">${type.replace(/_/g, ' ')} ${n}</span>`);

function renderContext(documentText: string, preview: string, v: Vault) {
  const box = $('context');
  if (!deviceReady()) {
    box.innerHTML = '<p class="risk r-unknown">Context check needs the on-device model. Read the masked text yourself: could a coworker still tell who this is?</p>';
    return;
  }
  if (s.contextReview?.result === 'checking') {
    box.innerHTML = '<p class="risk r-unknown">Checking on this device whether context still points to someone…</p>';
    return;
  }
  const result = contextResult();
  const current = s.contextReview?.text === preview;
  const clues = current ? result?.clues ?? [] : [];
  if (!current || !result) {
    box.innerHTML = `<p class="risk r-unknown">${current ? 'The context check failed.' : 'Check the current preview for details that could identify someone.'} <button class="link" data-act="recheck">${current ? 'Retry context check' : 'Check context'}</button></p>`;
  } else {
    const [label, level, verdict] = {
      low: ['Low', 1, 'A coworker is unlikely to tell who this is.'],
      medium: ['Medium', 2, 'A coworker could narrow this to a few people.'],
      high: ['High', 3, 'A coworker could probably tell who this is.'],
    }[result.risk] as [string, number, string];
    const ramp = [1, 2, 3].map((i) => `<i class="${i <= level ? 'on' : ''}"></i>`).join('');
    box.innerHTML = `<p class="risk r-${result.risk}"><span class="ramp" aria-hidden="true">${ramp}</span><strong>${label} risk from context.</strong> ${verdict}${
      clues.length ? ' These phrases still point to someone:' : ''
    }</p>`;
  }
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
  for (const c of clues.filter((c) => !s.generalised.has(c.text) && !s.kept.has(c.text))) {
    item(
      `<q>${bars(esc(c.text), v)}</q> <span class="kind">${c.kind}${c.why ? ` · ${bars(esc(c.why), v)}` : ''}</span>`,
      c.text,
      !documentText.includes(c.text)
        ? 'Edit the question to change this detail.'
        : [...s.generalised.values()].some((to) => to.includes(c.text)) // already a rewrite: no rewrite chains
          ? '<button data-act="keep">Keep as written</button>'
          : '<button data-act="generalise">Make vaguer</button> <button class="ghost" data-act="keep">Keep as written</button>',
    );
  }
  // Rewrites stay listed after a re-check replaces the clues, so the user can always see and undo them.
  for (const [from, to] of s.generalised)
    item(`<span class="kind">Made vaguer on this device:</span> <s>${bars(esc(from), v)}</s> → <q>${bars(esc(to), v)}</q>`, from, '<button class="link" data-act="undo">Undo</button>');
  if (list.children.length) box.append(list);
  const kept = clues.filter((c) => s.kept.has(c.text));
  if (kept.length) {
    const line = document.createElement('p');
    line.className = 'kept-line';
    line.innerHTML = `Kept as written: ${kept.map((c) => `<span data-clue="${esc(c.text)}"><q>${bars(esc(c.text), v)}</q> <button class="link" data-act="undo">Undo</button></span>`).join(', ')}`;
    box.append(line);
  }
}

const runKey = (d: Decision, preview: string) => `${d.route}\n${s.task}\n${preview}`;

let shownRoute = '';
function renderRoute(d: Decision, hold: string | null, preview: string, v: Vault) {
  const key = hold ? `hold:${d.route}` : `${d.route}:${d.ruleId}`;
  if (key !== shownRoute) { // replay the entrance only when the decision itself changes
    shownRoute = key;
    $('route').classList.remove('enter');
    void $('route').offsetWidth;
    $('route').classList.add('enter');
  }
  $('route').className = `${hold ? 'route' : `route r-${d.route}`} ${$('route').classList.contains('enter') ? 'enter' : ''}`;
  const routeHtml = hold
    ? `<span class="badge">${ROUTE_LABEL[d.route]}</span><span class="rule">Rule ${d.ruleId}</span><p>Approval pending: ${esc(hold.toLowerCase())}.</p>`
    : `<span class="badge">${ROUTE_LABEL[d.route]}</span><span class="rule" title="The routing-policy rule that decided">Rule ${d.ruleId}</span><p>${bars(esc(d.reason), v)}</p>`;
  if ($('route').dataset.html !== routeHtml) { // #route is a live region: write it only when the decision text changes
    $('route').dataset.html = routeHtml;
    $('route').innerHTML = routeHtml;
  }
  const run = $<HTMLButtonElement>('run');
  const repeat = !s.running && s.lastRun === runKey(d, preview);
  const checkable = hold === CHECK_CONTEXT; // the button runs the check instead of pointing elsewhere
  run.disabled = s.running || d.route === 'refuse' || (hold !== null && !checkable);
  run.classList.toggle('primary', !repeat);
  run.textContent = s.running
    ? 'Running…'
    : checkable ? 'Check context before sending' : hold ?? (d.route === 'refuse'
      ? 'Cannot run'
      : d.route === 'local'
        ? repeat ? 'Run again on this device' : 'Run on this device'
        : repeat ? 'Send again' : 'Approve and send masked text');
}

// ---------- actions ----------

const setStatus = (msg: string) => ($('scanStatus').textContent = msg);

function reviewHint() {
  if (!deviceReady())
    return 'Pattern scan only. Select and hide names, health details and other identifiers you find.';
  return 'Check the highlights. Click one if it is not an identifier. Select anything that was missed and press “Hide selected text”.';
}

async function scan() {
  if (devicePending() || s.phase === 'scanning') return;
  s.text = $<HTMLTextAreaElement>('input').value.trim();
  if (!s.text) return setStatus('Paste a document or pick a sample first.');
  Object.assign(s, { phase: 'scanning', contextReview: null });
  s.excluded.clear();
  s.generalised.clear();
  s.kept.clear();
  s.dismissed.clear();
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
  s.scanSeconds = secs(t0);
  setStatus('');
  render();
  await checkContext();
}

async function checkContext() {
  if (!deviceReady() || s.phase !== 'review') return;
  const v = buildVault();
  const preview = reviewText(outbound(v), maskedQuestion(v));
  const review: NonNullable<typeof s.contextReview> = { text: preview, result: 'checking' };
  s.contextReview = review;
  render();
  try {
    review.result = parseContext((await contextChecker.generateContent(contextPrompt(preview))).response.text(), preview) ?? 'failed';
  } catch {
    review.result = 'failed';
  }
  if (s.contextReview === review && s.phase === 'review') render();
}

const normalise = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

async function generalise(clue: string) {
  const review = s.contextReview;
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
    if (s.contextReview !== review || s.phase !== 'review') return;
    const out = raw.replace(/^.*->\s*/, '').replace(/^["“'*]+|["”'*.]+$/g, '').trim();
    if (!out || normalise(out).includes(normalise(clue)) || normalise(clue) === normalise(out))
      setStatus(`The device could not make “${clue}” less specific. Edit the text, or keep the case on this device.`);
    else s.generalised.set(clue, out);
  } catch (e) {
    if (s.contextReview !== review || s.phase !== 'review') return;
    setStatus(`Could not make it vaguer on this device: ${(e as Error).message}`);
  }
  await checkContext(); // the device confirms the new text before the route may change
}

function updateAnswerPreview() {
  if (answerPreview.classList.contains('is-expanded')) return;
  const truncated = answerPreview.scrollHeight > answerPreview.clientHeight;
  answerPreview.classList.toggle('is-truncated', truncated);
  expandAnswer.hidden = !truncated;
}

function setAnswerExpanded(expanded: boolean) {
  answerPreview.classList.toggle('is-expanded', expanded);
  expandAnswer.setAttribute('aria-expanded', String(expanded));
  expandAnswer.textContent = expanded ? 'Show less' : 'Read more';
  updateAnswerPreview();
}

function clearAnswer() {
  s.answer = '';
  s.lastRun = '';
  answerContent.replaceChildren();
  resultReader.close();
  setAnswerExpanded(false);
  $('answerMeta').textContent = '';
  $('ran').hidden = true;
  $('answerReading').hidden = true;
  $('answerActions').hidden = true;
  $('retry').hidden = true;
}

async function renderLedger() {
  const status = $('ledgerStatus');
  const table = $<HTMLTableElement>('ledgerTable');
  try {
    const requests = await listRequests();
    const local = requests.filter((request) => request.route === 'local').length;
    const cloud = requests.length - local;
    status.textContent = requests.length
      ? `${requests.length} request${requests.length === 1 ? '' : 's'} · ${local} on-device · ${cloud} cloud`
      : 'No requests recorded yet.';
    const rows = table.tBodies[0]!;
    rows.replaceChildren();
    for (const request of requests) {
      const row = rows.insertRow();
      const types = Object.entries(request.withheld).map(([type, count]) => `${type} ${count}`).join(', ');
      for (const value of [new Date(request.time).toLocaleString(), ROUTE_LABEL[request.route], request.ruleId,
        types || '—', `${(request.milliseconds / 1000).toFixed(1)} s`, String(request.inputTokens), request.outcome]) {
        row.insertCell().textContent = value;
      }
    }
    table.hidden = !requests.length;
  } catch {
    status.textContent = 'Request history is unavailable in this browser.';
  }
}

async function run() {
  if (s.phase !== 'review' || s.running) return;
  const v = buildVault();
  const masked = outbound(v);
  const question = questionInput();
  const cloudQuestion = maskedQuestion(v);
  const preview = reviewText(masked, cloudQuestion);
  const d = decision(v, preview);
  const hold = approvalHold(d, preview, v);
  if (hold === CHECK_CONTEXT) return void checkContext();
  if (d.route === 'refuse' || hold) return;
  if (s.task === 'ask' && !question) return setStatus('Type your question first.');
  s.running = true;
  clearAnswer();
  render();
  const time = new Date().toISOString();
  const input = d.route === 'local' ? taskPrompt(s.task, s.text, question) : taskPrompt(s.task, masked, cloudQuestion);
  let outcome: 'Completed' | 'Failed' | 'Blocked' = 'Completed';
  const t0 = performance.now();
  let text = '';
  answerPreview.setAttribute('aria-busy', 'true');
  const show = (chunk: string) => {
    text += chunk;
    answerContent.innerHTML = md(text);
  };
  const ran = (where: 'device' | 'cloud', label: string) => {
    $('ran').className = `ran ran-${where}`;
    $('ran').textContent = label;
    $('ran').hidden = false;
  };
  try {
    if (d.route === 'local') {
      const { stream, response } = await localTask.generateContentStream(input);
      for await (const c of stream) show(c.text());
      const source = (await response).inferenceSource;
      ran('device', source === 'on_device' ? 'Ran on this device' : `Ran: ${source}`);
      $('answerMeta').textContent = `${secs(t0)} s · nothing was sent.`;
    } else {
      const gen = askCloud(input, v, {
        isAllowed: (e) => s.excluded.has(e.text),
        onRetry: (n, of) => {
          text = ''; // the partial answer is discarded: the retry starts the answer over
          answerContent.replaceChildren();
          $('answerMeta').textContent = `The cloud model is busy, retrying (${n} of ${of})…`;
        },
      });
      let r = await gen.next();
      for (; !r.done; r = await gen.next()) show(r.value);
      const { inferenceSource, unknownAliases } = r.value;
      ran('cloud', inferenceSource === 'in_cloud' ? 'Ran in the cloud · names restored on this device' : `Ran: ${inferenceSource}`);
      $('answerMeta').textContent = `${secs(t0)} s · ${v.size} identifier${v.size === 1 ? '' : 's'} withheld.${
        unknownAliases.length ? ` Unknown tokens in the answer: ${unknownAliases.join(', ')}.` : ''
      }`;
    }
    s.answer = text;
    s.lastRun = runKey(d, preview);
    s.releasedAt = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch (e) {
    outcome = e instanceof LeakError ? 'Blocked' : 'Failed';
    answerContent.replaceChildren();
    $('answerMeta').textContent =
      e instanceof LeakError
        ? `Blocked before sending: ${e.leaks.join(', ')} would have left the device. Hide them, or click them in the document to confirm they are not identifiers.`
        : d.route === 'local'
          ? 'The on-device answer stopped before it finished. Nothing was sent. Try again.'
          : 'The cloud answer was interrupted. The case is still masked on this device. Try again.';
    $('retry').hidden = e instanceof LeakError;
    if (!(e instanceof LeakError)) console.warn('Alias run failed', e);
  }
  $('answerActions').hidden = $('answerReading').hidden = !s.answer;
  answerPreview.removeAttribute('aria-busy');
  updateAnswerPreview();
  const milliseconds = Math.round(performance.now() - t0);
  s.running = false;
  render();
  try {
    await appendRequest({ time, route: d.route, ruleId: d.ruleId, withheld: sendsToCloud(d) ? withheldByType(v) : {},
      milliseconds, inputTokens: estimateTokens(input), outcome });
    if ($<HTMLDetailsElement>('ledger').open) await renderLedger();
  } catch {
    $('ledgerStatus').textContent = 'This request could not be saved in history.';
  }
}

// ---------- wiring ----------

mountTasks();
$<HTMLDetailsElement>('ledger').ontoggle = () => {
  if ($<HTMLDetailsElement>('ledger').open) void renderLedger();
};

$('samples').replaceChildren(
  ...SAMPLES.map((sample) => {
    const b = document.createElement('button');
    b.className = 'sample';
    b.innerHTML = `<strong>${esc(sample.label)}</strong><span>${esc(sample.hint)}</span>`;
    b.onclick = () => {
      const current = $<HTMLTextAreaElement>('input').value.trim();
      if (s.phase === 'review' || s.answer || (current && current !== sample.text.trim())) return askReplace(sample);
      loadSample(sample);
    };
    return b;
  }),
);

function loadSample(sample: (typeof SAMPLES)[number]) {
  $('replace').hidden = true;
  $<HTMLTextAreaElement>('input').value = sample.text;
  s.caseLabel = sample.label;
  s.phase = 'edit';
  s.locked = false;
  $<HTMLInputElement>('lock').checked = false;
  clearAnswer();
  setStatus('');
  render();
}

/** Inline, not a dialog: replacing a case discards the review and the result, so it asks first. */
function askReplace(sample: (typeof SAMPLES)[number]) {
  const box = $('replace');
  box.innerHTML = `<p>Replace the current case with “${esc(sample.label)}”? Your review${s.answer ? ' and result' : ''} will be lost.</p>
    <button data-act="replace">Replace case</button> <button class="ghost" data-act="cancel">Keep current case</button>`;
  box.hidden = false;
  box.onclick = (e) => {
    const act = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-act]')?.dataset.act;
    if (act === 'replace') loadSample(sample);
    if (act === 'cancel') box.hidden = true;
  };
  box.querySelector('button')?.focus();
}

$('input').oninput = () => (s.caseLabel = '');
$('scan').onclick = scan;
$('edit').onclick = () => {
  s.phase = 'edit';
  setStatus('');
  render();
};
$('run').onclick = run;
$('retry').onclick = run;
const previewSize = new ResizeObserver(updateAnswerPreview);
previewSize.observe(answerContent);
previewSize.observe(answerPreview);
expandAnswer.onclick = () => {
  const expanded = !answerPreview.classList.contains('is-expanded');
  setAnswerExpanded(expanded);
  if (!expanded) expandAnswer.scrollIntoView({ block: 'nearest' });
};
$('openReader').onclick = () => {
  if (!s.answer) return;
  const content = $('readerAnswer');
  content.innerHTML = md(s.answer);
  content.classList.toggle('is-long', answerPreview.classList.contains('is-truncated'));
  const ran = $('ran');
  const route = $('readerRoute');
  route.textContent = ran.textContent;
  route.className = ran.classList.contains('ran-cloud') ? 'scope cloud' : 'scope local';
  route.hidden = ran.hidden;
  resultReader.showModal();
  resultReader.scrollTop = 0;
};
resultReader.onclose = () => $('readerAnswer').replaceChildren();
$('copyAnswer').onclick = async () => {
  try {
    await navigator.clipboard.writeText(s.answer);
    $('answerMeta').textContent = 'Copied to the clipboard.';
  } catch {
    $('answerMeta').textContent = 'Copying is blocked in this browser. Select the text and copy it instead.';
  }
};
$('downloadAnswer').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([s.answer], { type: 'text/markdown' }));
  a.download = `alias-${s.task}.md`;
  a.click();
  URL.revokeObjectURL(a.href);
};
$('question').oninput = () => {
  if (s.phase === 'review') renderReview(buildVault());
};
$<HTMLInputElement>('lock').onchange = (e) => {
  s.locked = (e.target as HTMLInputElement).checked;
  render();
};

function toggleChip(target: EventTarget | null) {
  const text = (target as HTMLElement | null)?.closest<HTMLElement>('.chip')?.dataset.text;
  if (!text) return;
  if (s.excluded.has(text)) s.excluded.delete(text);
  else s.excluded.add(text);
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
  window.getSelection()?.removeAllRanges();
  render();
};

$('readable').onclick = (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-act]');
  const text = btn?.closest<HTMLElement>('[data-text]')?.dataset.text;
  if (!btn || !text) return;
  if (btn.dataset.act === 'hide') s.entities.push({ text, type: 'PERSON' });
  else s.dismissed.add(text);
  render();
  void checkContext(); // the preview changed, so the context check must run again before sending
};

$('context').onclick = (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-act]');
  if (!btn) return;
  const clue = btn.closest<HTMLElement>('[data-clue]')?.dataset.clue ?? '';
  const act = btn.dataset.act;
  if (act === 'recheck') return void checkContext();
  if (act === 'generalise') {
    btn.disabled = true;
    btn.textContent = 'Rewriting on this device…';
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
  if (s.device === 'check-failed') {
    s.device = 'checking';
    render();
    return refreshDevice();
  }
  s.device = 'downloading';
  render();
  try {
    await detector.initializeDeviceModel((p) => ($('device').textContent = `Downloading on-device model… ${Math.round(p * 100)}%`));
  } catch (e) {
    setStatus(`Download failed: ${(e as Error).message}`);
  }
  await refreshDevice();
};

addEventListener('online', render);
addEventListener('offline', render);
watchPolicy((policy) => {
  s.policy = policy;
  render();
});
async function refreshDevice() {
  const previous = s.device;
  s.device = await deviceAvailability().catch(() => 'check-failed' as const);
  if (s.device !== previous) render();
  if (s.device === 'downloading') setTimeout(refreshDevice, 2000);
}
void refreshDevice();
render();
