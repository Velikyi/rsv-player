const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const node = document.createElement(tag); if (cls) node.className = cls; if (text !== undefined) node.textContent = text; return node; };
const fmtMemory = mb => mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${Math.round(mb)} MB`;
const fmtBytes = bytes => bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(2)} GB` : bytes >= 1024 ** 2 ? `${(bytes / 1024 ** 2).toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
const fmtUptime = seconds => { const total = Math.floor(seconds); const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60; return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`; };
const db = value => value > 0 ? `${(20 * Math.log10(value)).toFixed(1)} dBFS` : '−∞ dBFS';

function table(headers, rows) {
  const node = el('table', 'perf-table');
  const head = el('thead'), headRow = el('tr');
  for (const header of headers) headRow.append(el('th', undefined, header));
  head.append(headRow); node.append(head);
  const body = el('tbody');
  for (const row of rows) {
    const tr = el('tr');
    for (const cell of row) {
      if (cell && typeof cell === 'object') { const td = el('td', cell.className); if (cell.node) td.append(cell.node); else td.textContent = cell.text ?? ''; tr.append(td); }
      else tr.append(el('td', undefined, String(cell ?? '')));
    }
    body.append(tr);
  }
  node.append(body);
  return node;
}

function setCard(name, value, detail, barPercent, tone = '') {
  const card = $(name);
  if (!card) return;
  card.querySelector('.perf-big').textContent = value;
  card.querySelector('.perf-detail').textContent = detail;
  card.querySelector('.perf-bar i').style.width = `${Math.max(0, Math.min(100, barPercent))}%`;
  card.classList.toggle('is-warn', tone === 'warn');
  card.classList.toggle('is-bad', tone === 'bad');
}

