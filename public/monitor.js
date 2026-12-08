const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const node = document.createElement(tag); if (cls) node.className = cls; if (text !== undefined) node.textContent = text; return node; };
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const pad = value => String(value).padStart(2, '0');
const PALETTE = ['#8194ff', '#6bd6ab', '#e7c667', '#d99cff', '#6cc8e8', '#ff9f7a'];

let state = null;
let project = null;
let rundown = null;
let cues = [];
let cueById = new Map();
let indexById = new Map();
let timerPaints = [];
let timelinePaint = null;
let projectLogoKey = '';
let lastActiveEntries = [];
let lastActiveProjectId = '';

function setText(id, text) { const node = $(id); if (node && node.textContent !== String(text)) node.textContent = text; }
function fmt(ms) {
  if (!Number.isFinite(ms)) return '—';
  const total = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(total / 3600), minutes = Math.floor((total % 3600) / 60), seconds = total % 60;
  return hours ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}
function safeColor(value, fallback = PALETTE[0]) {
  return /^#[0-9a-f]{3,8}$/i.test(String(value || '')) ? value : fallback;
}
function oneLine(value) { return String(value || '').replace(/\s+/g, ' ').trim(); }

function applyState(next) {
  if (!next) return;
  state = next;
  project = next.projects?.find(p => p.id === next.projectId) || project;
  rundown = project?.rundowns?.find(r => r.id === next.rundownId) || null;
  cues = next.rundown || [];
  cueById = new Map(cues.map(c => [c.id, c]));
  indexById = new Map(cues.map((c, i) => [c.id, i]));
}

function groupAt(index) {
  if (!Number.isInteger(index) || index < 0 || index >= cues.length) return { group: null, groupIndex: -1, start: 0, end: 0 };
  let start = index;
  while (start >= 0 && cues[start].kind !== 'group') start--;
  if (start < 0) return { group: null, groupIndex: -1, start: 0, end: index + 1 };
  let end = start + 1;
  while (end < cues.length && cues[end].kind !== 'group') end++;
  return { group: cues[start], groupIndex: start, start: start + 1, end };
}

function firstPlayableAfter(index) {
  for (let i = index + 1; i < cues.length; i++) {
    const cue = cues[i];
    if (cue.kind !== 'group' && !cue.floated) return cue;
  }
  return null;
}
function firstPlayable() { return firstPlayableAfter(-1); }
function firstGroupAfter(index) {
  for (let i = index + 1; i < cues.length; i++) if (cues[i].kind === 'group') return { cue: cues[i], index: i };
  return null;
}
function groupChildren(groupIndex) {
  const range = groupAt(groupIndex);
  return cues.slice(range.start, range.end).filter(cue => cue.kind !== 'group' && !cue.floated);
}
function durationText(value) {
  const match = String(value || '').trim().match(/^(\d{1,3}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return '';
  const seconds = Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3] || 0);
  return fmt(seconds * 1000);
}

function activeGfx() {
  if (!state) return [];
  const entries = [];
  for (const [key, layer] of Object.entries(state.layers || {})) {
    if (!layer || !(key.startsWith('1:') || layer.channel === 1)) continue;
    const cue = cueById.get(layer.id) || layer;
    entries.push({ type: 'gfx', layer, cue, index: indexById.get(layer.id) ?? -1, layerNumber: Number(key.split(':')[1]) || 0 });
  }
  entries.sort((a, b) => b.index - a.index || b.layerNumber - a.layerNumber);
  return entries;
}

function mediaEntry() {
  const session = state?.mediaSession;
  if (!session || session.mode === 'empty') return null;
  return { type: 'media', session, cue: cueById.get(session.cueId) || null, index: indexById.get(session.cueId) ?? -1 };
}
function allActive() {
  const entries = activeGfx();
  const media = mediaEntry();
  if (media) entries.push(media);
  entries.sort((a, b) => b.index - a.index || (a.type === 'media' ? -1 : 1));
  return entries;
}

