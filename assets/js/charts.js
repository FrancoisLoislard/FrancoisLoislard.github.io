// Animated, illustrative figures: hero carousel, risk cycle, and the "Risk views" dashboard
// (twenty examples of monitored figures in three carousels) on a simulated multi-product book.
// All data is simulated with seeded generators: every visitor first sees the same year, and the
// "New scenario" button draws a fresh one (daily P&L, today's P&L explain and the stop-loss paths).
// Every scope (desk, product, region) is a sum of the same eight sub-books, so all views reconcile.
// Amounts are in EUR millions, for a book that earns a few hundred million euros a year.
// VaR is historical, 99%, 1 day, on a 250-day window; alerts trigger at 90% of a limit.
// Charts are drawn in pixel units (viewBox = rendered size) and redrawn on resize, so text stays legible.
(function () {
  "use strict";

  var FR = document.documentElement.lang === "fr";
  var NS = "http://www.w3.org/2000/svg";
  var REDUCED = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  var SPEED = 1;   // animation duration factor; shorter when the user switches scope

  // ---------- helpers ----------
  function rng(seed) {
    return function () {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function normal(r) { var u = 1 - r(), v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  function quantile(a, p) {
    var s = a.slice().sort(function (x, y) { return x - y; });
    var i = (s.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i);
    return s[lo] + (s[hi] - s[lo]) * (i - lo);
  }
  function sum(a) { return a.reduce(function (x, y) { return x + y; }, 0); }
  function el(parent, name, attrs, text) {
    var n = document.createElementNS(NS, name);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    parent.appendChild(n);
    return n;
  }
  function clear(svg) { while (svg.firstChild) svg.removeChild(svg.firstChild); }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
  function clamp(v, lo, hi) { lo = lo == null ? 0 : lo; hi = hi == null ? 1 : hi; return v < lo ? lo : v > hi ? hi : v; }
  // live() returns false once the chart has been redrawn, so a stale animation stops.
  function tween(ms, instant, live, onFrame, onDone) {
    if (instant || REDUCED) { onFrame(1, 1); if (onDone) onDone(); return; }
    ms *= SPEED;
    var start = null;
    function step(ts) {
      if (!live()) return;
      if (start === null) start = ts;
      var t = Math.min(1, (ts - start) / ms);
      onFrame(easeOut(t), t);
      if (t < 1) requestAnimationFrame(step); else if (onDone) onDone();
    }
    requestAnimationFrame(step);
  }
  function alive(svg) { var gen = svg.__gen; return function () { return svg.__gen === gen; }; }
  // Same grouping in both languages, whatever the browser's locale data: 1,004.5 (EN) and 1 004,5 (FR).
  function num(v, dec) {
    var s = Math.abs(v).toFixed(dec || 0).split(".");
    var int = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, FR ? " " : ",");
    var out = int + (s[1] ? (FR ? "," : ".") + s[1] : "");
    return (v < 0 && Number(out.replace(/[^\d]/g, "")) !== 0 ? "−" : "") + out;
  }
  function signed(v, dec) { return (v < 0 ? "−" : v > 0 ? "+" : "") + num(Math.abs(v), dec); }
  // EUR millions: no decimal from 100m or for round figures, one from 1m, two below (trailing zero dropped).
  function eur(v, withSign) {
    var a = Math.abs(v), dec = a >= 99.95 || Math.abs(v - Math.round(v)) < 1e-9 ? 0 : a >= 0.995 ? 1 : 2;
    if (dec === 2 && /0$/.test(a.toFixed(2))) dec = 1;
    var r = Number(v.toFixed(dec)), s = r < 0 ? "−" : (withSign && r > 0 ? "+" : "");
    var t = num(Math.abs(r), dec);
    return FR ? s + t + " M€" : s + "€" + t + "m";
  }
  function r1(v) { return Math.round(v * 10) / 10; }
  function pct(v, dec) { return FR ? num(v, dec) + " %" : num(v, dec) + "%"; }
  function path(pts) {
    return pts.map(function (p, i) { return (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1); }).join(" ");
  }
  // Column path with rounded data-end(s): rt = top radius, rb = bottom radius.
  function barD(x, top, bot, w, rt, rb) {
    var h = bot - top;
    if (h <= 0.5 || w <= 0) return "";
    rt = Math.min(rt, w / 2, h / 2); rb = Math.min(rb, w / 2, h / 2);
    var d = "M" + x + " " + (top + rt);
    d += rt ? " Q" + x + " " + top + " " + (x + rt) + " " + top : "";
    d += " L" + (x + w - rt) + " " + top;
    d += rt ? " Q" + (x + w) + " " + top + " " + (x + w) + " " + (top + rt) : "";
    d += " L" + (x + w) + " " + (bot - rb);
    d += rb ? " Q" + (x + w) + " " + bot + " " + (x + w - rb) + " " + bot : "";
    d += " L" + (x + rb) + " " + bot;
    d += rb ? " Q" + x + " " + bot + " " + x + " " + (bot - rb) : "";
    return d + " Z";
  }
  function setStat(card, key, text) {
    var n = card && card.querySelector('[data-stat="' + key + '"]');
    if (n) n.textContent = text;
  }
  function label(parent, x, y, text, cls, anchor) {
    var lines = String(text).split("\n");
    var t = el(parent, "text", { x: x, y: y, "class": cls || "axis", "text-anchor": anchor || "middle" });
    lines.forEach(function (line, i) { el(t, "tspan", { x: x, dy: i ? "1.15em" : 0 }, line); });
    return t;
  }
  function size(svg, ratio, minH, maxH) {
    var w = Math.round(svg.getBoundingClientRect().width) || 520;
    var h = Math.round(clamp(w * ratio, minH, maxH));
    svg.setAttribute("viewBox", "0 0 " + w + " " + h);
    return { W: w, H: h };
  }
  // Clean axis: a round step and a domain that contains [lo, hi].
  function niceStep(range, target) {
    var raw = (range || 1) / target, mag = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), f = raw / mag;
    return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag;
  }
  function domain(lo, hi, target) {
    var st = niceStep(hi - lo, target);
    return { lo: Math.floor(lo / st - 1e-9) * st, hi: Math.ceil(hi / st + 1e-9) * st, step: st, dec: Math.max(0, -Math.floor(Math.log(st) / Math.LN10 + 1e-9)) };
  }
  function ticks(d) { var out = []; for (var v = d.lo; v <= d.hi + d.step / 2; v += d.step) out.push(Math.round(v / d.step) * d.step); return out; }

  // ---------- hover layer ----------
  function tooltip(svg) {
    var plot = svg.parentNode, tip = plot.querySelector(".viz-tip");
    if (!tip) {
      tip = document.createElement("div");
      tip.className = "viz-tip";
      tip.setAttribute("aria-hidden", "true");
      plot.appendChild(tip);
    }
    return {
      show: function (x, y, title, value) {
        tip.textContent = "";
        var a = document.createElement("span"); a.className = "viz-tip-k"; a.textContent = title;
        var b = document.createElement("span"); b.className = "viz-tip-v"; b.textContent = value;
        tip.appendChild(a); tip.appendChild(b);
        var w = svg.getBoundingClientRect().width, half = 70;
        tip.style.left = clamp(x, half, Math.max(half, w - half)) + "px";
        tip.style.top = y + "px";
        tip.classList.add("on");
      },
      hide: function () { tip.classList.remove("on"); }
    };
  }
  function lineHover(svg, dims, n, xOf, yOf, fmt) {
    var tip = tooltip(svg);
    var cross = el(svg, "line", { y1: dims.T, y2: dims.H - dims.B, "class": "cross", opacity: 0 });
    var dot = el(svg, "circle", { r: 4.5, "class": "hover-dot", opacity: 0 });
    var hit = el(svg, "rect", { x: dims.L, y: 0, width: dims.W - dims.L - dims.R, height: dims.H, "class": "hit" });
    function move(ev) {
      if (!svg.__ready) return;
      var r = svg.getBoundingClientRect();
      var px = (ev.clientX - r.left) * (dims.W / r.width);
      var i = Math.round(clamp((px - dims.L) / (dims.W - dims.L - dims.R)) * (n - 1));
      var x = xOf(i), y = yOf(i), f = fmt(i), k = r.width / dims.W;
      cross.setAttribute("x1", x); cross.setAttribute("x2", x); cross.setAttribute("opacity", 1);
      dot.setAttribute("cx", x); dot.setAttribute("cy", y); dot.setAttribute("opacity", 1);
      tip.show(x * k, y * k - 12, f[0], f[1]);
    }
    function out() { cross.setAttribute("opacity", 0); dot.setAttribute("opacity", 0); tip.hide(); }
    hit.addEventListener("pointermove", move);
    hit.addEventListener("pointerleave", out);
  }
  function barHover(svg, dims, zones) {
    var tip = tooltip(svg);
    zones.forEach(function (z) {
      var hit = el(svg, "rect", { x: z.x, y: dims.T, width: z.w, height: dims.H - dims.T - dims.B, "class": "hit" });
      hit.addEventListener("pointerenter", function () {
        if (!svg.__ready) return;
        var k = svg.getBoundingClientRect().width / dims.W;
        tip.show((z.x + z.w / 2) * k, z.tipY() * k - 10, z.title, z.value);
      });
      hit.addEventListener("pointerleave", tip.hide);
    });
  }

  // ---------- simulated multi-product book ----------
  var L = function (en, fr) { return FR ? fr : en; };
  var DIMS = {
    desk: [["gp", L("Gas & Power", "Gaz et électricité")], ["env", L("Environmental", "Environnement")], ["oil", L("Oil", "Pétrole")], ["frt", L("Freight", "Fret")]],
    product: [["gas", L("Gas", "Gaz")], ["pwr", L("Power", "Électricité")], ["eua", L("Emissions", "Quotas")], ["go", "GO"], ["fo", L("Fuel oil", "Fioul")], ["bio", L("Biofuels", "Biocarburants")], ["ffa", L("Freight", "Fret")]],
    region: [["nwe", L("NW Europe", "Europe du Nord-Ouest")], ["se", L("S Europe", "Europe du Sud")], ["me", L("Middle East", "Moyen-Orient")]]
  };
  var DESK_INDEX = { gp: 0, env: 1, oil: 2, frt: 3 };
  var USD = 1.08;   // EUR/USD used to report USD-priced positions in EUR
  // Eight sub-books. s / m: daily P&L volatility and drift (EUR m); sh: shock probability;
  // x: today's P&L explain (price, new trades, time, vol, FX, residual), EUR m; pos: last stop-loss example.
  var BOOKS = [
    { desk: "gp", product: "gas", region: "nwe", s: 3.2, m: 1, sh: .02, x: [6.2, 1.2, -0.6, 0.8, 0, 0.2], pos: { dir: 1, qty: 2000000, u: "MWh", px: "€/MWh", p0: 35, stop: .08, seed: 4, name: L("gas", "gaz") } },
    { desk: "gp", product: "gas", region: "se", s: 1.6, m: .44, sh: .02, x: [2.4, 0.6, -0.2, 0.4, 0, 0], pos: { dir: 1, qty: 1200000, u: "MWh", px: "€/MWh", p0: 37, stop: .08, seed: 17, name: L("gas", "gaz") } },
    { desk: "gp", product: "pwr", region: "nwe", s: 2, m: .3, sh: .02, x: [-1.8, 0.8, -0.2, 0.2, 0, 0], pos: { dir: -1, qty: 400000, u: "MWh", px: "€/MWh", p0: 85, stop: .06, seed: 25, name: L("power", "électricité") } },
    { desk: "env", product: "eua", region: "nwe", s: 1.6, m: .32, sh: .02, x: [1.4, 0, 0, 0, 0, 0], pos: { dir: 1, qty: 600000, u: "t", px: "€/t", p0: 72, stop: .07, seed: 26, name: "EUA" } },
    { desk: "env", product: "go", region: "se", s: 0.6, m: .1, sh: .01, x: [0.4, 0.2, 0, 0, 0, 0], pos: { dir: 1, qty: 6000000, u: "MWh", px: "€/MWh", p0: 0.8, stop: .15, seed: 27, name: "GO" } },
    { desk: "oil", product: "fo", region: "me", s: 2.4, m: .36, sh: .03, x: [1.8, 0, -0.2, 0.2, -0.6, 0], pos: { dir: -1, qty: 160000, u: "t", px: "$/t", p0: 450, stop: .06, usd: true, seed: 48, name: L("fuel oil", "fioul") } },
    { desk: "oil", product: "bio", region: "nwe", s: 1.2, m: -.01, sh: .02, x: [-0.8, 0.4, 0, 0, -0.2, 0], pos: { dir: 1, qty: 32000, u: "t", px: "$/t", p0: 1900, stop: .06, usd: true, seed: 49, name: L("biofuels", "biocarburants") } },
    { desk: "frt", product: "ffa", region: "me", s: 1.4, m: .24, sh: .02, x: [0.6, 0, 0, 0, -0.2, 0], pos: { dir: 1, qty: 2400000, u: "t", px: "$/t", p0: 15, stop: .10, usd: true, seed: 51, name: "FFA" } }
  ];
  var DAYS = 250;
  BOOKS.forEach(function (b) { b.x0 = b.x.slice(); b.pos.cur = b.pos.seed; });
  // Today's P&L explain for a fresh scenario: price leads, smaller new-trade, time, vol and FX effects, rare residual.
  function drawExplain(b, r) {
    var s = b.s, sg = r() < 0.5 ? -1 : 1;
    return [
      sg * r1(s * (0.5 + 1.1 * Math.abs(normal(r)))),
      r1(s * (0.05 + 0.2 * r())),
      -r1(s * 0.12 * r()),
      b.x0[3] ? r1(s * 0.15 * normal(r)) : 0,
      b.pos.usd ? r1(s * 0.15 * normal(r)) : 0,
      s >= 2 && r() < 0.4 ? (r() < 0.5 ? -0.2 : 0.2) : 0
    ];
  }
  // Every scope keeps a readable explain: a total of at least EUR 0.6m and a residual under 10% of it.
  function tidyExplain() {
    var groups = [BOOKS];
    Object.keys(DIMS).forEach(function (dim) {
      DIMS[dim].forEach(function (d) { groups.push(BOOKS.filter(function (b) { return b[dim] === d[0]; })); });
    });
    return groups.every(function (g) {
      var tot = sum(g.map(function (b) { return sum(b.x); })), res = sum(g.map(function (b) { return b.x[5]; }));
      return Math.abs(tot) >= 0.6 && Math.abs(res) * 10 <= Math.abs(tot);
    });
  }
  // Extra simulated data for the twenty views: exposures, ladders, vega, price checks, and entity-wide credit,
  // liquidity and operations figures. A separate random stream, so the first year stays as it was.
  var VOLP = { gas: 3, pwr: 3.5, eua: 2.5, go: 2, fo: 2, bio: 1.5, ffa: 3 };   // daily price volatility, %
  var BOOK_NM = FR ? ["Gaz NWE", "Gaz Sud", "Électricité", "EUA", "GO", "Fioul", "Biocarb.", "FFA"] : ["Gas NWE", "Gas South", "Power", "EUA", "GO", "Fuel oil", "Biofuels", "FFA"];
  BOOKS.forEach(function (b, i) { b.nm = BOOK_NM[i]; });
  var ENT = {};
  function extras(seed, fresh) {
    var r = rng(seed * 7 + 3);
    BOOKS.forEach(function (b) {
      var expo = fresh ? 0.6 + 0.8 * r() : 1, sens = b.pos.dir * expo * b.s / VOLP[b.product];
      b.ladder = [0.24, 0.19, 0.15, 0.13, 0.1, 0.08, 0.07, 0.04].map(function (v) {
        var w = v * (1 + 0.45 * normal(r));
        if (r() < 0.16) w = -w * (0.5 + r());   // a few opposite tenors: spreads
        return sens * w;
      });
      b.delta = sum(b.ladder);
      b.vega = b.x0[3] ? [0, 1, 2, 3, 4, 5].map(function (j) { var sg = j < 2 ? -1 : 1; if (r() < 0.2) sg = -sg; return sg * b.s * 0.1 * (0.4 + r()); }) : null;
      b.ipv = [0, 1, 2, 3, 4, 5].map(function () { var v = normal(r) * b.s * 0.05; if (r() < 0.07) v += (r() < 0.5 ? -1 : 1) * b.s * 0.45; return v; });
    });
    var ratings = ["AA−", "A+", "A", "A−", "BBB+", "BBB", "BBB−", "BB+"], lims = [300, 250, 200, 150, 120, 100, 75, 50], hot = Math.floor(r() * 8);
    ENT.credit = ratings.map(function (rt, i) {
      var u = i === hot ? 0.91 + 0.07 * r() : 0.2 + 0.55 * r();   // one counterparty on alert, close to its limit
      return { name: "ABCDEFGH".charAt(i), rating: rt, limit: lims[i], expo: Math.round(lims[i] * u) };
    }).sort(function (a, b) { return b.expo - a.expo; });
    var a = 140 + 50 * r(), kp = 2.1 + 0.3 * r(), m, d;
    ENT.pfe = [];
    for (m = 0; m <= 24; m++) { var ee = a * Math.sqrt(m / 6 + 0.12) * (1 - m / 30); ENT.pfe.push([ee, ee * kp]); }
    var h = 1100 + 300 * r(), nd = 420 + 130 * r();
    ENT.liq = [];
    for (d = 0; d < 60; d++) { h += 28 * normal(r); nd = Math.max(280, nd + 12 * normal(r)); h = Math.max(nd * 1.35, h); ENT.liq.push([h, nd]); }
    ENT.recon = [];
    for (d = 0; d < 20; d++) {
      var br = Math.max(0, Math.round(5 + 3.5 * normal(r))), op = d >= 17 ? Math.round(br * r()) : (r() < 0.1 ? Math.min(br, 1) : 0);
      ENT.recon.push({ tot: 1200 + Math.round(800 * r()), res: br - op, open: op });
    }
    ENT.conf = [120 + Math.round(90 * r()), 18 + Math.round(30 * r()), 3 + Math.round(10 * r()), Math.round(5 * r())];
  }
  function simulate(seed, fresh) {
    // One common factor per desk, so sub-books of the same desk move together (diversification shows across desks).
    var r = rng(seed);
    BOOKS.forEach(function (b) { b.daily = []; });
    for (var t = 0; t < DAYS; t++) {
      var f = [normal(r), normal(r), normal(r), normal(r)];
      BOOKS.forEach(function (b) {
        var x = b.m + b.s * (0.6 * f[DESK_INDEX[b.desk]] + 0.8 * normal(r));
        if (r() < b.sh) x -= b.s * (2.5 + 2 * r());
        b.daily.push(x);
      });
    }
    // The year before, from its own random stream: the 250-day VaR window needs it from the first day.
    var rh = rng(seed * 31 + 11);
    BOOKS.forEach(function (b) { b.hist = []; });
    for (t = 0; t < DAYS; t++) {
      var fh = [normal(rh), normal(rh), normal(rh), normal(rh)];
      BOOKS.forEach(function (b) {
        var x = b.m + b.s * (0.6 * fh[DESK_INDEX[b.desk]] + 0.8 * normal(rh));
        if (rh() < b.sh) x -= b.s * (2.5 + 2 * rh());
        b.hist.push(x);
      });
    }
    if (fresh) {
      for (var k = 0; k < 60; k++) {
        BOOKS.forEach(function (b) { b.x = drawExplain(b, r); });
        if (tidyExplain()) break;
      }
      // A stop-loss path whose stop is hit well inside the 90-day window.
      BOOKS.forEach(function (b) {
        var base = Math.floor(r() * 1e9), j = 0, h;
        do { b.pos.cur = base + j++; h = hitDay(stopUnits(b.pos.cur)); } while ((h < 30 || h > 80) && j < 200);
      });
    } else {
      BOOKS.forEach(function (b) { b.x = b.x0.slice(); b.pos.cur = b.pos.seed; });
    }
    // Today's P&L is the explained P&L, so the bridge ties to the last point of the cumulative P&L.
    BOOKS.forEach(function (b) { b.daily[DAYS - 1] = sum(b.x); });
    extras(seed, fresh);
  }
  simulate(4, false);
  function qtyText(p) {
    var q = p.qty, u = p.u, big = { MWh: ["TWh", "GWh"], t: ["Mt", "kt"] }[u];
    if (big && q >= 1e6) { q /= 1e6; u = big[0]; } else if (big && q >= 1e3) { q /= 1e3; u = big[1]; }
    return num(q, q % 1 ? 1 : 0) + " " + u;
  }
  function notional(b) { return b.pos.qty * b.pos.p0 / (b.pos.usd ? USD : 1); }
  function scopeOf(dim, key) {
    var books = BOOKS.filter(function (b) { return !dim || b[dim] === key; });
    var daily = [];
    var hist = [];
    for (var t = 0; t < DAYS; t++) {
      daily.push(sum(books.map(function (b) { return b.daily[t]; })));
      hist.push(sum(books.map(function (b) { return b.hist[t]; })));
    }
    var x = [0, 1, 2, 3, 4, 5].map(function (i) { return sum(books.map(function (b) { return b.x[i]; })); });
    var big = books.slice().sort(function (a, b) { return notional(b) - notional(a); })[0];
    return { books: books, daily: daily, hist: hist, x: x, pos: big.pos, ytd: sum(daily) };
  }
  var SCOPE = scopeOf(null);
  var CUR = { dim: null, key: null };   // current scope of the dashboard
  var ALL = SCOPE;                       // whole book of the current scenario, shown in the hero
  // Hero charts always show the whole book, whatever scope the dashboard is on.
  function overview(fn) {
    return function (card, svg, instant) {
      var s = SCOPE, c = CUR;
      SCOPE = ALL; CUR = { dim: null, key: null };
      try { fn(card, svg, instant); } finally { SCOPE = s; CUR = c; }
    };
  }

  // ---------- 2. cumulative P&L with max drawdown ----------
  function drawPnl(card, svg, instant) {
    var live = alive(svg), D = SCOPE.daily;
    var s = size(svg, 0.5, 210, 260), W = s.W, H = s.H, Lm = 46, R = 14, T = 22, B = 24;
    var cum = [], c = 0;
    D.forEach(function (v) { c += v; cum.push(c); });
    var peak = 0, peakI = 0, dd = 0, ddFrom = 0, ddTo = 0;
    cum.forEach(function (v, i) {
      if (v > peak) { peak = v; peakI = i; }
      if (v - peak < dd) { dd = v - peak; ddFrom = peakI; ddTo = i; }
    });
    var hit = D.filter(function (v) { return v > 0; }).length / D.length * 100;
    var dm = domain(Math.min(0, Math.min.apply(null, cum)), Math.max(0, Math.max.apply(null, cum)), 5);
    var n = cum.length;
    function x(i) { return Lm + i / (n - 1) * (W - Lm - R); }
    function y(v) { return T + (1 - (v - dm.lo) / (dm.hi - dm.lo)) * (H - T - B); }

    clear(svg);
    ticks(dm).forEach(function (gv) {
      el(svg, "line", { x1: Lm, x2: W - R, y1: y(gv), y2: y(gv), "class": gv === 0 ? "zero" : "grid" });
      label(svg, Lm - 8, y(gv) + 4, num(gv, dm.dec), "axis", "end");
    });
    (FR ? ["T1", "T2", "T3", "T4"] : ["Q1", "Q2", "Q3", "Q4"]).forEach(function (q, i) {
      label(svg, x((i + 0.5) * (n - 1) / 4), H - 6, q, "axis");
    });
    var ddG = el(svg, "g", { opacity: 0 });
    if (dd < 0) {
      el(ddG, "rect", { x: x(ddFrom), y: T, width: Math.max(2, x(ddTo) - x(ddFrom)), height: H - T - B, "class": "dd-band" });
      var mid = (x(ddFrom) + x(ddTo)) / 2, ddText = L("Max drawdown ", "Drawdown max ") + eur(dd);
      if (mid < Lm + 80) label(ddG, x(ddFrom), T - 8, ddText, "note", "start");
      else if (mid > W - R - 80) label(ddG, x(ddTo), T - 8, ddText, "note", "end");
      else label(ddG, mid, T - 8, ddText, "note");
    }
    var area = el(svg, "path", { "class": "area" });
    var line = el(svg, "path", { "class": "line" });
    var dot = el(svg, "circle", { r: 4, "class": "end-dot" });

    setStat(card, "dd", "—"); setStat(card, "hit", "—");
    tween(2400, instant, live, function (e, raw) {
      var k = Math.max(1, Math.round(raw * (n - 1)));
      var pts = [];
      for (var i = 0; i <= k; i++) pts.push([x(i), y(cum[i])]);
      var d = path(pts);
      line.setAttribute("d", d);
      area.setAttribute("d", d + " L" + x(k).toFixed(1) + " " + y(0).toFixed(1) + " L" + x(0).toFixed(1) + " " + y(0).toFixed(1) + " Z");
      dot.setAttribute("cx", x(k)); dot.setAttribute("cy", y(cum[k]));
      setStat(card, "total", eur(cum[k], true));
    }, function () {
      tween(500, instant, live, function (e) { ddG.setAttribute("opacity", e); });
      setStat(card, "dd", eur(dd));
      setStat(card, "hit", pct(hit, 0));
      svg.setAttribute("aria-label", L(
        "Simulated cumulative P&L over one year: " + eur(cum[n - 1], true) + ", maximum drawdown " + eur(dd) + ", " + pct(hit, 0) + " winning days.",
        "P&L cumulé simulé sur un an : " + eur(cum[n - 1], true) + ", drawdown maximal " + eur(dd) + ", " + pct(hit, 0) + " de jours gagnants."));
      svg.__ready = true;
    });
    lineHover(svg, { W: W, H: H, L: Lm, R: R, T: T, B: B }, n, x, function (i) { return y(cum[i]); }, function (i) {
      return [L("Day ", "Jour ") + (i + 1), eur(cum[i], true)];
    });
  }

  // ---------- 3. VaR: distribution of daily P&L ----------
  function drawVar(card, svg, instant) {
    var live = alive(svg), D = SCOPE.daily;
    var s = size(svg, 0.5, 210, 260), W = s.W, H = s.H, Lm = 30, R = 14, T = 34, B = 24;
    var mn = Math.min.apply(null, D), mx = Math.max.apply(null, D);
    var bin = niceStep(mx - mn, 26);
    var lo = Math.floor(mn / bin) * bin, hi = Math.ceil(mx / bin) * bin;
    var nb = Math.max(1, Math.round((hi - lo) / bin)), counts = [];
    for (var i = 0; i < nb; i++) counts.push(0);
    D.forEach(function (v) { counts[Math.min(nb - 1, Math.floor((v - lo) / bin))]++; });
    var q99 = quantile(D, 0.01), q975 = quantile(D, 0.025);
    var tail = D.filter(function (v) { return v <= q975; });
    var es = sum(tail) / tail.length;
    var cd = domain(0, Math.max.apply(null, counts), 5); cd.step = Math.max(1, cd.step); cd.hi = Math.ceil(cd.hi / cd.step) * cd.step;
    var xd = domain(lo, hi, 5);
    function x(v) { return Lm + (v - lo) / (hi - lo) * (W - Lm - R); }
    function y(cn) { return T + (1 - cn / cd.hi) * (H - T - B); }
    var slot = x(lo + bin) - x(lo), bw = Math.max(1, Math.min(24, slot - 2));
    var binDec = Math.max(0, -Math.floor(Math.log(bin) / Math.LN10 + 1e-9));

    clear(svg);
    ticks({ lo: 0, hi: cd.hi, step: cd.step }).forEach(function (g) {
      el(svg, "line", { x1: Lm, x2: W - R, y1: y(g), y2: y(g), "class": g === 0 ? "zero" : "grid" });
      label(svg, Lm - 8, y(g) + 4, g, "axis", "end");
    });
    // A tick at the very left would sit on the y-axis "0": that one goes unlabelled.
    ticks(xd).forEach(function (t) { if (t >= lo && t <= hi && x(t) > Lm + 14) label(svg, x(t), H - 6, num(t, xd.dec), "axis"); });
    var bars = counts.map(function (cn, j) {
      var a = lo + j * bin;
      return { h: cn, x: x(a) + (slot - bw) / 2, a: a, p: el(svg, "path", { "class": a + bin / 2 < q99 ? "bar tail" : "bar" }) };
    });
    // Two label rows above the plot, each label to the right of its line, so they never collide
    // with each other, with the axis or with the left edge, whatever the scope.
    function vline(q, text, row) {
      var gg = el(svg, "g", { opacity: 0 });
      var top = row ? T - 30 : T - 15;
      el(gg, "line", { x1: x(q), x2: x(q), y1: top + 2, y2: y(0), "class": "ref" });
      label(gg, x(q) + 5, top + 11, text, "note", "start");
      return gg;
    }
    var P = FR ? " % " : "% ";
    var l99 = vline(q99, "VaR 99" + P + signed(q99, 1), 0);
    ["v99", "es", "worst"].forEach(function (k) { setStat(card, k, "—"); });

    tween(1500, instant, live, function (e, raw) {
      bars.forEach(function (b, j) {
        var p = easeOut(clamp((raw - j / nb * 0.5) / 0.5));
        b.p.setAttribute("d", barD(b.x, y(b.h * p), y(0), bw, 3, 0));
      });
    }, function () {
      tween(600, instant, live, function (e) { l99.setAttribute("opacity", e); });
      setStat(card, "v99", eur(-q99));
      setStat(card, "es", eur(-es));
      setStat(card, "worst", eur(mn, true));
      svg.setAttribute("aria-label", L(
        "Simulated distribution of 250 daily P&L figures. 1-day VaR 99% " + eur(-q99) + ", expected shortfall 97.5% " + eur(-es) + ", worst day " + eur(mn, true) + ".",
        "Distribution simulée de 250 P&L journaliers. VaR 99 % à 1 jour " + eur(-q99) + ", expected shortfall 97,5 % " + eur(-es) + ", pire journée " + eur(mn, true) + "."));
      svg.__ready = true;
    });
    barHover(svg, { W: W, H: H, T: T, B: B }, bars.map(function (b) {
      var days = b.h + (FR ? (b.h > 1 ? " jours" : " jour") : (b.h === 1 ? " day" : " days"));
      return {
        x: x(b.a), w: slot, tipY: function () { return y(b.h); },
        title: signed(b.a, binDec) + L(" to ", " à ") + signed(b.a + bin, binDec) + L("m", " M€"),
        value: days
      };
    }));
  }

  // ---------- 4. last stop-loss hit in scope ----------
  function stopUnits(seed) {
    // Path in units of the stop distance: favourable first, then adverse.
    var r = rng(seed), u = [0];
    for (var t = 1; t < 90; t++) u.push(u[t - 1] + ((t < 30 ? 0.17 : -0.31) + normal(r)) * 0.15);
    return u;
  }
  function hitDay(u) { for (var t = 13; t < u.length; t++) if (u[t] <= u[12] - 1) return t; return -1; }   // entry on day 12
  function stopPath(pos) {
    return stopUnits(pos.cur).map(function (v) { return pos.p0 * (1 + pos.dir * pos.stop * v); });
  }
  function drawStop(card, svg, instant) {
    var live = alive(svg), pos = SCOPE.pos;
    var s = size(svg, 0.5, 210, 260), W = s.W, H = s.H, Lm = 44, R = 14, T = 14, B = 24, N = 90, e = 12;
    var p = stopPath(pos), entry = p[e], stop = entry - pos.dir * pos.stop * pos.p0, xi = N - 1;
    for (var t = e + 1; t < N; t++) { if (pos.dir * (p[t] - stop) <= 0) { xi = t; break; } }
    var fx = pos.usd ? USD : 1;
    var realised = pos.dir * (stop - entry) * pos.qty / fx / 1e6;
    var avoided = pos.dir * (stop - p[N - 1]) * pos.qty / fx / 1e6;
    var stopPct = (stop / entry - 1) * 100;
    var dm = domain(Math.min.apply(null, p), Math.max.apply(null, p), 5);
    function x(i) { return Lm + i / (N - 1) * (W - Lm - R); }
    function y(v) { return T + (1 - (v - dm.lo) / (dm.hi - dm.lo)) * (H - T - B); }
    var pd = pos.p0 < 5 ? 3 : 2;

    var sub = card.querySelector("[data-sub]");
    if (sub) sub.textContent = (pos.dir > 0 ? L("Long ", "Long ") : L("Short ", "Short ")) + qtyText(pos) + " " + pos.name + ", " + pos.px;

    clear(svg);
    ticks(dm).forEach(function (g) {
      el(svg, "line", { x1: Lm, x2: W - R, y1: y(g), y2: y(g), "class": "grid" });
      label(svg, Lm - 8, y(g) + 4, num(g, dm.dec), "axis", "end");
    });
    [0, 30, 60, 89].forEach(function (d) { label(svg, x(d), H - 6, L("D", "J") + (d === 89 ? 90 : d), "axis", d === 89 ? "end" : "middle"); });
    var held = el(svg, "rect", { x: x(e), y: T, width: 0, height: H - T - B, "class": "held" });
    el(svg, "line", { x1: Lm, x2: W - R, y1: y(entry), y2: y(entry), "class": "ref" });
    el(svg, "line", { x1: Lm, x2: W - R, y1: y(stop), y2: y(stop), "class": "ref" });
    function noteY(v, up) {     // flip a label to the other side of its line when it would touch the axis or the top
      var yy = y(v);
      if (!up && yy + 14 > H - B - 4) up = true; else if (up && yy - 15 < 0) up = false;
      return yy + (up ? -6 : 14);
    }
    var above = pos.dir > 0;   // long: entry label above its line, stop label below; short: the reverse
    label(svg, W - R, noteY(entry, above), L("Entry ", "Entrée ") + num(entry, pd), "note", "end");
    label(svg, W - R, noteY(stop, !above), "Stop " + num(stop, pd) + " (" + signed(stopPct, 1) + (FR ? " %" : "%") + ")", "note", "end");
    var after = el(svg, "path", { "class": "after" });
    var before = el(svg, "path", { "class": "line" });
    var mEntry = el(svg, "circle", { cx: x(e), cy: y(entry), r: 0, "class": "m-entry" });
    var mExit = el(svg, "circle", { cx: x(xi), cy: y(stop), r: 0, "class": "m-exit" });
    ["realised", "avoided"].forEach(function (k) { setStat(card, k, "—"); });
    setStat(card, "entry", num(entry, pd));

    tween(3000, instant, live, function (ease, raw) {
      var k = Math.max(1, Math.round(raw * (N - 1)));
      var main = [], rest = [];
      for (var i = 0; i <= Math.min(k, xi); i++) main.push([x(i), y(p[i])]);
      if (k > xi) for (i = xi; i <= k; i++) rest.push([x(i), y(p[i])]);
      before.setAttribute("d", path(main));
      after.setAttribute("d", rest.length ? path(rest) : "");
      if (k >= e) { mEntry.setAttribute("r", 4.5); held.setAttribute("width", x(Math.min(k, xi)) - x(e)); }
      if (k >= xi) { mExit.setAttribute("r", 4.5); setStat(card, "realised", eur(realised, true)); }
    }, function () {
      setStat(card, "avoided", eur(avoided));
      svg.setAttribute("aria-label", L(
        "Simulated " + (pos.dir > 0 ? "long" : "short") + " position of " + qtyText(pos) + " " + pos.name + ", entry " + num(entry, pd) + ", stop " + num(stop, pd) + " hit on day " + xi + ". Realised " + eur(realised, true) + ", loss avoided " + eur(avoided) + ".",
        "Position " + (pos.dir > 0 ? "longue" : "courte") + " simulée de " + qtyText(pos) + " " + pos.name + ", entrée " + num(entry, pd) + ", stop " + num(stop, pd) + " touché au jour " + xi + ". Réalisé " + eur(realised, true) + ", perte évitée " + eur(avoided) + "."));
      svg.__ready = true;
    });
    lineHover(svg, { W: W, H: H, L: Lm, R: R, T: T, B: B }, N, x, function (i) { return y(p[i]); }, function (i) {
      var tag = i === e ? L(" · entry", " · entrée") : i === xi ? L(" · stop hit", " · stop touché") : "";
      return [L("Day ", "Jour ") + i + tag, num(p[i], pd) + " " + pos.px];
    });
  }

  // ---------- 5. P&L explain bridge ----------
  function drawBridge(card, svg, instant) {
    var live = alive(svg);
    var s = size(svg, 0.5, 220, 260), W = s.W, H = s.H, Lm = 34, R = 8, T = 22, B = 34;
    // New trades first, then the market moves on the existing book; the residual closes the bridge.
    var order = [1, 0, 2, 3, 4, 5];
    var names = FR ? ["Nouveaux\ntrades", "Prix", "Temps", "Vol", "Change", "Résiduel"] : ["New\ntrades", "Price", "Time", "Vol", "FX", "Residual"];
    var shortNames = FR ? ["Nouv.\ntrades", "Prix", "Temps", "Vol", "FX", "Résid."] : ["New\ntrades", "Price", "Time", "Vol", "FX", "Resid."];
    var items = names.map(function (nm, i) { return [nm, SCOPE.x[order[i]]]; });
    var total = sum(SCOPE.x), res = SCOPE.x[5];
    var levels = [0], run = 0;
    items.forEach(function (it) { run += it[1]; levels.push(run); });
    var mn = Math.min.apply(null, levels), mx = Math.max.apply(null, levels), pad = (mx - mn || 1) * 0.12;
    var dm = domain(Math.min(0, mn - (mn < 0 ? pad : 0)), Math.max(0, mx + pad), 5);
    // Room for the value label under the lowest bar: one more step if it would reach the driver names.
    if (mn < 0 && T + (1 - (mn - dm.lo) / (dm.hi - dm.lo)) * (H - T - B) > H - B - 16) dm.lo -= dm.step;
    var slots = items.length + 1, slot = (W - Lm - R) / slots, bw = Math.min(24, slot * 0.6);
    function y(v) { return T + (1 - (v - dm.lo) / (dm.hi - dm.lo)) * (H - T - B); }
    function xs(i) { return Lm + i * slot + (slot - bw) / 2; }

    clear(svg);
    ticks(dm).forEach(function (g) {
      el(svg, "line", { x1: Lm, x2: W - R, y1: y(g), y2: y(g), "class": g === 0 ? "zero" : "grid" });
      label(svg, Lm - 8, y(g) + 4, num(g, dm.dec), "axis", "end");
    });
    var shapes = [];
    run = 0;
    items.concat([["Total", null]]).forEach(function (it, i) {
      var isTotal = it[1] === null;
      var from = isTotal ? 0 : run, to = isTotal ? total : run + it[1], v = isTotal ? total : it[1];
      if (!isTotal) run = to;
      label(svg, xs(i) + bw / 2, H - 20, slot < 52 && !isTotal ? shortNames[i] : it[0], "axis");   // narrow chart: short names
      var sh = {
        name: it[0].replace("\n", " "), from: from, to: to, v: v, total: isTotal,
        p: el(svg, "path", { "class": isTotal ? "b-total" : v >= 0 ? "b-pos" : "b-neg" }),
        c: !isTotal ? el(svg, "line", { x1: xs(i) + bw, x2: xs(i + 1), y1: y(to), y2: y(to), "class": "connector", opacity: 0 }) : null,
        t: label(svg, xs(i) + bw / 2, 0, v === 0 ? "0" : signed(v, 1), isTotal ? "note strong" : "note")
      };
      sh.t.setAttribute("opacity", 0);
      shapes.push(sh);
    });
    ["day", "explained", "residual"].forEach(function (k) { setStat(card, k, "—"); });

    var nS = shapes.length;
    tween(2600, instant, live, function (e, raw) {
      shapes.forEach(function (sh, i) {
        var p = easeOut(clamp((raw - i / nS * 0.85) / (0.85 / nS + 0.06)));
        var cur = sh.from + (sh.to - sh.from) * p;
        var top = y(Math.max(sh.from, cur)), bot = y(Math.min(sh.from, cur));
        var baseTop = sh.total && sh.v < 0;   // a negative total hangs from the zero line
        sh.p.setAttribute("d", barD(xs(i), top, bot, bw, sh.total && baseTop ? 0 : 3, sh.total && !baseTop ? 0 : 3));
        if (p >= 1) {
          var ty = sh.v >= 0 ? y(Math.max(sh.from, sh.to)) - 6 : y(Math.min(sh.from, sh.to)) + 14;
          sh.t.setAttribute("y", ty);
          sh.t.setAttribute("opacity", 1);
          if (sh.c) sh.c.setAttribute("opacity", 1);
        }
      });
    }, function () {
      setStat(card, "day", eur(total, true));
      setStat(card, "explained", total ? pct((1 - Math.abs(res) / Math.abs(total)) * 100, 1) : "—");
      setStat(card, "residual", eur(res, true));
      svg.setAttribute("aria-label", L("Simulated P&L explain, EUR millions: ", "Analyse du P&L simulée, en millions d'euros : ") +
        items.map(function (it) { return it[0].replace("\n", " ") + " " + signed(it[1], 1); }).join(", ") + ", total " + signed(total, 1) + ".");
      svg.__ready = true;
    });
    barHover(svg, { W: W, H: H, T: T, B: B }, shapes.map(function (sh, i) {
      return {
        x: Lm + i * slot, w: slot, tipY: function () { return y(Math.max(sh.from, sh.to)); },
        title: sh.name, value: eur(sh.v, true)
      };
    }));
  }

  // ---------- 6. sixteen more views: shared helpers ----------
  var STRESS = [
    [L("Gas +30%", "Gaz +30 %"), { gas: 30, pwr: 20, eua: 5 }],
    [L("Gas −30%", "Gaz −30 %"), { gas: -30, pwr: -20, eua: -5 }],
    [L("Power +50%", "Électricité +50 %"), { pwr: 50, gas: 10 }],
    [L("CO2 −25%", "CO2 −25 %"), { eua: -25, pwr: -8 }],
    [L("Oil −25%", "Pétrole −25 %"), { fo: -25, bio: -15 }],
    [L("Freight +40%", "Fret +40 %"), { ffa: 40 }],
    [L("2022 replay", "Rejeu 2022"), { gas: 80, pwr: 90, eua: -15, fo: 20, bio: 10, ffa: 15 }]
  ];
  var DESK_SHORT = FR ? ["Gaz-élec.", "Environ.", "Pétrole", "Fret"] : ["G&P", "Environ.", "Oil", "Freight"];
  var MONTHS = FR ? ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"]
    : ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  var TEN8 = ["M+1", "M+2", "M+3", "Q+1", "Q+2", "Q+3", "Cal+1", "Cal+2"], TEN6 = ["M+1", "M+2", "Q+1", "Q+2", "Cal+1", "Cal+2"];
  function sd(a) { var m = sum(a) / a.length; return Math.sqrt(sum(a.map(function (v) { return (v - m) * (v - m); })) / a.length); }
  function niceCeil(v) { var st = niceStep(Math.abs(v) || 1, 10); return Math.ceil(Math.abs(v) / st - 1e-9) * st; }
  function var99(a) { return -quantile(a, 0.01); }
  function seriesOf(books) { var d = []; for (var t = 0; t < DAYS; t++) d.push(sum(books.map(function (b) { return b.daily[t]; }))); return d; }
  // Limits and risk figures of the current scope, computed once per scope and scenario.
  function risk() {
    if (SCOPE.risk) return SCOPE.risk;
    // 250-day historical VaR 99%: rv[i] is the VaR at the end of day i, prev[i] the one of the day before.
    var D = SCOPE.daily, bk = SCOPE.books, all = SCOPE.hist.concat(D), w = [];
    for (var t = 0; t <= DAYS; t++) w.push(var99(all.slice(t, t + DAYS)));
    var rv = w.slice(1), prev = w.slice(0, DAYS);
    var lad = TEN8.map(function (_, j) { return sum(bk.map(function (b) { return b.ladder[j]; })); });
    var net = sum(lad), gross = sum(lad.map(Math.abs));
    var stress = STRESS.map(function (s) { return [s[0], sum(bk.map(function (b) { return b.delta * (s[1][b.product] || 0); }))]; });
    var worst = Math.min.apply(null, stress.map(function (s) { return s[1]; }));
    var m = D.slice(DAYS - 21), cum = 0, peak = 0, mdd = 0;
    m.forEach(function (v) { cum += v; peak = Math.max(peak, cum); mdd = Math.max(mdd, peak - cum); });
    SCOPE.risk = {
      rv: rv, prev: prev, varLim: niceCeil(Math.max.apply(null, rv) * 1.04), lad: lad, net: net, gross: gross,
      posLim: niceCeil(Math.max(gross * 0.75, Math.abs(net) * 1.1)), stress: stress, worst: worst,
      stressLim: niceCeil(Math.max(-worst * 1.2, 1)), mdd: mdd, stopLim: niceCeil(sd(D) * Math.sqrt(21) * 1.1)
    };
    return SCOPE.risk;
  }
  // Overview: the four desks; a desk, product or region: its sub-books.
  function groupsOfScope() {
    if (!CUR.dim) return DIMS.desk.map(function (d, i) {
      return { name: DESK_SHORT[i], full: d[1], books: BOOKS.filter(function (b) { return b.desk === d[0]; }) };
    });
    return SCOPE.books.map(function (b) { return { name: b.nm, full: b.nm, books: [b] }; });
  }
  function yGrid(svg, dm, Lm, W, R, y, fmt) {
    ticks(dm).forEach(function (g) {
      el(svg, "line", { x1: Lm, x2: W - R, y1: y(g), y2: y(g), "class": g === 0 ? "zero" : "grid" });
      label(svg, Lm - 8, y(g) + 4, fmt ? fmt(g) : num(g, dm.dec), "axis", "end");
    });
  }
  function zoneHover(svg, W, zones) {
    var tip = tooltip(svg);
    zones.forEach(function (z) {
      var hit = el(svg, "rect", { x: z.x, y: z.y, width: Math.max(1, z.w), height: Math.max(1, z.h), "class": "hit" });
      hit.addEventListener("pointerenter", function () {
        if (!svg.__ready) return;
        var k = svg.getBoundingClientRect().width / W;
        tip.show(z.tx * k, z.ty * k - 10, z.title, z.value);
      });
      hit.addEventListener("pointerleave", tip.hide);
    });
  }
  // Horizontal bar with a rounded data end: a = baseline x, b = data-end x.
  function hbarD(a, b, y, h, rad) {
    var l = Math.min(a, b), w = Math.abs(b - a);
    if (w < 0.5) return "";
    rad = Math.min(rad, h / 2, w);
    if (b >= a) return "M" + l + " " + y + " L" + (l + w - rad) + " " + y + " Q" + (l + w) + " " + y + " " + (l + w) + " " + (y + rad) +
      " L" + (l + w) + " " + (y + h - rad) + " Q" + (l + w) + " " + (y + h) + " " + (l + w - rad) + " " + (y + h) + " L" + l + " " + (y + h) + " Z";
    return "M" + (l + w) + " " + y + " L" + (l + rad) + " " + y + " Q" + l + " " + y + " " + l + " " + (y + rad) +
      " L" + l + " " + (y + h - rad) + " Q" + l + " " + (y + h) + " " + (l + rad) + " " + (y + h) + " L" + (l + w) + " " + (y + h) + " Z";
  }
  function domainZ(lo, hi, target) {
    var d = domain(lo, hi, target);
    if (lo >= 0 && d.lo < 0) d.lo = 0;
    if (hi <= 0 && d.hi > 0) d.hi = 0;
    return d;
  }
  function finish(svg, aria) { svg.setAttribute("aria-label", aria); svg.__ready = true; }

  // Vertical bars. items: {label, v, b (base), v2 (stacked on top), cls, cls2, title, value}; xl: [[i, text, anchor]].
  function drawVBars(card, svg, instant, o) {
    var live = alive(svg), items = o.items, n = items.length;
    var s = size(svg, 0.5, 210, 260), W = s.W, H = s.H, Lm = o.Lm || 42, R = 10, T = 14, B = 24;
    clear(svg);
    if (!n) { label(svg, W / 2, H / 2, o.msg, "note"); finish(svg, o.msg); return; }
    var vals = [0];
    items.forEach(function (it) { var b = it.b || 0; vals.push(b, b + it.v, b + it.v + (it.v2 || 0)); });
    if (o.band) vals.push(o.band[0] * 1.2, o.band[1] * 1.2);
    var dm = domainZ(Math.min.apply(null, vals), Math.max.apply(null, vals), 5);
    var slot = (W - Lm - R) / n, bw = Math.max(2, Math.min(o.maxW || 26, slot * 0.62));
    function y(v) { return T + (1 - (v - dm.lo) / (dm.hi - dm.lo)) * (H - T - B); }
    function xs(i) { return Lm + i * slot + (slot - bw) / 2; }
    if (o.band) el(svg, "rect", { x: Lm, width: W - Lm - R, y: y(o.band[1]), height: y(o.band[0]) - y(o.band[1]), "class": "tol-band" });
    yGrid(svg, dm, Lm, W, R, y);
    if (o.xl) o.xl.forEach(function (p) {
      var a = p[2] || "middle";
      label(svg, a === "end" ? xs(p[0]) + bw : a === "start" ? xs(p[0]) : xs(p[0]) + bw / 2, H - 6, p[1], "axis", a);
    });
    else {
      var stp = Math.max(1, Math.ceil(n * (o.labelW || 40) / (W - Lm - R)));
      items.forEach(function (it, i) { if (i % stp === 0) label(svg, xs(i) + bw / 2, H - 6, it.label, "axis"); });
    }
    var bars = items.map(function (it) {
      return { it: it, p: el(svg, "path", { "class": it.cls }), p2: it.v2 ? el(svg, "path", { "class": it.cls2 }) : null };
    });
    tween(1300, instant, live, function (e, raw) {
      bars.forEach(function (bb, i) {
        var p = easeOut(clamp((raw - i / n * 0.45) / 0.55)), b = bb.it.b || 0, v = bb.it.v * p, up = v >= 0;
        bb.p.setAttribute("d", barD(xs(i), y(Math.max(b, b + v)), y(Math.min(b, b + v)), bw, up && !bb.p2 ? 3 : 0, up ? 0 : 3));
        if (bb.p2) bb.p2.setAttribute("d", barD(xs(i), y(b + v + bb.it.v2 * p), y(b + v) - (v > 0 ? 2 : 0), bw, 3, 0));
      });
    }, function () { finish(svg, o.aria); });
    zoneHover(svg, W, items.map(function (it, i) {
      var b = it.b || 0;
      return { x: Lm + i * slot, y: T, w: slot, h: H - T - B, tx: xs(i) + bw / 2, ty: y(Math.max(b, b + it.v + (it.v2 || 0))), title: it.title || it.label, value: it.value };
    }));
  }

  // Horizontal bars with the row name on the left and the value in a right-hand column.
  // rows: {label, v, cls, value, strong, mark (limit tick), title, tip}; fixed: [lo, hi]; refs: [{v, cls}].
  function drawHBars(card, svg, instant, o) {
    var live = alive(svg), rows = o.rows, n = rows.length, rowH = o.rowH || 28;
    var W = Math.round(svg.getBoundingClientRect().width) || 520, T = 6, B = 22, H = T + B + n * rowH;
    svg.setAttribute("viewBox", "0 0 " + W + " " + H);
    clear(svg);
    var names = rows.map(function (r) { return label(svg, 0, 0, r.label, "axis", "end"); });
    var vals = rows.map(function (r) { return label(svg, W - 2, 0, r.value, r.strong ? "note strong" : "note", "end"); });
    var Lm = Math.ceil(Math.max.apply(null, names.map(function (t) { return t.getBBox().width; }))) + 14;
    var R = Math.ceil(Math.max.apply(null, vals.map(function (t) { return t.getBBox().width; }))) + 16;
    var PW = W - Lm - R, target = PW < 200 ? 3 : 4, dm;
    if (o.fixed) { dm = { lo: o.fixed[0], hi: o.fixed[1], step: niceStep(o.fixed[1] - o.fixed[0], PW < 200 ? 3 : 6), dec: 0 }; }
    else {
      var vs = [0];
      rows.forEach(function (r) { vs.push(r.v); if (r.mark != null) vs.push(r.mark); });
      (o.refs || []).forEach(function (rf) { vs.push(rf.v); });
      dm = domainZ(Math.min.apply(null, vs), Math.max.apply(null, vs), target);
    }
    function x(v) { return Lm + (clamp(v, dm.lo, dm.hi) - dm.lo) / (dm.hi - dm.lo) * PW; }
    var bh = Math.min(14, rowH * 0.5);
    function yr(i) { return T + i * rowH + (rowH - bh) / 2; }
    ticks(dm).forEach(function (g) {
      el(svg, "line", { x1: x(g), x2: x(g), y1: T, y2: H - B, "class": g === 0 ? "zero" : "grid" });
      label(svg, x(g), H - 6, o.fmtTick ? o.fmtTick(g) : num(g, dm.dec), "axis");
    });
    (o.refs || []).forEach(function (rf) { el(svg, "line", { x1: x(rf.v), x2: x(rf.v), y1: T - 2, y2: H - B + 2, "class": rf.cls }); });
    names.forEach(function (t, i) { var yy = yr(i) + bh / 2 + 4; t.setAttribute("y", yy); t.firstChild.setAttribute("x", Lm - 10); });
    vals.forEach(function (t, i) { t.setAttribute("y", yr(i) + bh / 2 + 4); t.setAttribute("opacity", 0); });
    var x0 = x(clamp(0, dm.lo, dm.hi));
    var bars = rows.map(function (r, i) {
      var p = el(svg, "path", { "class": r.cls });
      if (r.mark != null) el(svg, "line", { x1: x(r.mark), x2: x(r.mark), y1: yr(i) - 4, y2: yr(i) + bh + 4, "class": "limit-tick" });
      return p;
    });
    tween(1300, instant, live, function (e, raw) {
      bars.forEach(function (p, i) {
        var q = easeOut(clamp((raw - i / n * 0.45) / 0.55));
        p.setAttribute("d", hbarD(x0, x(rows[i].v * q), yr(i), bh, 3));
      });
    }, function () {
      vals.forEach(function (t) { t.setAttribute("opacity", 1); });
      finish(svg, o.aria);
    });
    zoneHover(svg, W, rows.map(function (r, i) {
      return { x: 0, y: T + i * rowH, w: W, h: rowH, tx: Math.max(x0, x(r.v)), ty: yr(i), title: r.title || r.label, value: r.tip || r.value };
    }));
  }

  // Lines on one axis. series: [{pts, cls, area}]; refs: [{v, cls, text}]; xl: [[i, text]]; tip(i) -> [title, value].
  function drawLines(card, svg, instant, o) {
    var live = alive(svg), S = o.series, n = S[0].pts.length;
    var s = size(svg, 0.5, 210, 260), W = s.W, H = s.H, Lm = o.Lm || 42, R = 12, T = 16, B = 24;
    var all = o.zero ? [0] : [];
    S.forEach(function (se) { all = all.concat(se.pts); });
    (o.refs || []).forEach(function (rf) { all.push(rf.v); });
    var mn = Math.min.apply(null, all), mx = Math.max.apply(null, all), pad = (mx - mn) * 0.06;
    var dm = domainZ(o.zero ? mn : mn - pad, mx + pad, 5);
    function x(i) { return Lm + i / (n - 1) * (W - Lm - R); }
    function y(v) { return T + (1 - (v - dm.lo) / (dm.hi - dm.lo)) * (H - T - B); }
    clear(svg);
    yGrid(svg, dm, Lm, W, R, y, o.fmtAxis);
    o.xl.forEach(function (p) { label(svg, x(p[0]), H - 6, p[1], "axis", p[0] === 0 ? "start" : p[0] === n - 1 ? "end" : "middle"); });
    (o.refs || []).forEach(function (rf) {
      el(svg, "line", { x1: Lm, x2: W - R, y1: y(rf.v), y2: y(rf.v), "class": rf.cls });
      if (rf.text) label(svg, W - R, y(rf.v) - 5, rf.text, "note", "end");
    });
    var base = y(Math.max(dm.lo, 0));
    var paths = S.map(function (se) { return { se: se, a: se.area ? el(svg, "path", { "class": se.area }) : null, p: el(svg, "path", { "class": se.cls }) }; });
    tween(o.ms || 1800, instant, live, function (e, raw) {
      var k = Math.max(1, Math.round(raw * (n - 1)));
      paths.forEach(function (q) {
        var pts = [];
        for (var i = 0; i <= k; i++) pts.push([x(i), y(q.se.pts[i])]);
        var d = path(pts);
        q.p.setAttribute("d", d);
        if (q.a) q.a.setAttribute("d", d + " L" + x(k).toFixed(1) + " " + base.toFixed(1) + " L" + x(0).toFixed(1) + " " + base.toFixed(1) + " Z");
      });
    }, function () { finish(svg, o.aria); });
    lineHover(svg, { W: W, H: H, L: Lm, R: R, T: T, B: B }, n, x, function (i) { return y(S[0].pts[i]); }, o.tip);
  }

  // ---------- 05. VaR against its limit ----------
  function drawVarLimit(card, svg, instant) {
    var k = risk(), rv = k.rv, n = rv.length, today = rv[n - 1];
    setStat(card, "vl-today", eur(today));
    setStat(card, "vl-limit", eur(k.varLim));
    setStat(card, "vl-use", pct(today / k.varLim * 100, 0));
    drawLines(card, svg, instant, {
      series: [{ pts: rv, cls: "line", area: "area" }], zero: true,
      refs: [{ v: k.varLim, cls: "limit-line" }, { v: k.varLim * 0.9, cls: "alert-line" }],
      xl: [[31, L("Q1", "T1")], [93, L("Q2", "T2")], [156, L("Q3", "T3")], [218, L("Q4", "T4")]],
      tip: function (i) { return [L("Day ", "Jour ") + (i + 1), eur(rv[i]) + " · " + pct(rv[i] / k.varLim * 100, 0)]; },
      aria: L("Simulated 1-day VaR 99% over 250 days against a limit of ", "VaR 99 % à 1 jour simulée sur 250 jours face à une limite de ") + eur(k.varLim) + L(". Today ", ". Aujourd'hui ") + eur(today) + "."
    });
  }

  // ---------- 06. VaR backtesting ----------
  function drawBacktest(card, svg, instant) {
    var live = alive(svg), k = risk(), rv = k.prev, D = SCOPE.daily, n = D.length;
    var s = size(svg, 0.5, 210, 260), W = s.W, H = s.H, Lm = 42, R = 10, T = 14, B = 24;
    var exc = D.map(function (v, i) { return v < -rv[i]; }), ne = exc.filter(Boolean).length, expd = n * 0.01;
    var dm = domain(Math.min(Math.min.apply(null, D), -Math.max.apply(null, rv)), Math.max.apply(null, D), 5);
    var slot = (W - Lm - R) / n, bw = Math.max(1, slot - 0.8);
    function x(i) { return Lm + i * slot; }
    function y(v) { return T + (1 - (v - dm.lo) / (dm.hi - dm.lo)) * (H - T - B); }
    clear(svg);
    yGrid(svg, dm, Lm, W, R, y);
    (FR ? ["T1", "T2", "T3", "T4"] : ["Q1", "Q2", "Q3", "Q4"]).forEach(function (q, i) { label(svg, x((i + 0.5) * n / 4), H - 6, q, "axis"); });
    var bars = D.map(function (v, i) { return el(svg, "path", { "class": exc[i] ? "b-neg" : "bar-muted" }); });
    var line = el(svg, "path", { "class": "line-dark" });
    setStat(card, "bt-exc", String(ne));
    setStat(card, "bt-exp", num(expd, 1));
    setStat(card, "bt-rate", pct(ne / n * 100, 1));
    tween(1600, instant, live, function (e, raw) {
      var kk = Math.max(1, Math.round(raw * (n - 1))), pts = [];
      for (var i = 0; i <= kk; i++) {
        if (!bars[i].getAttribute("d")) bars[i].setAttribute("d", barD(x(i), y(Math.max(0, D[i])), y(Math.min(0, D[i])), bw, 0, 0));
        pts.push([x(i) + bw / 2, y(-rv[i])]);
      }
      line.setAttribute("d", path(pts));
    }, function () {
      finish(svg, L("Simulated backtesting of the 1-day VaR 99% over 250 days: ", "Backtesting simulé de la VaR 99 % à 1 jour sur 250 jours : ") + ne + L(" exceptions for ", " exceptions pour ") + num(expd, 1) + L(" expected.", " attendues."));
    });
    lineHover(svg, { W: W, H: H, L: Lm, R: R, T: T, B: B }, n, function (i) { return x(i) + bw / 2; }, function (i) { return y(D[i]); }, function (i) {
      return [L("Day ", "Jour ") + (i + 1) + (exc[i] ? L(" · exception", " · exception") : ""), "P&L " + eur(D[i], true) + " · VaR " + eur(rv[i])];
    });
  }

  // ---------- 07. stress tests ----------
  function drawStress(card, svg, instant) {
    var k = risk();
    setStat(card, "st-worst", eur(k.worst, true));
    setStat(card, "st-limit", eur(-k.stressLim));
    setStat(card, "st-use", pct(Math.max(0, -k.worst) / k.stressLim * 100, 0));
    drawHBars(card, svg, instant, {
      rows: k.stress.map(function (s) { return { label: s[0], v: s[1], cls: s[1] >= 0 ? "b-pos" : "b-neg", value: eur(s[1], true), strong: s[1] === k.worst }; }),
      refs: [{ v: -k.stressLim, cls: "limit-line" }],
      aria: L("Simulated stress tests. Worst scenario ", "Stress tests simulés. Pire scénario ") + eur(k.worst, true) + L(", stress limit ", ", limite de stress ") + eur(-k.stressLim) + "."
    });
  }

  // ---------- 08. limit usage ----------
  function drawUsage(card, svg, instant) {
    var k = risk(), warn = 0, breach = 0, top = 0;
    var rows = [
      [L("VaR 99%", "VaR 99 %"), k.rv[k.rv.length - 1] / k.varLim],
      [L("Net position", "Position nette"), Math.abs(k.net) / k.posLim],
      [L("Monthly stop-loss", "Stop-loss mensuel"), k.mdd / k.stopLim],
      [L("Stress", "Stress"), Math.max(0, -k.worst) / k.stressLim]
    ].map(function (r) {
      var u = r[1] * 100, st = u >= 100 ? 2 : u >= 90 ? 1 : 0;
      if (st === 1) warn++; if (st === 2) breach++; top = Math.max(top, u);
      return {
        label: r[0], v: Math.min(u, 120), cls: ["u-ok", "u-warn", "u-breach"][st], strong: st > 0,
        value: pct(u, 0) + (st === 2 ? L(" · breach", " · dépassement") : st === 1 ? L(" · alert", " · alerte") : "")
      };
    });
    setStat(card, "ut-max", pct(top, 0));
    setStat(card, "ut-warn", String(warn));
    setStat(card, "ut-breach", String(breach));
    drawHBars(card, svg, instant, {
      rows: rows, fixed: [0, 120], rowH: 34, fmtTick: function (g) { return pct(g, 0); },
      refs: [{ v: 90, cls: "alert-line" }, { v: 100, cls: "limit-line" }],
      aria: L("Simulated limit usage: highest ", "Utilisation des limites simulée : la plus forte à ") + pct(top, 0) + "."
    });
  }

  // ---------- 09. position by tenor ----------
  function drawLadder(card, svg, instant) {
    var k = risk(), mi = 0;
    k.lad.forEach(function (v, i) { if (Math.abs(v) > Math.abs(k.lad[mi])) mi = i; });
    setStat(card, "ld-net", eur(k.net, true));
    setStat(card, "ld-gross", eur(k.gross));
    setStat(card, "ld-max", TEN8[mi]);
    drawVBars(card, svg, instant, {
      items: k.lad.map(function (v, i) { return { label: TEN8[i], v: v, cls: v >= 0 ? "b-pos" : "b-neg", value: eur(v, true) + L(" per 1%", " pour 1 %") }; }),
      aria: L("Simulated delta by tenor, net ", "Delta simulé par maturité, net ") + eur(k.net, true) + L(" per 1% price move.", " pour 1 % de variation de prix.")
    });
  }

  // ---------- 10. contribution to expected shortfall ----------
  function drawContrib(card, svg, instant) {
    var D = SCOPE.daily, q = quantile(D, 0.025), tail = [];
    D.forEach(function (v, t) { if (v <= q) tail.push(t); });
    var es = -sum(tail.map(function (t) { return D[t]; })) / tail.length;
    var rows = SCOPE.books.map(function (b) { return { b: b, c: -sum(tail.map(function (t) { return b.daily[t]; })) / tail.length }; })
      .sort(function (a, b) { return b.c - a.c; });
    var hedge = sum(rows.map(function (r) { return Math.min(0, r.c); }));
    setStat(card, "es-total", eur(es));
    setStat(card, "es-top", rows[0].b.nm + " " + pct(rows[0].c / es * 100, 0));
    setStat(card, "es-hedge", hedge < 0 ? eur(hedge, true) : "—");
    drawHBars(card, svg, instant, {
      rows: rows.map(function (r) { return { label: r.b.nm, v: r.c, cls: r.c >= 0 ? "b-risk" : "b-pos", value: eur(r.c) + " · " + pct(r.c / es * 100, 0) }; }),
      rowH: rows.length > 5 ? 24 : 30,
      aria: L("Simulated contributions to an expected shortfall of ", "Contributions simulées à un expected shortfall de ") + eur(es) + "."
    });
  }

  // ---------- 11. diversification ----------
  function drawDivers(card, svg, instant) {
    var gs = groupsOfScope().map(function (g) { return { name: g.name, full: g.full, v: var99(seriesOf(g.books)) }; });
    var tot = var99(SCOPE.daily), sm = sum(gs.map(function (g) { return g.v; })), dv = tot - sm, run = 0;
    setStat(card, "dv-sum", eur(sm));
    setStat(card, "dv-var", eur(tot));
    setStat(card, "dv-gain", sm > 0 ? pct(dv / sm * 100, 0) : "—");
    var items = gs.map(function (g) { var it = { label: g.name, title: g.full, b: run, v: g.v, cls: "b-risk", value: eur(g.v) }; run += g.v; return it; });
    items.push({ label: L("Divers.", "Divers."), title: L("Diversification", "Diversification"), b: sm, v: dv, cls: "b-pos", value: eur(dv, true) });
    items.push({ label: "VaR", title: L("Scope VaR", "VaR du périmètre"), b: 0, v: tot, cls: "b-total", value: eur(tot) });
    drawVBars(card, svg, instant, {
      items: items, labelW: 52,
      aria: L("Simulated standalone VaR adding up to ", "VaR individuelles simulées totalisant ") + eur(sm) + L(", diversified VaR ", ", VaR diversifiée ") + eur(tot) + "."
    });
  }

  // ---------- 12. vega by tenor ----------
  function drawVega(card, svg, instant) {
    var bk = SCOPE.books.filter(function (b) { return b.vega; });
    if (!bk.length) {
      ["vg-net", "vg-front", "vg-back"].forEach(function (k) { setStat(card, k, "—"); });
      drawVBars(card, svg, instant, { items: [], msg: L("No options in this scope", "Aucune option dans ce périmètre") });
      return;
    }
    var vg = TEN6.map(function (_, j) { return sum(bk.map(function (b) { return b.vega[j]; })); });
    setStat(card, "vg-net", eur(sum(vg), true));
    setStat(card, "vg-front", eur(vg[0] + vg[1], true));
    setStat(card, "vg-back", eur(vg[4] + vg[5], true));
    drawVBars(card, svg, instant, {
      items: vg.map(function (v, i) { return { label: TEN6[i], v: v, cls: v >= 0 ? "b-pos" : "b-neg", value: eur(v, true) + L(" per vol point", " par point de vol") }; }),
      aria: L("Simulated vega by tenor, net ", "Vega simulé par maturité, net ") + eur(sum(vg), true) + L(" per volatility point.", " par point de volatilité.")
    });
  }

  // ---------- 13. independent price verification ----------
  function drawIpv(card, svg, instant) {
    var d = TEN6.map(function (_, j) { return sum(SCOPE.books.map(function (b) { return b.ipv[j]; })); });
    var tol = Math.max(0.4, r1(sd(SCOPE.daily) * 0.12)), out = d.filter(function (v) { return Math.abs(v) > tol; }).length;
    setStat(card, "ipv-net", eur(sum(d), true));
    setStat(card, "ipv-out", String(out));
    setStat(card, "ipv-tol", "± " + eur(tol));
    drawVBars(card, svg, instant, {
      items: d.map(function (v, i) { return { label: TEN6[i], v: v, cls: Math.abs(v) > tol ? "b-neg" : "b-risk", value: eur(v, true) + (Math.abs(v) > tol ? L(" · out of tolerance", " · hors tolérance") : "") }; }),
      band: [-tol, tol],
      aria: L("Simulated price verification: ", "Contrôle des prix simulé : ") + out + L(" tenor(s) outside a tolerance of ", " maturité(s) hors d'une tolérance de ") + "± " + eur(tol) + "."
    });
  }

  // ---------- 14. monthly P&L heatmap ----------
  function drawMonthly(card, svg, instant) {
    var live = alive(svg), gs = groupsOfScope(), nr = gs.length, mb = [];
    for (var k = 0; k <= 12; k++) mb.push(Math.round(k * DAYS / 12));
    var M = gs.map(function (g) {
      var row = [];
      for (var m = 0; m < 12; m++) { var v = 0; for (var t = mb[m]; t < mb[m + 1]; t++) g.books.forEach(function (b) { v += b.daily[t]; }); row.push(v); }
      return row;
    });
    var W = Math.round(svg.getBoundingClientRect().width) || 520, rowH = nr > 3 ? 32 : 40, T = 4, B = 22, H = T + B + nr * rowH;
    svg.setAttribute("viewBox", "0 0 " + W + " " + H);
    clear(svg);
    var names = gs.map(function (g) { return label(svg, 0, 0, g.name, "axis", "end"); });
    var Lm = Math.ceil(Math.max.apply(null, names.map(function (t) { return t.getBBox().width; }))) + 12;
    var cw = (W - Lm - 2) / 12, mx = 0;
    M.forEach(function (row) { row.forEach(function (v) { mx = Math.max(mx, Math.abs(v)); }); });
    names.forEach(function (t, i) { t.setAttribute("y", T + i * rowH + rowH / 2 + 4); t.firstChild.setAttribute("x", Lm - 8); });
    var ini = FR ? ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"] : ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
    ini.forEach(function (c, m) { label(svg, Lm + m * cw + cw / 2, H - 6, c, "axis"); });
    var cells = [];
    M.forEach(function (row, i) {
      row.forEach(function (v, m) {
        var a = 0.1 + 0.8 * Math.abs(v) / (mx || 1);
        var r = el(svg, "rect", { x: Lm + m * cw + 1, y: T + i * rowH + 1, width: Math.max(1, cw - 2), height: rowH - 2, rx: 3, opacity: 0,
          style: "fill:" + (v >= 0 ? "rgba(19,148,135," : "rgba(210,106,36,") + a.toFixed(3) + ")" });
        var t = cw >= 34 && Math.abs(Math.round(v)) < 1000 ? label(svg, Lm + m * cw + cw / 2, T + i * rowH + rowH / 2 + 4, signed(Math.round(v)), "cell-t" + (a > 0.55 ? " on-dark" : "")) : null;
        if (t) t.setAttribute("opacity", 0);
        cells.push({ r: r, t: t, m: m });
      });
    });
    var tot = [];
    for (var m = 0; m < 12; m++) tot.push(sum(M.map(function (row) { return row[m]; })));
    var bi = 0, wi = 0;
    tot.forEach(function (v, m) { if (v > tot[bi]) bi = m; if (v < tot[wi]) wi = m; });
    setStat(card, "mo-best", MONTHS[bi].slice(0, 3) + ". " + eur(tot[bi], true));
    setStat(card, "mo-worst", MONTHS[wi].slice(0, 3) + ". " + eur(tot[wi], true));
    setStat(card, "mo-pos", tot.filter(function (v) { return v > 0; }).length + " / 12");
    tween(1400, instant, live, function (e, raw) {
      cells.forEach(function (c) {
        var o = clamp((raw - c.m / 12 * 0.6) / 0.4);
        c.r.setAttribute("opacity", o);
        if (c.t) c.t.setAttribute("opacity", o >= 1 ? 1 : 0);
      });
    }, function () {
      finish(svg, L("Simulated monthly P&L heatmap. Best month ", "Carte de chaleur simulée du P&L mensuel. Meilleur mois ") + MONTHS[bi] + " " + eur(tot[bi], true) + L(", worst ", ", pire ") + MONTHS[wi] + " " + eur(tot[wi], true) + ".");
    });
    var zones = [];
    M.forEach(function (row, i) {
      row.forEach(function (v, m) {
        zones.push({ x: Lm + m * cw, y: T + i * rowH, w: cw, h: rowH, tx: Lm + m * cw + cw / 2, ty: T + i * rowH, title: gs[i].full + " · " + MONTHS[m], value: eur(v, true) });
      });
    });
    zoneHover(svg, W, zones);
  }

  // ---------- 15. P&L against risk ----------
  function drawRet(card, svg, instant) {
    var live = alive(svg);
    var pts = SCOPE.books.map(function (b) { return { nm: b.nm, x: var99(b.daily), y: sum(b.daily) }; });
    var s = size(svg, 0.55, 220, 270), W = s.W, H = s.H, Lm = 46, R = 14, T = 14, B = 24;
    var dx = domainZ(0, Math.max.apply(null, pts.map(function (p) { return p.x; })) * 1.12, W < 400 ? 3 : 5);
    var ys = pts.map(function (p) { return p.y; }), span = (Math.max.apply(null, ys.concat(0)) - Math.min.apply(null, ys.concat(0))) || 1;
    var dy = domain(Math.min(0, Math.min.apply(null, ys)) - span * 0.08, Math.max(0, Math.max.apply(null, ys)) + span * 0.12, 5);
    function x(v) { return Lm + (v - dx.lo) / (dx.hi - dx.lo) * (W - Lm - R); }
    function y(v) { return T + (1 - (v - dy.lo) / (dy.hi - dy.lo)) * (H - T - B); }
    clear(svg);
    yGrid(svg, dy, Lm, W, R, y);
    ticks(dx).forEach(function (g) { label(svg, x(g), H - 6, num(g, dx.dec), "axis", g === dx.lo ? "start" : "middle"); });
    var book = var99(SCOPE.daily), ratio = SCOPE.ytd / book;
    // Book average: P&L / VaR of the whole scope, as a dashed ray from the origin.
    var xe = dx.hi, ye = ratio * xe;
    if (ye > dy.hi) { ye = dy.hi; xe = ye / ratio; } else if (ye < dy.lo) { ye = dy.lo; xe = ye / ratio; }
    el(svg, "line", { x1: x(0), y1: y(0), x2: x(xe), y2: y(ye), "class": "ref-diag" });
    var placed = [], marks = [];
    pts.forEach(function (p) {
      var c = el(svg, "circle", { cx: x(p.x), cy: y(p.y), r: 0, "class": "pt" });
      marks.push(c);
    });
    pts.forEach(function (p) {
      var cx = x(p.x), cy = y(p.y), t = label(svg, 0, 0, p.nm, "note", "start"), ok = false;
      [[9, 4, "start"], [-9, 4, "end"], [0, -10, "middle"], [0, 18, "middle"]].some(function (c) {
        t.setAttribute("text-anchor", c[2]); t.setAttribute("y", cy + c[1]); t.firstChild.setAttribute("x", cx + c[0]);
        var b = t.getBBox();
        if (b.x < 0 || b.x + b.width > W || b.y < 0 || b.y + b.height > H - B) return false;
        var hit = placed.some(function (q) { return b.x < q.x + q.width + 2 && q.x < b.x + b.width + 2 && b.y < q.y + q.height && q.y < b.y + b.height; });
        if (!hit) { placed.push(b); ok = true; }
        return ok;
      });
      if (!ok) svg.removeChild(t); else t.setAttribute("opacity", 0);
      p.t = ok ? t : null;
    });
    var rs = pts.map(function (p) { return { nm: p.nm, r: p.y / p.x }; }).sort(function (a, b) { return b.r - a.r; });
    function rtxt(v) { return num(v, 1) + "×"; }
    setStat(card, "rt-ratio", rtxt(ratio));
    setStat(card, "rt-best", rs[0].nm + " " + rtxt(rs[0].r));
    setStat(card, "rt-worst", rs[rs.length - 1].nm + " " + rtxt(rs[rs.length - 1].r));
    tween(900, instant, live, function (e) { marks.forEach(function (c) { c.setAttribute("r", 5.5 * e); }); }, function () {
      pts.forEach(function (p) { if (p.t) p.t.setAttribute("opacity", 1); });
      finish(svg, L("Simulated YTD P&L against the 1-day VaR 99% by sub-book; scope ratio ", "P&L YTD simulé face à la VaR 99 % à 1 jour par sous-book ; ratio du périmètre ") + rtxt(ratio) + ".");
    });
    zoneHover(svg, W, pts.map(function (p) {
      return { x: x(p.x) - 12, y: y(p.y) - 12, w: 24, h: 24, tx: x(p.x), ty: y(p.y), title: p.nm, value: "P&L " + eur(p.y, true) + " · VaR " + eur(p.x) };
    }));
  }

  // ---------- 16. credit exposure by counterparty (entity-wide) ----------
  function drawCredit(card, svg, instant) {
    var C = ENT.credit, warn = 0, top = 0;
    var rows = C.map(function (c) {
      var u = c.expo / c.limit * 100, al = u >= 90; if (al) warn++; top = Math.max(top, u);
      return { label: c.name + " · " + c.rating, v: c.expo, mark: c.limit, cls: u >= 100 ? "u-breach" : al ? "u-warn" : "u-ok", strong: al,
        value: pct(u, 0) + (u >= 100 ? L(" · breach", " · dépassement") : al ? L(" · alert", " · alerte") : ""), title: L("Counterparty ", "Contrepartie ") + c.name + " (" + c.rating + ")",
        tip: eur(c.expo) + " / " + eur(c.limit) };
    });
    setStat(card, "cr-total", eur(sum(C.map(function (c) { return c.expo; }))));
    setStat(card, "cr-max", pct(top, 0));
    setStat(card, "cr-warn", String(warn));
    drawHBars(card, svg, instant, { rows: rows, rowH: 24, aria: L("Simulated credit exposure of eight anonymised counterparties against their limits.", "Exposition de crédit simulée de huit contreparties anonymisées face à leurs limites.") });
  }

  // ---------- 17. potential future exposure (entity-wide) ----------
  function drawPfe(card, svg, instant) {
    var P = ENT.pfe, ee = P.map(function (p) { return p[0]; }), pf = P.map(function (p) { return p[1]; }), pk = 0;
    pf.forEach(function (v, i) { if (v > pf[pk]) pk = i; });
    setStat(card, "pf-peak", eur(pf[pk]));
    setStat(card, "pf-when", L("month ", "mois ") + pk);
    setStat(card, "pf-ee", eur(sum(ee) / ee.length));
    drawLines(card, svg, instant, {
      series: [{ pts: pf, cls: "line-2", area: "area-2" }, { pts: ee, cls: "line-dark" }], zero: true, ms: 1500,
      xl: [[0, "M0"], [6, "M6"], [12, "M12"], [18, "M18"], [24, "M24"]],
      tip: function (i) { return [L("Month ", "Mois ") + i, "EE " + eur(ee[i]) + " · PFE " + eur(pf[i])]; },
      aria: L("Simulated exposure profile over 24 months, PFE 95% peaking at ", "Profil d'exposition simulé sur 24 mois, PFE 95 % au plus haut à ") + eur(pf[pk]) + "."
    });
  }

  // ---------- 18. liquidity under stress (entity-wide) ----------
  function drawLiq(card, svg, instant) {
    var res = ENT.liq.map(function (p) { return p[0]; }), need = ENT.liq.map(function (p) { return p[1]; }), n = res.length;
    setStat(card, "lq-res", eur(res[n - 1]));
    setStat(card, "lq-need", eur(need[n - 1]));
    setStat(card, "lq-cov", num(res[n - 1] / need[n - 1], 1) + "×");
    drawLines(card, svg, instant, {
      series: [{ pts: res, cls: "line-dark" }, { pts: need, cls: "line-2" }], zero: true, ms: 1500,
      fmtAxis: function (g) { return num(g, 0); },
      xl: [[0, L("D−60", "J−60")], [30, L("D−30", "J−30")], [n - 1, L("Today", "Aujourd'hui")]],
      tip: function (i) { return [L("Day ", "Jour ") + (i - n + 1), L("Reserve ", "Réserve ") + eur(res[i]) + " · " + L("need ", "besoin ") + eur(need[i])]; },
      aria: L("Simulated liquidity reserve of ", "Réserve de liquidité simulée de ") + eur(res[n - 1]) + L(" against a stressed margin need of ", " face à un besoin de marge en stress de ") + eur(need[n - 1]) + "."
    });
  }

  // ---------- 19. regulatory reporting reconciliation (entity-wide) ----------
  function drawRecon(card, svg, instant) {
    var R = ENT.recon, n = R.length, reps = sum(R.map(function (d) { return d.tot; })), brk = sum(R.map(function (d) { return d.res + d.open; })), op = sum(R.map(function (d) { return d.open; }));
    setStat(card, "rc-match", pct((1 - brk / reps) * 100, 1));
    setStat(card, "rc-open", String(op));
    setStat(card, "rc-day", num(reps / n));
    drawVBars(card, svg, instant, {
      items: R.map(function (d, i) {
        var day = i === n - 1 ? L("Today", "Aujourd'hui") : L("D−", "J−") + (n - 1 - i);
        return { label: day, v: d.res, v2: d.open, cls: "b-total", cls2: "b-neg", title: day + " · " + d.tot + L(" reports", " déclarations"),
          value: d.res + L(" resolved · ", " résolus · ") + d.open + L(" open", " ouverts") };
      }),
      xl: [[0, L("D−19", "J−19"), "start"], [10, L("D−9", "J−9")], [n - 1, L("Today", "Aujourd'hui"), "end"]], maxW: 14,
      aria: L("Simulated reconciliation breaks over 20 days: ", "Écarts de réconciliation simulés sur 20 jours : ") + brk + L(" breaks, ", " écarts, ") + op + L(" still open.", " encore ouverts.")
    });
  }

  // ---------- 20. unconfirmed OTC trades by age (entity-wide) ----------
  function drawConfirm(card, svg, instant) {
    var c = ENT.conf, names = FR ? ["J", "J+1", "J+2 à J+5", "> J+5"] : ["T", "T+1", "T+2 to T+5", "> T+5"];
    var tot = sum(c), late = c[2] + c[3];
    setStat(card, "cf-pending", String(tot));
    setStat(card, "cf-late", String(late));
    setStat(card, "cf-ontime", pct((1 - late / tot) * 100, 0));
    drawVBars(card, svg, instant, {
      items: c.map(function (v, i) { return { label: names[i], v: v, cls: i >= 2 ? "b-neg" : "b-total", value: v + L(" trades", " trades") + (i >= 2 ? L(" · late", " · en retard") : "") }; }),
      maxW: 40, labelW: 20,
      aria: L("Simulated unconfirmed trades: ", "Trades non confirmés simulés : ") + tot + L(", of which ", ", dont ") + late + L(" late.", " en retard.")
    });
  }

  // ---------- wiring: draw when scrolled into view, redraw on resize ----------
  var CHARTS = [["chart-pnl", drawPnl], ["chart-var", drawVar], ["chart-stop", drawStop], ["chart-bridge", drawBridge],
    ["chart-varlim", drawVarLimit], ["chart-backtest", drawBacktest], ["chart-stress", drawStress], ["chart-usage", drawUsage],
    ["chart-ladder", drawLadder], ["chart-contrib", drawContrib], ["chart-divers", drawDivers], ["chart-vega", drawVega],
    ["chart-ipv", drawIpv], ["chart-monthly", drawMonthly], ["chart-ret", drawRet], ["chart-credit", drawCredit],
    ["chart-pfe", drawPfe], ["chart-liq", drawLiq], ["chart-recon", drawRecon], ["chart-confirm", drawConfirm],
    ["hero-pnl", overview(drawPnl)], ["hero-bridge", overview(drawBridge)], ["hero-varlim", overview(drawVarLimit)],
    ["hero-stress", overview(drawStress)], ["hero-usage", overview(drawUsage)]];
  var drawn = [], dashboard = [], hero = [];
  var io = ("IntersectionObserver" in window && !REDUCED)
    ? new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { if (en.isIntersecting) en.target.__draw(false); });
      }, { threshold: 0.35 })
    : null;

  CHARTS.forEach(function (c) {
    var svg = document.getElementById(c[0]);
    if (!svg) return;
    var card = svg.closest(".viz, .chart-card");
    svg.__draw = function (instant) {
      if (io) io.unobserve(svg);
      svg.__ready = false;
      svg.__gen = (svg.__gen || 0) + 1;
      svg.__width = svg.getBoundingClientRect().width;
      if (drawn.indexOf(svg) < 0) drawn.push(svg);
      c[1](card, svg, instant);
    };
    var inHero = c[0].indexOf("hero-") === 0;
    (inHero ? hero : dashboard).push(svg);
    if (inHero && !svg.closest(".is-active")) return;   // other hero slides draw when shown
    if (io) io.observe(svg); else svg.__draw(true);
  });

  var resizeTimer = null;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      drawn.forEach(function (svg) {
        if (Math.abs(svg.getBoundingClientRect().width - svg.__width) > 2) svg.__draw(true);
      });
    }, 150);
  });

  // ---------- scope tabs: overview, then detail by desk / product / region ----------
  var tabs = document.querySelectorAll(".viz-tabs [role=tab]");
  var chips = document.querySelector(".viz-chips");
  var note = document.querySelector(".viz-scope-note");
  // A chart in view redraws now; one off screen or outside its carousel redraws when it comes into view.
  function inView(svg) {
    var r = svg.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight) return false;
    var track = svg.closest(".viz-track");
    if (!track) return true;
    var t = track.getBoundingClientRect();
    return r.right > t.left + 8 && r.left < t.right - 8;
  }
  function refresh(list) {
    list.forEach(function (svg) {
      if (io && !inView(svg)) { svg.__gen = (svg.__gen || 0) + 1; io.observe(svg); }
      else svg.__draw(false);
    });
  }
  function redrawDashboard() {
    SPEED = 0.55;
    refresh(dashboard);
  }
  function setNote(dim, key) {
    if (!note) return;
    if (!dim) { note.textContent = L("Whole book: 4 desks, 7 products, 3 regions.", "Book complet : 4 desks, 7 produits, 3 zones."); return; }
    var nm = DIMS[dim].filter(function (d) { return d[0] === key; })[0][1];
    note.textContent = L("Scope: ", "Périmètre : ") + nm + " · " + L("YTD ", "YTD ") + eur(SCOPE.ytd, true);
  }
  function select(dim, key) {
    CUR = { dim: dim, key: key };
    SCOPE = dim ? scopeOf(dim, key) : ALL;
    if (chips) chips.querySelectorAll(".viz-chip").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.key === key)); });
    setNote(dim, key);
    redrawDashboard();
  }
  function openTab(tab) {
    tabs.forEach(function (t) {
      var on = t === tab;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
    });
    var panel = document.getElementById(tab.getAttribute("aria-controls"));
    if (panel) panel.setAttribute("aria-labelledby", tab.id);
    var dim = tab.dataset.dim;
    if (!chips) return;
    chips.textContent = "";
    chips.hidden = !dim;
    if (!dim) { select(null, null); return; }
    DIMS[dim].forEach(function (d) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "viz-chip"; b.dataset.key = d[0];
      var nm = document.createElement("span"); nm.className = "viz-chip-name"; nm.textContent = d[1];
      var v = document.createElement("span"); v.className = "viz-chip-val"; v.textContent = eur(scopeOf(dim, d[0]).ytd, true);
      b.appendChild(nm); b.appendChild(v);
      b.addEventListener("click", function () { select(dim, d[0]); });
      chips.appendChild(b);
    });
    select(dim, DIMS[dim][0][0]);
  }
  tabs.forEach(function (tab, i) {
    tab.addEventListener("click", function () { if (tab.getAttribute("aria-selected") !== "true") openTab(tab); });
    tab.addEventListener("keydown", function (ev) {
      var j = ev.key === "ArrowRight" ? i + 1 : ev.key === "ArrowLeft" ? i - 1 : -2;
      if (j === -2) return;
      ev.preventDefault();
      var next = tabs[(j + tabs.length) % tabs.length];
      next.focus(); openTab(next);
    });
  });
  setNote(null, null);

  // ---------- new scenario: a fresh simulated year, same scope ----------
  var reroll = document.querySelector(".viz-reroll");
  if (reroll) reroll.addEventListener("click", function () {
    // A new year keeps the order of magnitude: a whole-book P&L between EUR 100m and 1bn.
    for (var tries = 0; tries < 50; tries++) {
      simulate(Math.floor(Math.random() * 1e9), true);
      var ytd = scopeOf(null).ytd;
      if (ytd >= 100 && ytd <= 1000) break;
    }
    ALL = scopeOf(null);
    SCOPE = CUR.dim ? scopeOf(CUR.dim, CUR.key) : ALL;
    if (chips && CUR.dim) chips.querySelectorAll(".viz-chip").forEach(function (b) {
      b.querySelector(".viz-chip-val").textContent = eur(scopeOf(CUR.dim, b.dataset.key).ytd, true);
    });
    setNote(CUR.dim, CUR.key);
    reroll.classList.remove("spin"); void reroll.offsetWidth; reroll.classList.add("spin");
    SPEED = 0.8;
    refresh(dashboard);
    hero.forEach(function (svg) { if (drawn.indexOf(svg) >= 0) svg.__draw(true); });
  });

  // ---------- risk views: one carousel per row, two cards in view on wide screens ----------
  // A row plays by itself while in view (a first move after 3.5 s, then one card every 6 s, back to the start
  // at the end) so it reads as a carousel. It stops for good once the reader takes over (arrows, dots, swipe,
  // keyboard), waits while the mouse moves over it or focus is inside, and never runs with reduced motion.
  document.querySelectorAll(".viz-tier").forEach(function (tier) {
    var track = tier.querySelector(".viz-track"), cards = track.children, n = cards.length;
    var prev = tier.querySelector(".car-prev"), next = tier.querySelector(".car-next"), count = tier.querySelector(".viz-count");
    var per = 1, timer = null, started = false, taken = false, seen = false, focused = false, lastMove = 0, autoTo = null;
    var dotsWrap = document.createElement("div");
    dotsWrap.className = "viz-dots";
    dotsWrap.setAttribute("aria-hidden", "true");   // the arrows are the keyboard route; the dots are a pointer shortcut
    var dots = [].map.call(cards, function (c, i) {
      var d = document.createElement("button");
      d.type = "button"; d.className = "viz-dot"; d.tabIndex = -1;
      d.addEventListener("click", function () { takeOver(); toCard(i); });
      dotsWrap.appendChild(d);
      return d;
    });
    track.parentNode.insertBefore(dotsWrap, track.nextSibling);
    function step() { return n > 1 ? cards[1].offsetLeft - cards[0].offsetLeft : track.clientWidth; }
    function atEnd() { return track.scrollLeft > track.scrollWidth - track.clientWidth - 4; }
    function update() {
      var st = step();
      per = Math.max(1, Math.round((track.clientWidth + 4) / st));
      var first = atEnd() ? n - per : Math.max(0, Math.min(n - per, Math.round(track.scrollLeft / st)));
      count.textContent = (per > 1 ? (first + 1) + "–" + Math.min(n, first + per) : String(first + 1)) + " / " + n;
      prev.disabled = track.scrollLeft < 4;
      next.disabled = atEnd();
      dots.forEach(function (d, i) { d.classList.toggle("on", i >= first && i < first + per); });
    }
    function toCard(i) { track.scrollTo({ left: Math.min(i, n - per) * step(), behavior: REDUCED ? "auto" : "smooth" }); }
    function go(dir) { track.scrollBy({ left: dir * step(), behavior: REDUCED ? "auto" : "smooth" }); }
    function stop() { clearTimeout(timer); timer = null; }
    function takeOver() { taken = true; stop(); }
    function tick() {
      if (focused || document.hidden || Date.now() - lastMove < 4000) return;
      // The scroll that follows is ours until it reaches its card, however long the animation takes.
      autoTo = atEnd() ? 0 : Math.min(track.scrollLeft + step(), track.scrollWidth - track.clientWidth);
      if (atEnd()) toCard(0); else go(1);
    }
    function schedule(ms) { stop(); timer = setTimeout(function () { tick(); schedule(6000); }, ms); }
    function play() { if (timer || taken || REDUCED || !seen) return; schedule(started ? 6000 : 3500); started = true; }
    prev.addEventListener("click", function () { takeOver(); go(-1); });
    next.addEventListener("click", function () { takeOver(); go(1); });
    track.addEventListener("keydown", takeOver);
    track.addEventListener("scrollend", function () { autoTo = null; });
    var raf = 0;
    track.addEventListener("scroll", function () {
      if (autoTo === null) takeOver();   // a swipe or a trackpad scroll: the reader drives now
      else if (Math.abs(track.scrollLeft - autoTo) < 2) autoTo = null;
      cancelAnimationFrame(raf); raf = requestAnimationFrame(update);
    }, { passive: true });
    // Only a real mouse move pauses the row, not the page scrolling under a still pointer.
    tier.addEventListener("pointermove", function (e) { if (e.pointerType === "mouse" && (e.movementX || e.movementY)) lastMove = Date.now(); });
    tier.addEventListener("pointerleave", function () { lastMove = 0; });
    tier.addEventListener("focusin", function () { focused = true; });
    tier.addEventListener("focusout", function () { focused = false; });
    window.addEventListener("resize", update);
    if ("IntersectionObserver" in window) new IntersectionObserver(function (en) {
      en.forEach(function (e) { seen = e.isIntersecting; if (seen) play(); else stop(); });
    }, { threshold: 0.5 }).observe(track);
    update();
  });

  // ---------- risk views: the essentials first, the other two tiers on demand ----------
  (function moreViews() {
    var btn = document.querySelector(".viz-more-btn"), more = document.getElementById("viz-more");
    if (!btn || !more) return;
    var label = btn.querySelector(".viz-more-label"), closed = label.textContent;
    btn.addEventListener("click", function () {
      var open = more.hidden;
      more.hidden = !open;
      btn.setAttribute("aria-expanded", String(open));
      label.textContent = open ? btn.dataset.less : closed;
      // Shown carousels now have a width: let them count their cards again.
      if (open) window.dispatchEvent(new Event("resize"));
    });
  })();

  // ---------- hero: the dashboard's key views, one at a time ----------
  (function heroShow() {
    var root = document.querySelector(".hero-show");
    if (!root) return;
    var slides = [].slice.call(root.querySelectorAll(".hero-slide"));
    var dots = [].slice.call(root.querySelectorAll(".hero-dot"));
    var cur = 0, timer = null, manual = false, hover = false, seen = !("IntersectionObserver" in window);
    function show(i) {
      cur = (i + slides.length) % slides.length;
      slides.forEach(function (s, j) {
        var on = j === cur;
        s.classList.toggle("is-active", on);
        if (on) { s.removeAttribute("aria-hidden"); s.removeAttribute("inert"); }
        else { s.setAttribute("aria-hidden", "true"); s.setAttribute("inert", ""); }
      });
      dots.forEach(function (d, j) { d.setAttribute("aria-current", String(j === cur)); });
      var svg = slides[cur].querySelector("svg");
      if (svg && svg.__draw) { if (io) io.unobserve(svg); SPEED = 1; svg.__draw(false); }
    }
    function stop() { clearInterval(timer); timer = null; }
    function start() {
      stop();
      if (manual || REDUCED || hover || !seen || document.hidden) return;
      timer = setInterval(function () { show(cur + 1); }, 7000);
    }
    function pick(i) { manual = true; stop(); show(i); }
    root.querySelector(".car-prev").addEventListener("click", function () { pick(cur - 1); });
    root.querySelector(".car-next").addEventListener("click", function () { pick(cur + 1); });
    dots.forEach(function (d, j) { d.addEventListener("click", function () { pick(j); }); });
    root.addEventListener("mouseenter", function () { hover = true; stop(); });
    root.addEventListener("mouseleave", function () { hover = false; start(); });
    root.addEventListener("focusin", function () { hover = true; stop(); });
    root.addEventListener("focusout", function () { hover = false; start(); });
    document.addEventListener("visibilitychange", start);
    if (!seen) new IntersectionObserver(function (en) {
      en.forEach(function (e) { seen = e.isIntersecting; if (seen) start(); else stop(); });
    }, { threshold: 0.3 }).observe(root);
    else start();
  })();

  // ---------- risk cycle: five steps around a ring, the active one highlighted ----------
  (function cycle() {
    var svg = document.getElementById("cycle-chart");
    var steps = document.querySelectorAll(".cycle-step");
    if (!svg || !steps.length) return;
    var n = steps.length, C = 200, Rr = 138, nr = 36, active = 0, timer = null, paused = false, manual = false;
    var nodes = [], arcs = [];
    function pt(deg, r) { var a = deg * Math.PI / 180; return [C + r * Math.cos(a), C + r * Math.sin(a)]; }
    var defs = el(svg, "defs", {});
    ["arrow", "arrow-on"].forEach(function (id) {
      var m = el(defs, "marker", { id: "cyc-" + id, viewBox: "0 0 10 10", refX: 7, refY: 5, markerWidth: 7, markerHeight: 7, orient: "auto" });
      el(m, "path", { d: "M0 0L10 5L0 10z", "class": id === "arrow" ? "cyc-head" : "cyc-head on" });
    });
    el(svg, "circle", { cx: C, cy: C, r: Rr, "class": "ring" });
    var gap = Math.asin((nr + 6) / Rr) * 180 / Math.PI;
    for (var k = 0; k < n; k++) {
      var a0 = -90 + k * 360 / n + gap, a1 = -90 + (k + 1) * 360 / n - gap;
      var p0 = pt(a0, Rr), p1 = pt(a1, Rr);
      arcs.push(el(svg, "path", { d: "M" + p0[0] + " " + p0[1] + " A" + Rr + " " + Rr + " 0 0 1 " + p1[0] + " " + p1[1], "class": "arc", "marker-end": "url(#cyc-arrow)" }));
    }
    var center = (svg.dataset.center || "").split("|");
    center.forEach(function (line, i) { el(svg, "text", { x: C, y: C - (center.length - 1) * 12 + i * 24 + 7, "class": "center", "text-anchor": "middle" }, line); });
    steps.forEach(function (st, k) {
      var c = pt(-90 + k * 360 / n, Rr);
      var g = el(svg, "g", { "class": "node", transform: "translate(" + c[0] + " " + c[1] + ")" });
      el(g, "circle", { r: nr });
      el(g, "text", { y: -6, "class": "n", "text-anchor": "middle" }, String(k + 1).padStart(2, "0"));
      var nm = st.querySelector(".cycle-name");
      el(g, "text", { y: 11, "text-anchor": "middle" }, nm.dataset.short || nm.textContent);   // short word on the ring, precise term in the list
      // A click takes over from the automatic tour for good.
      g.addEventListener("click", function () { manual = true; stop(); show(k); });
      nodes.push(g);
      st.querySelector(".cycle-btn").addEventListener("click", function () { manual = true; stop(); show(k); });
    });
    function show(k) {
      active = k;
      nodes.forEach(function (g, i) { g.setAttribute("class", "node" + (i === k ? " on" : "")); });
      arcs.forEach(function (a, i) {
        var on = (i + 1) % n === k;
        a.setAttribute("class", "arc" + (on ? " on" : ""));
        a.setAttribute("marker-end", on ? "url(#cyc-arrow-on)" : "url(#cyc-arrow)");
      });
      steps.forEach(function (st, i) {
        st.classList.toggle("is-active", i === k);
        st.querySelector(".cycle-btn").setAttribute("aria-pressed", String(i === k));
      });
    }
    function stop() { clearInterval(timer); timer = null; }
    function start() { if (REDUCED || timer || manual) return; timer = setInterval(function () { if (!paused) show((active + 1) % n); }, 3200); }
    var wrap = svg.closest(".cycle");
    wrap.addEventListener("pointerenter", function () { paused = true; });
    wrap.addEventListener("pointerleave", function () { paused = false; });
    wrap.addEventListener("focusin", function () { paused = true; });
    wrap.addEventListener("focusout", function () { paused = false; });
    show(0);
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (en) { en.forEach(function (e) { if (e.isIntersecting) start(); else stop(); }); }, { threshold: 0.3 }).observe(wrap);
    }
  })();
})();
