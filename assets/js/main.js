// Mobile navigation, footer year and the illustrative fan chart in the hero.
(function () {
  "use strict";

  // ----- Mobile navigation -----
  var toggle = document.querySelector(".nav-toggle");
  var nav = document.getElementById("site-nav");
  if (toggle && nav) {
    toggle.addEventListener("click", function () {
      var open = toggle.getAttribute("aria-expanded") === "true";
      toggle.setAttribute("aria-expanded", String(!open));
      nav.classList.toggle("open", !open);
    });
    nav.addEventListener("click", function (e) {
      if (e.target.tagName === "A") {
        toggle.setAttribute("aria-expanded", "false");
        nav.classList.remove("open");
      }
    });
  }

  // ----- Footer year -----
  document.querySelectorAll("[data-year]").forEach(function (el) {
    el.textContent = String(new Date().getFullYear());
  });

  // ----- Fan chart (illustrative data) -----
  var svg = document.getElementById("fan-chart");
  if (!svg) return;

  var NS = "http://www.w3.org/2000/svg";
  var W = 480, H = 280;
  var pad = { left: 40, right: 12, top: 12, bottom: 28 };
  var months = 36;
  var vol = 0.25;                 // annual volatility
  var zOuter = 1.645, zInner = 0.674;

  // Seasonal power forward: winter premium, slight backwardation.
  function median(m) {
    return 82 - 0.18 * m + 13 * Math.cos((2 * Math.PI * (m + 1)) / 12);
  }

  var pts = [];
  for (var m = 0; m <= months; m++) {
    var t = Math.max(m, 0.5) / 12;
    var s = vol * Math.sqrt(t);
    var p50 = median(m);
    pts.push({
      m: m,
      p50: p50,
      p05: p50 * Math.exp(-zOuter * s),
      p25: p50 * Math.exp(-zInner * s),
      p75: p50 * Math.exp(zInner * s),
      p95: p50 * Math.exp(zOuter * s)
    });
  }

  var yMin = 0, yMax = 200;
  function x(m) { return pad.left + (m / months) * (W - pad.left - pad.right); }
  function y(v) { return pad.top + (1 - (v - yMin) / (yMax - yMin)) * (H - pad.top - pad.bottom); }

  function el(name, attrs) {
    var node = document.createElementNS(NS, name);
    for (var k in attrs) node.setAttribute(k, attrs[k]);
    svg.appendChild(node);
    return node;
  }
  function line(key) {
    return pts.map(function (p, i) { return (i ? "L" : "M") + x(p.m).toFixed(1) + " " + y(p[key]).toFixed(1); }).join(" ");
  }
  function band(lo, hi) {
    var top = pts.map(function (p, i) { return (i ? "L" : "M") + x(p.m).toFixed(1) + " " + y(p[hi]).toFixed(1); }).join(" ");
    var bottom = pts.slice().reverse().map(function (p) { return "L" + x(p.m).toFixed(1) + " " + y(p[lo]).toFixed(1); }).join(" ");
    return top + " " + bottom + " Z";
  }

  // Grid and y labels
  [0, 50, 100, 150, 200].forEach(function (v) {
    el("line", { x1: pad.left, x2: W - pad.right, y1: y(v), y2: y(v), "class": "grid" });
    var t = el("text", { x: pad.left - 8, y: y(v) + 4, "text-anchor": "end", "class": "axis-label" });
    t.textContent = v;
  });
  // x labels (A = année on the French pages)
  var yr = document.documentElement.lang === "fr" ? "A" : "Y";
  [["M+1", 1], [yr + "+1", 12], [yr + "+2", 24], [yr + "+3", 36]].forEach(function (d) {
    var t = el("text", { x: x(d[1]), y: H - 8, "text-anchor": d[1] === 36 ? "end" : "middle", "class": "axis-label" });
    t.textContent = d[0];
  });

  el("path", { d: band("p05", "p95"), "class": "band-outer" });
  el("path", { d: band("p25", "p75"), "class": "band-inner" });
  el("path", { d: line("p50"), "class": "median" });
})();