function assetName(session, assetId) { return session?.media?.[assetId]?.name || ''; }
function currentEntry(session) {
  if (!session) return null;
  if (session.looping) return session.loop?.[session.loopIndex % session.loop.length] || null;
  return session.entries?.[session.step] || null;
}

function graphicFields(cue) {
  return ['line1', 'line2', 'text', 'title', 'name', 'leftText', 'rightText']
    .map(key => oneLine(cue.data?.[key])).filter(Boolean);
}
function lyricSlide(cue, layer) {
  const slides = layer?.slides || cue?.slides || [];
  const index = layer?.slideIndex ?? cue?.slideIndex ?? 0;
  return { slides, index, text: slides[index]?.text || '' };
}

function cueType(cue) {
  if (!cue) return '—';
  if (cue.kind === 'lyrics') return 'SANGTEKST';
  if (cue.kind === 'video') return 'VIDEO';
  if (cue.kind === 'sponsor') return 'SPONSOR';
  if (cue.kind === 'image') return 'STK';
  if (cue.kind === 'empty') return 'CLEAR';
  return 'SUPER';
}
function shortType(cue) {
  if (!cue) return '—';
  if (cue.kind === 'lyrics') return 'SANG';
  if (cue.kind === 'video') return 'VIDEO';
  if (cue.kind === 'sponsor' || cue.kind === 'image') return 'STK';
  if (cue.kind === 'empty') return 'CLEAR';
  return 'SUPER';
}

function mediaContent(entry) {
  const session = entry.session, cue = entry.cue;
  if (session.mode === 'video') {
    const asset = assetName(session, session.assetId);
    return { type: 'VIDEO', detail: cue?.name || asset || 'Video', secondary: asset && asset !== cue?.name ? asset : '', accent: safeColor(cue?.colour, '#e7c667') };
  }
  if (session.kind === 'sponsor' || ['full', 'slides', 'logo'].includes(session.mode)) {
    const entryNow = currentEntry(session);
    return { type: 'SPONSOR', detail: cue?.name || entryNow?.name || '', secondary: entryNow?.name && entryNow.name !== cue?.name ? entryNow.name : '', accent: '#8fa5ff' };
  }
  if (session.mode === 'image') {
    const asset = assetName(session, session.assetId);
    return { type: 'STK', detail: cue?.name || asset || 'Still image', secondary: asset && asset !== cue?.name ? asset : '', accent: safeColor(cue?.colour, '#e7c667') };
  }
  return { type: 'MEDIA', detail: cue?.name || '', secondary: '', accent: safeColor(cue?.colour, '#e7c667') };
}

function gfxContent(entry) {
  const cue = entry.cue, group = groupAt(entry.index);
  if (cue?.kind === 'lyrics') {
    const slide = lyricSlide(cue, entry.layer);
    return { type: 'SANGTEKST', group: group.group?.name || '', primary: slide.text || '(blank slide)', secondary: '', text: true, accent: safeColor(cue.colour, '#8194ff') };
  }
  const fields = graphicFields(cue);
  return { type: 'SUPER', group: group.group?.name || '', primary: fields[0] || cue?.name || 'Super', secondary: fields[1] || '', text: false, accent: safeColor(cue?.colour || group.group?.colour, '#8194ff') };
}

function currentContent(entry) {
  if (entry.type === 'media') {
    const content = mediaContent(entry);
    const group = groupAt(entry.index);
    return { type: content.type, group: group.group?.name || '', primary: content.detail || entry.cue?.name || content.type, secondary: content.secondary || '', text: false, accent: content.accent };
  }
  return gfxContent(entry);
}

