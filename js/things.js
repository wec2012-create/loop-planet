// Small clay models, built from lathes and boxes. y is up, x is east, z is south.
// Each vertex: position 3, normal 3, colour 3, glow 1 (how much it lights up at night).

const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);

class Clay {
  v = [];
  xf(p, n, o) {
    let [x, y, z] = p, [a, b, c] = n;
    const s = o.s || [1, 1, 1];
    x *= s[0]; y *= s[1]; z *= s[2]; a /= s[0]; b /= s[1]; c /= s[2];
    const [rx, ry, rz] = o.r || [0, 0, 0];
    const rot = (u, v, t) => [u * Math.cos(t) - v * Math.sin(t), u * Math.sin(t) + v * Math.cos(t)];
    if (rz) { [x, y] = rot(x, y, rz); [a, b] = rot(a, b, rz); }
    if (rx) { [y, z] = rot(y, z, rx); [b, c] = rot(b, c, rx); }
    if (ry) { [z, x] = rot(z, x, ry); [c, a] = rot(c, a, ry); }
    const t = o.t || [0, 0, 0], l = Math.hypot(a, b, c) || 1;
    return [x + t[0], y + t[1], z + t[2], a / l, b / l, c / l];
  }
  tri(ps, ns, col, o) {
    const c = rgb(col);
    ps.forEach((p, i) => this.v.push(...this.xf(p, ns[i], o), ...c, o.glow || 0));
  }
  // profile: [[radius, height], ...] from bottom to top, spun around y
  lathe(prof, col, o = {}) {
    const seg = o.seg || 12;
    for (let j = 0; j + 1 < prof.length; j++) {
      const [r0, y0] = prof[j], [r1, y1] = prof[j + 1], nr = y1 - y0, ny = r0 - r1;
      const color = Array.isArray(col) ? col[j % col.length] : col;
      for (let i = 0; i < seg; i++) {
        const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2, m = (a0 + a1) / 2;
        const P = (r, y, a) => [Math.cos(a) * r, y, Math.sin(a) * r];
        const N = a => o.flat ? [Math.cos(m) * nr, ny, Math.sin(m) * nr] : [Math.cos(a) * nr, ny, Math.sin(a) * nr];
        const A = P(r0, y0, a0), B = P(r0, y0, a1), C = P(r1, y1, a1), D = P(r1, y1, a0);
        if (r0 > 0) this.tri([A, C, B], [N(a0), N(a1), N(a1)], color, o);
        if (r1 > 0) this.tri([A, D, C], [N(a0), N(a0), N(a1)], color, o);
      }
    }
    return this;
  }
  ball(r, col, o = {}) {
    const U = o.seg || 12, V = o.rings || 7, from = o.half ? 0 : -Math.PI / 2;
    const P = (i, j) => {
      const a = i / U * Math.PI * 2, b = from + j / V * (Math.PI / 2 - from);
      return [Math.cos(b) * Math.cos(a), Math.sin(b), Math.cos(b) * Math.sin(a)];
    };
    const S = p => p.map(x => x * r);
    for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) {
      const A = P(i, j), B = P(i + 1, j), C = P(i + 1, j + 1), D = P(i, j + 1);
      this.tri([S(A), S(C), S(B)], [A, C, B], col, o); this.tri([S(A), S(D), S(C)], [A, D, C], col, o);
    }
    return this;
  }
  quad(a, b, c, d, col, o = {}) {
    const u = b.map((x, i) => x - a[i]), w = d.map((x, i) => x - a[i]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    this.tri([a, b, c], [n, n, n], col, o); this.tri([a, c, d], [n, n, n], col, o);
    return this;
  }
  box(w, h, d, col, o = {}) {
    const x = w / 2, z = d / 2;
    this.quad([-x, 0, z], [x, 0, z], [x, h, z], [-x, h, z], col, o);
    this.quad([x, 0, -z], [-x, 0, -z], [-x, h, -z], [x, h, -z], col, o);
    this.quad([x, 0, z], [x, 0, -z], [x, h, -z], [x, h, z], col, o);
    this.quad([-x, 0, -z], [-x, 0, z], [-x, h, z], [-x, h, -z], col, o);
    return this.quad([-x, h, z], [x, h, z], [x, h, -z], [-x, h, -z], col, o);
  }
}

