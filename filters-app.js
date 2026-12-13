(() => {
  'use strict';
  const F = window.OscilaFilters;
  const $ = selector => document.querySelector(selector);
  const $$ = selector => Array.from(document.querySelectorAll(selector));
  if (!F || !$('#filters-module')) return;
  const config = { ...F.DEFAULTS };
  const signalCanvas = $('#filter-signal-chart');
  const responseCanvas = $('#filter-response-chart');
  const signalCtx = signalCanvas.getContext('2d');
  const responseCtx = responseCanvas.getContext('2d');
  const tooltip = $('#filter-signal-tooltip');
  let signalMode = 'time';
  let responseMode = 'magnitude';
  let showAllComponents = false;
  let signalGeometry = null;
  let toastTimer = 0;
  let applyTimer = 0;

  const format = (value, digits = 2) => Number.isFinite(value) ? (Math.abs(value) < 0.5 * 10 ** -digits ? 0 : value).toFixed(digits) : '—';
  const compact = (value, digits = 2) => Number.isFinite(value) ? Number(value.toFixed(digits)).toString() : '—';
  const hz = value => value >= 1000 ? `${compact(value / 1000, 2)} kHz` : `${compact(value, 0)} Hz`;
  const signed = (value, digits = 2) => `${value >= 0 ? '+' : '−'}${format(Math.abs(value), digits)}`;
  const info = () => F.FILTERS[config.filter];

  function notify(message) {
    const toast = $('#toast');
    toast.querySelector('span').textContent = message;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 2800);
  }

  function updateRange(key) {
    const range = $(`#filter-${key}-range`);
    const number = $(`#filter-${key}`);
    if (!range || !number) return;
    const value = config[key];
    range.value = value;
    if (document.activeElement !== number) number.value = key === 'q' ? format(value, 3) : compact(value, 2);
    const percentage = (value - Number(range.min)) / (Number(range.max) - Number(range.min)) * 100;
    range.style.setProperty('--fill', `${percentage}%`);
  }

  function updateOptions() {
    const select = $('#filter-select');
    const options = Object.entries(F.FILTERS).filter(([, item]) => item.category === config.category);
    if (!options.some(([key]) => key === config.filter)) config.filter = options[0][0];
    select.replaceChildren();
    options.forEach(([key, item]) => {
      const option = document.createElement('option');
      option.value = key; option.textContent = `${item.short} (${item.order}.º orden)`;
      select.append(option);
    });
    select.value = config.filter;
    $$('[data-filter-category]').forEach(button => {
      const active = button.dataset.filterCategory === config.category;
      button.classList.toggle('active', active); button.setAttribute('aria-pressed', String(active));
    });
  }

  function updateControls() {
    $('#filter-waveform').value = config.waveform;
    updateOptions();
    ['frequency', 'amplitude', 'cutoff', 'q', 'gain'].forEach(updateRange);
    const secondFrequency = $('#filter-second-frequency');
    const secondAmplitude = $('#filter-second-amplitude');
    if (document.activeElement !== secondFrequency) secondFrequency.value = compact(config.secondFrequency, 0);
    if (document.activeElement !== secondAmplitude) secondAmplitude.value = compact(config.secondAmplitude, 2);
    const mix = config.waveform === 'mix';
    $('#filter-mix-fields').hidden = !mix;
    $('#filter-frequency-label').textContent = mix ? 'Frecuencia f₁' : 'Frecuencia f';
    $('#filter-amplitude-label').textContent = mix ? 'Amplitud A₁' : 'Amplitud A';
    const filter = info();
    ['filter-q-field', 'filter-q-range', 'filter-q-labels'].forEach(id => { $(`#${id}`).hidden = !filter.q; });
    ['filter-gain-field', 'filter-gain-range', 'filter-gain-labels'].forEach(id => { $(`#${id}`).hidden = !filter.gain; });
    $('#filter-cutoff-label').textContent = filter.frequency === 'center' ? 'Frecuencia central f₀' : filter.frequency === 'natural' ? 'Frecuencia natural f₀' : 'Frecuencia de corte f_c';
    $('#filter-control-note').textContent = config.category === 'passive' ? 'Pasivos: RC y RLC. Sin fuente de alimentación.' : 'Activos: solo RC con op-amp y Sallen-Key. Requieren alimentación.';
  }

  function setConfig(key, value) {
    if (!Number.isFinite(value)) return;
    const limits = F.LIMITS[key];
    if (limits) value = F.clamp(value, limits[0], limits[1]);
    if (key === 'frequency' || key === 'secondFrequency' || key === 'cutoff') value = Math.round(value);
    if (key === 'q' || key === 'gain' || key === 'amplitude' || key === 'secondAmplitude') value = Number(value.toFixed(3));
    config[key] = value;
    render();
  }

  function formatComponent(value) {
    if (value >= 1000) return `${compact(value / 1000, 2)} kΩ`;
    return `${compact(value, 0)} Ω`;
  }

  function formatInductor(value) {
    return value >= 1 ? `${compact(value, 2)} H` : `${compact(value * 1000, 1)} mH`;
  }
  function formatCapacitor(value) {
    return value >= 1e-6 ? `${compact(value * 1e6, 2)} µF` : `${compact(value * 1e9, 2)} nF`;
  }
  function sampleCount(components) {
    const highest = Math.max(config.frequency, ...components.map(component => component.frequency));
    return Math.max(900, Math.min(24000, Math.ceil(3 * highest / config.frequency * 24)));
  }

  function circuitText(x, y, text, extra = '') { return `<text x="${x}" y="${y}" text-anchor="middle" ${extra}>${text}</text>`; }
  function wire(path, extra = '') { return `<path class="circuit-wire" d="${path}" ${extra}/>`; }
  function ground(x, y) { return `<path class="circuit-ground" d="M${x} ${y}v10m-10 0h20m-16 4h12m-8 4h4"/>`; }
  function resistorH(x, y, label) { return `${wire(`M${x - 12} ${y}H${x}`)}<path class="circuit-resistor" d="M${x} ${y}l5-7 8 14 8-14 8 14 8-14 8 14 5-7"/>${wire(`M${x + 50} ${y}H${x + 62}`)}${circuitText(x + 25, y - 15, label)}`; }
  function capacitorH(x, y, label) { return `${wire(`M${x - 12} ${y}H${x + 15}`)}<path class="circuit-capacitor" d="M${x + 15} ${y - 13}v26m12-26v26"/>${wire(`M${x + 27} ${y}H${x + 48}`)}${circuitText(x + 21, y - 18, label)}`; }
  function inductorH(x, y, label) { return `${wire(`M${x - 12} ${y}H${x}`)}<path class="circuit-inductor" d="M${x} ${y}c0-12 10-12 10 0s10 12 10 0 10-12 10 0 10 12 10 0 10-12 10 0"/>${wire(`M${x + 50} ${y}H${x + 62}`)}${circuitText(x + 25, y - 15, label)}`; }
  function resistorV(x, y, label, offset = 23) { return `${wire(`M${x} ${y - 10}V${y}`)}<path class="circuit-resistor" d="M${x} ${y}l-7 5 14 8-14 8 14 8-14 8 7 5"/>${wire(`M${x} ${y + 42}V${y + 52}`)}${circuitText(x + offset, y + 23, label)}`; }
  function capacitorV(x, y, label) { return `${wire(`M${x} ${y - 10}V${y + 12}`)}<path class="circuit-capacitor" d="M${x - 13} ${y + 12}h26m-26 12h26"/>${wire(`M${x} ${y + 24}V${y + 44}`)}${circuitText(x + 23, y + 21, label)}`; }
  function inductorV(x, y, label) { return `${wire(`M${x} ${y - 10}V${y}`)}<path class="circuit-inductor" d="M${x} ${y}c-12 0-12 10 0 10s12 10 0 10-12 10 0 10 12 10 0 10"/>${wire(`M${x} ${y + 40}V${y + 50}`)}${circuitText(x + 23, y + 23, label)}`; }
  function opamp(x, y) { return `<path class="circuit-opamp" d="M${x} ${y - 32}l62 32-62 32Z"/>${circuitText(x + 12, y - 13, '−')}${circuitText(x + 12, y + 18, '+')}${wire(`M${x + 62} ${y}H${x + 84}`)}`; }

  function circuitMarkup() {
    const start = `${circuitText(27, 57, 'Vin', 'class="circuit-caption"')}${wire('M38 75H78')}`;
    const output = `${wire('M305 75H365')}${circuitText(382, 57, 'Vout', 'class="circuit-caption"')}<circle cx="365" cy="75" r="3" fill="#65e8c3"/>`;
    if (config.filter === 'rc-lp') return `${start}${resistorH(90, 75, 'R')}${wire('M152 75H305')}${capacitorV(220, 95, 'C')}${wire('M220 75V85M220 139V155')}${ground(220, 155)}${output}`;
    if (config.filter === 'rc-hp') return `${start}${capacitorH(90, 75, 'C')}${wire('M138 75H305')}${resistorV(220, 95, 'R')}${wire('M220 75V85M220 147V155')}${ground(220, 155)}${output}`;
    if (config.filter === 'rlc-band') return `${start}${inductorH(90, 75, 'L')}${capacitorH(170, 75, 'C')}${wire('M152 75H158M218 75H305')}${resistorV(280, 95, 'R')}${wire('M280 75V85M280 147V155')}${ground(280, 155)}${output}`;
    if (config.filter === 'rlc-notch') return `${start}${resistorH(90, 75, 'R')}${wire('M152 75H305')}${inductorV(220, 85, 'L')}${capacitorV(220, 128, 'C')}${wire('M220 172V174')}${ground(220, 174)}${output}`;
    if (config.filter === 'active-lp' || config.filter === 'active-hp') {
      const network = config.filter === 'active-lp' ? `${resistorH(70, 95, 'R')}${wire('M132 95H180')}${capacitorV(180, 112, 'C')}${wire('M180 95V102M180 156V165')}${ground(180, 165)}` : `${capacitorH(70, 95, 'C')}${wire('M118 95H180')}${resistorV(180, 112, 'R')}${wire('M180 95V102M180 164V165')}${ground(180, 165)}`;
      return `${circuitText(25, 77, 'Vin', 'class="circuit-caption"')}${wire('M38 95H58')}${network}${wire('M180 95H195V150H245V98')}${opamp(245, 80)}${wire('M245 62H220V35H258M332 35H355V80')}${resistorH(270, 35, 'Rf')}${wire('M220 62V65')}${resistorV(220, 75, 'Rg', -23)}${ground(220, 127)}${circuitText(388, 62, 'Vout', 'class="circuit-caption"')}${wire('M329 80H365')}<circle cx="365" cy="80" r="3" fill="#65e8c3"/>`;
    }
    if (config.filter === 'sallen-lp' || config.filter === 'sallen-hp') {
      const low = config.filter === 'sallen-lp';
      const first = low ? resistorH(65, 80, 'R1') : capacitorH(65, 80, 'C1');
      const second = low ? resistorH(145, 80, 'R2') : capacitorH(145, 80, 'C2');
      const shunt = low ? capacitorV(235, 105, 'C2') : resistorV(235, 105, 'R2');
      const feedback = low ? capacitorH(140, 25, 'C1') : resistorH(140, 25, 'R1');
      return `${circuitText(22, 62, 'Vin', 'class="circuit-caption"')}${wire('M32 80H53')}${first}${wire(low ? 'M127 80H133' : 'M113 80H133')}${second}${wire(low ? 'M207 80H235V95M235 80H250V150H285V98' : 'M193 80H235V95M235 80H250V150H285V98')}${shunt}${wire(low ? 'M235 149V165' : 'M235 157V165')}${ground(235, 165)}${wire('M130 80V25H128')}${feedback}${wire(low ? 'M188 25H390V80' : 'M202 25H390V80')}${opamp(285, 80)}${wire('M285 62H270V45H288M362 45H375V80')}${resistorH(300, 45, 'Rf')}${wire('M270 62V65')}${resistorV(270, 75, 'Rg', -23)}${ground(270, 127)}${wire('M369 80H390')}${circuitText(404, 62, 'Vout', 'class="circuit-caption"')}<circle cx="385" cy="80" r="3" fill="#65e8c3"/>`;
    }
    return '';
  }

  function updateCircuit() {
    const filter = info();
    $('#filter-circuit').innerHTML = circuitMarkup();
    $('#filter-circuit').setAttribute('aria-label', `Esquema del filtro ${filter.name}`);
    $('#filter-circuit-subtitle').textContent = filter.short;
    $('#filter-circuit-badge').textContent = filter.category === 'active' ? 'ACTIVO' : 'PASIVO';
    $('#filter-circuit-badge').classList.toggle('active', filter.category === 'active');
    const values = F.componentValues(config.filter, config);
    if (config.filter.startsWith('rc-')) $('#filter-circuit-note').textContent = `R ≈ ${formatComponent(values.r)} · C = 100 nF`;
    else if (config.filter.startsWith('rlc-')) $('#filter-circuit-note').textContent = `R ≈ ${formatComponent(values.r)} · L ≈ ${formatInductor(values.l)} · C = 1 µF`;
    else if (config.filter.startsWith('active-')) $('#filter-circuit-note').textContent = `R ≈ ${formatComponent(values.r)} · C = 100 nF · Rg = 10 kΩ · Rf = ${formatComponent(values.rf)}`;
    else if (config.filter === 'sallen-lp') $('#filter-circuit-note').textContent = `R1 = R2 = ${formatComponent(values.r1)} · C1 = ${formatCapacitor(values.c1)} · C2 = ${formatCapacitor(values.c2)}\nRg = ${formatComponent(values.rg)} · Rf = ${formatComponent(values.rf)} · Q = ${format(config.q, 3)}`;
    else $('#filter-circuit-note').textContent = `C1 = C2 = ${formatCapacitor(values.c1)} · R1 = ${formatComponent(values.r1)} · R2 = ${formatComponent(values.r2)}\nRg = ${formatComponent(values.rg)} · Rf = ${formatComponent(values.rf)} · Q = ${format(config.q, 3)}`;
  }

  function updateMetrics() {
    const components = F.outputComponents(config);
    const input = F.dominant(components, 'inputAmplitude');
    const output = F.dominant(components, 'outputAmplitude');
    const filter = info();
    $('#filter-metric-frequency').textContent = compact(config.frequency, 0);
    $('#filter-metric-cutoff').textContent = compact(config.cutoff, 0);
    $('#filter-metric-amplitude').textContent = output ? format(output.outputAmplitude, 2) : '0.00';
    $('#filter-metric-dominant').textContent = output ? compact(output.frequency, 0) : '—';
    $('#filter-metric-amplitude-note').textContent = output ? `Componente de ${hz(output.frequency)}` : 'Sin señal';
    $('#filter-metric-dominant-note').textContent = input ? `Entrada: ${hz(input.frequency)}` : 'Entrada: sin señal';
    $('#filter-metric-order').textContent = `${filter.order}.º orden · ${filter.category === 'active' ? 'activo' : 'pasivo'}`;
    $('#filter-cutoff-metric-label').innerHTML = filter.frequency === 'center' ? 'Frecuencia central <span>f₀</span>' : filter.frequency === 'natural' ? 'Frecuencia natural <span>f₀</span>' : 'Frecuencia de corte <span>f_c</span>';
    const waveformName = { sine: 'Seno puro', square: 'Cuadrada', triangle: 'Triangular', mix: 'Dos tonos' }[config.waveform];
    $('#filter-metric-signal').textContent = config.waveform === 'mix' ? `Dos tonos · ${hz(config.frequency)} y ${hz(config.secondFrequency)}` : `${waveformName}${components.length > 1 ? ` · ${components.length} armónicos` : ''}`;
    $('#filter-input-summary').textContent = input ? `Entrada: ${hz(input.frequency)} · ${format(input.inputAmplitude)} V` : 'Entrada: sin señal';
    $('#filter-output-summary').textContent = output ? `Salida: ${hz(output.frequency)} · ${format(output.outputAmplitude)} V` : 'Salida: sin señal';
    $('#filter-response-marker').textContent = `${filter.frequency === 'cutoff' ? 'f_c' : 'f₀'} = ${hz(config.cutoff)}`;
    $('#filter-response-note').textContent = filter.order === 1 ? '−3 dB en f_c' : filter.kind === 'bandpass' || filter.kind === 'notch' ? `BW ≈ ${hz(config.cutoff / config.q)}` : `Q = ${format(config.q, 3)}`;
    $('#filter-equation-name').textContent = filter.name;
    $('#filter-theory-description').textContent = filter.description;
    $('#filter-equation').textContent = filter.formula;
    $('#filter-frequency-formula').textContent = filter.frequencyFormula;
    const base = components.find(component => component.frequency === config.frequency) || components[0];
    if (!input) {
      $('#filter-insight-title').textContent = 'No hay señal de entrada.';
      $('#filter-insight-text').textContent = 'Aumenta la amplitud de al menos un tono para observar la respuesta del filtro.';
    } else if (!output) {
      $('#filter-insight-title').textContent = 'El filtro elimina la señal a esta frecuencia.';
      $('#filter-insight-text').textContent = `La entrada tiene ${format(input.inputAmplitude)} V a ${hz(input.frequency)}, pero la salida ideal es 0 V. No hay una frecuencia dominante de salida.`;
    } else if (config.waveform === 'mix' && input.frequency !== output.frequency) {
      const other = components.find(component => component.frequency === input.frequency);
      $('#filter-insight-title').textContent = 'La frecuencia dominante cambia.';
      $('#filter-insight-text').textContent = `La entrada domina en ${hz(input.frequency)} (${format(input.inputAmplitude)} V); la salida domina en ${hz(output.frequency)} (${format(output.outputAmplitude)} V). El tono de ${hz(input.frequency)} queda en ${format(other.outputAmplitude)} V (${signed(other.gainDb)} dB).`;
    } else if (config.waveform === 'sine') {
      $('#filter-insight-title').textContent = `La frecuencia se mantiene en ${hz(config.frequency)}.`;
      $('#filter-insight-text').textContent = `La amplitud cambia de ${format(base.inputAmplitude)} V a ${format(base.outputAmplitude)} V (${signed(base.gainDb)} dB) y la fase se desplaza ${signed(base.phaseShift)}°. Un filtro lineal no cambia la frecuencia de una senoide pura.`;
    } else {
      $('#filter-insight-title').textContent = filter.kind === 'lowpass' ? 'El filtro favorece las frecuencias bajas.' : filter.kind === 'highpass' ? 'El filtro favorece las frecuencias altas.' : filter.kind === 'bandpass' ? 'El filtro favorece la banda alrededor de f₀.' : 'El filtro rechaza una banda alrededor de f₀.';
      $('#filter-insight-text').textContent = `La componente dominante de entrada está en ${hz(input.frequency)} y la de salida en ${hz(output.frequency)}. Cada armónico se multiplica por |H(f)| y se desplaza según su fase.`;
    }
  }

  function updateTable() {
    const components = F.outputComponents(config);
    const body = $('#filter-components-body');
    body.replaceChildren();
    const shown = showAllComponents ? components : components.slice(0, 4);
    const dominant = F.dominant(components, 'outputAmplitude');
    shown.forEach(component => {
      const row = document.createElement('tr');
      if (dominant && component.frequency === dominant.frequency) row.classList.add('dominant');
      const values = [hz(component.frequency), `${format(component.inputAmplitude)} V`, `${format(component.outputAmplitude)} V`, `${signed(component.gainDb)} dB`, `${signed(component.phaseShift)}°`];
      values.forEach(value => { const cell = document.createElement('td'); cell.textContent = value; row.append(cell); });
      body.append(row);
    });
    if (!shown.length) { const row = document.createElement('tr'); const cell = document.createElement('td'); cell.colSpan = 5; cell.textContent = 'Sin componentes: aumenta la amplitud.'; row.append(cell); body.append(row); }
    const button = $('#filter-show-components');
    button.hidden = components.length <= 4;
    button.textContent = showAllComponents ? 'Ver menos' : `Ver todos (${components.length})`;
  }

  function canvasSetup(canvas, ctx) {
    if (!ctx || !canvas.clientWidth || !canvas.clientHeight) return null;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(rect.width * dpr) || canvas.height !== Math.round(rect.height * dpr)) {
      canvas.width = Math.round(rect.width * dpr); canvas.height = Math.round(rect.height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, rect.width, rect.height);
    return { width: rect.width, height: rect.height, left: 42, right: rect.width - 13, top: 14, bottom: rect.height - 28 };
  }

  function niceMax(value, minimum = 1) {
    if (value <= minimum) return minimum;
    const exponent = 10 ** Math.floor(Math.log10(value));
    const fraction = value / exponent;
    return (fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10) * exponent;
  }

  function logRange(components) {
    const frequencies = components.map(component => component.frequency);
    const min = Math.min(20, config.cutoff / 10, ...frequencies.map(f => f / 2));
    const max = Math.max(5000, config.cutoff * 10, ...frequencies.map(f => f * 1.3));
    return { min: Math.max(1, min), max: Math.min(200000, max) };
  }

  function logTicks(min, max) { return [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000].filter(value => value >= min && value <= max); }

  function drawGrid(ctx, geometry, yTicks, xTicks, getX, getY, formatY, formatX) {
    const { left, right, top, bottom } = geometry;
    ctx.font = '9px Inter, sans-serif'; ctx.lineWidth = 1; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    yTicks.forEach(value => { const y = getY(value); ctx.beginPath(); ctx.strokeStyle = value === 0 ? '#506889' : '#263952'; ctx.setLineDash(value === 0 ? [4, 4] : [2, 4]); ctx.moveTo(left, y); ctx.lineTo(right, y); ctx.stroke(); ctx.fillStyle = '#748eb1'; ctx.fillText(formatY(value), left - 7, y); });
    ctx.setLineDash([2, 4]); ctx.strokeStyle = '#253750';
    xTicks.forEach(value => { const x = getX(value); ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, bottom); ctx.stroke(); ctx.fillStyle = '#748eb1'; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillText(formatX(value), x, bottom + 7); });
    ctx.setLineDash([]);
  }

  function drawSignal() {
    const geometry = canvasSetup(signalCanvas, signalCtx);
    if (!geometry) return;
    const { width, height, left, right, top, bottom } = geometry;
    const components = F.outputComponents(config);
    if (signalMode === 'time') drawTime(geometry, components); else drawSpectrum(geometry, components);
    $('#filter-chart-caption').textContent = signalMode === 'time' ? 'Tiempo · 3 ciclos de la frecuencia base' : 'Espectro · amplitud por frecuencia';
    signalCanvas.setAttribute('aria-label', signalMode === 'time' ? 'Señales de entrada y salida frente al tiempo, en voltios y milisegundos' : 'Espectro de entrada y salida, amplitud en voltios frente a frecuencia en hercios');
  }

  function drawTime(geometry, components) {
    const ctx = signalCtx, { left, right, top, bottom } = geometry;
    const duration = 3 / config.frequency;
    let max = 0;
    const count = sampleCount(components);
    for (let i = 0; i <= count; i++) { const t = duration * i / count; max = Math.max(max, Math.abs(F.sample(components, t, false)), Math.abs(F.sample(components, t, true))); }
    max = niceMax(max * 1.15, 0.5);
    const getX = time => left + time / duration * (right - left);
    const getY = value => bottom - (value + max) / (2 * max) * (bottom - top);
    drawGrid(ctx, geometry, [-max, -max / 2, 0, max / 2, max], [0, duration / 4, duration / 2, duration * 3 / 4, duration], getX, getY, value => compact(value, 2), value => compact(value * 1000, 1));
    ctx.fillStyle = '#7f9bbe'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; ctx.fillText('V', 0, top + 1); ctx.textAlign = 'right'; ctx.fillText('t (ms)', right, top + 1);
    function line(output) {
      ctx.beginPath();
      const count = sampleCount(components);
    for (let i = 0; i <= count; i++) { const t = duration * i / count; const y = getY(F.sample(components, t, output)); const x = getX(t); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
      ctx.strokeStyle = output ? '#63e8c3' : '#75a7ff'; ctx.lineWidth = output ? 2 : 1.6; ctx.setLineDash(output ? [] : [5, 4]); ctx.stroke(); ctx.setLineDash([]);
    }
    line(false); line(true);
    signalGeometry = { ...geometry, duration, getX, getY, components };
  }

  function drawSpectrum(geometry, components) {
    const ctx = signalCtx, { left, right, top, bottom } = geometry;
    const range = logRange(components);
    const max = niceMax(Math.max(0, ...components.map(c => Math.max(c.inputAmplitude, c.outputAmplitude))) * 1.15, 0.5);
    const getX = frequency => left + (Math.log10(frequency) - Math.log10(range.min)) / (Math.log10(range.max) - Math.log10(range.min)) * (right - left);
    const getY = value => bottom - value / max * (bottom - top);
    drawGrid(ctx, geometry, [0, max / 4, max / 2, max * 3 / 4, max], logTicks(range.min, range.max), getX, getY, value => compact(value, 2), value => value >= 1000 ? `${compact(value / 1000)}k` : String(value));
    ctx.fillStyle = '#7f9bbe'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; ctx.fillText('V', 0, top + 1); ctx.textAlign = 'right'; ctx.fillText('f (Hz)', right, top + 1);
    const bar = Math.max(3, Math.min(11, (right - left) / (components.length * 5 || 1)));
    components.forEach(component => {
      const x = getX(component.frequency);
      ctx.fillStyle = '#75a7ff'; ctx.globalAlpha = .72; ctx.fillRect(x - bar - 1, getY(component.inputAmplitude), bar, bottom - getY(component.inputAmplitude));
      ctx.fillStyle = '#63e8c3'; ctx.globalAlpha = .95; ctx.fillRect(x + 1, getY(component.outputAmplitude), bar, bottom - getY(component.outputAmplitude)); ctx.globalAlpha = 1;
    });
    signalGeometry = null;
  }

  function drawResponse() {
    const geometry = canvasSetup(responseCanvas, responseCtx);
    if (!geometry) return;
    const ctx = responseCtx, { left, right, top, bottom } = geometry;
    const components = F.outputComponents(config);
    const range = logRange(components);
    const getX = frequency => left + (Math.log10(frequency) - Math.log10(range.min)) / (Math.log10(range.max) - Math.log10(range.min)) * (right - left);
    const gainDb = info().gain ? F.decibels(config.gain) : 0;
    const yMin = responseMode === 'magnitude' ? -60 : -180;
    const yMax = responseMode === 'magnitude' ? Math.max(10, Math.ceil((gainDb + 5) / 10) * 10) : 180;
    const getY = value => bottom - (value - yMin) / (yMax - yMin) * (bottom - top);
    const yTicks = responseMode === 'magnitude' ? [-60, -40, -20, 0, yMax] : [-180, -90, 0, 90, 180];
    drawGrid(ctx, geometry, yTicks, logTicks(range.min, range.max), getX, getY, value => String(value), value => value >= 1000 ? `${compact(value / 1000)}k` : String(value));
    ctx.fillStyle = '#7f9bbe'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; ctx.fillText(responseMode === 'magnitude' ? 'dB' : '°', 0, top + 1); ctx.textAlign = 'right'; ctx.fillText('f (Hz)', right, top + 1);
    if (responseMode === 'magnitude') {
      const reference = gainDb - 3;
      if (reference >= yMin && reference <= yMax) { ctx.beginPath(); ctx.strokeStyle = '#536b8b'; ctx.setLineDash([4, 4]); ctx.moveTo(left, getY(reference)); ctx.lineTo(right, getY(reference)); ctx.stroke(); ctx.setLineDash([]); }
    }
    const cutoffX = getX(config.cutoff);
    ctx.beginPath(); ctx.strokeStyle = '#6d8bb3'; ctx.setLineDash([3, 4]); ctx.moveTo(cutoffX, top); ctx.lineTo(cutoffX, bottom); ctx.stroke(); ctx.setLineDash([]);
    ctx.beginPath();
    for (let i = 0; i <= 500; i++) {
      const f = range.min * (range.max / range.min) ** (i / 500);
      const result = F.response(config.filter, f, config);
      const value = responseMode === 'magnitude' ? Math.max(-60, result.db) : result.phase;
      const x = getX(f), y = getY(value);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = responseMode === 'magnitude' ? '#aa99ff' : '#75a7ff'; ctx.lineWidth = 2; ctx.stroke();
    components.slice(0, 4).forEach(component => {
      const result = F.response(config.filter, component.frequency, config);
      const value = responseMode === 'magnitude' ? Math.max(-60, result.db) : result.phase;
      const x = getX(component.frequency), y = getY(value);
      ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fillStyle = '#63e8c3'; ctx.fill();
    });
    $('#filter-response-legend').textContent = responseMode === 'magnitude' ? '|H(f)| en dB' : 'Fase φ(f)';
    responseCanvas.setAttribute('aria-label', responseMode === 'magnitude' ? 'Respuesta en frecuencia del filtro, magnitud en decibeles' : 'Respuesta en frecuencia del filtro, fase en grados');
  }

  function render() {
    updateControls(); updateMetrics(); updateCircuit(); updateTable();
    if (!$('#filters-module').hidden) { drawSignal(); drawResponse(); }
  }

  function exportData() {
    const components = F.outputComponents(config);
    const duration = 3 / config.frequency;
    const rows = ['tiempo_s,entrada_V,salida_V'];
    const count = sampleCount(components);
    for (let i = 0; i <= count; i++) { const t = duration * i / count; rows.push([t, F.sample(components, t, false), F.sample(components, t, true)].map(value => Number(value.toFixed(6))).join(',')); }
    const blob = new Blob([`${rows.join('\n')}\n`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = 'oscila-filtro.csv'; document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 500); notify('Datos del filtro exportados en CSV.');
  }

  $('#filter-waveform').addEventListener('change', event => { config.waveform = event.target.value; showAllComponents = false; render(); });
  $$('[data-filter-category]').forEach(button => button.addEventListener('click', () => { config.category = button.dataset.filterCategory; updateOptions(); render(); }));
  $('#filter-select').addEventListener('change', event => { config.filter = event.target.value; render(); });
  ['frequency', 'amplitude', 'cutoff', 'q', 'gain'].forEach(key => {
    $(`#filter-${key}-range`).addEventListener('input', event => setConfig(key, Number(event.target.value)));
    $(`#filter-${key}`).addEventListener('change', event => { const value = event.target.value.trim() === '' ? config[key] : Number(event.target.value); setConfig(key, value); event.target.value = key === 'q' ? format(config[key], 3) : compact(config[key], 2); });
    $(`#filter-${key}`).addEventListener('keydown', event => { if (event.key === 'Enter') event.target.blur(); });
  });
  ['secondFrequency', 'secondAmplitude'].forEach(key => {
    const id = key === 'secondFrequency' ? 'filter-second-frequency' : 'filter-second-amplitude';
    $(`#${id}`).addEventListener('change', event => { const value = event.target.value.trim() === '' ? config[key] : Number(event.target.value); setConfig(key, value); event.target.value = compact(config[key], key === 'secondFrequency' ? 0 : 2); });
  });
  $$('[data-filter-chart]').forEach(button => button.addEventListener('click', () => {
    signalMode = button.dataset.filterChart;
    $$('[data-filter-chart]').forEach(tab => { const active = tab === button; tab.classList.toggle('active', active); tab.setAttribute('aria-selected', String(active)); tab.tabIndex = active ? 0 : -1; });
    tooltip.hidden = true; drawSignal();
  }));
  $$('[data-filter-response]').forEach(button => button.addEventListener('click', () => {
    responseMode = button.dataset.filterResponse;
    $$('[data-filter-response]').forEach(tab => { const active = tab === button; tab.classList.toggle('active', active); tab.setAttribute('aria-selected', String(active)); tab.tabIndex = active ? 0 : -1; });
    drawResponse();
  }));
  ['[data-filter-chart]', '[data-filter-response]'].forEach(selector => {
    const tabs = $$(selector);
    tabs.forEach((button, index) => { button.tabIndex = index === 0 ? 0 : -1; button.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
      tabs[next].click(); tabs[next].focus();
    }); });
  });
  $('#filter-show-components').addEventListener('click', () => { showAllComponents = !showAllComponents; updateTable(); });
  $('#filter-apply').addEventListener('click', () => { render(); $('.filter-signal-panel').classList.add('filter-applied'); clearTimeout(applyTimer); applyTimer = setTimeout(() => $('.filter-signal-panel').classList.remove('filter-applied'), 350); notify(`Filtro aplicado: ${info().name}.`); });
  $('#filter-reset').addEventListener('click', () => { Object.assign(config, F.DEFAULTS); signalMode = 'time'; responseMode = 'magnitude'; showAllComponents = false; $$('[data-filter-chart]').forEach(button => { const active = button.dataset.filterChart === 'time'; button.classList.toggle('active', active); button.setAttribute('aria-selected', String(active)); button.tabIndex = active ? 0 : -1; }); $$('[data-filter-response]').forEach(button => { const active = button.dataset.filterResponse === 'magnitude'; button.classList.toggle('active', active); button.setAttribute('aria-selected', String(active)); button.tabIndex = active ? 0 : -1; }); render(); notify('Señal y filtro restablecidos.'); });
  $('#filter-export').addEventListener('click', exportData);
  signalCanvas.addEventListener('pointermove', event => {
    if (signalMode !== 'time' || !signalGeometry) return;
    const rect = signalCanvas.getBoundingClientRect(); const x = event.clientX - rect.left;
    if (x < signalGeometry.left || x > signalGeometry.right) { tooltip.hidden = true; return; }
    const t = (x - signalGeometry.left) / (signalGeometry.right - signalGeometry.left) * signalGeometry.duration;
    tooltip.textContent = `t = ${format(t * 1000, 2)} ms · entrada ${format(F.sample(signalGeometry.components, t, false))} V · salida ${format(F.sample(signalGeometry.components, t, true))} V`;
    tooltip.hidden = false; tooltip.style.left = `${F.clamp(x + 8, 2, rect.width - tooltip.offsetWidth - 4)}px`; tooltip.style.top = '8px';
  });
  signalCanvas.addEventListener('pointerleave', () => { tooltip.hidden = true; });
  window.addEventListener('oscila:module', event => { if (event.detail.module === 'filters') requestAnimationFrame(render); });
  if (typeof ResizeObserver !== 'undefined') { const observer = new ResizeObserver(() => { if (!$('#filters-module').hidden) { drawSignal(); drawResponse(); } }); observer.observe(signalCanvas.parentElement); observer.observe(responseCanvas.parentElement); }
  else window.addEventListener('resize', () => { if (!$('#filters-module').hidden) { drawSignal(); drawResponse(); } });
  window.OscilaFiltersUI = { render, reset: () => $('#filter-reset').click() };
  render();
})();
