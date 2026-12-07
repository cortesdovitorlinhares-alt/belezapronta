/*
 * BelezaPronta — integração com WhatsApp
 *
 * MODO DEMONSTRATIVO: enquanto WHATSAPP_NUMBER estiver vazio (ou a página
 * tiver data-demo="true" no <html>), nenhum link real é aberto. Em vez disso,
 * um modal mostra a mensagem que seria enviada.
 *
 * Para ativar no site comercial: preencha WHATSAPP_NUMBER com DDI + DDD +
 * número, apenas dígitos (ex.: "5511912345678"). Nunca coloque credenciais aqui.
 */
(function () {
  "use strict";

  var WHATSAPP_NUMBER = "5585921014878"; // (85) 92101-4878 — vazio = modo demonstrativo

  var isDemoPage = document.documentElement.getAttribute("data-demo") === "true";

  function buildLink(number, message) {
    return "https://wa.me/" + number + "?text=" + encodeURIComponent(message);
  }

  function getDialog() {
    var dialog = document.getElementById("wa-dialog");
    if (dialog) return dialog;

    dialog = document.createElement("dialog");
    dialog.id = "wa-dialog";
    dialog.className = "wa-dialog";
    dialog.setAttribute("aria-labelledby", "wa-dialog-title");

    var body = document.createElement("div");
    body.className = "wa-dialog__body";

    var badge = document.createElement("span");
    badge.className = "wa-dialog__badge";
    badge.textContent = "Modo demonstração";

    var title = document.createElement("h2");
    title.id = "wa-dialog-title";
    title.textContent = "Mensagem que seria enviada no WhatsApp";

    var preview = document.createElement("p");
    preview.className = "wa-dialog__preview";
    preview.setAttribute("data-wa-preview", "");

    var note = document.createElement("p");
    note.className = "wa-dialog__note";
    note.textContent = isDemoPage
      ? "Esta é uma página de demonstração com dados fictícios. No site real da profissional, o botão abre o WhatsApp dela com esta mensagem já preenchida."
      : "O número oficial ainda não foi configurado. Quando estiver ativo, este botão abrirá o WhatsApp com a mensagem já preenchida.";

    var actions = document.createElement("div");
    actions.className = "wa-dialog__actions";

    var copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "btn btn-outline";
    copyBtn.textContent = "Copiar mensagem";

    var closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "btn btn-primary";
    closeBtn.textContent = "Fechar";

    var status = document.createElement("p");
    status.className = "wa-dialog__status";
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");

    copyBtn.addEventListener("click", function () {
      var text = preview.textContent || "";
      var done = function () { status.textContent = "Mensagem copiada."; };
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(done, function () {
          status.textContent = "Não foi possível copiar automaticamente.";
        });
      } else {
        status.textContent = "Selecione o texto acima para copiar.";
      }
    });
    closeBtn.addEventListener("click", function () { dialog.close(); });
    dialog.addEventListener("click", function (e) { if (e.target === dialog) dialog.close(); });

    actions.appendChild(copyBtn);
    actions.appendChild(closeBtn);
    body.appendChild(badge);
    body.appendChild(title);
    body.appendChild(preview);
    body.appendChild(note);
    body.appendChild(actions);
    body.appendChild(status);
    dialog.appendChild(body);
    document.body.appendChild(dialog);
    return dialog;
  }

  var lastTrigger = null;

  function open(message, trigger) {
    var text = String(message || "Olá! Gostaria de mais informações.").slice(0, 1000);

    if (WHATSAPP_NUMBER && !isDemoPage) {
      // Navegação direta em vez de window.open: navegadores internos (Instagram,
      // Facebook) e bloqueadores de pop-up costumam barrar a nova janela.
      window.location.href = buildLink(WHATSAPP_NUMBER, text);
      return;
    }

    var dialog = getDialog();
    dialog.querySelector("[data-wa-preview]").textContent = text; // textContent: evita injeção de HTML
    dialog.querySelector(".wa-dialog__status").textContent = "";
    lastTrigger = trigger || document.activeElement;
    if (typeof dialog.showModal === "function") {
      dialog.showModal();
    } else {
      window.alert("Demonstração — mensagem:\n\n" + text);
    }
  }

  document.addEventListener("close", function (e) {
    if (e.target && e.target.id === "wa-dialog" && lastTrigger && lastTrigger.focus) lastTrigger.focus();
  }, true);

  var isLive = Boolean(WHATSAPP_NUMBER && !isDemoPage);

  // Com o número configurado, os links recebem o endereço real do WhatsApp.
  // Assim o clique é um link comum, que funciona melhor que window.open nos
  // navegadores internos do Instagram e do Facebook (de onde vem boa parte
  // das visitas, pelo link na bio).
  if (isLive) {
    var links = document.querySelectorAll("a[data-whatsapp]");
    for (var i = 0; i < links.length; i++) {
      links[i].href = buildLink(WHATSAPP_NUMBER, String(links[i].getAttribute("data-whatsapp")).slice(0, 1000));
      links[i].target = "_blank";
      links[i].rel = "noopener noreferrer";
    }
  }

  // Qualquer elemento com data-whatsapp="mensagem" vira botão de contato.
  document.addEventListener("click", function (e) {
    var el = e.target.closest ? e.target.closest("[data-whatsapp]") : null;
    if (!el) return;
    if (isLive && el.tagName === "A") return; // o próprio link abre o WhatsApp
    e.preventDefault();
    open(el.getAttribute("data-whatsapp"), el);
  });

  window.BelezaWhatsApp = { open: open };
})();
