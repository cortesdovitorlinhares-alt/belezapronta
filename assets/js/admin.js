/*
 * BelezaPronta — painel interno (/admin/).
 * A senha (ADMIN_TOKEN) fica só nesta aba (sessionStorage) e vai no
 * cabeçalho Authorization. Tudo é conferido no servidor.
 */
(function () {
  "use strict";
  var $ = function (s) { return document.querySelector(s); };
  var senha = "";
  try { senha = window.sessionStorage.getItem("bp:admin") || ""; } catch (e) { /* sem armazenamento */ }

  var ETAPA = {
    material_pendente: "Aguardando material",
    material_recebido: "Prévia pronta",
    aprovado: "Aprovada — publicar",
    publicado: "Publicada"
  };

  function api(caminho, opcoes) {
    var o = opcoes || {};
    o.headers = Object.assign({ Authorization: "Bearer " + senha, "Content-Type": "application/json" }, o.headers || {});
    o.cache = "no-store";
    return fetch(caminho, o).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, d: d }; });
    });
  }

  function el(tag, classe, texto) {
    var n = document.createElement(tag);
    if (classe) n.className = classe;
    if (texto != null) n.textContent = texto;
    return n;
  }

  function entrar(s) {
    senha = s;
    return api("/api/admin/pedidos").then(function (r) {
      if (!r.ok) {
        $("[data-login-erro]").textContent = r.d.error || "Não foi possível entrar.";
        return;
      }
      try { window.sessionStorage.setItem("bp:admin", senha); } catch (e) { /* ok */ }
      $("[data-login]").hidden = true;
      $("[data-painel]").hidden = false;
      $("[data-sair]").hidden = false;
      listar(r.d.pedidos);
    });
  }

  function listar(pedidos) {
    var box = $("[data-pedidos]");
    box.textContent = "";
    if (!pedidos.length) { box.textContent = "Nenhum pedido ainda."; return; }
    pedidos.forEach(function (p) {
      var card = el("article", "admin-pedido");
      var topo = el("p", "admin-pedido__topo");
      topo.appendChild(el("strong", null, p.id));
      topo.appendChild(el("span", "order__badge " + (p.etapa === "aprovado" ? "is-warn" : p.etapa === "publicado" ? "is-ok" : ""),
        (p.tipo === "cortesia" ? "Cortesia · " : (p.status === "pago" ? "Pago · " : "Pagamento: " + p.status + " · ")) + (ETAPA[p.etapa] || p.etapa)));
      card.appendChild(topo);
      card.appendChild(el("p", null, p.nome + " — " + p.negocio + " — WhatsApp " + p.whatsapp));
      var det = "Criado em " + new Date(p.criado_em).toLocaleString("pt-BR") + " · modelo " + (p.modelo || "—") + " · materiais: " + p.materiais;
      if (p.dominio_nome) det += " · domínio: " + p.dominio_nome + (p.extensao === "ambos" ? " (.com.br e .com)" : p.extensao) + " (" + p.dominio_status + ")";
      card.appendChild(el("p", "admin-pedido__det", det));
      if (p.url_publicada) {
        var a = el("a", null, p.url_publicada);
        a.href = p.url_publicada; a.target = "_blank"; a.rel = "noopener noreferrer";
        card.appendChild(a);
      }
      var acoes = el("div", "admin-pedido__acoes");
      var novo = el("button", "btn btn-outline", "Gerar novo link para a cliente");
      novo.type = "button";
      var novoMsg = el("p", "admin-pedido__det");
      novo.addEventListener("click", function () {
        novo.disabled = true;
        api("/api/admin/pedidos/" + encodeURIComponent(p.id) + "/novo-link", { method: "POST", body: "{}" })
          .then(function (r) {
            novo.disabled = false;
            if (!r.ok) { novoMsg.textContent = r.d.error || "Não foi possível gerar."; return; }
            novoMsg.textContent = "Link novo (o antigo deixou de valer): ";
            var zap = el("a", null, "enviar no WhatsApp dela");
            zap.href = "https://wa.me/55" + p.whatsapp + "?text=" + encodeURIComponent("Oi! Aqui está o link do seu pedido na BelezaPronta: " + r.d.link);
            zap.target = "_blank"; zap.rel = "noopener noreferrer";
            novoMsg.appendChild(zap);
            novoMsg.appendChild(document.createTextNode(" · " + r.d.link));
          });
      });
      if (p.materiais > 0) {
        var ver = el("a", "btn btn-outline", "Ver prévia");
        ver.href = "/previa/?id=" + encodeURIComponent(p.id) + "&admin=1";
        acoes.appendChild(ver);
      }
      if (p.tipo !== "cortesia" && (p.status === "aguardando_pagamento" || p.status === "expirado")) {
        var valor = "R$ " + (p.total_centavos / 100).toFixed(2).replace(".", ",");
        var pagoBtn = el("button", "btn btn-outline", "Marcar como pago (" + valor + ")");
        pagoBtn.type = "button";
        var pagoMsg = el("p", "field__error");
        var armado = false;
        pagoBtn.addEventListener("click", function () {
          // Dois toques: o primeiro só pede confirmação (sem janela pop-up)
          if (!armado) {
            armado = true;
            pagoBtn.textContent = "Confirmar: já vi " + valor + " no Asaas";
            pagoMsg.textContent = "Confira no app do Asaas antes. Isso libera a aprovação da prévia para a cliente.";
            return;
          }
          pagoBtn.disabled = true;
          api("/api/admin/pedidos/" + encodeURIComponent(p.id) + "/pago", { method: "POST", body: "{}" })
            .then(function (r) {
              pagoBtn.disabled = false;
              if (!r.ok) { pagoMsg.textContent = r.d.error || "Não foi possível marcar."; return; }
              atualizar();
            });
        });
        acoes.appendChild(pagoBtn);
        acoes.appendChild(pagoMsg);
      }
      if (p.etapa === "aprovado" || p.etapa === "publicado") {
        var f = el("form", "admin-publicar");
        var lab = el("label", null, "Endereço (deixe vazio para o automático /s/nome-do-negócio)");
        var inp = el("input");
        inp.type = "url"; inp.placeholder = "vazio = automático";
        inp.id = "url-" + p.id; lab.htmlFor = inp.id;
        if (p.url_publicada) inp.value = p.url_publicada;
        var btn = el("button", "btn btn-primary", p.etapa === "publicado" ? "Atualizar endereço" : "Publicar site");
        btn.type = "submit";
        var msg = el("p", "field__error");
        f.appendChild(lab); f.appendChild(inp); f.appendChild(btn); f.appendChild(msg);
        f.addEventListener("submit", function (ev) {
          ev.preventDefault();
          btn.disabled = true;
          api("/api/admin/pedidos/" + encodeURIComponent(p.id) + "/publicar", { method: "POST", body: JSON.stringify({ url: inp.value.trim() }) })
            .then(function (r) {
              btn.disabled = false;
              if (!r.ok) { msg.textContent = r.d.error || "Não foi possível salvar."; return; }
              atualizar();
            });
        });
        acoes.appendChild(f);
      }
      if (p.etapa === "publicado") {
        var ate = p.edicao_ate && new Date(p.edicao_ate) > new Date() ? new Date(p.edicao_ate) : null;
        card.appendChild(el("p", "admin-pedido__det", ate
          ? "Edição pela cliente liberada até " + ate.toLocaleDateString("pt-BR") + " (manutenção em dia)."
          : "Edição pela cliente bloqueada (sem manutenção ativa)."));
        var lib = el("button", "btn btn-outline", ate ? "Mensalidade paga: +30 dias de edição" : "Liberar edição por 30 dias");
        lib.type = "button";
        var libMsg = el("p", "field__error");
        lib.addEventListener("click", function () {
          lib.disabled = true;
          api("/api/admin/pedidos/" + encodeURIComponent(p.id) + "/edicao", { method: "POST", body: JSON.stringify({ dias: 30 }) })
            .then(function (r) {
              lib.disabled = false;
              if (!r.ok) { libMsg.textContent = r.d.error || "Não foi possível liberar."; return; }
              atualizar();
            });
        });
        acoes.appendChild(lib);
        if (ate) {
          var bloq = el("button", "btn btn-outline", "Encerrar edição");
          bloq.type = "button";
          bloq.addEventListener("click", function () {
            api("/api/admin/pedidos/" + encodeURIComponent(p.id) + "/edicao", { method: "POST", body: JSON.stringify({ dias: 0 }) }).then(atualizar);
          });
          acoes.appendChild(bloq);
        }
        acoes.appendChild(libMsg);
      }
      acoes.appendChild(novo);
      acoes.appendChild(novoMsg);
      card.appendChild(acoes);
      box.appendChild(card);
    });
  }

  function atualizar() {
    api("/api/admin/pedidos").then(function (r) {
      if (r.ok) listar(r.d.pedidos);
      else $("[data-pedidos]").textContent = r.d.error || "Erro ao carregar.";
    });
  }

  $("[data-login]").addEventListener("submit", function (ev) {
    ev.preventDefault();
    $("[data-login-erro]").textContent = "";
    entrar($("#senha").value);
  });

  $("[data-sair]").addEventListener("click", function () {
    try { window.sessionStorage.removeItem("bp:admin"); } catch (e) { /* ok */ }
    location.reload();
  });

  $("[data-atualizar]").addEventListener("click", atualizar);

  var ultimoLink = "";
  $("[data-convite]").addEventListener("submit", function (ev) {
    ev.preventDefault();
    $("[data-convite-erro]").textContent = "";
    api("/api/admin/convites", { method: "POST", body: JSON.stringify({ rotulo: $("#rotulo").value.trim() }) })
      .then(function (r) {
        if (!r.ok) { $("[data-convite-erro]").textContent = r.d.error || "Não foi possível criar."; return; }
        ultimoLink = r.d.link;
        $("[data-convite-link]").textContent = r.d.link;
        $("[data-convite-pronto]").hidden = false;
      });
  });

  $("[data-copiar]").addEventListener("click", function (ev) {
    var b = ev.currentTarget;
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(ultimoLink).then(function () { b.textContent = "Copiado!"; });
    }
  });

  $("[data-enviar-whats]").addEventListener("click", function (ev) {
    ev.preventDefault();
    var texto = "Oi! Preparei um presente: sua página profissional na BelezaPronta, sem custo. " +
      "Abra este link, escolha o modelo, envie suas fotos e aprove a prévia: " + ultimoLink;
    window.open("https://wa.me/?text=" + encodeURIComponent(texto), "_blank", "noopener,noreferrer");
  });

  if (senha) entrar(senha);
})();
