/* Modelo lineal de un grado de libertad. Funciona en el navegador y en Node. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.OscilaPhysics = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  const DEFAULTS = Object.freeze({ mass: 2, spring: 20, damper: 1.2, springs: 1, dampers: 1, impulse: 8 });
  const LIMITS = Object.freeze({ mass: [0.5, 10], spring: [0, 100], damper: [0, 30], springs: [0, 3], dampers: [0, 3], impulse: [1, 20] });

  function clamp(value, min, max) { return Math.min(max, Math.max(min, value)); }

  function parameters(config) {
    const m = Number(config.mass) > 0 ? Number(config.mass) : DEFAULTS.mass;
    const k = Math.max(0, Number(config.spring) || 0) * Math.max(0, Number(config.springs) || 0);
    const c = Math.max(0, Number(config.damper) || 0) * Math.max(0, Number(config.dampers) || 0);
    const omega = Math.sqrt(k / m);
    const critical = 2 * Math.sqrt(k * m);
    const zeta = k > 0 ? c / critical : null;
    const period = omega > 0 ? 2 * Math.PI / omega : null;
    const dampedFrequency = zeta !== null && zeta < 1 ? omega * Math.sqrt(1 - zeta * zeta) : 0;
    let regime = 'undamped';
    if (k === 0) regime = 'no-spring';
    else if (c === 0) regime = 'undamped';
    else if (Math.abs(zeta - 1) < 0.01) regime = 'critical';
    else if (zeta < 1) regime = 'underdamped';
    else regime = 'overdamped';
    return { m, k, c, omega, critical, zeta, period, dampedFrequency, regime };
  }

  function acceleration(x, v, params, force) { return (force - params.c * v - params.k * x) / params.m; }

  function advance(state, params, dt, force = 0) {
    if (!Number.isFinite(dt) || dt <= 0) return { ...state };
    const x = state.x, v = state.v;
    const a1 = acceleration(x, v, params, force);
    const v2 = v + a1 * dt / 2;
    const a2 = acceleration(x + v * dt / 2, v2, params, force);
    const v3 = v + a2 * dt / 2;
    const a3 = acceleration(x + v2 * dt / 2, v3, params, force);
    const v4 = v + a3 * dt;
    const a4 = acceleration(x + v3 * dt, v4, params, force);
    return {
      x: x + dt * (v + 2 * v2 + 2 * v3 + v4) / 6,
      v: v + dt * (a1 + 2 * a2 + 2 * a3 + a4) / 6,
      t: (state.t || 0) + dt
    };
  }

  function energy(state, params) {
    const kinetic = 0.5 * params.m * state.v * state.v;
    const potential = 0.5 * params.k * state.x * state.x;
    return { kinetic, potential, total: kinetic + potential };
  }

  function applyImpulse(state, params, impulse) { return { ...state, v: state.v + impulse / params.m }; }

  function response(x0, v0, params, t) {
    if (t < 0) return null;
    if (params.k === 0) {
      if (params.c === 0) return x0 + v0 * t;
      const decay = params.c / params.m;
      return x0 + v0 * (1 - Math.exp(-decay * t)) / decay;
    }
    const omega = params.omega;
    const zeta = params.zeta;
    if (zeta < 1) {
      const wd = params.dampedFrequency;
      const alpha = zeta * omega;
      return Math.exp(-alpha * t) * (x0 * Math.cos(wd * t) + (v0 + alpha * x0) * Math.sin(wd * t) / wd);
    }
    if (Math.abs(zeta - 1) < 1e-8) return (x0 + (v0 + omega * x0) * t) * Math.exp(-omega * t);
    const root = omega * Math.sqrt(zeta * zeta - 1);
    const r1 = -zeta * omega + root, r2 = -zeta * omega - root;
    const a = (v0 - r2 * x0) / (r1 - r2), b = x0 - a;
    return a * Math.exp(r1 * t) + b * Math.exp(r2 * t);
  }

  return { DEFAULTS, LIMITS, clamp, parameters, acceleration, advance, energy, applyImpulse, response };
});
