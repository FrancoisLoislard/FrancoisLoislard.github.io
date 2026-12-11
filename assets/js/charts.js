// Animated, illustrative figures: hero fan chart, risk cycle, and the "Risk views" dashboard
// (cumulative P&L, VaR, stop-loss, P&L explain) on a simulated multi-product book.
// All data is simulated with seeded generators: every visitor first sees the same year, and the
// "New scenario" button draws a fresh one (daily P&L, today's P&L explain and the stop-loss paths).
// Every scope (desk, product, region) is a sum of the same eight sub-books, so all views reconcile.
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
  function eurK(v, withSign) {
    var r = Math.round(v), s = r < 0 ? "−" : (withSign && r > 0 ? "+" : "");
    var a = num(Math.abs(r));
    return FR ? s + a + " k€" : s + "€" + a + "k";
  }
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
  // Eight sub-books. s / m: daily P&L volatility and drift (EUR k); sh: shock probability;
  // x: today's P&L explain (price, new trades, time, vol, FX, residual), EUR k; pos: last stop-loss example.
  var BOOKS = [
    { desk: "gp", product: "gas", region: "nwe", s: 16, m: 1.9, sh: .02, x: [31, 6, -3, 4, 0, 1], pos: { dir: 1, qty: 50000, u: "MWh", px: "€/MWh", p0: 35, stop: .08, seed: 4, name: L("gas", "gaz") } },
    { desk: "gp", product: "gas", region: "se", s: 8, m: .8, sh: .02, x: [12, 3, -1, 2, 0, 0], pos: { dir: 1, qty: 30000, u: "MWh", px: "€/MWh", p0: 37, stop: .08, seed: 17, name: L("gas", "gaz") } },
    { desk: "gp", product: "pwr", region: "nwe", s: 10, m: .35, sh: .02, x: [-9, 4, -1, 1, 0, 0], pos: { dir: -1, qty: 10000, u: "MWh", px: "€/MWh", p0: 85, stop: .06, seed: 25, name: L("power", "électricité") } },
    { desk: "env", product: "eua", region: "nwe", s: 8, m: .6, sh: .02, x: [7, 0, 0, 0, 0, 0], pos: { dir: 1, qty: 15000, u: "t", px: "€/t", p0: 72, stop: .07, seed: 26, name: "EUA" } },
    { desk: "env", product: "go", region: "se", s: 3, m: .2, sh: .01, x: [2, 1, 0, 0, 0, 0], pos: { dir: 1, qty: 150000, u: "MWh", px: "€/MWh", p0: 0.8, stop: .15, seed: 27, name: "GO" } },
    { desk: "oil", product: "fo", region: "me", s: 12, m: .8, sh: .03, x: [9, 0, -1, 1, -3, 0], pos: { dir: -1, qty: 4000, u: "t", px: "$/t", p0: 450, stop: .06, usd: true, seed: 48, name: L("fuel oil", "fioul") } },
    { desk: "oil", product: "bio", region: "nwe", s: 6, m: -.05, sh: .02, x: [-4, 2, 0, 0, -1, 0], pos: { dir: 1, qty: 800, u: "t", px: "$/t", p0: 1900, stop: .06, usd: true, seed: 49, name: L("biofuels", "biocarburants") } },
    { desk: "frt", product: "ffa", region: "me", s: 7, m: .4, sh: .02, x: [3, 0, 0, 0, -1, 0], pos: { dir: 1, qty: 60000, u: "t", px: "$/t", p0: 15, stop: .10, usd: true, seed: 51, name: "FFA" } }
  ];
  var DAYS = 250;
  BOOKS.forEach(function (b) { b.x0 = b.x.slice(); b.pos.cur = b.pos.seed; });
  // Today's P&L explain for a fresh scenario: price leads, smaller new-trade, time, vol and FX effects, rare residual.
  function drawExplain(b, r) {
    var s = b.s, sg = r() < 0.5 ? -1 : 1;
    return [
      sg * Math.round(s * (0.5 + 1.1 * Math.abs(normal(r)))),
      Math.round(s * (0.05 + 0.2 * r())),
      -Math.round(s * 0.12 * r()),
      b.x0[3] ? Math.round(s * 0.15 * normal(r)) : 0,
      b.pos.usd ? Math.round(s * 0.15 * normal(r)) : 0,
      s >= 10 && r() < 0.4 ? (r() < 0.5 ? -1 : 1) : 0
    ];
  }
  // Every scope keeps a readable explain: a total of at least 3k and a residual under 10% of it.
  function tidyExplain() {
    var groups = [BOOKS];
    Object.keys(DIMS).forEach(function (dim) {
      DIMS[dim].forEach(function (d) { groups.push(BOOKS.filter(function (b) { return b[dim] === d[0]; })); });
    });
    return groups.every(function (g) {
      var tot = sum(g.map(function (b) { return sum(b.x); })), res = sum(g.map(function (b) { return b.x[5]; }));
      return Math.abs(tot) >= 3 && Math.abs(res) * 10 <= Math.abs(tot);
    });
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
  }
  simulate(195, false);
  function notional(b) { return b.pos.qty * b.pos.p0 / (b.pos.usd ? USD : 1); }
  function scopeOf(dim, key) {
    var books = BOOKS.filter(function (b) { return !dim || b[dim] === key; });
    var daily = [];
    for (var t = 0; t < DAYS; t++) daily.push(sum(books.map(function (b) { return b.daily[t]; })));
    var x = [0, 1, 2, 3, 4, 5].map(function (i) { return sum(books.map(function (b) { return b.x[i]; })); });
    var big = books.slice().sort(function (a, b) { return notional(b) - notional(a); })[0];
    return { books: books, daily: daily, x: x, pos: big.pos, ytd: sum(daily) };
  }
  var SCOPE = scopeOf(null);

  // ---------- 1. hero fan chart ----------
  function drawFan(card, svg, instant) {
    var live = alive(svg);
    var s = size(svg, 0.58, 200, 280), W = s.W, H = s.H, Lm = 36, R = 10, T = 12, B = 26, months = 36, vol = 0.25;
    function median(m) { return 82 - 0.18 * m + 13 * Math.cos((2 * Math.PI * (m + 1)) / 12); }
    var pts = [];
    for (var m = 0; m <= months; m++) {
      var sd = vol * Math.sqrt(Math.max(m, 0.5) / 12), p50 = median(m);
      pts.push({ m: m, p50: p50, p05: p50 * Math.exp(-1.645 * sd), p25: p50 * Math.exp(-0.674 * sd), p75: p50 * Math.exp(0.674 * sd), p95: p50 * Math.exp(1.645 * sd) });
    }
    function x(mm) { return Lm + (mm / months) * (W - Lm - R); }
    function y(v) { return T + (1 - v / 200) * (H - T - B); }
    function band(lo, hi) {
      var top = pts.map(function (p) { return [x(p.m), y(p[hi])]; });
      var bot = pts.slice().reverse().map(function (p) { return [x(p.m), y(p[lo])]; });
      return path(top) + " " + path(bot).replace(/^M/, "L") + " Z";
    }
    clear(svg);
    [0, 50, 100, 150, 200].forEach(function (v) {
      el(svg, "line", { x1: Lm, x2: W - R, y1: y(v), y2: y(v), "class": "grid" });
      label(svg, Lm - 8, y(v) + 4, v, "axis", "end");
    });
    var yr = FR ? "A" : "Y";
    [["M+1", 1], [yr + "+1", 12], [yr + "+2", 24], [yr + "+3", 36]].forEach(function (d) {
      label(svg, x(d[1]), H - 6, d[0], "axis", d[1] === 36 ? "end" : "middle");
    });
    var cp = el(el(svg, "defs", {}), "clipPath", { id: "fan-clip" });
    var cr = el(cp, "rect", { x: 0, y: 0, width: 0, height: H });
    var g = el(svg, "g", { "clip-path": "url(#fan-clip)" });
    el(g, "path", { d: band("p05", "p95"), "class": "band-outer" });
    el(g, "path", { d: band("p25", "p75"), "class": "band-inner" });
    el(g, "path", { d: path(pts.map(function (p) { return [x(p.m), y(p.p50)]; })), "class": "median" });
    tween(1800, instant, live, function (e) { cr.setAttribute("width", Lm + e * (W - Lm)); });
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
      var mid = (x(ddFrom) + x(ddTo)) / 2, ddText = L("Max drawdown ", "Drawdown max ") + eurK(dd);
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
      setStat(card, "total", eurK(cum[k], true));
    }, function () {
      tween(500, instant, live, function (e) { ddG.setAttribute("opacity", e); });
      setStat(card, "dd", eurK(dd));
      setStat(card, "hit", pct(hit, 0));
      svg.setAttribute("aria-label", L(
        "Simulated cumulative P&L over one year: " + eurK(cum[n - 1], true) + ", maximum drawdown " + eurK(dd) + ", " + pct(hit, 0) + " winning days.",
        "P&L cumulé simulé sur un an : " + eurK(cum[n - 1], true) + ", drawdown maximal " + eurK(dd) + ", " + pct(hit, 0) + " de jours gagnants."));
      svg.__ready = true;
    });
    lineHover(svg, { W: W, H: H, L: Lm, R: R, T: T, B: B }, n, x, function (i) { return y(cum[i]); }, function (i) {
      return [L("Day ", "Jour ") + (i + 1), eurK(cum[i], true)];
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
    var q95 = quantile(D, 0.05), q99 = quantile(D, 0.01), q975 = quantile(D, 0.025);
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
    ticks(xd).forEach(function (t) { if (t >= lo && t <= hi) label(svg, x(t), H - 6, num(t, xd.dec), "axis"); });
    var bars = counts.map(function (cn, j) {
      var a = lo + j * bin;
      return { h: cn, x: x(a) + (slot - bw) / 2, a: a, p: el(svg, "path", { "class": a + bin / 2 < q95 ? "bar tail" : "bar" }) };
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
    var l95 = vline(q95, "VaR 95" + P + signed(Math.round(q95)), 0);
    var l99 = vline(q99, "VaR 99" + P + signed(Math.round(q99)), 1);
    ["v95", "v99", "es"].forEach(function (k) { setStat(card, k, "—"); });

    tween(1500, instant, live, function (e, raw) {
      bars.forEach(function (b, j) {
        var p = easeOut(clamp((raw - j / nb * 0.5) / 0.5));
        b.p.setAttribute("d", barD(b.x, y(b.h * p), y(0), bw, 3, 0));
      });
    }, function () {
      tween(600, instant, live, function (e) { l95.setAttribute("opacity", e); l99.setAttribute("opacity", e); });
      setStat(card, "v95", eurK(-q95));
      setStat(card, "v99", eurK(-q99));
      setStat(card, "es", eurK(-es));
      svg.setAttribute("aria-label", L(
        "Simulated distribution of 250 daily P&L figures. VaR 95% " + eurK(-q95) + ", VaR 99% " + eurK(-q99) + ", expected shortfall 97.5% " + eurK(-es) + ".",
        "Distribution simulée de 250 P&L journaliers. VaR 95 % " + eurK(-q95) + ", VaR 99 % " + eurK(-q99) + ", expected shortfall 97,5 % " + eurK(-es) + "."));
      svg.__ready = true;
    });
    barHover(svg, { W: W, H: H, T: T, B: B }, bars.map(function (b) {
      var days = b.h + (FR ? (b.h > 1 ? " jours" : " jour") : (b.h === 1 ? " day" : " days"));
      return {
        x: x(b.a), w: slot, tipY: function () { return y(b.h); },
        title: signed(b.a, binDec) + L(" to ", " à ") + signed(b.a + bin, binDec) + L("k", " k€"),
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
    var realised = pos.dir * (stop - entry) * pos.qty / fx / 1000;
    var avoided = pos.dir * (stop - p[N - 1]) * pos.qty / fx / 1000;
    var stopPct = (stop / entry - 1) * 100;
    var dm = domain(Math.min.apply(null, p), Math.max.apply(null, p), 5);
    function x(i) { return Lm + i / (N - 1) * (W - Lm - R); }
    function y(v) { return T + (1 - (v - dm.lo) / (dm.hi - dm.lo)) * (H - T - B); }
    var pd = pos.p0 < 5 ? 3 : 2;

    var sub = card.querySelector("[data-sub]");
    if (sub) sub.textContent = (pos.dir > 0 ? L("Long ", "Long ") : L("Short ", "Short ")) + num(pos.qty) + " " + pos.u + " " + pos.name + ", " + pos.px;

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
      if (k >= xi) { mExit.setAttribute("r", 4.5); setStat(card, "realised", eurK(realised, true)); }
    }, function () {
      setStat(card, "avoided", eurK(avoided));
      svg.setAttribute("aria-label", L(
        "Simulated " + (pos.dir > 0 ? "long" : "short") + " position of " + num(pos.qty) + " " + pos.u + " " + pos.name + ", entry " + num(entry, pd) + ", stop " + num(stop, pd) + " hit on day " + xi + ". Realised " + eurK(realised, true) + ", loss avoided " + eurK(avoided) + ".",
        "Position " + (pos.dir > 0 ? "longue" : "courte") + " simulée de " + num(pos.qty) + " " + pos.u + " " + pos.name + ", entrée " + num(entry, pd) + ", stop " + num(stop, pd) + " touché au jour " + xi + ". Réalisé " + eurK(realised, true) + ", perte évitée " + eurK(avoided) + "."));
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
    var names = FR ? ["Prix", "Nouveaux\ntrades", "Temps", "Vol", "Change", "Résiduel"] : ["Price", "New\ntrades", "Time", "Vol", "FX", "Residual"];
    var shortNames = FR ? ["Prix", "Nouv.\ntrades", "Temps", "Vol", "FX", "Résid."] : ["Price", "New\ntrades", "Time", "Vol", "FX", "Resid."];
    var items = names.map(function (nm, i) { return [nm, SCOPE.x[i]]; });
    var total = sum(SCOPE.x), res = SCOPE.x[5];
    var levels = [0], run = 0;
    items.forEach(function (it) { run += it[1]; levels.push(run); });
    var mn = Math.min.apply(null, levels), mx = Math.max.apply(null, levels), pad = (mx - mn || 1) * 0.12;
    var dm = domain(Math.min(0, mn - (mn < 0 ? pad : 0)), Math.max(0, mx + pad), 5);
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
        t: label(svg, xs(i) + bw / 2, 0, v === 0 ? "0" : signed(v), isTotal ? "note strong" : "note")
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
      setStat(card, "day", eurK(total, true));
      setStat(card, "explained", total ? pct((1 - Math.abs(res) / Math.abs(total)) * 100, 1) : "—");
      setStat(card, "residual", eurK(res, true));
      svg.setAttribute("aria-label", L("Simulated P&L explain, EUR thousands: ", "P&L explain simulé, en milliers d'euros : ") +
        items.map(function (it) { return it[0].replace("\n", " ") + " " + signed(it[1]); }).join(", ") + ", total " + signed(total) + ".");
      svg.__ready = true;
    });
    barHover(svg, { W: W, H: H, T: T, B: B }, shapes.map(function (sh, i) {
      return {
        x: Lm + i * slot, w: slot, tipY: function () { return y(Math.max(sh.from, sh.to)); },
        title: sh.name, value: eurK(sh.v, true)
      };
    }));
  }

  // ---------- wiring: draw when scrolled into view, redraw on resize ----------
  var CHARTS = [["fan-chart", drawFan], ["chart-pnl", drawPnl], ["chart-var", drawVar], ["chart-stop", drawStop], ["chart-bridge", drawBridge]];
  var drawn = [], dashboard = [];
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
    if (c[0] !== "fan-chart") dashboard.push(svg);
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
  var CUR = { dim: null, key: null };
  function redrawDashboard() {
    SPEED = 0.55;
    dashboard.forEach(function (svg) { svg.__draw(false); });
  }
  function setNote(dim, key) {
    if (!note) return;
    if (!dim) { note.textContent = L("Whole book: 4 desks, 7 products, 3 regions.", "Book complet : 4 desks, 7 produits, 3 zones."); return; }
    var nm = DIMS[dim].filter(function (d) { return d[0] === key; })[0][1];
    note.textContent = L("Scope: ", "Périmètre : ") + nm + " · " + L("YTD ", "YTD ") + eurK(SCOPE.ytd, true);
  }
  function select(dim, key) {
    CUR = { dim: dim, key: key };
    SCOPE = scopeOf(dim, key);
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
      var v = document.createElement("span"); v.className = "viz-chip-val"; v.textContent = eurK(scopeOf(dim, d[0]).ytd, true);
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
    simulate(Math.floor(Math.random() * 1e9), true);
    SCOPE = scopeOf(CUR.dim, CUR.key);
    if (chips && CUR.dim) chips.querySelectorAll(".viz-chip").forEach(function (b) {
      b.querySelector(".viz-chip-val").textContent = eurK(scopeOf(CUR.dim, b.dataset.key).ytd, true);
    });
    setNote(CUR.dim, CUR.key);
    reroll.classList.remove("spin"); void reroll.offsetWidth; reroll.classList.add("spin");
    SPEED = 0.8;
    dashboard.forEach(function (svg) { svg.__draw(false); });
  });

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
      el(g, "text", { y: 11, "text-anchor": "middle" }, st.querySelector(".cycle-name").textContent);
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