function render(data) {
  const app = data.app, server = data.server || {}, hardware = data.hardware || {}, meter = data.meter;
  const processes = app?.processes || [];
  const busiest = app?.busiest || processes.slice().sort((a, b) => b.cpuPercent - a.cpuPercent)[0] || null;
  const gpu = app?.gpuProcess || processes.find(item => item.type === 'GPU') || null;
  const audio = hardware?.[2]?.audio;
  const outputs = Object.entries(hardware || {});
  const outputIssues = outputs.some(([, output]) => output?.status === 'error' || (output?.renderer?.superseded || 0) > 0 || (output?.dropped || 0) > 0 || (output?.late || 0) > 0);
  const lag = server.eventLoopLagMs || 0;
  const signalIssues = [outputIssues ? 'output frames' : '', audio?.dropped ? 'audio drops' : '', lag > 50 ? 'event loop lag' : ''].filter(Boolean);

  setCard('cpuCard', busiest ? `${busiest.cpuPercent}%` : '—', busiest ? `${busiest.type} process ${busiest.pid} · ${busiest.cpuCores} cores / process · total ${app?.totalCpuCores ?? 0} cores` : 'No process metrics', busiest?.cpuPercent || 0, busiest?.cpuPercent >= 90 ? 'bad' : busiest?.cpuPercent >= 70 ? 'warn' : '');
  setCard('gpuCard', gpu ? `${gpu.cpuPercent}%` : '—', gpu ? `GPU process CPU · ${fmtMemory(gpu.memoryMB)} · video decode ${app?.gpuFeatures?.video_decode || '—'}` : 'No GPU process metric', gpu?.cpuPercent || 0, gpu?.cpuPercent >= 90 ? 'bad' : gpu?.cpuPercent >= 70 ? 'warn' : '');
  setCard('ramCard', app ? fmtMemory(app.totalMemoryMB) : '—', app ? `${processes.length} app processes · total working set` : 'No memory metrics', app ? app.totalMemoryMB / 4096 * 100 : 0);
  setCard('signalCard', signalIssues.length ? 'CHECK' : 'OK', `${Math.round(lag)} ms event loop · ${audio?.dropped || 0} audio drops · ${outputs.filter(([, o]) => (o?.renderer?.superseded || 0) > 0 || (o?.dropped || 0) > 0 || (o?.late || 0) > 0).length} output issue(s)`, Math.min(100, lag), signalIssues.length ? (outputIssues ? 'bad' : 'warn') : '');
  $('updated').textContent = `Updated ${new Date(data.ts).toLocaleTimeString()} · all metrics are app-specific${app ? '' : ' · desktop app metrics unavailable'}`;

  const processRows = processes.slice().sort((a, b) => b.cpuPercent - a.cpuPercent).map(process => {
    const name = el('div', 'name', `${process.type}${process.name && process.name !== process.type ? ` · ${process.name}` : ''}${process.windows?.length ? '' : ''}`);
    if (process.windows?.length) name.append(el('span', 'window', process.windows.join(' · ')));
    return [ { node: name }, process.pid, `${process.cpuPercent}%`, process.cpuCores, `${process.memoryMB} MB`, `${process.peakMemoryMB} MB`, process.sandboxed ? 'yes' : 'no' ];
  });
  $('processes').replaceChildren(processRows.length ? table(['Process / window', 'PID', 'CPU', 'Cores', 'RAM', 'Peak', 'Sandbox'], processRows) : el('div', 'perf-empty', 'No process metrics yet'));
  $('processSummary').textContent = app ? `${processes.length} processes · ${app.totalCpuCores} cores · ${fmtMemory(app.totalMemoryMB)}` : '';

  const outputRows = outputs.map(([id, output]) => {
    const renderer = output?.renderer || {};
    const name = el('div', 'name', `SDI ${id}${output?.mode ? ` · ${output.mode}` : ''}`);
    name.append(el('span', 'window', [output?.device, output?.status, output?.error].filter(Boolean).join(' · ') || 'No device detail'));
    return [ { node: name }, output?.status || '—', renderer.painted ?? '—', renderer.sent ?? '—', renderer.superseded ?? '—', renderer.bitmapMs ?? '—', output?.late ?? '—', output?.dropped ?? '—' ];
  });
  $('outputs').replaceChildren(outputRows.length ? table(['Output', 'Status', 'Painted', 'Sent', 'Superseded', 'bitmap ms', 'Late', 'Dropped'], outputRows) : el('div', 'perf-empty', 'No hardware outputs configured'));
  $('outputSummary').textContent = outputs.length ? `${outputs.length} output(s)` : 'No SDI outputs';

  const facts = [];
  const fact = (label, value) => facts.push({ label, value });
  fact('Audio chunks written', audio ? `${audio.written}` : '—');
  fact('Audio chunks dropped', audio ? `${audio.dropped}` : '—');
  fact('Audio bytes', audio ? fmtBytes(audio.bytes || 0) : '—');
  fact('Audio meter', meter?.peak ? `${db(meter.peak[0])} / ${db(meter.peak[1])}` : '—');
  fact('Audio pipe last write', audio?.lastAt ? new Date(audio.lastAt).toLocaleTimeString() : '—');
  fact('Monitor status', hardware?.[2]?.monitorStatus || '—');
  fact('Server uptime', fmtUptime(server.uptime || 0));
  fact('Server RSS', `${server.rssMB ?? 0} MB`);
  fact('Server heap', `${server.heapUsedMB ?? 0} / ${server.heapTotalMB ?? 0} MB`);
  fact('Event loop lag', `${Math.round(lag)} ms`);
  fact('SSE clients', server.clients ?? '—');
  fact('State size', server.stateBytes ? fmtBytes(server.stateBytes) : '—');
  fact('Media library', server.assets ? `${server.readyAssets}/${server.assets} ready · ${fmtBytes(server.mediaBytes || 0)}` : '—');
  fact('Media errors', server.errorAssets ?? '—');
  fact('Server ticker', server.ticker ? 'active' : 'idle');
  $('audioServer').replaceChildren(...facts.map(({ label, value }) => {
    const node = el('div', 'perf-fact'); node.append(el('span', undefined, label), el('strong', undefined, value)); return node;
  }));
  $('audioSummary').textContent = audio ? `${audio.written} written · ${audio.dropped} dropped` : 'No native audio pipe';

  const features = Object.entries(app?.gpuFeatures || {}).map(([key, value]) => {
    const node = el('div', `perf-feature${String(value).startsWith('disabled') ? ' is-off' : ''}`);
    node.append(el('span', undefined, key.replaceAll('_', ' ')), el('strong', undefined, value));
    return node;
  });
  $('gpuFeatures').replaceChildren(...(features.length ? features : [el('div', 'perf-empty', 'GPU feature status unavailable')]));
}

async function refresh() {
  try {
    const response = await fetch('/api/performance', { cache: 'no-store' });
    if (!response.ok) throw new Error(`Performance unavailable (${response.status})`);
    render(await response.json());
  } catch (error) {
    $('updated').textContent = error.message;
  }
  setTimeout(refresh, 1000);
}
refresh();