function computeNext(actives) {
  const primary = actives[0] || null;
  if (primary) {
    const target = firstPlayableAfter(primary.index);
    const targetIndex = target ? indexById.get(target.id) ?? -1 : -1;
    const nextGroup = firstGroupAfter(primary.index);
    const nextSlide = primary.cue?.kind === 'lyrics' ? nextSlideOf(primary) : null;
    return { primary, target, nextGroup, nextSlide, groupIsNext: Boolean(nextGroup && !nextSlide && (!target || nextGroup.index < targetIndex)), cleared: false };
  }
  if (lastActiveEntries.length) {
    const focus = lastActiveEntries[0];
    const target = firstPlayableAfter(focus.index);
    const targetIndex = target ? indexById.get(target.id) ?? -1 : -1;
    const nextGroup = firstGroupAfter(focus.index);
    return { primary: null, target, nextGroup, nextSlide: null, groupIsNext: Boolean(nextGroup && (!target || nextGroup.index < targetIndex)), cleared: true };
  }
  const parked = cueById.get(state.selectedId) || null;
  const target = parked && parked.kind !== 'group' && !parked.floated ? parked : firstPlayable();
  return { primary: null, target, nextGroup: null, nextSlide: null, groupIsNext: false, cleared: false };
}
function nextSlideOf(entry) {
  const cue = entry.cue;
  if (!cue || cue.kind !== 'lyrics') return null;
  const slide = lyricSlide(cue, entry.layer);
  const next = slide.slides[slide.index + 1];
  return next ? { index: slide.index + 1, total: slide.slides.length, text: next.text || '' } : null;
}

async function updateProjectLogo() {
  const image = document.getElementById('projectLogo');
  if (!image) return;
  const key = `${project?.id || ''}:${project?.logoAssetId || ''}`;
  if (key === projectLogoKey) return;
  projectLogoKey = key;
  if (!project?.logoAssetId) {
    image.hidden = true;
    image.removeAttribute('src');
    return;
  }
  try {
    const assets = await (await fetch('/api/media', { cache: 'no-store' })).json();
    if (projectLogoKey !== key) return;
    const asset = assets[project.logoAssetId];
    if (asset?.status === 'ready' && asset.url) {
      image.src = asset.url;
      image.alt = `${project.name || 'Project'} logo`;
      image.hidden = false;
      image.onerror = () => { image.hidden = true; };
    } else {
      image.hidden = true;
      projectLogoKey = '';
      setTimeout(updateProjectLogo, 1500);
    }
  } catch {
    image.hidden = true;
    projectLogoKey = '';
  }
}

function render() {
  if (!state) return;
  timerPaints = [];
  timelinePaint = null;
  const actives = allActive();
  const info = computeNext(actives);
  if ((project?.id || '') !== lastActiveProjectId) {
    lastActiveProjectId = project?.id || '';
    lastActiveEntries = [];
  }
  if (actives.length) lastActiveEntries = actives;
  const showingCleared = actives.length === 0 && lastActiveEntries.length > 0;
  setText('showName', rundown?.name || 'No show selected');
  updateProjectLogo();
  document.querySelector('.board')?.classList.toggle('is-empty', actives.length === 0 && !showingCleared);
  renderCurrent(actives);
  renderVbTimer(actives);
  renderTimeline(actives, info);
  renderNext(info, actives);
  paintTimers();
  scheduleTextFit();
}

function renderCurrent(actives) {
  const list = $('currentList');
  const section = document.querySelector('.current');
  const cleared = actives.length === 0 && lastActiveEntries.length > 0;
  const entries = actives.length ? actives : (cleared ? lastActiveEntries : []);
  list.replaceChildren();
  list.classList.toggle('many', entries.length > 1);
  section.classList.toggle('is-empty', entries.length === 0);
  if (!entries.length) return;
  entries.forEach(entry => {
    const content = currentContent(entry);
    const row = el('article', `current-entry${cleared ? ' is-cleared' : ''}`);
    row.style.setProperty('--cue-accent', content.accent);
    const kicker = el('div', 'entry-kicker');
    kicker.append(el('span', 'entry-type', content.type));
    const groupName = displayGroup(entry.type === 'media' ? groupAt(entry.index).group?.name : content.group, content.primary);
    if (groupName) kicker.append(el('span', 'entry-group', groupName));
    row.append(kicker);
    if (content.text) row.append(el('div', 'entry-text', content.primary));
    else {
      row.append(el('div', 'entry-line', content.primary));
      if (content.secondary) row.append(el('div', 'entry-subline', content.secondary));
    }
    list.append(row);
  });
}

