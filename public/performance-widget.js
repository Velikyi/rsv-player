(() => {
  const widget = document.getElementById('performanceWidget');
  if (!widget) return;
  const alertNode = widget.querySelector('.perf-alert');
  const pill = name => widget.querySelector(`[data-perf="${name}"]`);
  const setPill = (name, text, tone = 0) => {
    const node = pill(name);
    if (!node) return;
    node.querySelector('b').textContent = text;
    node.classList.toggle('warn', tone === 1);
    node.classList.toggle('bad', tone === 2);
  };
  const memory = mb => mb >= 1024 ? `${(mb / 1024).toFixed(1)}G` : `${Math.round(mb)}M`;
  const db = value => value > 0 ? `${(20 * Math.log10(value)).toFixed(1)}` : '−∞';
  async function refresh() {
    try {
      const response = await fetch('/api/performance', { cache: 'no-store' });
      if (!response.ok) throw new Error('Performance unavailable');
      const data = await response.json();
      const app = data.app;
      if (app) {
        const busiest = app.busiest;
        const gpu = app.gpuProcess;
        const audio = data.hardware?.[2]?.audio;
        const outputs = Object.values(data.hardware || {});
        const outputIssues = outputs.some(output => output?.status === 'error' || (output?.renderer?.superseded || 0) > 0 || (output?.dropped || 0) > 0 || (output?.late || 0) > 0);
        const lag = data.server?.eventLoopLagMs || 0;
        const cpuTone = busiest?.cpuPercent >= 90 ? 2 : busiest?.cpuPercent >= 70 ? 1 : 0;
        const gpuTone = gpu?.cpuPercent >= 90 ? 2 : gpu?.cpuPercent >= 70 ? 1 : 0;
        setPill('cpu', busiest ? `${busiest.cpuPercent}%` : '—', cpuTone);
        setPill('gpu', gpu ? `${gpu.cpuPercent}%` : '—', gpuTone);
        setPill('ram', app.totalMemoryMB ? memory(app.totalMemoryMB) : '—');
        const issues = [];
        if (outputIssues) issues.push('Output frame drops detected');
        if (audio?.dropped) issues.push(`Audio dropped ${audio.dropped}`);
        if (lag > 50) issues.push(`Event loop lag ${Math.round(lag)} ms`);
        if (app.gpuFeatures?.video_decode && app.gpuFeatures.video_decode !== 'enabled') issues.push('Hardware video decode is not enabled');
        alertNode.hidden = !issues.length;
        alertNode.title = issues.join('\n');
        widget.title = [
          `CPU: busiest app process ${busiest?.cpuPercent ?? 0}% of one core (${busiest?.type || '—'})`,
          `Total app CPU: ${app.totalCpuCores} cores across ${app.processes.length} processes`,
          `GPU process: ${gpu?.cpuPercent ?? 0}% CPU · ${gpu?.memoryMB ?? 0} MB · video decode ${app.gpuFeatures?.video_decode || '—'}`,
          `RAM: ${app.totalMemoryMB} MB`,
          `Event loop lag: ${Math.round(lag)} ms`,
          ...(audio ? [`Audio pipe: ${audio.written} written · ${audio.dropped} dropped · peak ${db(data.meter?.peak?.[0])} / ${db(data.meter?.peak?.[1])} dBFS`] : []),
          ...issues
        ].join('\n');
      } else {
        setPill('cpu', '—'); setPill('gpu', '—'); setPill('ram', '—');
        alertNode.hidden = true;
        widget.title = 'Performance metrics are available in the desktop app';
      }
    } catch {
      setPill('cpu', '—'); setPill('gpu', '—'); setPill('ram', '—');
      alertNode.hidden = true;
      widget.title = 'Performance unavailable';
    }
    setTimeout(refresh, 1500);
  }
  refresh();
})();
