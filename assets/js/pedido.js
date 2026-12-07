/*
 * BelezaPronta — página do pedido (/pedido/?id=BP-...&t=...).
 * Mostra "Pagamento confirmado" SOMENTE quando o servidor diz "pago", o que
 * só acontece depois do webhook do Asaas. O retorno do Asaas
 * (&retorno=sucesso) não basta: enquanto isso, mostra "aguardando".
 */
(function () {
  "use strict";

  var q = new URLSearchParams(location.search);
  var id = (q.get("id") || "").toUpperCase();
  var token = q.get("t") || "";
  var retorno = q.get("retorno") || "";

  // Sem parâmetros: tenta o último pedido deste aparelho
  var doAparelho = false;
  if (!id || !token) {
    try {
      var salvo = JSON.parse(window.localStorage.getItem("bp:ultimo-pedido") || "null");
      if (salvo && salvo.id && salvo.t) { id = salvo.id; token = salvo.t; doAparelho = true; }
    } catch (e) { /* sem armazenamento */ }
  }
  function lembrar(ok) {
    try {
      if (ok) window.localStorage.setItem("bp:ultimo-pedido", JSON.stringify({ id: id, t: token }));
      else if (doAparelho) window.localStorage.removeItem("bp:ultimo-pedido");
    } catch (e) { /* sem armazenamento */ }
  }

  var $ = function (s) { return document.querySelector(s); };
  var titulo = $("[data-titulo]");
  var card = $("[data-card]");
  var badge = $("[data-badge]");
  var texto = $("[data-texto]");
  var pagar = $("[data-pagar]");
  var material = $("[data-material]");
  var erro = $("[data-erro]");
  var passos = $("[data-passos]");
  var tentativas = 0;
  var atual = null;

  function money(v) { return "R$ " + Number(v).toFixed(2).replace(".", ","); }

  function falha(msg) {
    titulo.textContent = "Não encontramos o pedido";
    card.hidden = true;
    erro.hidden = false;
    erro.textContent = msg;
    $("[data-novo]").hidden = false;
  }

  var ESTADOS = {
    pago: {
      titulo: "Pagamento confirmado",
      badge: "Confirmado pelo Asaas",
      classe: "is-ok",
      texto: "Recebemos a confirmação do pagamento. Agora envie as fotos e as informações do seu negócio para começarmos."
    },
    aguardando_pagamento: {
      titulo: "Pedido registrado",
      badge: "Aguardando pagamento",
      classe: "is-warn",
      texto: "Ainda não recebemos a confirmação do pagamento."
    },
    expirado: {
      titulo: "O prazo para pagar terminou",
      badge: "Pagamento não concluído",
      classe: "is-bad",
      texto: "O link de pagamento expirou antes da confirmação. Faça um novo pedido ou fale com a gente no WhatsApp."
    },
    cancelado: {
      titulo: "Pagamento cancelado",
      badge: "Pagamento não concluído",
      classe: "is-bad",
      texto: "O pagamento foi cancelado. Se foi engano, faça um novo pedido ou fale com a gente."
    },
    reembolsado: {
      titulo: "Pedido reembolsado",
      badge: "Reembolsado",
      classe: "is-bad",
      texto: "O valor deste pedido foi devolvido."
    }
  };

  var ETAPAS = {
    material_pendente: { titulo: "Envie suas fotos e informações", texto: "Com o material, você já vê a prévia da sua página." },
    material_recebido: { titulo: "Sua prévia está pronta", texto: "Veja a prévia. Se gostar, aprove; se quiser mudar algo, peça ajustes pelo WhatsApp ou envie o material de novo." },
    aprovado: { titulo: "Aguardando publicação", texto: "Você aprovou a prévia. Agora vamos publicar a sua página e avisar pelo WhatsApp." },
    publicado: { titulo: "Sua página está no ar", texto: "Pronto! Compartilhe o link no Instagram e no WhatsApp." }
  };

  function etapas(p) {
    var lista = $("[data-etapas]");
    lista.hidden = false;
    // Passo atual de cada etapa (4 = tudo concluído)
    var atualIdx = { material_pendente: 0, material_recebido: 1, aprovado: 3, publicado: 4 }[p.etapa] || 0;
    var passos = { material: 0, previa: 1, aprovado: 2, publicado: 3 };
    lista.querySelectorAll("[data-passo]").forEach(function (li) {
      var idx = passos[li.getAttribute("data-passo")];
      li.className = idx < atualIdx ? "is-feito" : idx === atualIdx ? "is-atual" : "";
      if (idx === atualIdx) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current");
    });
  }

  function mostrarCortesia(p) {
    var e = ETAPAS[p.etapa] || ETAPAS.material_pendente;
    titulo.textContent = e.titulo;
    badge.textContent = "Cortesia — sem cobrança";
    badge.className = "order__badge is-ok";
    texto.textContent = e.texto;
    etapas(p);
  }

  function mostrar(p) {
    atual = p;
    if (p.tipo === "cortesia") { mostrarComum(p); mostrarCortesia(p); return; }
    var e = ESTADOS[p.status] || ESTADOS.aguardando_pagamento;
    titulo.textContent = e.titulo;
    badge.textContent = e.badge;
    badge.className = "order__badge " + e.classe;

    mostrarComum(p);
    var t = e.texto;
    if (p.status === "pago") {
      etapas(p);
      var et = ETAPAS[p.etapa];
      if (et && p.etapa !== "material_pendente") { titulo.textContent = et.titulo; t = et.texto; }
    }
    if (p.status === "aguardando_pagamento") {
      if (retorno === "sucesso") t += " Se você acabou de pagar, aguarde: a confirmação do Asaas pode levar alguns minutos (no cartão, às vezes passa por análise).";
      else if (p.linkPagamento) t += " Se ainda não pagou, use o botão abaixo.";
      if (p.modoPagamento === "link") t += " Fale com a equipe pelo WhatsApp para receber a cobrança identificada.";
    }
    texto.textContent = t;

    pagar.hidden = !(p.status === "aguardando_pagamento" && p.linkPagamento && retorno !== "sucesso");
    if (!pagar.hidden) pagar.href = p.linkPagamento;
    if (p.status === "expirado" || p.status === "cancelado" || p.status === "reembolsado") {
      material.hidden = true;
      $("[data-ver-previa]").hidden = true;
    }
    passos.hidden = p.status !== "pago" && p.status !== "aguardando_pagamento";
  }

  function mostrarComum(p) {
    atual = p;
    $("[data-id]").textContent = p.id;
    $("[data-total]").textContent = p.tipo === "cortesia" ? "Cortesia (R$ 0,00)" : money(p.total);
    $("[data-row-dominio]").hidden = !p.dominio;
    if (p.dominio) {
      var nomes = p.extensao === "ambos" ? p.dominio + ".com.br e " + p.dominio + ".com" : p.dominio + p.extensao;
      $("[data-dominio]").textContent = nomes + (p.dominioStatus === "verificacao_solicitada" ? " (aguardando verificação)" : "");
    }
    var temPrevia = p.etapa === "material_recebido" || p.etapa === "aprovado" || p.etapa === "publicado";
    var previa = $("[data-ver-previa]");
    previa.hidden = !temPrevia || (p.etapa === "publicado" && !p.podeEditar);
    previa.href = "/previa/?id=" + encodeURIComponent(p.id) + "&t=" + encodeURIComponent(token);
    material.hidden = !p.podeEditar;
    material.textContent = p.etapa === "material_pendente" ? "Enviar fotos e informações"
      : p.etapa === "publicado" ? "Editar meu site" : "Trocar fotos ou textos";
    material.className = "btn btn-block " + (p.etapa === "material_pendente" ? "btn-primary" : "btn-outline");
    material.href = "/enviar-material/?pedido=" + encodeURIComponent(p.id) + "&t=" + encodeURIComponent(token);
    var pub = $("[data-publicada]");
    pub.hidden = !(p.etapa === "publicado" && p.urlPublicada);
    if (!pub.hidden) { pub.href = p.urlPublicada; pub.textContent = "Abrir minha página"; }
    $("[data-dominio-nota]").hidden = p.tipo !== "cortesia" || p.etapa === "material_pendente";
    passos.hidden = p.tipo === "cortesia";
    var guardar = $("[data-guardar-link]");
    var link = location.origin + "/pedido/?id=" + encodeURIComponent(p.id) + "&t=" + encodeURIComponent(token);
    guardar.href = "https://wa.me/?text=" + encodeURIComponent(
      "Meu pedido BelezaPronta " + p.id + " — acompanhar, enviar fotos e ver a prévia: " + link);
    guardar.hidden = p.etapa === "publicado";
    card.hidden = false;
  }

  function consultar() {
    tentativas++;
    fetch("/api/pedidos/" + encodeURIComponent(id) + "?t=" + encodeURIComponent(token), { cache: "no-store" })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, status: r.status, d: d }; }); })
      .then(function (r) {
        if (r.ok && r.d && r.d.pedido) {
          lembrar(true); // o link que funcionou fica salvo neste aparelho
          mostrar(r.d.pedido);
          // Logo depois do pagamento, confere de novo por alguns minutos
          if (r.d.pedido.status === "aguardando_pagamento" && tentativas < 40) setTimeout(consultar, tentativas < 12 ? 5000 : 15000);
        } else if (r.status === 503) {
          falha("O acompanhamento online ainda não está ativo. Fale com a gente no WhatsApp com o número do seu pedido: " + id + ".");
          $("[data-novo]").hidden = true;
        } else {
          lembrar(false);
          $("[data-entrar-link]").hidden = false;
          falha("Este link não vale mais (um link novo foi gerado) ou está incompleto. Peça o link atualizado à BelezaPronta pelo WhatsApp.");
        }
      })
      .catch(function () {
        if (tentativas < 3) setTimeout(consultar, 3000);
        else falha("Sem conexão. Verifique a internet e recarregue a página.");
      });
  }

  document.querySelector("[data-whatsapp-pedido]").addEventListener("click", function (ev) {
    ev.preventDefault();
    var msg = "Olá! Quero falar sobre o meu pedido " + (atual ? atual.id : id) + " na BelezaPronta.";
    if (window.BelezaWhatsApp) window.BelezaWhatsApp.open(msg, ev.currentTarget);
  });

  if (!/^BP-[A-Z0-9]{8}$/.test(id) || !/^[a-f0-9]{48}$/.test(token)) {
    falha("Abra esta página pelo link que aparece depois do pedido.");
  } else {
    consultar();
  }
})();