const make = {
  volcano: c => {
    c.lathe([[.078, 0], [.06, .035], [.042, .078], [.032, .112]], ['#6d3f3b', '#84493f', '#a05a45']);
    c.lathe([[.032, .112], [.02, .112], [.014, .098], [0, .1]], ['#c0714f', '#ff8a3c', '#ffb04a'], { glow: 1 });
    c.ball(.013, '#ff6a2b', { t: [.026, .098, .018], s: [.8, 1.7, .8], glow: 1, seg: 8, rings: 5 });
    c.ball(.011, '#ff7f33', { t: [-.012, .09, .037], s: [.8, 2.3, .7], glow: 1, seg: 8, rings: 5 });
    c.ball(.01, '#ff6a2b', { t: [-.036, .092, .006], s: [.8, 1.5, .8], glow: 1, seg: 8, rings: 5 });
  },
  geyser: c => {
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * 6.283, r = .017 + (i * 7 % 3) * .003;
      c.ball(r, i % 2 ? '#d9cfc4' : '#b9aba4', { t: [Math.cos(a) * .052, .007, Math.sin(a) * .052], s: [1, .8, 1], seg: 8, rings: 5 });
    }
    c.lathe([[.045, .008], [0, .009]], '#4fb6d1', { glow: .2 });
    c.lathe([[.02, .006], [.011, .04], [.012, .085], [.022, .11]], ['#9fe0ee', '#c5eff6', '#eafafc'], { seg: 10, glow: .25 });
    for (const [x, y, z, r] of [[0, .122, 0, .027], [.022, .112, .008, .017], [-.021, .113, .004, .018], [.004, .11, .021, .016]])
      c.ball(r, '#f6fdff', { t: [x, y, z], seg: 10, rings: 6, glow: .2 });
  },
  cloud: c => {
    for (const [x, y, z, r] of [[0, .125, 0, .038], [.042, .115, .004, .027], [-.043, .114, 0, .028], [.018, .112, .022, .025], [-.02, .11, .02, .025]])
      c.ball(r, '#ffffff', { t: [x, y, z], s: [1, .82, .9], seg: 12, rings: 7, glow: .12 });
    for (const [x, y, z] of [[-.03, .062, .006], [.002, .045, .014], [.033, .06, .004]])
      c.ball(.0065, '#6fc3ef', { t: [x, y, z], s: [1, 2.2, 1], seg: 6, rings: 5, glow: .3 });
  },
  frog: c => {
    const g = '#7cc24a', d = '#5da338';
    c.ball(.042, g, { t: [0, .034, 0], s: [1.08, .86, 1] });
    c.ball(.034, '#e6f1b4', { t: [0, .026, .014], s: [1, .75, .95] });
    for (const x of [-1, 1]) {
      c.ball(.022, d, { t: [x * .04, .016, -.004], s: [.9, .75, 1.3], seg: 9, rings: 6 });
      c.ball(.012, d, { t: [x * .03, .005, .036], s: [1.3, .5, 1.2], seg: 8, rings: 5 });
      c.ball(.0175, g, { t: [x * .022, .07, .008], seg: 9, rings: 6 });
      c.ball(.012, '#ffffff', { t: [x * .023, .073, .016], seg: 8, rings: 5, glow: .2 });
      c.ball(.0068, '#1d2b20', { t: [x * .023, .076, .025], seg: 7, rings: 5 });
    }
  },
  whale: c => {
    const b = '#3f78cf';
    c.ball(.05, b, { t: [-.012, .034, 0], s: [1.32, .86, .92], seg: 14, rings: 8 });
    c.ball(.046, '#dcebf7', { t: [-.018, .022, .006], s: [1.2, .66, .94], seg: 14, rings: 8 });
    c.ball(.022, b, { t: [.052, .046, 0], s: [1.5, .8, .7], r: [0, 0, .65], seg: 10, rings: 6 });
    for (const z of [-1, 1]) c.ball(.018, '#4d88de', { t: [.077, .073, z * .017], s: [.9, .32, 1.3], r: [z * .35, 0, .5], seg: 9, rings: 5 });
    c.ball(.015, '#3568b9', { t: [-.005, .02, .044], s: [1.3, .35, 1], r: [.5, 0, -.3], seg: 8, rings: 5 });
    c.ball(.0062, '#10203c', { t: [-.05, .038, .034], seg: 7, rings: 5 });
    c.lathe([[.005, .07], [.004, .094]], '#cdeefa', { t: [-.02, 0, 0], seg: 6 });
    for (const x of [-1, 1]) c.ball(.009, '#e6f8fd', { t: [-.02 + x * .011, .099, 0], s: [1.3, .8, 1], seg: 7, rings: 5 });
  },
  mushroom: c => {
    c.lathe([[.022, 0], [.016, .03], [.018, .062]], '#f7e9d0', { seg: 10 });
    c.lathe([[.018, .058], [.06, .056]], '#e8cfae', { seg: 14 });
    c.ball(.061, '#e8434d', { t: [0, .056, 0], s: [1, .95, 1], half: true, seg: 16, rings: 6 });
    for (const [a, b, r] of [[1.57, .55, .013], [.5, .35, .011], [2.7, .38, .0115], [1.2, 1.25, .013], [4.2, .7, .012], [5.6, .75, .011], [2.05, .16, .008], [.98, .13, .008]])
      c.ball(r, '#fff6e6', { t: [Math.cos(b) * Math.cos(a) * .058, .056 + Math.sin(b) * .055, Math.cos(b) * Math.sin(a) * .058], seg: 8, rings: 5, glow: .6 });
  },
  pine: c => {
    c.lathe([[.013, 0], [.011, .035]], '#8a5a3e', { seg: 8 });
    c.lathe([[0, .03], [.055, .026], [.018, .078]], ['#1f6b52', '#2b8a66'], { seg: 12 });
    c.lathe([[0, .066], [.045, .063], [.012, .11]], ['#1f6b52', '#36a077'], { seg: 12 });
    c.lathe([[0, .1], [.034, .097], [0, .148]], ['#1f6b52', '#4cba8b'], { seg: 12 });
  },
  crystal: c => {
    const p = (h, r, cols, o) => c.lathe([[r * .8, 0], [r, h * .66], [0, h]], cols, { seg: 6, flat: true, glow: .45, ...o });
    p(.135, .025, ['#c56be8', '#efb6ff']);
    p(.095, .019, ['#8f7bf0', '#cbbcff'], { t: [.024, 0, .008], r: [.12, 0, -.42] });
    p(.085, .018, ['#ee7fc0', '#ffc6e4'], { t: [-.024, 0, .01], r: [.15, 0, .45] });
    p(.055, .013, ['#7fd0f0', '#cdf3ff'], { t: [.006, 0, .028], r: [.6, 0, .05] });
  },
  house: c => {
    c.box(.084, .054, .066, '#fbeed6');
    const w = .052, d = .043, y = .05, h = .1, r = '#d9503f', r2 = '#b83d33';
    c.quad([-w, y, d], [w, y, d], [w, h, 0], [-w, h, 0], r); c.quad([w, y, -d], [-w, y, -d], [-w, h, 0], [w, h, 0], r2);
    for (const s of [-1, 1]) c.quad([s * .042, .05, s * .033], [s * .042, .05, -s * .033], [s * .042, .094, 0], [s * .042, .094, 0], '#f3dfc0');
    c.box(.014, .034, .014, '#8d5145', { t: [.026, .078, -.01] });
    c.box(.017, .032, .003, '#7a4a3c', { t: [0, 0, .0335] });
    for (const x of [-1, 1]) c.box(.017, .017, .003, '#ffd56b', { t: [x * .026, .022, .0335], glow: 1 });
    c.box(.003, .017, .017, '#ffd56b', { t: [.0425, .022, 0], glow: 1 });
  },
  lighthouse: c => {
    c.ball(.046, '#a99b98', { s: [1, .34, 1], half: true, seg: 9, rings: 4 });
    c.lathe([[.03, .008], [.027, .034], [.024, .06], [.021, .086], [.0185, .11]], ['#fff7ea', '#e6574e'], { seg: 14 });
    c.lathe([[.0185, .11], [.028, .111], [.028, .117], [.014, .118]], '#4b3b4a', { seg: 14 });
    c.lathe([[.0145, .117], [.0145, .137]], '#ffe07a', { seg: 10, glow: 1 });
    c.lathe([[0, .137], [.021, .136], [0, .158]], ['#a93a3a', '#d9503f'], { seg: 12 });
  },
};

