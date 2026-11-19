import { detector, deviceAvailability } from './ai/models';
import { mask } from './core/mask';
import { measure, PASSES, scanForBenchmark } from './eval/benchmark';
import { BENCHMARK_DOCS } from './eval/benchmarkDocs';

const $ = (id: string) => document.getElementById(id)!;
const generate = async (prompt: string) => (await detector.generateContent(prompt)).response.text();
const run = $('run') as HTMLButtonElement;
const prepare = $('prepare') as HTMLButtonElement;
const scan = $('scan') as HTMLButtonElement;
const output = $('json');

async function refreshStatus() {
  try {
    const status = await deviceAvailability();
    $('status').textContent = {
      available: 'On-device model ready',
      downloadable: 'Download the on-device model to run the benchmark',
      downloading: 'Downloading the on-device model…',
      unavailable: 'Run the benchmark in desktop Chrome with the on-device model enabled',
    }[status];
    prepare.hidden = status !== 'downloadable';
    run.disabled = scan.disabled = status !== 'available';
    if (status === 'downloading') setTimeout(refreshStatus, 2000);
  } catch {
    $('status').textContent = 'Could not check the on-device model. Reload to try again.';
  }
}
void refreshStatus();

prepare.onclick = async () => {
  prepare.disabled = true;
  try {
    await detector.initializeDeviceModel((p) => ($('status').textContent = `Downloading the on-device model… ${Math.round(p * 100)}%`));
    await refreshStatus();
  } catch {
    $('status').textContent = 'Could not download the on-device model. Try again.';
  } finally {
    prepare.disabled = false;
  }
};

scan.onclick = async () => {
  const text = ($('input') as HTMLTextAreaElement).value.trim();
  if (!text) return;
  run.disabled = scan.disabled = true;
  $('masked').textContent = 'Scanning…';
  try {
    const result = await scanForBenchmark(text, generate);
    $('scanTime').textContent = `${result.seconds.toFixed(1)} s · ${result.vault.size} identifiers`;
    $('masked').textContent = mask(text, result.vault);
  } catch (error) {
    $('masked').textContent = `Scan failed: ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    run.disabled = scan.disabled = false;
  }
};

run.onclick = async () => {
  const status = $('summary');
  const table = $('results') as HTMLTableElement;
  const rows = table.tBodies[0]!;
  const download = $('download') as HTMLAnchorElement;
  const results: Record<string, Awaited<ReturnType<typeof measure>>> = {};
  run.disabled = scan.disabled = true;
  rows.replaceChildren();
  output.hidden = download.hidden = table.hidden = true;
  if (download.hasAttribute('href')) URL.revokeObjectURL(download.href);

  try {
    for (const pass of Object.keys(PASSES) as Array<keyof typeof PASSES>) {
      const name = PASSES[pass];
      const result = await measure(BENCHMARK_DOCS, pass, generate, (index) => {
        status.textContent = `${name} · document ${index + 1} of ${BENCHMARK_DOCS.length}`;
      });
      results[pass] = result;
      const row = rows.insertRow();
      const label = document.createElement('th');
      label.scope = 'row';
      label.textContent = name;
      row.append(label);
      row.insertCell().textContent = `${result.directRecallPct}%`;
      row.insertCell().textContent = `${result.docsWithResidualIdentifiers} of ${BENCHMARK_DOCS.length}`;
      row.insertCell().textContent = String(result.secondsPer1000Words);
      table.hidden = false;
      // The regex pass is synchronous work wrapped in promises. Paint it before starting inference.
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
    const json = JSON.stringify({
      dataset: 'alias-held-out-v1',
      documents: BENCHMARK_DOCS.length,
      browser: navigator.userAgent,
      timestamp: new Date().toISOString(),
      results,
    }, null, 2);
    status.textContent = 'Benchmark complete.';
    output.textContent = json;
    output.hidden = download.hidden = false;
    download.href = URL.createObjectURL(new Blob([json + '\n'], { type: 'application/json' }));
  } catch (error) {
    status.textContent = `Benchmark stopped: ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    run.disabled = scan.disabled = false;
  }
};
