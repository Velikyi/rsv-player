(() => {
  const layout = document.getElementById('controllerLayout');
  const divider = document.getElementById('paneDivider');
  const preference = 'html-player-pane-split';
  let ratio = 0.6, dragging = false;
  try { const saved = Number(localStorage.getItem(preference)); if (saved > 0 && saved < 1) ratio = saved; } catch {}
  function dimensions() {
    const style = getComputedStyle(layout), rect = layout.getBoundingClientRect();
    const left = rect.left + parseFloat(style.paddingLeft);
    const width = layout.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - divider.offsetWidth;
    return { left, width, min: 360, max: Math.max(360, width - 260) };
  }
  function apply() {
    if (matchMedia('(max-width: 850px)').matches) return;
    const { width, min, max } = dimensions();
    const size = Math.max(min, Math.min(max, width * ratio));
    layout.style.setProperty('--rundown-width', `${size}px`);
    divider.setAttribute('aria-valuenow', Math.round(size / width * 100));
    divider.setAttribute('aria-valuemin', Math.ceil(min / width * 100));
    divider.setAttribute('aria-valuemax', Math.floor(max / width * 100));
    divider.setAttribute('aria-valuetext', `Rundown ${Math.round(size / width * 100)} percent`);
  }
  function resize(size) {
    const { width, min, max } = dimensions();
    ratio = Math.max(min, Math.min(max, size)) / width;
    apply();
  }
  function save() { try { localStorage.setItem(preference, String(ratio)); } catch {} }
  function finish() {
    if (!dragging) return;
    dragging = false; document.body.classList.remove('resizing-panes'); save();
  }
  divider.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    event.preventDefault(); dragging = true;
    divider.setPointerCapture(event.pointerId);
    document.body.classList.add('resizing-panes');
  });
  divider.addEventListener('pointermove', event => {
    if (!dragging) return;
    const { left } = dimensions(); resize(event.clientX - left - divider.offsetWidth / 2);
  });
  divider.addEventListener('pointerup', finish);
  divider.addEventListener('pointercancel', finish);
  divider.addEventListener('lostpointercapture', finish);
  divider.addEventListener('dblclick', () => { ratio = 0.6; apply(); save(); });
  divider.addEventListener('keydown', event => {
    const { width, min, max } = dimensions();
    const size = document.getElementById('rundownPane').getBoundingClientRect().width;
    const step = event.shiftKey ? 80 : 20;
    const targets = { ArrowLeft: size - step, ArrowRight: size + step, Home: min, End: max };
    if (!(event.key in targets)) return;
    event.preventDefault(); event.stopPropagation(); resize(targets[event.key]); save();
  });
  new ResizeObserver(apply).observe(layout);
  apply();
})();
