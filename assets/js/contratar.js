/*
 * BelezaPronta — página de contratação (/contratar/).
 *
 * Fluxo completo (quando o Cloudflare tem o banco D1 configurado):
 *   1. a cliente monta o pedido; o domínio é consultado (/api/dominio);
 *   2. o pedido é REGISTRADO no servidor (/api/pedidos) e ganha protocolo;
 *   3. só então aparece o botão de pagamento (checkout do Asaas ligado ao
 *      pedido, ou link fixo se a API do Asaas ainda não estiver ativa).
 * Fluxo simples (sem banco): protocolo gerado aqui, pedido enviado pelo
 * WhatsApp e link fixo do Asaas — igual à primeira versão do site.
 *
 * Preços, links e formas de pagamento vêm de /assets/data/catalogo.js.
 */
(function () {
  "use strict";

  var form = document.querySelector("form[data-checkout]");
  if (!form) return;
  var pay = document.querySelector("[data-pay]");

  var el = {
    domain: form.querySelector("#dominio"),
    domainFields: form.querySelector("[data-domain-fields]"),
    domainName: form.querySelector("#nome-dominio"),
    domainStatus: form.querySelector("[data-domain-status]"),
    checkDomain: form.querySelector("[data-check-domain]"),
    suffix: form.querySelector("[data-ext-suffix]"),
    domainPrice: form.querySelector("[data-domain-price]"),
    maintenance: form.querySelector("#manutencao"),
    name: form.querySelector("#nome"),
    whatsapp: form.querySelector("#whatsapp-cliente"),
    email: form.querySelector("#email-cliente"),
    business: form.querySelector("#negocio"),
    instagram: form.querySelector("#instagram"),
    accept: form.querySelector("#aceite"),
    total: form.querySelector("[data-total]"),
    totalNote: form.querySelector("[data-total-note]"),
    domainLater: form.querySelector("[data-domain-later]"),
    formError: form.querySelector("[data-form-error]"),
    submit: form.querySelector("[data-submit]")
  };

  var catalogo = null;
  var completo = false;           // servidor com banco de pedidos?
  var token = novoToken();        // identifica ESTE pedido (repetir = mesmo pedido)
  var ultimaConsulta = null;      // { chave, status, resultados }
  var pedidoAtual = null;

  function novoToken() {
    var b = new Uint8Array(24);
    window.crypto.getRandomValues(b);
    return Array.prototype.map.call(b, function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
  }

  function money(v) { return "R$ " + v.toFixed(2).replace(".", ","); }
  function curto(v) { return "R$ " + String(v); }

  function ext() {
    var c = form.querySelector("[name=extensao]:checked");
    return c ? c.value : ".com.br";
  }
  function extensaoEscolhida() { return el.domain.checked ? ext() : null; }

  function normalizeDomain(v) {
    return String(v || "").toLowerCase()
      .normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/^https?:\/\//, "").replace(/^www\./, "")
      .replace(/\.(com\.br|com)\/?$/, "")
      .replace(/\s+/g, "").replace(/[^a-z0-9-]/g, "");
  }
  function domainError(d) {
    if (d.length < 2) return "Escreva o nome que você quer no endereço.";
    if (d.length > 26) return "Use no máximo 26 caracteres.";
    if (/^-|-$/.test(d) || d.indexOf("--") !== -1) return "O nome não pode começar ou terminar com hífen, nem ter dois hífens seguidos.";
    if (/^\d+$/.test(d)) return "O nome precisa ter pelo menos uma letra.";
    return "";
  }
  function normalizeWhatsapp(v) {
    var d = String(v || "").replace(/\D/g, "");
    if (d.length >= 12 && d.indexOf("55") === 0) d = d.slice(2);
    return /^[1-9]{2}9?\d{8}$/.test(d) ? d : "";
  }
  function nomesDominio(d, e) {
    return e === "ambos" ? d + ".com.br e " + d + ".com" : d + e;
  }
  function chaveConsulta() { return normalizeDomain(el.domainName.value) + "|" + ext(); }
  function dominioIndeterminado() {
    return Boolean(el.domain.checked && ultimaConsulta && ultimaConsulta.chave === chaveConsulta() && ultimaConsulta.status === "indeterminado");
  }

  // ---------- Valores na tela ----------

  function totalAgora() {
    var e = extensaoEscolhida();
    return catalogo.plano.preco + (e && !dominioIndeterminado() ? catalogo.dominio[e].preco : 0);
  }

  function update() {
    el.domainFields.hidden = !el.domain.checked;
    el.suffix.textContent = ext() === "ambos" ? ".com.br + .com" : ext();
    el.totalNote.hidden = !el.maintenance.checked;
    el.domainLater.hidden = !dominioIndeterminado();
    if (!catalogo) return;
    el.domainPrice.textContent = "+ " + curto(catalogo.dominio[ext()].preco);
    el.total.textContent = money(totalAgora());
  }

  function textoFormas() {
    var pix = catalogo.formasPagamento.indexOf("PIX") !== -1;
    var cartao = catalogo.formasPagamento.indexOf("CREDIT_CARD") !== -1;
    return pix && cartao ? "Pix ou cartão" : pix ? "Pix" : "cartão";
  }

  function preencherCatalogo() {
    var formas = textoFormas();
    document.querySelectorAll("[data-formas]").forEach(function (n) { n.textContent = formas; });
    document.querySelectorAll("[data-preco]").forEach(function (n) {
      var k = n.getAttribute("data-preco");
      if (k === "plano") n.textContent = curto(catalogo.plano.preco);
      else if (k === "manutencao") n.textContent = curto(catalogo.manutencao.preco) + "/mês";
      else if (k.indexOf("dominio:") === 0) n.textContent = curto(catalogo.dominio[k.slice(8)].preco) + " no 1º ano";
      else if (k.indexOf("total:") === 0) {
        var e = k.slice(6);
        n.textContent = curto(catalogo.plano.preco + (e === "plano" ? 0 : catalogo.dominio[e].preco));
      }
    });
  }

  // ---------- Erros ----------

  function setError(field, message) {
    var err = document.getElementById(field.id + "-erro");
    field.setAttribute("aria-invalid", message ? "true" : "false");
    if (err) err.textContent = message || "";
  }

  var CAMPOS = { nome: "name", whatsapp: "whatsapp", email: "email", negocio: "business", dominio: "domainName", aceite: "accept" };

  function validate() {
    var first = null;
    function check(field, msg) { setError(field, msg); if (msg && !first) first = field; }
    if (el.domain.checked) check(el.domainName, domainError(normalizeDomain(el.domainName.value)));
    else setError(el.domainName, "");
    check(el.name, el.name.value.trim().length < 2 ? "Informe seu nome." : "");
    check(el.whatsapp, normalizeWhatsapp(el.whatsapp.value) ? "" : "Informe um WhatsApp com DDD, por exemplo (85) 99999-9999.");
    var mail = el.email.value.trim();
    check(el.email, mail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(mail) ? "Confira o e-mail." : "");
    check(el.business, el.business.value ? "" : "Escolha o seu tipo de trabalho.");
    check(el.accept, el.accept.checked ? "" : "Confirme que leu as condições.");
    return first;
  }

  // ---------- Domínio ----------

  function mostrarConsulta(c) {
    el.domainStatus.className = "checkout__domain-status";
    if (c.status === "disponivel") {
      el.domainStatus.textContent = "✓ " + c.resultados.map(function (r) { return r.dominio; }).join(" e ") +
        " parece livre. A consulta não reserva o nome.";
      el.domainStatus.classList.add("is-ok");
    } else if (c.status === "registrado") {
      el.domainStatus.textContent = "✗ Já tem dono: " + c.resultados.filter(function (r) { return r.status === "registrado"; })
        .map(function (r) { return r.dominio; }).join(" e ") + ". Tente outro nome.";
      el.domainStatus.classList.add("is-bad");
    } else {
      el.domainStatus.textContent = "Não deu para confirmar agora. Você pode seguir: verificamos depois e só cobramos o domínio se ele estiver livre.";
      el.domainStatus.classList.add("is-warn");
    }
  }

  function consultarDominio() {
    var d = normalizeDomain(el.domainName.value);
    el.domainName.value = d;
    var msg = domainError(d);
    setError(el.domainName, msg);
    if (msg) return Promise.resolve(null);
    var chave = chaveConsulta();
    if (ultimaConsulta && ultimaConsulta.chave === chave) { mostrarConsulta(ultimaConsulta); return Promise.resolve(ultimaConsulta); }
    el.domainStatus.className = "checkout__domain-status";
    el.domainStatus.textContent = "Consultando…";
    el.checkDomain.disabled = true;
    return fetchJson("/api/dominio?nome=" + encodeURIComponent(d) + "&ext=" + encodeURIComponent(ext()), {}, 9000)
      .then(function (r) {
        var c = r.ok && r.data && r.data.status ? r.data : { status: "indeterminado", resultados: [] };
        c.chave = chave;
        ultimaConsulta = c;
        mostrarConsulta(c);
        update();
        return c;
      })
      .finally(function () { el.checkDomain.disabled = false; });
  }

  // ---------- Rede ----------

  function fetchJson(url, opts, timeout) {
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, timeout || 15000) : null;
    var o = Object.assign({ cache: "no-store" }, opts || {});
    if (ctrl) o.signal = ctrl.signal;
    return fetch(url, o).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (data) {
        return { ok: res.ok, status: res.status, data: data };
      });
    }).catch(function () { return { ok: false, status: 0, data: null }; })
      .finally(function () { if (timer) clearTimeout(timer); });
  }

  // ---------- Pedido ----------

  function guardarPedido(id, tk) {
    try { window.localStorage.setItem("bp:ultimo-pedido", JSON.stringify({ id: id, t: tk })); } catch (e) { /* sem armazenamento */ }
  }

  function mensagemWhatsapp(p) {
    var linhas = ["Olá! Fiz um pedido na BelezaPronta:", "", "• Pedido: " + p.id, "• Plano Inicial"];
    if (p.dominio) {
      linhas.push("• Domínio: " + nomesDominio(p.dominio, p.extensao) +
        (p.dominioStatus === "verificacao_solicitada" ? " (aguardando verificação)" : ""));
    }
    linhas.push("• Total: " + money(p.total));
    if (p.manutencao) linhas.push("• Quero a manutenção mensal (R$ 39/mês, no cartão)");
    linhas.push("", "• Nome: " + el.name.value.trim(), "• Trabalho: " + el.business.value);
    var ig = el.instagram.value.trim();
    if (ig) linhas.push("• Instagram: " + ig);
    return linhas.join("\n");
  }

  function mostrarPagamento(p, pagarUrl, acompanharUrl, abrirNovaAba) {
    pedidoAtual = p;
    pay.querySelector("[data-order-id]").textContent = p.id;
    pay.querySelector("[data-pay-total]").textContent = money(p.total);
    pay.querySelector("[data-domain-pending]").hidden = p.dominioStatus !== "verificacao_solicitada";

    var link = pay.querySelector("[data-pay-link]");
    link.href = pagarUrl;
    link.textContent = "Pagar com " + textoFormas() + " no Asaas";
    if (abrirNovaAba) { link.target = "_blank"; link.rel = "noopener noreferrer"; } else { link.removeAttribute("target"); link.removeAttribute("rel"); }
    pay.querySelector("[data-pay-hint]").textContent = abrirNovaAba
      ? "O pagamento abre em outra aba. Esta página continua aberta com o número do seu pedido."
      : "A página de pagamento do Asaas abre em seguida. Depois de pagar, você volta para a página do seu pedido.";

    pay.querySelector("[data-maint]").hidden = !p.manutencao;
    pay.querySelector("[data-maint-link]").href = catalogo.links.manutencao.url;

    var track = pay.querySelector("[data-track-link]");
    track.hidden = !acompanharUrl;
    if (acompanharUrl) track.href = acompanharUrl;

    form.hidden = true;
    pay.hidden = false;
    pay.focus();
    pay.scrollIntoView({ block: "start" });
  }

  function erroGeral(msg) { el.formError.textContent = msg || ""; }

  function enviarCompleto(body) {
    return fetchJson("/api/pedidos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }, 20000).then(function (r) {
      if (r.ok && r.data && r.data.pedido) {
        guardarPedido(r.data.pedido.id, token);
        pay.querySelector("[data-order-saved]").textContent =
          "Seu pedido está registrado. Guarde o número acima: ele identifica você, a opção escolhida e o domínio pedido.";
        mostrarPagamento(r.data.pedido, r.data.pagarUrl, r.data.acompanharUrl, r.data.pedido.modoPagamento !== "api");
        return true;
      }
      if (r.status === 503 && r.data && r.data.fallback) return "fallback";
      if (r.data && r.data.campos) {
        var first = null;
        Object.keys(r.data.campos).forEach(function (k) {
          var f = el[CAMPOS[k]];
          if (f) { setError(f, r.data.campos[k]); if (!first) first = f; }
        });
        if (r.data.consulta) { r.data.consulta.chave = chaveConsulta(); ultimaConsulta = r.data.consulta; mostrarConsulta(r.data.consulta); }
        if (first) first.focus();
      }
      erroGeral(r.data && r.data.error ? r.data.error : "Não foi possível registrar o pedido. Verifique sua internet e tente de novo.");
      return false;
    });
  }

  function enviarSimples() {
    // Sem banco de pedidos: protocolo local e pedido pelo WhatsApp.
    var e = extensaoEscolhida();
    var indeterminado = dominioIndeterminado();
    var cobrar = e && !indeterminado ? e : null;
    var p = {
      id: "BP-" + token.slice(0, 8).toUpperCase(),
      total: totalAgora(),
      extensao: e,
      dominio: e ? normalizeDomain(el.domainName.value) : null,
      dominioStatus: e ? (indeterminado ? "verificacao_solicitada" : "disponivel") : null,
      manutencao: el.maintenance.checked
    };
    mostrarPagamento(p, catalogo.links[cobrar ? "plano+" + cobrar : "plano"].url, null, true);
    pay.querySelector("[data-order-saved]").textContent =
      "Antes de pagar, toque em \"Falar no WhatsApp\" e envie o pedido: assim ligamos o pagamento ao seu pedido.";
  }

  form.addEventListener("change", function (e) {
    if (e.target === el.domain || e.target.name === "extensao") el.domainStatus.textContent = "";
    update();
  });
  el.domainName.addEventListener("input", function () {
    el.domainStatus.textContent = "";
    if (el.domainName.getAttribute("aria-invalid") === "true") setError(el.domainName, domainError(normalizeDomain(el.domainName.value)));
    update();
  });
  el.checkDomain.addEventListener("click", consultarDominio);

  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    erroGeral("");
    if (!catalogo) { erroGeral("A página ainda está carregando. Tente de novo em instantes."); return; }
    var invalid = validate();
    if (invalid) { invalid.focus(); return; }

    el.submit.disabled = true;
    el.submit.textContent = "Registrando pedido…";
    var passoDominio = el.domain.checked ? consultarDominio() : Promise.resolve(null);
    passoDominio.then(function (c) {
      if (c && c.status === "registrado") { el.domainName.focus(); return false; }
      update();
      if (!completo) { enviarSimples(); return true; }
      return enviarCompleto({
        token: token,
        nome: el.name.value.trim(),
        whatsapp: el.whatsapp.value,
        email: el.email.value.trim(),
        negocio: el.business.value,
        instagram: el.instagram.value.trim(),
        extensao: extensaoEscolhida(),
        dominio: el.domain.checked ? normalizeDomain(el.domainName.value) : "",
        manutencao: el.maintenance.checked,
        aceite: el.accept.checked
      }).then(function (r) {
        if (r === "fallback") { completo = false; enviarSimples(); }
      });
    }).finally(function () {
      el.submit.disabled = false;
      el.submit.textContent = "Registrar pedido e ir para o pagamento";
    });
  });

  pay.querySelector("[data-whatsapp-order]").addEventListener("click", function (ev) {
    ev.preventDefault();
    if (pedidoAtual && window.BelezaWhatsApp) window.BelezaWhatsApp.open(mensagemWhatsapp(pedidoAtual), ev.currentTarget);
  });

  pay.querySelector("[data-edit-order]").addEventListener("click", function () {
    // Alterar depois de registrado = pedido novo (o anterior fica sem pagamento)
    token = novoToken();
    pedidoAtual = null;
    pay.hidden = true;
    form.hidden = false;
    el.name.focus();
  });

  // ---------- Início ----------

  el.submit.disabled = true;
  update();
  Promise.all([
    import("/assets/data/catalogo.js?v=20261208b"),
    fetchJson("/api/status", {}, 5000)
  ]).then(function (res) {
    catalogo = res[0].default;
    completo = Boolean(res[1].ok && res[1].data && res[1].data.pedidos);
    form.setAttribute("data-modo", completo ? "completo" : "simples");
    preencherCatalogo();
    update();
    el.submit.disabled = false;
  }).catch(function () {
    erroGeral("Não foi possível carregar os preços. Recarregue a página ou fale com a gente no WhatsApp.");
  });
})();
