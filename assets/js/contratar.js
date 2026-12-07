/*
 * BelezaPronta — página de contratação (/contratar/).
 *
 * A cliente monta o pedido, recebe um Pix "copia e cola" com o valor certo e
 * envia o comprovante pelo WhatsApp com o resumo do pedido já escrito.
 * Nada é enviado a servidores.
 *
 * Para mudar os preços, altere PRICES abaixo E os textos em
 * contratar/index.html e na seção de planos do index.html.
 */
(function () {
  "use strict";

  var PRICES = {
    plan: 197,
    domain: { ".com.br": 150, ".com": 150, "ambos": 250 },
    maintenance: 39
  };

  /*
   * Links de pagamento (Asaas), um por combinação, porque cada link tem
   * valor fixo. Vazio = essa combinação só aparece com Pix/WhatsApp.
   */
  var PAYMENT_LINKS = {
    "plano": "https://www.asaas.com/000/c/ck46r6th6m97fdhq", // R$ 197
    "plano+.com.br": "https://www.asaas.com/000/c/gg6ghuv79b0f6msp", // R$ 347
    "plano+.com": "https://www.asaas.com/000/c/gg6ghuv79b0f6msp",    // R$ 347 (mesmo link)
    "plano+ambos": "https://www.asaas.com/000/c/dj1ea4dio1tui6qm" // R$ 447 (.com.br + .com)
  };

  var form = document.querySelector("form[data-checkout]");
  if (!form) return;

  var pay = document.querySelector("[data-pay]");
  var el = {
    domain: form.querySelector("#dominio"),
    domainFields: form.querySelector("[data-domain-fields]"),
    domainName: form.querySelector("#nome-dominio"),
    suffix: form.querySelector("[data-ext-suffix]"),
    maintenance: form.querySelector("#manutencao"),
    name: form.querySelector("#nome"),
    business: form.querySelector("#negocio"),
    instagram: form.querySelector("#instagram"),
    total: form.querySelector("[data-total]"),
    totalNote: form.querySelector("[data-total-note]")
  };

  var orderId = "";
  var orderMessage = "";

  function money(value) {
    return "R$ " + value.toFixed(2).replace(".", ",");
  }

  function ext() {
    var checked = form.querySelector("[name=extensao]:checked");
    return checked ? checked.value : ".com.br";
  }

  function total() {
    return PRICES.plan + (el.domain.checked ? PRICES.domain[ext()] : 0);
  }

  // Nome de domínio: minúsculas, sem acentos, só letras, números e hífen.
  function normalizeDomain(value) {
    return String(value || "")
      .toLowerCase()
      .normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/^https?:\/\//, "").replace(/^www\./, "")
      .replace(/\.(com\.br|com)$/, "")
      .replace(/\s+/g, "")
      .replace(/[^a-z0-9-]/g, "");
  }

  function update() {
    el.domainFields.hidden = !el.domain.checked;
    el.suffix.textContent = ext() === "ambos" ? ".com.br + .com" : ext();
    form.querySelector("[data-domain-price]").textContent = "+ " + money(PRICES.domain[ext()]).replace(",00", "");
    el.total.textContent = money(total());
    el.totalNote.hidden = !el.maintenance.checked;
  }

  function setError(field, message) {
    var err = document.getElementById(field.id + "-erro");
    field.setAttribute("aria-invalid", message ? "true" : "false");
    if (err) err.textContent = message || "";
  }

  function validate() {
    var first = null;
    function check(field, message) {
      setError(field, message);
      if (message && !first) first = field;
    }
    // Na mesma ordem em que os campos aparecem na página (o foco vai ao primeiro erro)
    if (el.domain.checked) {
      var d = normalizeDomain(el.domainName.value);
      var msg = "";
      if (d.length < 2) msg = "Escreva o nome que você quer no endereço.";
      else if (d.length > 26) msg = "Use no máximo 26 caracteres.";
      else if (/^-|-$/.test(d)) msg = "O nome não pode começar nem terminar com hífen.";
      else if (/^\d+$/.test(d)) msg = "O nome precisa ter pelo menos uma letra.";
      check(el.domainName, msg);
    } else {
      setError(el.domainName, "");
    }
    check(el.name, el.name.value.trim().length < 2 ? "Informe seu nome." : "");
    check(el.business, el.business.value ? "" : "Escolha o seu tipo de trabalho.");
    return first;
  }

  function newOrderId() {
    // Ex.: BP7K3Q9 — curto para conferir o comprovante
    return "BP" + Date.now().toString(36).toUpperCase().slice(-5);
  }

  function buildMessage() {
    var lines = [
      "Olá! Acabei de fazer um pedido na BelezaPronta:",
      "",
      "• Pedido: " + orderId,
      "• Plano Inicial: " + money(PRICES.plan)
    ];
    if (el.domain.checked) {
      var d = normalizeDomain(el.domainName.value);
      var names = ext() === "ambos" ? d + ".com.br e " + d + ".com" : d + ext();
      lines.push("• Domínio próprio: " + names + " (" + money(PRICES.domain[ext()]) + ")");
    }
    lines.push("• Total pago no Pix: " + money(total()));
    if (el.maintenance.checked) lines.push("• Quero a manutenção mensal (R$ 39/mês, assinatura no cartão)");
    lines.push("", "• Nome: " + el.name.value.trim());
    lines.push("• Trabalho: " + el.business.value);
    var ig = el.instagram.value.trim();
    if (ig) lines.push("• Instagram: " + ig);
    lines.push("", "Segue o comprovante do Pix.");
    return lines.join("\n");
  }

  form.addEventListener("change", update);
  form.addEventListener("input", function (e) {
    if (e.target === el.domainName && el.domainName.getAttribute("aria-invalid") === "true") validate();
  });

  // Mostra como o nome vai ficar (minúsculas, sem acentos e sem espaços)
  el.domainName.addEventListener("blur", function () {
    el.domainName.value = normalizeDomain(el.domainName.value);
  });

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var invalid = validate();
    if (invalid) { invalid.focus(); return; }

    orderId = newOrderId();
    orderMessage = buildMessage();
    pay.querySelector("[data-order-id]").textContent = orderId;
    pay.querySelector("[data-pay-total]").textContent = money(total());
    var material = pay.querySelector("[data-material-link]");
    material.href = "/enviar-material/?pedido=" + encodeURIComponent(orderId);

    var ready = pay.querySelector("[data-pix-ready]");
    var missing = pay.querySelector("[data-pix-missing]");
    var pix = window.BelezaPix;
    if (pix && pix.configured) {
      pay.querySelector("#pix-code").value = pix.forAmount(total(), orderId);
      pay.querySelector("[data-pix-name]").textContent = pix.name;
      ready.hidden = false;
      missing.hidden = true;
    } else {
      ready.hidden = true;
      missing.hidden = false;
    }
    pay.querySelector("[data-copy-status]").textContent = "";

    var link = PAYMENT_LINKS[el.domain.checked ? "plano+" + ext() : "plano"] || "";
    var card = pay.querySelector("[data-card]");
    card.hidden = !link;
    if (link) card.querySelector("a").href = link;
    pay.querySelector("[data-maint]").hidden = !el.maintenance.checked;

    form.hidden = true;
    pay.hidden = false;
    pay.focus();
    pay.scrollIntoView({ block: "start" });
  });

  pay.querySelector("[data-copy-pix]").addEventListener("click", function () {
    var code = pay.querySelector("#pix-code");
    var status = pay.querySelector("[data-copy-status]");
    function fallback() {
      code.focus();
      code.select();
      status.textContent = "Código selecionado. Toque e segure para copiar.";
    }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(code.value).then(function () {
        status.textContent = "Código copiado! Agora cole no app do seu banco.";
      }, fallback);
    } else {
      fallback();
    }
  });

  pay.querySelector("[data-send-order]").addEventListener("click", function (e) {
    e.preventDefault();
    window.BelezaWhatsApp.open(orderMessage, e.currentTarget);
  });

  pay.querySelector("[data-edit-order]").addEventListener("click", function () {
    pay.hidden = true;
    form.hidden = false;
    el.name.focus();
  });

  update();
})();
