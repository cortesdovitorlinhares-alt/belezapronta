/*
 * BelezaPronta — Entrar sem senha (/entrar/): a cliente digita o e-mail e
 * recebe um link de acesso ao pedido (editar site, ver prévia).
 */
(function () {
  "use strict";
  var form = document.querySelector("[data-entrar]");
  if (!form) return;
  var status = document.querySelector("[data-status]");
  var erro = document.getElementById("email-erro");
  var botao = form.querySelector("button[type=submit]");
  var q = new URLSearchParams(location.search);
  if (q.get("email")) form.elements.email.value = q.get("email");

  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var email = form.elements.email.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      erro.textContent = "Confira o e-mail.";
      form.elements.email.setAttribute("aria-invalid", "true");
      form.elements.email.focus();
      return;
    }
    erro.textContent = "";
    form.elements.email.setAttribute("aria-invalid", "false");
    botao.disabled = true;
    status.textContent = "Enviando…";
    fetch("/api/entrar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: email }) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (r) {
        botao.disabled = false;
        if (!r.ok) throw new Error(r.d.error || "");
        status.textContent = r.d.mensagem;
        var t = document.querySelector("[data-titulo]");
        t.textContent = "Confira o seu e-mail";
        t.focus();
      })
      .catch(function (e) {
        botao.disabled = false;
        status.textContent = e.message || "Não foi possível enviar agora. Tente de novo.";
      });
  });
})();
