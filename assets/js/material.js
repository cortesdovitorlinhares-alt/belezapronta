/*
 * BelezaPronta — envio de material (/enviar-material/?pedido=BP-...&t=...).
 * Base: branch contato-material. Agora leva o número e o token do pedido,
 * mostra o protocolo do envio e o botão de WhatsApp já com o protocolo.
 */
(function () {
  "use strict";
  var form = document.querySelector("#material-form");
  if (!form) return;
  var status = document.querySelector("#material-status");
  var sucesso = document.querySelector("[data-sucesso]");
  var whatsapp = document.querySelector("#material-whatsapp");
  var indisponivel = document.querySelector("[data-indisponivel]");
  var LIMITE = 4 * 1024 * 1024;
  var fotos = form.elements.fotos;
  var submit = form.querySelector("button[type=submit]");
  var protocolo = "";

  var q = new URLSearchParams(location.search);
  var pedido = (q.get("pedido") || "").toUpperCase().slice(0, 20);
  var token = (q.get("t") || "").slice(0, 64);
  if (!/^BP-[A-Z0-9]{8}$/.test(pedido) || !/^[a-f0-9]{48}$/.test(token)) { pedido = ""; token = ""; }
  form.elements.pedido.value = pedido;
  form.elements.t.value = token;
  if (pedido) {
    document.querySelector("[data-pedido-info]").hidden = false;
    document.querySelector("[data-pedido-id]").textContent = pedido;
    document.querySelector("[data-voltar-pedido]").href = "/pedido/?id=" + encodeURIComponent(pedido) + "&t=" + encodeURIComponent(token);
  }

  function checarDisponivel() {
    fetch(form.action, { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : { ready: false }; })
      .then(function (d) {
        if (!d.ready) throw new Error();
        form.hidden = false;
        status.textContent = "";
      })
      .catch(function () {
        status.textContent = "O envio pelo site ainda não está disponível. Mande o material pelo WhatsApp" +
          (pedido ? ", com o número do pedido " + pedido + "." : ".");
        indisponivel.hidden = false;
      });
  }

  fotos.addEventListener("change", function () {
    var lista = Array.prototype.slice.call(fotos.files);
    fotos.setCustomValidity(lista.length > 5 || lista.some(function (f) { return f.size > LIMITE; })
      ? "Selecione até cinco fotos de até 4 MB cada." : "");
  });

  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    if (!form.reportValidity()) return;
    submit.disabled = true;
    status.textContent = "Enviando seu material… (fotos grandes podem levar um minuto)";
    fetch(form.action, { method: "POST", body: new FormData(form) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (r) {
        if (!r.ok) throw new Error(r.d.error || "");
        protocolo = r.d.protocolo;
        form.reset();
        form.hidden = true;
        status.textContent = "Material recebido! Protocolo " + protocolo + (r.d.pedido ? " (pedido " + r.d.pedido + ")" : "") + ". Guarde este número.";
        sucesso.hidden = false;
      })
      .catch(function (e) {
        status.textContent = e.message || "O envio falhou. Seus dados continuam no formulário. Tente novamente.";
        submit.disabled = false;
      });
  });

  whatsapp.addEventListener("click", function (ev) {
    ev.preventDefault();
    var msg = "Olá! Enviei o material do meu site pela BelezaPronta. Protocolo: " + protocolo + (pedido ? ". Pedido: " + pedido + "." : ".");
    if (window.BelezaWhatsApp) window.BelezaWhatsApp.open(msg, ev.currentTarget);
  });

  indisponivel.addEventListener("click", function (ev) {
    ev.preventDefault();
    var msg = "Olá! Quero enviar o material do meu site para a BelezaPronta." + (pedido ? " Pedido " + pedido + "." : "");
    if (window.BelezaWhatsApp) window.BelezaWhatsApp.open(msg, ev.currentTarget);
  });

  checarDisponivel();
})();
