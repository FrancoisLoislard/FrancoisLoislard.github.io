// Mobile navigation, footer year and the contact form. Charts live in charts.js.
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
})();
