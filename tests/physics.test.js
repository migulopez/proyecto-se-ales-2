const test = require('node:test');
const assert = require('node:assert/strict');
const physics = require('../physics.js');

const near = (actual, expected, tolerance = 1e-8) => assert.ok(Math.abs(actual - expected) < tolerance, `${actual} no se acerca a ${expected}`);

function evolve(config, x = 0.75, v = 0, duration = 5) {
  const params = physics.parameters(config);
  let state = { x, v, t: 0 };
  for (let i = 0; i < duration * 240; i++) state = physics.advance(state, params, 1 / 240);
  return { state, params };
}

test('calcula parámetros equivalentes en paralelo', () => {
  const params = physics.parameters({ mass: 2, spring: 20, damper: 1.2, springs: 3, dampers: 2 });
  assert.equal(params.m, 2); assert.equal(params.k, 60); near(params.c, 2.4); near(params.omega, Math.sqrt(30));
  near(params.zeta, 2.4 / (2 * Math.sqrt(120)));
});

test('clasifica los regímenes y el caso sin resorte', () => {
  const config = { mass: 2, spring: 20, damper: 1.2, springs: 1, dampers: 1 };
  assert.equal(physics.parameters(config).regime, 'underdamped');
  assert.equal(physics.parameters({ ...config, damper: 12.65 }).regime, 'critical');
  assert.equal(physics.parameters({ ...config, damper: 18 }).regime, 'overdamped');
  assert.equal(physics.parameters({ ...config, dampers: 0 }).regime, 'undamped');
  assert.equal(physics.parameters({ ...config, springs: 0 }).regime, 'no-spring');
  assert.equal(physics.parameters({ ...config, springs: 0 }).zeta, null);
});

test('el impulso cambia la velocidad en J/m', () => {
  const params = physics.parameters(physics.DEFAULTS);
  const state = physics.applyImpulse({ x: 0.25, v: 1, t: 3 }, params, -8);
  assert.deepEqual(state, { x: 0.25, v: -3, t: 3 });
});

test('la energía se conserva sin amortiguamiento', () => {
  const config = { ...physics.DEFAULTS, dampers: 0 };
  const params = physics.parameters(config);
  const initial = physics.energy({ x: 0.75, v: 0 }, params).total;
  const { state } = evolve(config, 0.75, 0, 8);
  near(physics.energy(state, params).total, initial, 1e-5);
});

test('la energía disminuye con amortiguamiento y la masa se acerca al equilibrio', () => {
  const { state, params } = evolve(physics.DEFAULTS, 0.75, 0, 20);
  const initial = physics.energy({ x: 0.75, v: 0 }, params).total;
  assert.ok(physics.energy(state, params).total < initial * 0.0001);
  assert.ok(Math.abs(state.x) < 0.01 && Math.abs(state.v) < 0.01);
});

test('el integrador coincide con la solución analítica en los tres regímenes', () => {
  for (const damper of [1.2, 12.65, 18]) {
    const config = { ...physics.DEFAULTS, damper };
    const { state, params } = evolve(config, 0.75, 0, 4);
    near(state.x, physics.response(0.75, 0, params, 4), 1e-5);
  }
});

test('sin resortes y sin amortiguamiento se mantiene la velocidad', () => {
  const { state } = evolve({ ...physics.DEFAULTS, springs: 0, dampers: 0 }, 0, 2, 3);
  near(state.x, 6); near(state.v, 2);
});

test('sin resortes, el amortiguamiento disipa la velocidad', () => {
  const { state } = evolve({ ...physics.DEFAULTS, springs: 0, damper: 4 }, 0, 2, 8);
  assert.ok(Math.abs(state.v) < 0.001);
  near(state.x, 1, 0.001);
});

test('el caso crítico no cruza el equilibrio al soltar desde una posición positiva', () => {
  const { state } = evolve({ ...physics.DEFAULTS, damper: 12.65 }, 0.75, 0, 3);
  assert.ok(state.x > 0 && state.x < 0.01);
});