function displayGroup(name, title) {
  const value = String(name || '').trim();
  if (!value) return '';
  const stripped = value.replace(/^\s*\d+\s*[–—-]\s*/, '').trim();
  if (title && stripped.toLowerCase() === String(title).trim().toLowerCase()) return '';
  return value;
}

function vbState(entry) {
  if (!entry) return null;
  const session = entry.session;
  if (session.mode === 'video') {
    const timer = videoTimer(session);
    return { label: `VB VIDEO · ${timer.live}`, value: timer.text, progress: timer.progress, detail: assetName(session, session.assetId) || entry.cue?.name || 'Video', total: fmt(session.durationMs || 0) };
  }
  if (session.kind === 'sponsor' || ['full', 'slides', 'logo'].includes(session.mode)) {
    const item = currentEntry(session);
    const timer = sponsorTimer(session, item);
    if (!timer) return null;
    return { label: `VB / STK · ${timer.live}`, value: timer.text, progress: timer.progress, detail: item?.name || entry.cue?.name || '', total: item?.durationMs ? fmt(item.durationMs) : '' };
  }
  return null;
}

function renderVbTimer(actives) {
  const media = actives.find(entry => entry.type === 'media') || mediaEntry();
  const vb = vbState(media);
  const node = $('vbTimer');
  if (!vb) { node.hidden = true; return; }
  node.hidden = false;
  setText('vbTimerLabel', vb.label);
  setText('vbTimerValue', vb.value);
  timerPaints.push(() => {
    const value = vbState(media);
    if (!value) return;
    setText('vbTimerLabel', value.label);
    setText('vbTimerValue', value.value);
  });
}

function renderTimeline(actives, info) {
  const track = $('timelineTrack');
  track.replaceChildren();
  track.className = 'timeline-track';
  setText('timelineCaption', '');
  const cleared = actives.length === 0 && lastActiveEntries.length > 0;
  const primary = actives[0] || null;
  const focus = primary || (cleared ? lastActiveEntries[0] : null) || (info.target ? { cue: info.target, index: indexById.get(info.target.id) ?? -1 } : null);
  if (!focus) { setText('timelineGroup', ''); return; }
  const focusGroup = groupAt(focus.index);
  setText('timelineGroup', focusGroup.group?.name || '');
  if (primary?.type === 'media') {
    const vb = vbState(primary);
    if (vb) {
      track.className = 'timeline-progress';
      const fill = el('i', 'timeline-progress-fill');
      const labels = el('div', 'timeline-progress-label');
      const left = el('span', undefined, `${vb.label} · ${oneLine(vb.detail)}`);
      const right = el('span', undefined, vb.total);
      labels.append(left, right);
      track.append(fill, labels);
      let previousProgress=null;
      const paint = () => {
        const value = vbState(primary);
        if (!value) return;
        const progress=clamp(value.progress ?? 0,0,1);
        fill.style.transition=previousProgress===null||progress<previousProgress?'none':'transform 120ms linear';
        fill.style.transform=`scaleX(${progress})`;previousProgress=progress;
        const label=`${value.label} · ${oneLine(value.detail)}`;
        if(left.textContent!==label)left.textContent=label;
        if(right.textContent!==value.total)right.textContent=value.total;
      };
      timelinePaint = paint;
      paint();
      return;
    }
  }

  const cue = focus.cue;
  if (cue?.kind === 'lyrics') {
    const gfx = primary?.type === 'gfx' ? primary : { cue, layer: cue };
    const slide = lyricSlide(cue, gfx.layer);
    const color = safeColor(cue.colour, PALETTE[0]);
    slide.slides.forEach((_, index) => {
      const block = el('div', 'timeline-block', String(index + 1));
      block.style.setProperty('--block-color', color);
      if (!primary) {
        if (index === slide.index) block.classList.add(cleared ? 'is-past' : 'is-next');
      } else if (index < slide.index) block.classList.add('is-past');
      else if (index === slide.index) block.classList.add('is-current');
      else if (index === slide.index + 1) block.classList.add('is-next');
      track.append(block);
    });
    setText('timelineCaption', `SLIDE ${slide.index + 1} / ${slide.slides.length || '?'}`);
    return;
  }

  const group = focusGroup;
  const groupCues = cues.slice(group.start, group.end).filter(item => item.kind !== 'group');
  const focusIndex = focus.index;
  const position = groupCues.findIndex(item => item.id === cue.id) + 1;
  groupCues.forEach(item => {
    const itemIndex = indexById.get(item.id) ?? -1;
    const block = el('div', 'timeline-block', groupCues.length <= 10 ? timelineLabel(item) : shortType(item));
    block.style.setProperty('--block-color', safeColor(item.colour || group.group?.colour, PALETTE[0]));
    if (itemIndex < focusIndex) block.classList.add('is-past');
    else if (itemIndex === focusIndex) block.classList.add(primary ? 'is-current' : cleared ? 'is-past' : 'is-next');
    else if (itemIndex === focusIndex + 1) block.classList.add('is-next');
    track.append(block);
  });
  if (!groupCues.length) track.append(el('div', 'timeline-block is-current', cueType(cue)));
  setText('timelineCaption', position ? `CUE ${position} / ${groupCues.length}` : '');
}

