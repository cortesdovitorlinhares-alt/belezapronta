/*
 * BelezaPronta — envio de material (/enviar-material/?pedido=BP-...&t=...).
 * Base: branch contato-material. Agora: campos organizados (viram a prévia),
 * fotos reduzidas no celular antes do envio (até 1600 px, JPEG), número do
 * pedido, protocolo e botão para a prévia.
 */
(function () {
  "use strict";
  var form = document.querySelector("#material-form");
  if (!form) return;
  var status = document.querySelector("#material-status");
  var sucesso = document.querySelector("[data-sucesso]");
  var whatsapp = document.querySelector("#material-whatsapp");
  var indisponivel = document.querySelector("[data-indisponivel]");
  var fotosInfo = document.querySelector("[data-fotos-info]");
  var verPrevia = document.querySelector("[data-ver-previa]");
  var submit = form.querySelector("button[type=submit]");
  var MAX_FOTOS = 6;
  var LADO = 1600;
  var protocolo = "";
  var fotosProntas = [];   // Blobs já reduzidos
  var preparando = null;   // Promise da redução em andamento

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
    verPrevia.href = "/previa/?id=" + encodeURIComponent(pedido) + "&t=" + encodeURIComponent(token);
  }

  // ---------- Fotos: reduz no aparelho ----------

  function reduzir(arquivo) {
    if (!window.createImageBitmap) return Promise.resolve(arquivo);
    return createImageBitmap(arquivo).then(function (img) {
      var escala = Math.min(1, LADO / Math.max(img.width, img.height));
      var canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * escala);
      canvas.height = Math.round(img.height * escala);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      if (img.close) img.close();
      return new Promise(function (ok) { canvas.toBlob(function (b) { ok(b || arquivo); }, "image/jpeg", 0.82); });
    }).catch(function () { return arquivo; });
  }

  form.elements.fotos.addEventListener("change", function () {
    var lista = Array.prototype.slice.call(form.elements.fotos.files || []);
    if (lista.length > MAX_FOTOS) {
      fotosInfo.textContent = "Escolha no máximo " + MAX_FOTOS + " fotos. Vamos usar só as " + MAX_FOTOS + " primeiras.";
      lista = lista.slice(0, MAX_FOTOS);
    } else {
      fotosInfo.textContent = lista.length ? "Preparando " + lista.length + " foto(s)…" : "";
    }
    preparando = Promise.all(lista.map(reduzir)).then(function (blobs) {
      fotosProntas = blobs;
      var kb = Math.round(blobs.reduce(function (t, b) { return t + b.size; }, 0) / 1024);
      if (blobs.length) fotosInfo.textContent = blobs.length + " foto(s) pronta(s) para enviar (" + kb + " KB).";
      return blobs;
    });
  });

  // ---------- Disponibilidade e pedido ----------

  function checarDisponivel() {
    fetch(form.action, { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : { ready: false }; })
      .then(function (d) {
        if (!d.ready) throw new Error();
        form.hidden = false;
        status.textContent = "";
        if (pedido) preencherDoPedido();
      })
      .catch(function () {
        status.textContent = "O envio pelo site ainda não está disponível. Mande o material pelo WhatsApp" +
          (pedido ? ", com o número do pedido " + pedido + "." : ".");
        indisponivel.hidden = false;
      });
  }

  function preencherDoPedido() {
    fetch("/api/pedidos/" + encodeURIComponent(pedido) + "?t=" + encodeURIComponent(token), { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (d && d.pedido && !form.elements.negocio.value) form.elements.negocio.value = d.pedido.negocio || "";
        if (d && d.pedido && d.pedido.materiais > 0) {
          status.textContent = "Você já enviou material. Um novo envio substitui a prévia atual.";
        }
      })
      .catch(function () { /* opcional */ });
  }

  // ---------- Envio ----------

  function setError(campo, msg) {
    var el = document.getElementById(campo + "-erro");
    var input = document.getElementById(campo);
    if (el) el.textContent = msg || "";
    if (input) input.setAttribute("aria-invalid", msg ? "true" : "false");
  }

  function validar() {
    var primeiro = null;
    function check(campo, msg) { setError(campo, msg); if (msg && !primeiro) primeiro = campo; }
    check("negocio", form.elements.negocio.value.trim() ? "" : "Informe o nome do negócio.");
    check("servicos", form.elements.servicos.value.trim() ? "" : "Informe pelo menos um serviço.");
    var w = form.elements.whatsapp_negocio.value.replace(/\D/g, "");
    if (w.length >= 12 && w.indexOf("55") === 0) w = w.slice(2);
    check("whatsapp_negocio", w && !/^[1-9]{2}9?\d{8}$/.test(w) ? "Confira o WhatsApp (com DDD)." : "");
    var mail = form.elements.contato.value.trim();
    check("contato", mail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(mail) ? "Confira o e-mail." : "");
    check("autorizacao", form.elements.autorizacao.checked ? "" : "Confirme a autorização das fotos e informações.");
    return primeiro;
  }

  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var primeiro = validar();
    if (primeiro) { document.getElementById(primeiro).focus(); return; }
    submit.disabled = true;
    status.textContent = "Enviando… (pode levar um minuto com fotos)";
    Promise.resolve(preparando).then(function () {
      var dados = new FormData(form);
      dados.delete("fotos");
      fotosProntas.forEach(function (b, i) { dados.append("fotos", b, "foto-" + (i + 1) + ".jpg"); });
      return fetch(form.action, { method: "POST", body: dados });
    })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (r) {
        if (!r.ok) {
          if (r.d.campos) Object.keys(r.d.campos).forEach(function (k) { setError(k, r.d.campos[k]); });
          throw new Error(r.d.error || "");
        }
        // Só aqui (servidor confirmou e o aviso foi aceito) dizemos "recebido".
        protocolo = r.d.protocolo;
        form.hidden = true;
        status.textContent = "Material recebido! Protocolo " + protocolo + (r.d.pedido ? " (pedido " + r.d.pedido + ")" : "") + ".";
        sucesso.hidden = false;
        verPrevia.hidden = !r.d.pedido;
        var t = document.querySelector("[data-titulo]");
        t.textContent = "Tudo certo!";
        t.focus();
      })
      .catch(function (e) {
        status.textContent = e.message || "O envio falhou. Seus dados continuam no formulário. Tente novamente.";
        submit.disabled = false;
      });
  });

  whatsapp.addEventListener("click", function (ev) {
    ev.preventDefault();
    var msg = "Olá! Enviei as fotos e informações da minha página pela BelezaPronta. Protocolo: " + protocolo + (pedido ? ". Pedido: " + pedido + "." : ".");
    if (window.BelezaWhatsApp) window.BelezaWhatsApp.open(msg, ev.currentTarget);
  });

  indisponivel.addEventListener("click", function (ev) {
    ev.preventDefault();
    var msg = "Olá! Quero enviar o material da minha página para a BelezaPronta." + (pedido ? " Pedido " + pedido + "." : "");
    if (window.BelezaWhatsApp) window.BelezaWhatsApp.open(msg, ev.currentTarget);
  });

  checarDisponivel();
})();
