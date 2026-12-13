/* Filtros analógicos lineales de primer y segundo orden. Sin dependencias. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.OscilaFilters = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  const FILTERS = Object.freeze({
    'rc-lp': { name: 'RC pasa bajos', short: 'RC · pasa bajos', category: 'passive', kind: 'lowpass', order: 1, q: false, gain: false, frequency: 'cutoff', formula: 'H(s) = 1 / (1 + sRC)', frequencyFormula: 'f_c = 1 / (2πRC)', description: 'Deja pasar las frecuencias bajas y atenúa las altas. Tiene un polo y una caída asintótica de −20 dB por década.', components: 'Un resistor y un capacitor; no requiere alimentación.' },
    'rc-hp': { name: 'RC pasa altos', short: 'RC · pasa altos', category: 'passive', kind: 'highpass', order: 1, q: false, gain: false, frequency: 'cutoff', formula: 'H(s) = sRC / (1 + sRC)', frequencyFormula: 'f_c = 1 / (2πRC)', description: 'Bloquea la componente continua y atenúa las frecuencias bajas. La pendiente de entrada es de +20 dB por década.', components: 'Un capacitor en serie y un resistor a tierra; no requiere alimentación.' },
    'rlc-band': { name: 'RLC pasa banda', short: 'RLC · pasa banda', category: 'passive', kind: 'bandpass', order: 2, q: true, gain: false, frequency: 'center', formula: 'H(s) = sRC / (s²LC + sRC + 1)', frequencyFormula: 'f₀ = 1 / (2π√(LC)) · Q = ω₀L/R', description: 'Selecciona una banda alrededor de f₀. La salida se toma sobre R; el pico ideal es 1 y el ancho de banda es f₀/Q.', components: 'Resistor, inductor y capacitor en serie; salida sobre R.' },
    'rlc-notch': { name: 'RLC elimina banda', short: 'RLC · elimina banda', category: 'passive', kind: 'notch', order: 2, q: true, gain: false, frequency: 'center', formula: 'H(s) = (s²LC + 1) / (s²LC + sRC + 1)', frequencyFormula: 'f₀ = 1 / (2π√(LC)) · Q = ω₀L/R', description: 'Atenúa una banda estrecha alrededor de f₀ y deja pasar las frecuencias alejadas. En el modelo ideal, la salida es cero en f₀.', components: 'R en serie y LC a tierra; la salida se toma en el nodo entre R y LC.' },
    'active-lp': { name: 'Activo simple pasa bajos', short: 'RC + op-amp · pasa bajos', category: 'active', kind: 'lowpass', order: 1, q: false, gain: true, frequency: 'cutoff', formula: 'H(s) = K / (1 + sRC)', frequencyFormula: 'f_c = 1 / (2πRC) · K = 1 + Rf/Rg', description: 'Un RC pasa bajos seguido de un amplificador no inversor. El op-amp aísla la carga y permite ganancia K mayor que uno.', components: 'RC de primer orden y un op-amp no inversor; requiere alimentación.' },
    'active-hp': { name: 'Activo simple pasa altos', short: 'RC + op-amp · pasa altos', category: 'active', kind: 'highpass', order: 1, q: false, gain: true, frequency: 'cutoff', formula: 'H(s) = K sRC / (1 + sRC)', frequencyFormula: 'f_c = 1 / (2πRC) · K = 1 + Rf/Rg', description: 'Un RC pasa altos seguido de un amplificador no inversor. Bloquea DC y puede amplificar las frecuencias altas.', components: 'RC de primer orden y un op-amp no inversor; requiere alimentación.' },
    'sallen-lp': { name: 'Sallen-Key pasa bajos', short: 'Sallen-Key · pasa bajos', category: 'active', kind: 'lowpass', order: 2, q: true, gain: true, frequency: 'natural', formula: 'H(s) = Kω₀² / (s² + (ω₀/Q)s + ω₀²)', frequencyFormula: 'f₀ = 1/(2π√(R1R2C1C2)) · K = 1 + Rf/Rg', description: 'Filtro activo de segundo orden con realimentación positiva. Q controla el pico cercano a f₀; Q = 0.707 da una respuesta Butterworth normalizada.', components: 'Dos resistores, dos capacitores y un op-amp no inversor; R/C fijan f₀ y Q.' },
    'sallen-hp': { name: 'Sallen-Key pasa altos', short: 'Sallen-Key · pasa altos', category: 'active', kind: 'highpass', order: 2, q: true, gain: true, frequency: 'natural', formula: 'H(s) = K s² / (s² + (ω₀/Q)s + ω₀²)', frequencyFormula: 'f₀ = 1/(2π√(R1R2C1C2)) · K = 1 + Rf/Rg', description: 'Versión pasa altos del Sallen-Key. Tiene dos polos y una pendiente de +40 dB por década en bajas frecuencias.', components: 'Dos capacitores, dos resistores y un op-amp no inversor; R/C fijan f₀ y Q.' }
  });

  const DEFAULTS = Object.freeze({ waveform: 'mix', frequency: 400, amplitude: 0.6, secondFrequency: 1600, secondAmplitude: 1, category: 'passive', filter: 'rc-lp', cutoff: 600, q: 0.707, gain: 1.5 });
  const LIMITS = Object.freeze({ frequency: [20, 5000], amplitude: [0, 3], secondFrequency: [20, 5000], secondAmplitude: [0, 3], cutoff: [20, 10000], q: [0.3, 3], gain: [1, 3] });
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  function divide(a, b) {
    const denominator = b.re * b.re + b.im * b.im;
    if (denominator < 1e-30) return { re: 0, im: 0 };
    return { re: (a.re * b.re + a.im * b.im) / denominator, im: (a.im * b.re - a.re * b.im) / denominator };
  }

  function transfer(filter, frequency, options = {}) {
    const info = FILTERS[filter] || FILTERS['rc-lp'];
    const f = Math.max(0, Number(frequency) || 0);
    const fc = Math.max(0.001, Number(options.cutoff) || DEFAULTS.cutoff);
    const q = Math.max(0.01, Number(options.q) || DEFAULTS.q);
    const gain = info.gain ? Math.max(0, Number(options.gain) || DEFAULTS.gain) : 1;
    const x = f / fc;
    if (filter === 'rc-lp' || filter === 'active-lp') return divide({ re: gain, im: 0 }, { re: 1, im: x });
    if (filter === 'rc-hp' || filter === 'active-hp') return divide({ re: 0, im: gain * x }, { re: 1, im: x });
    const denominator = { re: 1 - x * x, im: x / q };
    if (filter === 'sallen-lp') return divide({ re: gain, im: 0 }, denominator);
    if (filter === 'sallen-hp') return divide({ re: -gain * x * x, im: 0 }, denominator);
    if (filter === 'rlc-band') return divide({ re: 0, im: x / q }, denominator);
    if (filter === 'rlc-notch') return divide({ re: 1 - x * x, im: 0 }, denominator);
    return divide({ re: 1, im: 0 }, { re: 1, im: x });
  }

  function magnitude(value) { return Math.hypot(value.re, value.im); }
  function phase(value) { return Math.atan2(value.im, value.re) * 180 / Math.PI; }
  function decibels(value) { return value <= 1e-12 ? -120 : 20 * Math.log10(value); }

  function response(filter, frequency, options = {}) {
    const h = transfer(filter, frequency, options);
    const mag = magnitude(h);
    return { ...h, magnitude: mag, phase: phase(h), db: decibels(mag) };
  }

  function signalComponents(config) {
    const f = Math.max(0.001, Number(config.frequency) || DEFAULTS.frequency);
    const a = Math.max(0, Number(config.amplitude) || 0);
    if (config.waveform === 'mix') {
      const secondFrequency = Math.max(0.001, Number(config.secondFrequency) || DEFAULTS.secondFrequency);
      const secondAmplitude = Math.max(0, Number(config.secondAmplitude) || 0);
      if (f === secondFrequency) return a + secondAmplitude > 0 ? [{ frequency: f, amplitude: a + secondAmplitude, phase: 0, label: 'Tonos 1 y 2', harmonic: 1 }] : [];
      return [
        { frequency: f, amplitude: a, phase: 0, label: 'Tono 1', harmonic: 1 },
        { frequency: secondFrequency, amplitude: secondAmplitude, phase: 0, label: 'Tono 2', harmonic: 1 }
      ].filter(component => component.amplitude > 0);
    }
    if (config.waveform === 'square' || config.waveform === 'triangle') {
      const components = [];
      for (let n = 1; n <= 17; n += 2) {
        const coefficient = config.waveform === 'square' ? 4 / (Math.PI * n) : 8 * ((n - 1) / 2 % 2 === 0 ? 1 : -1) / (Math.PI * Math.PI * n * n);
        components.push({ frequency: f * n, amplitude: Math.abs(a * coefficient), phase: coefficient < 0 ? Math.PI : 0, label: `${n}.º armónico`, harmonic: n });
      }
      return components.filter(component => component.amplitude > 0);
    }
    return a > 0 ? [{ frequency: f, amplitude: a, phase: 0, label: 'Fundamental', harmonic: 1 }] : [];
  }

  function outputComponents(config) {
    return signalComponents(config).map(component => {
      const result = response(config.filter, component.frequency, config);
      return { ...component, inputAmplitude: component.amplitude, outputAmplitude: component.amplitude * result.magnitude, gain: result.magnitude, gainDb: result.db, phaseShift: result.phase, outputPhase: component.phase + result.phase * Math.PI / 180 };
    });
  }

  function dominant(components, field = 'amplitude') {
    if (!components.length) return null;
    const best = components.reduce((best, component) => component[field] > best[field] + 1e-12 ? component : component[field] === best[field] && component.frequency < best.frequency ? component : best);
    return best[field] > 1e-12 ? best : null;
  }

  function sample(components, time, output = false) {
    return components.reduce((sum, component) => {
      const amplitude = output ? component.outputAmplitude : component.inputAmplitude ?? component.amplitude;
      const phase = output ? component.outputPhase : component.phase;
      return sum + amplitude * Math.sin(2 * Math.PI * component.frequency * time + phase);
    }, 0);
  }

  function componentValues(filter, config) {
    const fc = config.cutoff;
    if (filter.startsWith('rc-') || filter.startsWith('active-')) {
      const c = 100e-9, r = 1 / (2 * Math.PI * fc * c);
      const rg = 10000, rf = (config.gain - 1) * rg;
      return { r, c, rg, rf };
    }
    if (filter.startsWith('rlc-')) {
      const c = 1e-6, l = 1 / ((2 * Math.PI * fc) ** 2 * c), r = Math.sqrt(l / c) / config.q;
      return { r, c, l };
    }
    const r = 10000, c = 1 / (2 * Math.PI * fc * r);
    const gain = config.gain, q = config.q;
    const factor = 4 * q / (1 + Math.sqrt(1 + 8 * q * q * (gain - 1)));
    const rg = 10000, rf = (gain - 1) * rg;
    if (filter === 'sallen-lp') return { r1: r, r2: r, c1: c * factor, c2: c / factor, rg, rf };
    return { r1: r / factor, r2: r * factor, c1: c, c2: c, rg, rf };
  }

  return { FILTERS, DEFAULTS, LIMITS, clamp, transfer, magnitude, phase, decibels, response, signalComponents, outputComponents, dominant, sample, componentValues };
});