function renderNext(info, actives) {
  const box = $('nextContent');
  box.replaceChildren();
  if (info.nextSlide) {
    const groupName = info.primary ? groupAt(info.primary.index).group?.name || '' : '';
    if (groupName) box.append(el('div', 'next-group', groupName));
    const kicker = el('div', 'next-kicker');
    kicker.append(el('span', 'next-type-label', 'SANGTEKST'), el('span', 'muted', `NEXT SLIDE ${info.nextSlide.index + 1} / ${info.nextSlide.total}`));
    box.append(kicker, el('div', 'next-title', info.nextSlide.text || '(blank slide)'));
    return;
  }
  if (info.groupIsNext) {
    const groupCue = info.nextGroup.cue;
    const children = groupChildren(info.nextGroup.index);
    const hasContent = children.length > 0;
    box.append(el('div', `next-section-label${hasContent ? '' : ' is-talk'}`, hasContent ? 'NEXT SECTION' : 'TALKING POINT · NO GRAPHICS'));
    box.append(el('div', 'next-title', groupCue.name || 'Next section'));
    const meta = [durationText(groupCue.data?.crescat?.duration), oneLine(groupCue.data?.notes)].filter(Boolean).join(' · ');
    if (meta) box.append(el('div', 'next-group-meta', meta));
    const after = children[0] || info.target;
    if (after) {
      const then = el('div', 'next-then', 'THEN');
      then.append(el('strong', undefined, after.name || cueType(after)));
      box.append(then);
    }
    return;
  }
  const target = info.target;
  if (!target) {
    box.append(el('div', 'next-empty', 'END OF RUNDOWN'));
    return;
  }
  const group = groupAt(indexById.get(target.id) ?? -1);
  if (group.group?.name) box.append(el('div', 'next-group', group.group.name));
  const content = target.kind === 'lyrics'
    ? { primary: target.name || 'Song', secondary: firstSlideText(target) }
    : target.kind === 'video'
      ? { primary: target.name || 'Video', secondary: assetName(state.mediaSession, target.assetId) }
      : target.kind === 'image'
        ? { primary: assetName(state.mediaSession, target.assetId) || target.name || 'Still image', secondary: target.name || '' }
        : target.kind === 'sponsor'
          ? { primary: target.name || 'Sponsor', secondary: '' }
          : target.kind === 'empty'
            ? { primary: target.name || 'Clear', secondary: '' }
            : { primary: graphicFields(target)[0] || target.name || 'Super', secondary: graphicFields(target)[1] || '' };
  const kicker = el('div', 'next-kicker');
  kicker.append(el('span', 'next-type-label', cueType(target)));
  box.append(kicker, el('div', 'next-title', content.primary));
  if (content.secondary) box.append(el('div', 'next-subline', content.secondary));
}