export function buildThings(kinds) {
  return kinds.map(k => { const c = new Clay(); make[k.id](c); return new Float32Array(c.v); });
}

// how each thing moves and what flies out of it when it plays
export const FX = {
  volcano:    { r: .078, h: .11, hop: 0,    glow: ['#ff7a30', .1, 1, .11],  puff: { n: 9, y: .11, up: .5, out: .13, grav: 1.1, size: .013, life: .8, cols: ['#ff6a2b', '#ffb04a', '#ffd98a'] } },
  geyser:     { r: .07,  h: .12, hop: 0,    puff: { n: 9, y: .12, up: .42, out: .1, grav: .9, size: .012, life: .75, cols: ['#ffffff', '#bfeefa', '#8fdcec'] } },
  cloud:      { r: .065, h: .11, hop: .012, puff: { n: 5, y: .09, up: -.12, out: .05, grav: .35, size: .0075, life: .4, cols: ['#7fccf2', '#aee3fa'] } },
  frog:       { r: .055, h: .07, hop: .09,  puff: { n: 4, y: .03, up: .16, out: .16, grav: .6, size: .009, life: .5, cols: ['#c8ec8f', '#9ad95f'] } },
  whale:      { r: .075, h: .07, hop: .03,  puff: { n: 8, y: .1, up: .32, out: .09, grav: .8, size: .01, life: .7, cols: ['#e6f8fd', '#a9dcf5'], x: -.02 } },
  mushroom:   { r: .06,  h: .1,  hop: .012, puff: { n: 6, y: .1, up: .16, out: .12, grav: .05, size: .009, life: .9, cols: ['#fff6e6', '#ff9a9a'] } },
  pine:       { r: .055, h: .14, hop: 0,    puff: { n: 6, y: .11, up: .12, out: .14, grav: .25, size: .01, life: .85, cols: ['#7fdcae', '#4cba8b', '#d8f5c8'] } },
  crystal:    { r: .05,  h: .12, hop: 0,    glow: ['#d98cff', .06, .55, .09], puff: { n: 7, y: .11, up: .2, out: .1, grav: -.05, size: .008, life: 1.1, cols: ['#ffffff', '#efb6ff', '#cdf3ff'] } },
  house:      { r: .065, h: .1,  hop: .012, glow: ['#ffc95e', .03, .8, .1],  puff: { n: 5, y: .115, up: .16, out: .025, grav: -.04, size: .014, life: 1.2, cols: ['#fff6e2', '#ffe3ae'], x: .026 } },
  lighthouse: { r: .05,  h: .16, hop: 0,    glow: ['#ffe08a', .127, 1.3, .2], puff: { n: 6, y: .127, up: .05, out: .2, grav: 0, size: .009, life: 1, cols: ['#fff3c0', '#ffe07a'] } },
};
export const hexRgb = rgb;
