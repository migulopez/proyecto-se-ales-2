(() => {
  'use strict';
  const P = window.OscilaPhysics;
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => Array.from(document.querySelectorAll(selector));
  const config = { ...P.DEFAULTS };
  const defaults = P.DEFAULTS;
  const scene = $('#scene');
  const massGroup = $('#mass-group');
  const springGroup = $('#spring-group');
  const damperGroup = $('#damper-group');
  const canvas = $('#chart');
  const ctx = canvas.getContext('2d');
  const tooltip = $('#chart-tooltip');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const chartColors = { position: '#65e8c3', velocity: '#7daaff', energy: '#ad9dff' };
  const chartLabels = { position: 'Posición x(t)', velocity: 'Velocidad v(t)', energy: 'Energía E(t)' };
  const chartUnits = { position: 'm', velocity: 'm/s', energy: 'J' };
  const chartNames = { position: 'posición', velocity: 'velocidad', energy: 'energía mecánica' };
  let params = P.parameters(config);
  let state = { x: 0, v: 0, t: 0 };
  let running = false;
  let speed = 1;
  let direction = 1;
  let forces = false;
  let chartMode = 'position';
  let history = [];
  let events = [];
  let lastFrame = 0;
  let lastPaint = 0;
  let sampleClock = 0;
  let visualScale = 125;
  let dragging = false;
  let dragOffset = 0;
  let toastTimer = 0;
  let pulseTimer = 0;
  let chartGeometry = null;
  let chartHover = null;
  let currentModule = 'mechanics';

  function format(value, digits = 2) {
    if (value === null || !Number.isFinite(value)) return '—';
    if (Math.abs(value) < 0.5 * 10 ** -digits) value = 0;
    return value.toFixed(digits);
  }

  function compact(value, digits = 2) {
    if (value === null || !Number.isFinite(value)) return '—';
    if (Math.abs(value) < 0.5 * 10 ** -digits) value = 0;
    return Number(value.toFixed(digits)).toString();
  }

  function signed(value, digits = 2) { return `${value >= 0 ? '+' : '−'}${format(Math.abs(value), digits)}`; }

  function notify(message) {
    const toast = $('#toast');
    toast.querySelector('span').textContent = message;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 2800);
  }

  function sample(value = state) { return { t: value.t, x: value.x, v: value.v, energy: P.energy(value, params).total }; }

  function record(value = state, replace = false) {
    const point = sample(value);
    if (history.length && Math.abs(history[history.length - 1].t - point.t) < 1e-6) {
      if (replace) history[history.length - 1] = point;
      return;
    }
    history.push(point);
    if (history.length > 7200) history.shift();
  }

  function markEvent() {
    if (state.t > 0.02) events.push(state.t);
    if (events.length > 100) events.shift();
  }

  function updateRange(name) {
    const slider = $(`#${name}-slider`);
    const number = $(`#${name}-number`);
    if (!slider || !number) return;
    const value = config[name];
    slider.value = value;
    if (document.activeElement !== number) number.value = name === 'mass' ? format(value, 1) : compact(value, 2);
    const percentage = (value - Number(slider.min)) / (Number(slider.max) - Number(slider.min)) * 100;
    slider.style.setProperty('--fill', `${percentage}%`);
  }

  function updateComponents() {
    $('#springs-count').textContent = config.springs;
    $('#dampers-count').textContent = config.dampers;
    $$('[data-component]').forEach(button => {
      const limits = P.LIMITS[button.dataset.component];
      const step = Number(button.dataset.step);
      button.disabled = step < 0 ? config[button.dataset.component] <= limits[0] : config[button.dataset.component] >= limits[1];
    });
  }

  function updateMetrics() {
    $('#metric-mass').textContent = format(params.m, 1);
    $('#metric-stiffness').textContent = compact(params.k);
    $('#metric-damping').textContent = compact(params.c);
    $('#metric-frequency').textContent = format(params.omega);
    $('#metric-period').textContent = params.period === null ? 'Sin frecuencia natural' : `Tₙ = ${format(params.period)} s`;
    $('#metric-springs').textContent = config.springs === 0 ? 'Sin resortes' : `${config.springs} resorte${config.springs === 1 ? '' : 's'} en paralelo`;
    $('#metric-dampers').textContent = config.dampers === 0 ? 'Sin amortiguadores' : `${config.dampers} amortiguador${config.dampers === 1 ? '' : 'es'} en paralelo`;
    $('#mass-label').textContent = `${format(params.m, 1)} kg`;
    $('#damping-ratio').textContent = params.zeta === null ? '—' : format(params.zeta, 3);
    const regime = {
      underdamped: ['Subamortiguado', 'La masa oscila alrededor del equilibrio y pierde energía con cada movimiento hasta detenerse.'],
      critical: ['Críticamente amortiguado', 'La masa vuelve al equilibrio sin oscilar y lo hace lo más rápido posible para este sistema.'],
      overdamped: ['Sobreamortiguado', 'La masa vuelve al equilibrio sin oscilar, pero más lentamente que en el caso crítico.'],
      undamped: ['Sin amortiguamiento', 'El sistema conserva su energía: la masa oscila indefinidamente si no hay fricción ni fuerzas externas.'],
      'no-spring': ['Sin resorte', 'No hay fuerza que devuelva la masa al equilibrio. Con amortiguamiento, la velocidad disminuye; sin él, sigue moviéndose.']
    }[params.regime];
    $('#insight-title').textContent = regime[0];
    $('#insight-description').textContent = regime[1];
    $('#regime-indicator').dataset.regime = params.regime;
    updateComponents();
  }

  function updatePresetSelection(name) {
    $$('.preset').forEach(button => {
      const active = button.dataset.preset === name;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
  }

  function matchPreset() {
    if (config.springs !== 1 || config.dampers !== 1) return null;
    if (config.mass === 2 && config.spring === 20 && Math.abs(config.damper - 1.2) < 0.001) return 'oscillating';
    if (config.mass === 2 && config.spring === 20 && Math.abs(config.damper - 12.65) < 0.001) return 'critical';
    if (config.mass === 2 && config.spring === 20 && Math.abs(config.damper - 18) < 0.001) return 'overdamped';
    return null;
  }

  function syncConfiguration() {
    params = P.parameters(config);
    ['mass', 'spring', 'damper', 'impulse'].forEach(updateRange);
    updateMetrics();
    updatePresetSelection(matchPreset());
    updateScene();
    drawChart();
  }

  function changeConfiguration(key, value, announce = false) {
    const limits = P.LIMITS[key];
    if (!Number.isFinite(value)) return;
    const step = key === 'mass' ? 0.1 : key === 'spring' ? 1 : key === 'damper' ? 0.05 : key === 'impulse' ? 0.5 : 1;
    const rounded = Number((Math.round((value - limits[0]) / step) * step + limits[0]).toFixed(2));
    const next = P.clamp(rounded, limits[0], limits[1]);
    if (next === config[key]) { updateRange(key); return; }
    if (key !== 'impulse') markEvent();
    config[key] = next;
    params = P.parameters(config);
    if (key !== 'impulse') { record(state, true); }
    syncConfiguration();
    if (announce) notify('Parámetros actualizados. La simulación continúa desde su estado actual.');
  }

  function updateLiveStatus() {
    const live = $('#live-status');
    const atRest = Math.abs(state.x) < 0.008 && Math.abs(state.v) < 0.008;
    const text = dragging ? 'Arrastrando' : running ? (atRest ? 'En equilibrio' : 'En movimiento') : (atRest ? 'En equilibrio' : 'En pausa');
    live.querySelector('span').textContent = text;
    live.classList.toggle('paused', !running && !atRest || dragging);
    $('#play-icon').setAttribute('href', running ? '#i-pause' : '#i-play');
    $('#play-pause').setAttribute('aria-label', running ? 'Pausar simulación' : 'Reanudar simulación');
    $('#play-pause').title = running ? 'Pausar simulación' : 'Reanudar simulación';
  }

  function svgElement(name, attributes) {
    const element = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    return element;
  }

  function springPath(start, end, y) {
    const padding = Math.min(15, (end - start) / 6);
    const first = start + padding, last = end - padding;
    const turns = 9, steps = turns * 2;
    let path = `M${start} ${y}H${first}`;
    for (let i = 0; i <= steps; i++) {
      const x = first + (last - first) * i / steps;
      const dy = i === 0 || i === steps ? 0 : (i % 2 ? -13 : 13);
      path += `L${x.toFixed(2)} ${(y + dy).toFixed(2)}`;
    }
    return `${path}H${end}`;
  }

  function renderComponents(massLeft) {
    springGroup.replaceChildren();
    damperGroup.replaceChildren();
    for (let index = 0; index < config.springs; index++) {
      const y = 127 + (index - (config.springs - 1) / 2) * 18;
      springGroup.append(svgElement('path', { d: springPath(100, massLeft, y) }));
    }
    for (let index = 0; index < config.dampers; index++) {
      const y = 191 + (index - (config.dampers - 1) / 2) * 15;
      const start = Math.max(113, massLeft - 111), end = massLeft - 12;
      const width = Math.max(18, end - start), piston = start + width * 0.55;
      damperGroup.append(svgElement('path', { d: `M100 ${y}H${start}M${piston} ${y}H${massLeft}` }));
      damperGroup.append(svgElement('rect', { x: start, y: y - 13, width, height: 26, rx: 2, fill: 'url(#damper-fill)' }));
      damperGroup.append(svgElement('rect', { x: start + 3, y: y - 9, width: Math.max(3, piston - start - 4), height: 18, fill: '#47416f', opacity: '.63', stroke: 'none' }));
      damperGroup.append(svgElement('path', { d: `M${start} ${y - 15}V${y + 15}M${end} ${y - 15}V${y + 15}M${piston} ${y - 10}V${y + 10}` }));
    }
  }

  function forceArrow(path, label, origin, y, value, labelY) {
    const length = Math.min(76, Math.max(0, Math.abs(value) * 3));
    const sign = value < 0 ? -1 : 1;
    const end = origin + sign * length;
    path.setAttribute('d', `M${origin} ${y}H${end}`);
    path.style.opacity = length < 2 ? '0' : '1';
    label.setAttribute('x', (origin + end) / 2);
    label.setAttribute('y', labelY);
    label.style.opacity = length < 2 ? '0' : '1';
  }

  function updateScene() {
    visualScale = Math.min(125, 205 / Math.max(1, Math.abs(state.x)));
    const center = 450 + state.x * visualScale;
    const massLeft = center - 43;
    massGroup.setAttribute('transform', `translate(${massLeft.toFixed(2)} 106)`);
    $('#displacement-line').setAttribute('d', `M450 85H${center}`);
    $('#displacement-start').setAttribute('d', 'M450 81V89');
    $('#displacement-end').setAttribute('d', `M${center} 81V89`);
    $('#displacement-line').style.opacity = Math.abs(state.x) < 0.02 ? '0' : '.7';
    $('#displacement-start').style.opacity = Math.abs(state.x) < 0.02 ? '0' : '.7';
    $('#displacement-end').style.opacity = Math.abs(state.x) < 0.02 ? '0' : '.7';
    $('#scene-displacement').innerHTML = `${signed(state.x)} <small>m</small>`;
    renderComponents(massLeft);
    $('#forces-group').setAttribute('opacity', forces ? '1' : '0');
    $('#forces-group').setAttribute('aria-hidden', String(!forces));
    if (forces) {
      forceArrow($('#spring-force'), $('#spring-force-label'), center, 98, -params.k * state.x, 88);
      forceArrow($('#damper-force'), $('#damper-force-label'), center, 238, -params.c * state.v, 253);
    }
    scene.setAttribute('aria-label', `Masa de ${format(params.m, 1)} kilogramos, ${config.springs} resortes y ${config.dampers} amortiguadores. Posición ${format(state.x)} metros.`);
  }

  function setDirection(value) {
    direction = value;
    const icon = value > 0 ? '#i-arrow-right' : '#i-arrow-left';
    $('#push-icon').setAttribute('href', icon);
    $('#direction-icon').setAttribute('href', icon);
    $('#direction-toggle').setAttribute('aria-label', `Cambiar dirección del empuje, actualmente a la ${value > 0 ? 'derecha' : 'izquierda'}`);
  }

  function push() {
    if (dragging) return;
    markEvent();
    state = P.applyImpulse(state, params, direction * config.impulse);
    record(state, true);
    running = true;
    lastFrame = performance.now();
    massGroup.classList.add('pushed');
    clearTimeout(pulseTimer);
    pulseTimer = setTimeout(() => massGroup.classList.remove('pushed'), 320);
    updateLiveStatus();
    updateScene();
    drawChart();
    notify(`Empuje de ${compact(config.impulse)} N·s hacia la ${direction > 0 ? 'derecha' : 'izquierda'}.`);
  }

  function togglePlay() {
    if (dragging) return;
    if (!running && params.k > 0 && Math.abs(state.x) < 0.001 && Math.abs(state.v) < 0.001 && history.length <= 1) {
      state = { x: 0.75, v: 0, t: 0 };
      history = [];
      events = [];
      record();
    }
    running = !running;
    lastFrame = performance.now();
    updateLiveStatus();
    notify(running ? 'Simulación reanudada.' : 'Simulación en pausa.');
  }

  function resetMotion(demo = false) {
    state = { x: demo ? 0.75 : 0, v: 0, t: 0 };
    history = [];
    events = [];
    sampleClock = 0;
    record();
    if (demo) {
      const dt = 1 / 120;
      for (let i = 0; i < 420; i++) {
        state = P.advance(state, params, dt);
        if (i % 6 === 5) record();
      }
      record();
    }
    running = demo && !reducedMotion;
    lastFrame = performance.now();
    updateLiveStatus();
    updateScene();
    drawChart();
  }

  function resetAll() {
    Object.assign(config, defaults);
    speed = 1;
    $('#speed').value = '1';
    forces = false;
    $('#forces-toggle').setAttribute('aria-pressed', 'false');
    setDirection(1);
    selectChart('position');
    syncConfiguration();
    resetMotion(true);
    notify('Valores y simulación restablecidos.');
  }

  function applyPreset(name) {
    Object.assign(config, { mass: 2, spring: 20, springs: 1, dampers: 1, impulse: 8, damper: name === 'critical' ? 12.65 : name === 'overdamped' ? 18 : 1.2 });
    syncConfiguration();
    resetMotion(false);
    state.x = 0.75;
    record(state, true);
    running = true;
    lastFrame = performance.now();
    updateLiveStatus();
    updateScene();
    drawChart();
    const label = name === 'critical' ? 'Críticamente amortiguado' : name === 'overdamped' ? 'Sobreamortiguado' : 'Subamortiguado';
    notify(`${label}: caso aplicado.`);
  }

  function selectChart(mode) {
    chartMode = mode;
    $$('[data-chart]').forEach(button => {
      const active = button.dataset.chart === mode;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
    });
    $('#chart-legend').textContent = chartLabels[mode];
    $('#chart-zero-label').textContent = mode === 'position' ? 'Equilibrio' : mode === 'velocity' ? 'v = 0' : 'E = 0';
    $('#chart-dot').style.background = chartColors[mode];
    canvas.setAttribute('aria-label', `Gráfica de ${chartNames[mode]} frente al tiempo, en ${chartUnits[mode]} y segundos`);
    chartHover = null;
    tooltip.hidden = true;
    drawChart();
  }

  function niceMaximum(maximum, minimum) {
    if (maximum <= minimum) return minimum;
    const exponent = 10 ** Math.floor(Math.log10(maximum));
    const fraction = maximum / exponent;
    const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10;
    return nice * exponent;
  }

  function chartValue(point) { return point[chartMode === 'position' ? 'x' : chartMode === 'velocity' ? 'v' : 'energy']; }

  function drawChart() {
    if (!ctx || !canvas.clientWidth || !canvas.clientHeight) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = rect.width, height = rect.height;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const left = 39, right = width - 12, top = 11, bottom = height - 25;
    const plotWidth = right - left, plotHeight = bottom - top;
    if (plotWidth <= 0 || plotHeight <= 0) return;
    const end = Math.max(10, state.t);
    const start = Math.max(0, end - 10);
    const visible = history.filter(point => point.t >= start - 0.08 && point.t <= end + 0.08);
    let max = 0;
    visible.forEach(point => { max = Math.max(max, Math.abs(chartValue(point))); });
    const minimum = chartMode === 'position' ? 1 : chartMode === 'velocity' ? 2 : 5;
    max = niceMaximum(max * 1.05, minimum);
    const yMin = chartMode === 'energy' ? 0 : -max;
    const yMax = max;
    const getX = time => left + (time - start) / (end - start) * plotWidth;
    const getY = value => bottom - (value - yMin) / (yMax - yMin) * plotHeight;
    chartGeometry = { left, right, top, bottom, start, end, getX, getY };
    ctx.font = '8px Inter, sans-serif';
    ctx.lineWidth = 1;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const ticks = chartMode === 'energy' ? [0, max / 2, max] : [-max, -max / 2, 0, max / 2, max];
    ticks.forEach(value => {
      const y = getY(value);
      ctx.beginPath();
      ctx.strokeStyle = value === 0 ? '#506889' : '#263952';
      ctx.setLineDash(value === 0 ? [4, 4] : [2, 4]);
      ctx.moveTo(left, y); ctx.lineTo(right, y); ctx.stroke();
      ctx.fillStyle = '#748eb1';
      ctx.fillText(compact(value, 2), left - 7, y);
    });
    ctx.setLineDash([2, 4]);
    ctx.strokeStyle = '#253750';
    const tickStart = Math.ceil(start / 2) * 2;
    for (let time = tickStart; time <= end + 0.01; time += 2) {
      const x = getX(time);
      ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, bottom); ctx.stroke();
      ctx.fillStyle = '#748eb1'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      ctx.fillText(String(time), x, bottom + 7);
    }
    ctx.setLineDash([]);
    ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; ctx.fillStyle = '#7f9bbe';
    const axis = chartMode === 'position' ? 'x (m)' : chartMode === 'velocity' ? 'v (m/s)' : 'E (J)';
    ctx.fillText(axis, 0, top + 1);
    ctx.textAlign = 'right'; ctx.textBaseline = 'bottom'; ctx.fillText('t (s)', right, top + 1);
    if (events.length) {
      ctx.strokeStyle = '#536b8b'; ctx.setLineDash([2, 4]);
      events.forEach(time => {
        if (time < start || time > end) return;
        const x = getX(time); ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, bottom); ctx.stroke();
      });
      ctx.setLineDash([]);
    }
    if (visible.length) {
      const color = chartColors[chartMode];
      const zero = getY(0);
      const gradient = ctx.createLinearGradient(0, top, 0, bottom);
      gradient.addColorStop(0, chartMode === 'position' ? '#60e8c32a' : chartMode === 'velocity' ? '#7daaff29' : '#ad9dff29');
      gradient.addColorStop(1, chartMode === 'position' ? '#60e8c305' : chartMode === 'velocity' ? '#7daaff05' : '#ad9dff05');
      const points = visible.map(point => ({ x: getX(point.t), y: getY(chartValue(point)) }));
      if (points.length > 1) {
        ctx.beginPath(); ctx.moveTo(points[0].x, zero);
        points.forEach(point => ctx.lineTo(point.x, point.y));
        ctx.lineTo(points[points.length - 1].x, zero); ctx.closePath(); ctx.fillStyle = gradient; ctx.fill();
      }
      ctx.beginPath(); points.forEach((point, index) => index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
      ctx.strokeStyle = color; ctx.lineWidth = 1.8; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke();
      const last = points[points.length - 1];
      ctx.beginPath(); ctx.arc(last.x, last.y, 5, 0, Math.PI * 2); ctx.fillStyle = `${color}27`; ctx.fill();
      ctx.beginPath(); ctx.arc(last.x, last.y, 2.5, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
    }
    if (chartHover !== null) drawHover(chartHover);
    $('#chart-time').textContent = format(state.t);
  }

  function drawHover(time) {
    if (!chartGeometry) return;
    const { left, right, top, bottom, getX, getY } = chartGeometry;
    const x = getX(time);
    if (x < left || x > right) return;
    let nearest = null;
    for (const point of history) if (point.t <= time + 0.05 && (!nearest || Math.abs(point.t - time) < Math.abs(nearest.t - time))) nearest = point;
    if (!nearest || Math.abs(nearest.t - time) > 0.15) { tooltip.hidden = true; return; }
    const y = getY(chartValue(nearest));
    ctx.setLineDash([3, 3]); ctx.strokeStyle = '#617d9f'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, bottom); ctx.stroke(); ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fillStyle = chartColors[chartMode]; ctx.fill();
    const label = chartMode === 'position' ? 'x' : chartMode === 'velocity' ? 'v' : 'E';
    tooltip.textContent = `t = ${format(nearest.t)} s · ${label} = ${format(chartValue(nearest))} ${chartUnits[chartMode]}`;
    tooltip.hidden = false;
    tooltip.style.left = `${P.clamp(x + 9, 2, canvas.clientWidth - tooltip.offsetWidth - 4)}px`;
    tooltip.style.top = `${P.clamp(y - 25, 1, canvas.clientHeight - 26)}px`;
  }

  function exportData() {
    if (!history.length) return;
    const header = 'tiempo_s,posicion_m,velocidad_m_s,energia_J';
    const rows = history.map(point => [point.t, point.x, point.v, point.energy].map(value => Number(value.toFixed(6))).join(','));
    const blob = new Blob([`${header}\n${rows.join('\n')}\n`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = 'oscila-respuesta.csv';
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 500);
    notify('Datos exportados en CSV.');
  }

  function pointerPosition(event) {
    const point = scene.createSVGPoint(); point.x = event.clientX; point.y = event.clientY;
    return point.matrixTransform(scene.getScreenCTM().inverse());
  }

  function startDrag(event) {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    event.preventDefault();
    dragging = true;
    running = false;
    dragOffset = pointerPosition(event).x - (450 + state.x * visualScale);
    massGroup.setPointerCapture(event.pointerId);
    updateLiveStatus();
  }

  function moveDrag(event) {
    if (!dragging) return;
    event.preventDefault();
    const point = pointerPosition(event);
    state.x = P.clamp((point.x - 450 - dragOffset) / visualScale, -1.6, 1.6);
    state.v = 0;
    record(state, true);
    updateScene();
    drawChart();
  }

  function endDrag(event) {
    if (!dragging) return;
    dragging = false;
    if (massGroup.hasPointerCapture(event.pointerId)) massGroup.releasePointerCapture(event.pointerId);
    running = true;
    lastFrame = performance.now();
    record(state, true);
    updateLiveStatus();
    notify(`Masa soltada desde ${signed(state.x)} m.`);
  }

  function openGuide() { (currentModule === 'filters' ? $('#filter-guide-dialog') : $('#guide-dialog')).showModal(); closeSidebar(); }
  function closeGuide() { if ($('#guide-dialog').open) $('#guide-dialog').close(); if ($('#filter-guide-dialog').open) $('#filter-guide-dialog').close(); }
  function closeSidebar() {
    $('#sidebar').classList.remove('open');
    syncSidebarInert();
    $('#sidebar-backdrop').hidden = true;
    $('#menu-toggle').setAttribute('aria-expanded', 'false');
    $('#menu-toggle').setAttribute('aria-label', 'Abrir menú');
  }

  function syncSidebarInert() {
    const mobile = window.matchMedia('(max-width: 700px)').matches;
    $('#sidebar').inert = mobile && !$('#sidebar').classList.contains('open');
  }

  function setActiveNav(id) {
    const normalized = id === 'filtros-teoria' ? 'ecuaciones' : id === 'filtros-historia' ? 'historia' : id;
    $$('.main-nav [data-nav]').forEach(link => {
      const active = link.dataset.nav === normalized;
      link.classList.toggle('active', active);
      if (active) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
    });
  }

  function showModule(module, options = {}) {
    currentModule = module === 'filters' ? 'filters' : 'mechanics';
    const filters = currentModule === 'filters';
    $('#mechanics-module').hidden = filters;
    $('#filters-module').hidden = !filters;
    document.body.dataset.module = currentModule;
    $$('[data-module-tab]').forEach(tab => {
      const active = tab.dataset.moduleTab === currentModule;
      tab.classList.toggle('active', active); tab.setAttribute('aria-selected', String(active)); tab.tabIndex = active ? 0 : -1;
    });
    $('#breadcrumb-module').textContent = filters ? 'Laboratorio 02' : 'Laboratorio 01';
    $('#topic-number').textContent = filters ? '02' : '01';
    $('#topic-title').textContent = filters ? 'Filtros activos y pasivos' : 'Movimiento mecánico';
    $('#topic-detail').textContent = filters ? 'RC · RLC · Sallen-Key' : 'Masa · Resorte · Amortiguador';
    $('#nav-equations').href = filters ? '#filtros-teoria' : '#ecuaciones';
    $('#nav-equations-label').textContent = filters ? 'Teoría de filtros' : 'Ecuaciones';
    $('#nav-history').href = filters ? '#filtros-historia' : '#historia';
    setActiveNav(filters ? 'filtros' : 'laboratorio');
    if (options.hash !== false) {
      const hash = filters ? '#filtros' : '#laboratorio';
      if (window.location.hash !== hash) window.history.replaceState(null, '', hash);
    }
    if (options.scroll !== false) window.scrollTo({ top: 0, behavior: 'instant' });
    window.dispatchEvent(new CustomEvent('oscila:module', { detail: { module: currentModule } }));
    if (!filters) requestAnimationFrame(drawChart);
  }

  function routeFromHash() {
    const id = window.location.hash.slice(1);
    if (id === 'filtros' || id.startsWith('filtros-')) {
      showModule('filters', { hash: false, scroll: false });
      if (id !== 'filtros') { setActiveNav(id); requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })); }
    } else if (id === 'laboratorio' || id === 'ecuaciones' || id === 'historia' || !id) {
      showModule('mechanics', { hash: false, scroll: false });
      if (id) setActiveNav(id);
    }
  }

  ['mass', 'spring', 'damper', 'impulse'].forEach(name => {
    $(`#${name}-slider`).addEventListener('input', event => changeConfiguration(name, Number(event.target.value)));
    const field = $(`#${name}-number`);
    field.addEventListener('change', event => {
      const value = event.target.value.trim() === '' ? config[name] : Number(event.target.value);
      changeConfiguration(name, value);
      field.value = name === 'mass' ? format(config[name], 1) : compact(config[name]);
    });
    field.addEventListener('keydown', event => { if (event.key === 'Enter') field.blur(); });
  });
  $$('[data-component]').forEach(button => button.addEventListener('click', () => {
    const key = button.dataset.component;
    changeConfiguration(key, config[key] + Number(button.dataset.step), true);
  }));
  $$('.preset').forEach(button => button.addEventListener('click', () => applyPreset(button.dataset.preset)));
  $$('[data-chart]').forEach(button => {
    button.addEventListener('click', () => selectChart(button.dataset.chart));
    button.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const tabs = $$('[data-chart]');
      const index = tabs.indexOf(button);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
      selectChart(tabs[next].dataset.chart); tabs[next].focus();
    });
  });
  $('#push-button').addEventListener('click', push);
  $('#direction-toggle').addEventListener('click', () => { setDirection(-direction); notify(`Dirección del empuje: ${direction > 0 ? 'derecha' : 'izquierda'}.`); });
  $('#play-pause').addEventListener('click', togglePlay);
  $('#restart').addEventListener('click', () => { resetMotion(false); notify('Movimiento reiniciado. Empuja la masa para comenzar.'); });
  $('#reset-all').addEventListener('click', resetAll);
  $('#forces-toggle').addEventListener('click', () => {
    forces = !forces;
    $('#forces-toggle').setAttribute('aria-pressed', String(forces));
    updateScene();
  });
  $('#speed').addEventListener('change', event => { speed = Number(event.target.value); notify(`Velocidad de simulación: ${speed}×.`); });
  $('#export-data').addEventListener('click', exportData);
  massGroup.addEventListener('pointerdown', startDrag);
  massGroup.addEventListener('pointermove', moveDrag);
  massGroup.addEventListener('pointerup', endDrag);
  massGroup.addEventListener('pointercancel', endDrag);
  massGroup.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    if (event.key === 'Enter' || event.key === ' ') { push(); return; }
    if (event.key === 'Home') { state.x = 0; state.v = 0; running = false; }
    else { state.x = P.clamp(state.x + (event.key === 'ArrowLeft' ? -0.1 : 0.1), -1.6, 1.6); state.v = 0; running = true; }
    record(state, true); updateScene(); updateLiveStatus(); drawChart();
  });
  canvas.addEventListener('pointermove', event => {
    if (!chartGeometry) return;
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    if (x < chartGeometry.left || x > chartGeometry.right) { chartHover = null; tooltip.hidden = true; return; }
    chartHover = chartGeometry.start + (x - chartGeometry.left) / (chartGeometry.right - chartGeometry.left) * (chartGeometry.end - chartGeometry.start);
    drawChart();
  });
  canvas.addEventListener('pointerleave', () => { chartHover = null; tooltip.hidden = true; drawChart(); });
  $$('[data-open-guide]').forEach(button => button.addEventListener('click', openGuide));
  $('#close-guide').addEventListener('click', closeGuide);
  $('#guide-done').addEventListener('click', closeGuide);
  $('#guide-dialog').addEventListener('click', event => { if (event.target === $('#guide-dialog')) closeGuide(); });
  $('#close-filter-guide').addEventListener('click', closeGuide);
  $('#filter-guide-done').addEventListener('click', closeGuide);
  $('#filter-guide-dialog').addEventListener('click', event => { if (event.target === $('#filter-guide-dialog')) closeGuide(); });
  $('#menu-toggle').addEventListener('click', () => {
    const open = $('#sidebar').classList.toggle('open');
    syncSidebarInert();
    if (open) $('#sidebar .nav-link').focus();
    $('#sidebar-backdrop').hidden = !open;
    $('#menu-toggle').setAttribute('aria-expanded', String(open));
    $('#menu-toggle').setAttribute('aria-label', open ? 'Cerrar menú' : 'Abrir menú');
  });
  $('#sidebar-backdrop').addEventListener('click', closeSidebar);
  document.addEventListener('keydown', event => { if (event.key === 'Escape') closeSidebar(); });
  $$('.sidebar a[href^="#"]').forEach(link => link.addEventListener('click', event => {
    const id = link.getAttribute('href').slice(1);
    if (link.dataset.moduleLink) { event.preventDefault(); showModule(link.dataset.moduleLink); }
    else if (id === 'laboratorio') { event.preventDefault(); showModule('mechanics'); }
    else { setActiveNav(id); }
    closeSidebar();
  }));
  $$('[data-module-tab]').forEach(button => {
    button.addEventListener('click', () => showModule(button.dataset.moduleTab));
    button.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const tabs = $$('[data-module-tab]'); const index = tabs.indexOf(button);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
      showModule(tabs[next].dataset.moduleTab); tabs[next].focus();
    });
  });
  $$('a[href="#ecuaciones"]').forEach(link => link.addEventListener('click', () => setActiveNav('ecuaciones')));
  $$('a[href="#filtros-teoria"]').forEach(link => link.addEventListener('click', () => setActiveNav('filtros-teoria')));
  $$('.page-footer a').forEach(link => link.addEventListener('click', event => { if (link.getAttribute('href') === '#laboratorio') { event.preventDefault(); showModule('mechanics'); } else if (link.getAttribute('href') === '#filtros') { event.preventDefault(); showModule('filters'); } }));
  window.addEventListener('hashchange', routeFromHash);
  routeFromHash();
  syncSidebarInert();
  window.addEventListener('resize', syncSidebarInert);
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(drawChart).observe(canvas.parentElement);
  else window.addEventListener('resize', drawChart);
  window.addEventListener('load', drawChart);

  function frame(timestamp) {
    if (!lastFrame) lastFrame = timestamp;
    const elapsed = Math.min((timestamp - lastFrame) / 1000, 0.06);
    lastFrame = timestamp;
    if (running && !dragging && !document.hidden && currentModule === 'mechanics') {
      let remaining = elapsed * speed;
      while (remaining > 1e-8) {
        const dt = Math.min(1 / 240, remaining);
        state = P.advance(state, params, dt);
        remaining -= dt;
        sampleClock += dt;
        if (sampleClock >= 1 / 30 - 1e-8) { record(); sampleClock = 0; }
      }
    }
    if (timestamp - lastPaint > 28 && currentModule === 'mechanics') {
      updateScene();
      updateLiveStatus();
      drawChart();
      lastPaint = timestamp;
    }
    requestAnimationFrame(frame);
  }

  syncConfiguration();
  selectChart('position');
  resetMotion(true);
  requestAnimationFrame(frame);
})();