function firstSlideText(cue) {
  return oneLine(cue?.slides?.[0]?.text);
}

function timelineLabel(cue) {
  if (!cue) return '';
  if (cue.kind === 'lyrics') return cue.name || 'Sang';
  if (cue.kind === 'video') return cue.name || 'Video';
  if (cue.kind === 'sponsor') return cue.name || 'Sponsor';
  if (cue.kind === 'image') return cue.name || 'STK';
  if (cue.kind === 'empty') return 'CLEAR';
  return graphicFields(cue)[0] || cue.name || 'Super';
}

function videoTimer(session) {
  const duration = session.durationMs || 0;
  const now = Date.now();
  if (session.fading) {
    const left = Math.max(0, 2000 - (now - (session.fadeStartedAt || now)));
    return { text: fmt(left), live: 'FADE', progress: 1 - left / 2000 };
  }
  if (session.playing) {
    const played = Math.max(0, now - (session.startedAt || now));
    return { text: fmt(Math.max(0, duration - played)), live: 'PLAYING', progress: duration ? clamp(played / duration, 0, 1) : 0 };
  }
  if (session.cued) return { text: fmt(duration), live: 'CUED', progress: 0 };
  return { text: 'VIDEO', live: '', progress: 0 };
}
function sponsorTimer(session, entry) {
  if (!entry) return null;
  const played = Math.max(0, Date.now() - (session.stepAt || Date.now()));
  if (!entry.durationMs) return { text: 'HOLD', live: entry.type === 'video' ? 'VIDEO' : 'SLIDE', progress: 0 };
  return { text: fmt(Math.max(0, entry.durationMs - played)), live: entry.type === 'video' ? 'VIDEO' : entry.type === 'settle' ? 'SETTLE' : 'SLIDE', progress: clamp(played / entry.durationMs, 0, 1) };
}

function paintTimers() {
  if(document.hidden)return;
  for (const paint of timerPaints) paint();
  timelinePaint?.();
}

let textFitFrame=0;
function fitTextPanel(panel,property){
 if(!panel||!panel.clientHeight)return;
 panel.style.setProperty(property,'1');
 const fits=()=>panel.scrollHeight<=panel.clientHeight&&panel.scrollWidth<=panel.clientWidth;
 if(fits())return;
 let low=.15,high=1;
 for(let i=0;i<12;i++){const value=(low+high)/2;panel.style.setProperty(property,String(value));if(fits())low=value;else high=value;}
 panel.style.setProperty(property,String(low*.99));
}
function scheduleTextFit(){
 cancelAnimationFrame(textFitFrame);textFitFrame=requestAnimationFrame(()=>{
  fitTextPanel($('currentList'),'--now-scale');fitTextPanel($('nextContent'),'--next-scale');
 });
}

function boot() {
  const fullscreen = document.getElementById('fullscreen');
  const syncFullscreen = () => {
    const active = Boolean(document.fullscreenElement);
    fullscreen?.setAttribute('aria-pressed', String(active));
    fullscreen?.setAttribute('aria-label', active ? 'Exit fullscreen' : 'Enter fullscreen');
    if (fullscreen) fullscreen.title = active ? 'Exit fullscreen' : 'Enter fullscreen';
  };
  fullscreen?.addEventListener('click', async () => {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); }
    catch (error) { console.error(error); }
  });
  document.addEventListener('fullscreenchange', syncFullscreen);
  syncFullscreen();
  fetch('/api/state', { cache: 'no-store' }).then(response => response.json()).then(next => { applyState(next); render(); }).catch(() => {});
  const events = new PlayerEvents();
  events.onmessage = event => {
    try {
      applyState(JSON.parse(event.data));
      render();
    } catch (error) { console.error(error); }
  };
  setInterval(paintTimers, 120);
  new ResizeObserver(scheduleTextFit).observe(document.querySelector('.board'));
  document.fonts.ready.then(scheduleTextFit);
}

boot();
