const test = require('node:test');
const assert = require('node:assert/strict');
const filters = require('../filters.js');
const near = (a, b, tolerance = 1e-8) => assert.ok(Math.abs(a - b) < tolerance, `${a} no se acerca a ${b}`);

test('RC pasa bajos tiene −3 dB y −45 grados en fc', () => {
  const result = filters.response('rc-lp', 600, { cutoff: 600 });
  near(result.magnitude, 1 / Math.sqrt(2)); near(result.db, -3.0102999566, 1e-6); near(result.phase, -45);
  near(filters.response('rc-lp', 0, { cutoff: 600 }).magnitude, 1);
});

test('RC pasa altos bloquea DC y tiene +45 grados en fc', () => {
  near(filters.response('rc-hp', 0, { cutoff: 600 }).magnitude, 0);
  const result = filters.response('rc-hp', 600, { cutoff: 600 });
  near(result.magnitude, 1 / Math.sqrt(2)); near(result.phase, 45);
});

test('RLC pasa banda y elimina banda se comportan en f0', () => {
  near(filters.response('rlc-band', 600, { cutoff: 600, q: 0.707 }).magnitude, 1);
  near(filters.response('rlc-notch', 600, { cutoff: 600, q: 0.707 }).magnitude, 0);
  assert.equal(filters.dominant(filters.outputComponents({ ...filters.DEFAULTS, waveform: 'sine', filter: 'rlc-notch', frequency: 600 }), 'outputAmplitude'), null);
  assert.ok(filters.response('rlc-band', 300, { cutoff: 600, q: 0.707 }).magnitude < 0.75);
  assert.ok(filters.response('rlc-notch', 300, { cutoff: 600, q: 0.707 }).magnitude > 0.7);
});

test('los activos simples y Sallen-Key permiten ganancia', () => {
  near(filters.response('active-lp', 0, { cutoff: 600, gain: 2 }).magnitude, 2);
  near(filters.response('active-hp', 100000, { cutoff: 600, gain: 2 }).magnitude, 2, 0.0001);
  near(filters.response('sallen-lp', 600, { cutoff: 600, q: 0.707, gain: 1.5 }).magnitude, 1.5 * 0.707);
  near(filters.response('sallen-hp', 600, { cutoff: 600, q: 0.707, gain: 1.5 }).magnitude, 1.5 * 0.707);
});

test('el filtro puede cambiar la frecuencia dominante de una mezcla', () => {
  const output = filters.outputComponents(filters.DEFAULTS);
  assert.equal(filters.dominant(output, 'inputAmplitude').frequency, 1600);
  assert.equal(filters.dominant(output, 'outputAmplitude').frequency, 400);
  assert.ok(output[0].outputAmplitude < output[0].inputAmplitude);
  assert.ok(output[1].outputAmplitude < output[1].inputAmplitude);
});

test('una senoide conserva su frecuencia y cambia amplitud y fase', () => {
  const output = filters.outputComponents({ ...filters.DEFAULTS, waveform: 'sine', frequency: 400, amplitude: 1 });
  assert.equal(output.length, 1); assert.equal(output[0].frequency, 400);
  assert.ok(output[0].outputAmplitude < 1); assert.ok(output[0].phaseShift < 0);
});

test('las señales cuadrada y triangular contienen armónicos impares', () => {
  for (const waveform of ['square', 'triangle']) {
    const components = filters.signalComponents({ ...filters.DEFAULTS, waveform, frequency: 100, amplitude: 1 });
    assert.equal(components.length, 9);
    assert.deepEqual(components.map(component => component.harmonic), [1, 3, 5, 7, 9, 11, 13, 15, 17]);
  }
});

test('solo se ofrecen activos simples y Sallen-Key', () => {
  assert.deepEqual(Object.keys(filters.FILTERS).filter(key => filters.FILTERS[key].category === 'active'), ['active-lp', 'active-hp', 'sallen-lp', 'sallen-hp']);
});

test('los valores de componentes reproducen la frecuencia de corte', () => {
  const rc = filters.componentValues('rc-lp', filters.DEFAULTS);
  near(1 / (2 * Math.PI * rc.r * rc.c), filters.DEFAULTS.cutoff);
  const rlc = filters.componentValues('rlc-band', filters.DEFAULTS);
  near(1 / (2 * Math.PI * Math.sqrt(rlc.l * rlc.c)), filters.DEFAULTS.cutoff);
});


test('dos tonos a la misma frecuencia se suman como una sola componente', () => {
  const components = filters.signalComponents({ ...filters.DEFAULTS, frequency: 400, secondFrequency: 400, amplitude: 0.6, secondAmplitude: 1 });
  assert.equal(components.length, 1); near(components[0].amplitude, 1.6);
});

test('los componentes Sallen-Key reproducen f0 y Q para distintas ganancias', () => {
  for (const filter of ['sallen-lp', 'sallen-hp']) for (const gain of [1, 1.5, 3]) for (const q of [0.3, 0.707, 3]) {
    const config = { ...filters.DEFAULTS, cutoff: 600, gain, q };
    const v = filters.componentValues(filter, config);
    near(1 / (2 * Math.PI * Math.sqrt(v.r1 * v.r2 * v.c1 * v.c2)), config.cutoff);
    const coefficient = filter === 'sallen-lp' ? v.r1 * v.c2 + v.r2 * v.c2 + v.r1 * v.c1 * (1 - gain) : v.r1 * v.c1 + v.r1 * v.c2 + v.r2 * v.c2 * (1 - gain);
    near(Math.sqrt(v.r1 * v.r2 * v.c1 * v.c2) / coefficient, q);
    near(1 + v.rf / v.rg, gain);
  }
});
