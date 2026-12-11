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

  // ----- Contact form (sent through Formspree) -----
  // Single source of truth for the form endpoint, shared by the English and French pages.
  var FORM_ENDPOINT = "https://formspree.io/f/mljnjbzb";   // Formspree form "Website contact"

  var fr = document.documentElement.lang === "fr";
  var TXT = fr ? {
    sending: "Envoi en cours…",
    success: "Merci, votre message est bien parti. Je vous réponds par e-mail.",
    error: "Désolé, le message n'a pas pu être envoyé. Merci de réessayer dans quelques minutes.",
    inactive: "Le formulaire de contact n'est pas encore actif.",
    required: "Ce champ est obligatoire.",
    email: "Merci d'indiquer une adresse e-mail valide.",
    subject: "Nouveau message depuis le site (FR)"
  } : {
    sending: "Sending…",
    success: "Thank you, your message has been sent. I will reply by email.",
    error: "Sorry, the message could not be sent. Please try again in a few minutes.",
    inactive: "The contact form is not active yet.",
    required: "This field is required.",
    email: "Please enter a valid email address.",
    subject: "New message from the website (EN)"
  };

  var form = document.getElementById("contact-form");
  if (form) {
    var status = form.querySelector(".form-status");
    var button = form.querySelector(".btn-submit");

    function setStatus(text, kind) {
      status.textContent = text;
      status.className = "form-status" + (kind ? " is-" + kind : "");
    }

    function clearError(input) {
      var field = input.closest(".field");
      field.classList.remove("is-invalid");
      input.removeAttribute("aria-invalid");
      var msg = field.querySelector(".field-error");
      if (msg) msg.remove();
    }

    function validate() {
      var firstBad = null;
      form.querySelectorAll("input[required], textarea[required]").forEach(function (input) {
        clearError(input);
        input.value = input.value.trim();
        var problem = !input.value ? TXT.required
          : (input.type === "email" && input.validity.typeMismatch ? TXT.email : "");
        if (problem) {
          var field = input.closest(".field");
          field.classList.add("is-invalid");
          input.setAttribute("aria-invalid", "true");
          var msg = document.createElement("span");
          msg.className = "field-error";
          msg.id = input.id + "-error";
          msg.textContent = problem;
          field.appendChild(msg);
          input.setAttribute("aria-describedby", msg.id);
          if (!firstBad) firstBad = input;
        }
      });
      if (firstBad) firstBad.focus();
      return !firstBad;
    }

    form.addEventListener("input", function (e) {
      if (e.target.closest(".field.is-invalid")) clearError(e.target);
    });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!validate()) return;
      if (!FORM_ENDPOINT) { setStatus(TXT.inactive, "error"); return; }

      var data = new FormData(form);
      data.append("_subject", TXT.subject);
      button.disabled = true;
      setStatus(TXT.sending, "");

      fetch(FORM_ENDPOINT, { method: "POST", body: data, headers: { "Accept": "application/json" } })
        .then(function (res) {
          if (!res.ok) throw new Error("HTTP " + res.status);
          form.reset();
          setStatus(TXT.success, "success");
        })
        .catch(function () { setStatus(TXT.error, "error"); })
        .then(function () { button.disabled = false; });
    });
  }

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
