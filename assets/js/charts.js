// Animated, illustrative charts: hero fan chart, cumulative P&L, VaR, stop-loss, P&L explain bridge.
// All data is simulated with a seeded generator, so every visitor sees the same figures.
// Charts are drawn in pixel units (viewBox = rendered size) and redrawn on resize, so text stays legible.
(function () {
  "use strict";

  var FR = document.documentElement.lang === "fr";
  var NS = "http://www.w3.org/2000/svg";
  var REDUCED = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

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
    var int = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, FR ? "\u202f" : ",");
    return (v < 0 ? "−" : "") + int + (s[1] ? (FR ? "," : ".") + s[1] : "");
  }
  function signed(v, dec) { return (v < 0 ? "−" : v > 0 ? "+" : "") + num(Math.abs(v), dec); }
  function eurK(v, withSign) {
    var s = v < 0 ? "−" : (withSign && v > 0 ? "+" : "");
    var a = num(Math.abs(Math.round(v)));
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
  // Crosshair on a line: xOf(i) / yOf(i) give the point, fmt(i) gives [title, value].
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
  // One hit zone per bar: zones = [{x, w, tipY(), title, value}]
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

  // ---------- shared data: one illustrative book ----------
  // 250 trading days of daily P&L (EUR k): small positive drift, normal noise, a few shocks.
  var DAILY = (function () {
    var r = rng(11), d = [];
    for (var i = 0; i < 250; i++) {
      var x = 5 + 36 * normal(r);
      if (r() < 0.03) x -= 60 + 80 * r();
      d.push(x);
    }
    return d;
  })();
  var DAY = FR ? "Jour " : "Day ";

  // ---------- 1. hero fan chart ----------
  function drawFan(card, svg, instant) {
    var live = alive(svg);
    var s = size(svg, 0.58, 200, 280), W = s.W, H = s.H, L = 36, R = 10, T = 12, B = 26, months = 36, vol = 0.25;
    function median(m) { return 82 - 0.18 * m + 13 * Math.cos((2 * Math.PI * (m + 1)) / 12); }
    var pts = [];
    for (var m = 0; m <= months; m++) {
      var sd = vol * Math.sqrt(Math.max(m, 0.5) / 12), p50 = median(m);
      pts.push({ m: m, p50: p50, p05: p50 * Math.exp(-1.645 * sd), p25: p50 * Math.exp(-0.674 * sd), p75: p50 * Math.exp(0.674 * sd), p95: p50 * Math.exp(1.645 * sd) });
    }
    function x(mm) { return L + (mm / months) * (W - L - R); }
    function y(v) { return T + (1 - v / 200) * (H - T - B); }
    function band(lo, hi) {
      var top = pts.map(function (p) { return [x(p.m), y(p[hi])]; });
      var bot = pts.slice().reverse().map(function (p) { return [x(p.m), y(p[lo])]; });
      return path(top) + " " + path(bot).replace(/^M/, "L") + " Z";
    }
    clear(svg);
    [0, 50, 100, 150, 200].forEach(function (v) {
      el(svg, "line", { x1: L, x2: W - R, y1: y(v), y2: y(v), "class": "grid" });
      label(svg, L - 8, y(v) + 4, v, "axis", "end");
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
    tween(1800, instant, live, function (e) { cr.setAttribute("width", L + e * (W - L)); });
  }

  // ---------- 2. cumulative P&L with max drawdown ----------
  function drawPnl(card, svg, instant) {
    var live = alive(svg);
    var s = size(svg, 0.5, 210, 260), W = s.W, H = s.H, L = 44, R = 14, T = 22, B = 24;
    var cum = [], c = 0;
    DAILY.forEach(function (v) { c += v; cum.push(c); });
    var peak = 0, peakI = 0, dd = 0, ddFrom = 0, ddTo = 0;
    cum.forEach(function (v, i) {
      if (v > peak) { peak = v; peakI = i; }
      if (v - peak < dd) { dd = v - peak; ddFrom = peakI; ddTo = i; }
    });
    var hit = DAILY.filter(function (v) { return v > 0; }).length / DAILY.length * 100;
    var yMin = Math.floor(Math.min(0, Math.min.apply(null, cum)) / 250) * 250;
    var yMax = Math.ceil(Math.max.apply(null, cum) / 250) * 250;
    var n = cum.length;
    function x(i) { return L + i / (n - 1) * (W - L - R); }
    function y(v) { return T + (1 - (v - yMin) / (yMax - yMin)) * (H - T - B); }

    clear(svg);
    for (var gv = yMin; gv <= yMax; gv += 250) {
      el(svg, "line", { x1: L, x2: W - R, y1: y(gv), y2: y(gv), "class": gv === 0 ? "zero" : "grid" });
      label(svg, L - 8, y(gv) + 4, num(gv), "axis", "end");
    }
    (FR ? ["T1", "T2", "T3", "T4"] : ["Q1", "Q2", "Q3", "Q4"]).forEach(function (q, i) {
      label(svg, x((i + 0.5) * (n - 1) / 4), H - 6, q, "axis");
    });
    var ddG = el(svg, "g", { opacity: 0 });
    el(ddG, "rect", { x: x(ddFrom), y: T, width: x(ddTo) - x(ddFrom), height: H - T - B, "class": "dd-band" });
    var mid = (x(ddFrom) + x(ddTo)) / 2, ddText = (FR ? "Drawdown max " : "Max drawdown ") + eurK(dd);
    if (mid < L + 80) label(ddG, x(ddFrom), T - 8, ddText, "note", "start");
    else if (mid > W - R - 80) label(ddG, x(ddTo), T - 8, ddText, "note", "end");
    else label(ddG, mid, T - 8, ddText, "note");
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
      svg.setAttribute("aria-label", FR
        ? "P&L cumulé simulé sur un an : " + eurK(cum[n - 1], true) + ", drawdown maximal " + eurK(dd) + ", " + pct(hit, 0) + " de jours gagnants."
        : "Simulated cumulative P&L over one year: " + eurK(cum[n - 1], true) + ", maximum drawdown " + eurK(dd) + ", " + pct(hit, 0) + " winning days.");
      svg.__ready = true;
    });
    lineHover(svg, { W: W, H: H, L: L, R: R, T: T, B: B }, n, x, function (i) { return y(cum[i]); }, function (i) {
      return [DAY + (i + 1), eurK(cum[i], true)];
    });
  }

  // ---------- 3. VaR: distribution of daily P&L ----------
  function drawVar(card, svg, instant) {
    var live = alive(svg);
    var s = size(svg, 0.5, 210, 260), W = s.W, H = s.H, L = 30, R = 14, T = 24, B = 24, bin = 10;
    var lo = Math.floor(Math.min.apply(null, DAILY) / bin) * bin;
    var hi = Math.ceil(Math.max.apply(null, DAILY) / bin) * bin;
    var nb = Math.round((hi - lo) / bin), counts = [];
    for (var i = 0; i < nb; i++) counts.push(0);
    DAILY.forEach(function (v) { counts[Math.min(nb - 1, Math.floor((v - lo) / bin))]++; });
    var q95 = quantile(DAILY, 0.05), q99 = quantile(DAILY, 0.01), q975 = quantile(DAILY, 0.025);
    var tail = DAILY.filter(function (v) { return v <= q975; });
    var es = tail.reduce(function (a, b) { return a + b; }, 0) / tail.length;
    var yMax = Math.ceil(Math.max.apply(null, counts) / 5) * 5;
    function x(v) { return L + (v - lo) / (hi - lo) * (W - L - R); }
    function y(cn) { return T + (1 - cn / yMax) * (H - T - B); }
    var slot = x(lo + bin) - x(lo), bw = Math.min(24, slot - 2);

    clear(svg);
    for (var g = 0; g <= yMax; g += 5) {
      el(svg, "line", { x1: L, x2: W - R, y1: y(g), y2: y(g), "class": g === 0 ? "zero" : "grid" });
      label(svg, L - 8, y(g) + 4, g, "axis", "end");
    }
    for (var t = Math.ceil(lo / 50) * 50; t <= hi; t += 50) label(svg, x(t), H - 6, num(t), "axis");
    var bars = counts.map(function (cn, j) {
      var a = lo + j * bin, centre = a + bin / 2;
      return { h: cn, x: x(a) + (slot - bw) / 2, a: a, p: el(svg, "path", { "class": centre < q95 ? "bar tail" : "bar" }) };
    });
    function vline(q, text, anchor) {
      var gg = el(svg, "g", { opacity: 0 });
      el(gg, "line", { x1: x(q), x2: x(q), y1: T - 4, y2: y(0), "class": "ref" });
      label(gg, x(q) + (anchor === "end" ? -5 : 5), T - 8, text, "note", anchor);
      return gg;
    }
    var P = FR ? "\u00a0% " : "% ";
    var l95 = vline(q95, "VaR 95" + P + signed(Math.round(q95)), "start");
    var l99 = vline(q99, "VaR 99" + P + signed(Math.round(q99)), "end");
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
      svg.setAttribute("aria-label", FR
        ? "Distribution simulée de 250 P&L journaliers. VaR 95 % " + eurK(-q95) + ", VaR 99 % " + eurK(-q99) + ", expected shortfall 97,5 % " + eurK(-es) + "."
        : "Simulated distribution of 250 daily P&L figures. VaR 95% " + eurK(-q95) + ", VaR 99% " + eurK(-q99) + ", expected shortfall 97.5% " + eurK(-es) + ".");
      svg.__ready = true;
    });
    barHover(svg, { W: W, H: H, T: T, B: B }, bars.map(function (b) {
      var days = b.h + (FR ? (b.h > 1 ? " jours" : " jour") : (b.h === 1 ? " day" : " days"));
      return {
        x: x(b.a), w: slot, tipY: function () { return y(b.h); },
        title: signed(b.a) + (FR ? " à " : " to ") + signed(b.a + bin) + (FR ? " k€" : "k"),
        value: days
      };
    }));
  }

  // ---------- 4. long position with stop-loss ----------
  function drawStop(card, svg, instant) {
    var live = alive(svg);
    var s = size(svg, 0.5, 210, 260), W = s.W, H = s.H, L = 40, R = 14, T = 14, B = 24, N = 90, VOL = 50000;
    var r = rng(17), p = [35];
    for (var t = 1; t < N; t++) p.push(p[t - 1] + (t < 30 ? 0.07 : -0.13) + 0.42 * normal(r));
    var e = 12, entry = p[e], stop = entry * 0.92, xi = N - 1;
    for (t = e + 1; t < N; t++) { if (p[t] <= stop) { xi = t; break; } }
    var realised = (stop - entry) * VOL / 1000;
    var avoided = (stop - p[N - 1]) * VOL / 1000;
    var yMin = Math.floor(Math.min.apply(null, p) - 1), yMax = Math.ceil(Math.max.apply(null, p) + 1);
    function x(i) { return L + i / (N - 1) * (W - L - R); }
    function y(v) { return T + (1 - (v - yMin) / (yMax - yMin)) * (H - T - B); }

    clear(svg);
    for (var g = Math.ceil(yMin / 2) * 2; g <= yMax; g += 2) {
      el(svg, "line", { x1: L, x2: W - R, y1: y(g), y2: y(g), "class": "grid" });
      label(svg, L - 8, y(g) + 4, num(g), "axis", "end");
    }
    [0, 30, 60, 89].forEach(function (d) { label(svg, x(d), H - 6, (FR ? "J" : "D") + (d === 89 ? 90 : d), "axis", d === 89 ? "end" : "middle"); });
    var held = el(svg, "rect", { x: x(e), y: T, width: 0, height: H - T - B, "class": "held" });
    el(svg, "line", { x1: L, x2: W - R, y1: y(entry), y2: y(entry), "class": "ref" });
    el(svg, "line", { x1: L, x2: W - R, y1: y(stop), y2: y(stop), "class": "ref" });
    label(svg, W - R, y(entry) - 6, (FR ? "Entrée " : "Entry ") + num(entry, 2), "note", "end");
    label(svg, W - R, y(stop) - 6, "Stop " + num(stop, 2) + (FR ? " (−8 %)" : " (−8%)"), "note", "end");
    var after = el(svg, "path", { "class": "after" });
    var before = el(svg, "path", { "class": "line" });
    var mEntry = el(svg, "circle", { cx: x(e), cy: y(entry), r: 0, "class": "m-entry" });
    var mExit = el(svg, "circle", { cx: x(xi), cy: y(stop), r: 0, "class": "m-exit" });
    ["realised", "avoided"].forEach(function (k) { setStat(card, k, "—"); });
    setStat(card, "entry", num(entry, 2));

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
      svg.setAttribute("aria-label", FR
        ? "Position longue simulée de 50 000 MWh, entrée à " + num(entry, 2) + ", stop à " + num(stop, 2) + " touché au jour " + xi + ". Perte réalisée " + eurK(realised, true) + ", perte évitée " + eurK(avoided) + "."
        : "Simulated long position of 50,000 MWh, entry at " + num(entry, 2) + ", stop at " + num(stop, 2) + " hit on day " + xi + ". Realised loss " + eurK(realised, true) + ", loss avoided " + eurK(avoided) + ".");
      svg.__ready = true;
    });
    lineHover(svg, { W: W, H: H, L: L, R: R, T: T, B: B }, N, x, function (i) { return y(p[i]); }, function (i) {
      var tag = i === e ? (FR ? " · entrée" : " · entry") : i === xi ? (FR ? " · stop touché" : " · stop hit") : "";
      return [DAY + i + tag, num(p[i], 2) + (FR ? " €/MWh" : " €/MWh")];
    });
  }

  // ---------- 5. P&L explain bridge ----------
  function drawBridge(card, svg, instant) {
    var live = alive(svg);
    var s = size(svg, 0.5, 220, 260), W = s.W, H = s.H, L = 30, R = 8, T = 22, B = 34;
    var items = FR
      ? [["Prix", 182], ["Nouveaux\ntrades", 46], ["Temps", -21], ["Vol", 18], ["Change", -9], ["Résiduel", 3]]
      : [["Price", 182], ["New\ntrades", 46], ["Time", -21], ["Vol", 18], ["FX", -9], ["Residual", 3]];
    var total = items.reduce(function (a, it) { return a + it[1]; }, 0);
    var yMax = 250, slots = items.length + 1, slot = (W - L - R) / slots, bw = Math.min(24, slot * 0.6);
    function y(v) { return T + (1 - v / yMax) * (H - T - B); }
    function xs(i) { return L + i * slot + (slot - bw) / 2; }

    clear(svg);
    for (var g = 0; g <= yMax; g += 50) {
      el(svg, "line", { x1: L, x2: W - R, y1: y(g), y2: y(g), "class": g === 0 ? "zero" : "grid" });
      label(svg, L - 8, y(g) + 4, g, "axis", "end");
    }
    var run = 0, shapes = [];
    items.concat([["Total", null]]).forEach(function (it, i) {
      var isTotal = it[1] === null;
      var from = isTotal ? 0 : run, to = isTotal ? total : run + it[1], v = isTotal ? total : it[1];
      if (!isTotal) run = to;
      label(svg, xs(i) + bw / 2, H - 20, it[0], "axis");
      var sh = {
        name: it[0].replace("\n", " "), from: from, to: to, v: v, total: isTotal,
        p: el(svg, "path", { "class": isTotal ? "b-total" : v >= 0 ? "b-pos" : "b-neg" }),
        c: !isTotal ? el(svg, "line", { x1: xs(i) + bw, x2: xs(i + 1), y1: y(to), y2: y(to), "class": "connector", opacity: 0 }) : null,
        t: label(svg, xs(i) + bw / 2, 0, signed(v), isTotal ? "note strong" : "note")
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
        sh.p.setAttribute("d", barD(xs(i), top, bot, bw, 3, sh.total ? 0 : 3));
        if (p >= 1) {
          var ty = sh.v >= 0 ? y(Math.max(sh.from, sh.to)) - 6 : y(Math.min(sh.from, sh.to)) + 14;
          sh.t.setAttribute("y", ty);
          sh.t.setAttribute("opacity", 1);
          if (sh.c) sh.c.setAttribute("opacity", 1);
        }
      });
    }, function () {
      var res = items[items.length - 1][1];
      setStat(card, "day", eurK(total, true));
      setStat(card, "explained", pct((1 - Math.abs(res) / total) * 100, 1));
      setStat(card, "residual", eurK(res, true));
      svg.setAttribute("aria-label", (FR ? "P&L explain simulé, en milliers d'euros : " : "Simulated P&L explain, EUR thousands: ") +
        items.map(function (it) { return it[0].replace("\n", " ") + " " + signed(it[1]); }).join(", ") + ", total " + signed(total) + ".");
      svg.__ready = true;
    });
    barHover(svg, { W: W, H: H, T: T, B: B }, shapes.map(function (sh, i) {
      return {
        x: L + i * slot, w: slot, tipY: function () { return y(Math.max(sh.from, sh.to)); },
        title: sh.name, value: eurK(sh.v, true)
      };
    }));
  }

  // ---------- wiring: draw when scrolled into view, replay on demand, redraw on resize ----------
  var CHARTS = [["fan-chart", drawFan], ["chart-pnl", drawPnl], ["chart-var", drawVar], ["chart-stop", drawStop], ["chart-bridge", drawBridge]];
  var drawn = [];
  var io = ("IntersectionObserver" in window && !REDUCED)
    ? new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting) { io.unobserve(en.target); en.target.__draw(false); }
        });
      }, { threshold: 0.35 })
    : null;

  CHARTS.forEach(function (c) {
    var svg = document.getElementById(c[0]);
    if (!svg) return;
    var card = svg.closest(".viz, .chart-card");
    svg.__draw = function (instant) {
      svg.__ready = false;
      svg.__gen = (svg.__gen || 0) + 1;
      svg.__width = svg.getBoundingClientRect().width;
      if (drawn.indexOf(svg) < 0) drawn.push(svg);
      c[1](card, svg, instant);
    };
    var replay = card && card.querySelector(".viz-replay");
    if (replay) replay.addEventListener("click", function () { svg.__draw(false); });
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
})();
