/*
 * BelezaPronta — prévia automática (/previa/?id=BP-...&t=...).
 * Monta a página com o modelo escolhido e o último material enviado.
 * A cliente aprova aqui; depois disso o pedido fica "Aguardando publicação".
 * Modo painel: /previa/?id=BP-...&admin=1 (senha do painel nesta aba).
 */
(function () {
  "use strict";
  var $ = function (s) { return document.querySelector(s); };
  var q = new URLSearchParams(location.search);
  var id = (q.get("id") || "").toUpperCase();
  var token = q.get("t") || "";
  var admin = q.get("admin") === "1";
  var senha = "";
  try { senha = window.sessionStorage.getItem("bp:admin") || ""; } catch (e) { /* sem armazenamento */ }

  var MODELOS = {
    manicure: { classe: "demo--manicure", kicker: "Manicure & Nail Designer" },
    lash: { classe: "demo--lash", kicker: "Lash Designer" },
    salao: { classe: "demo--salao", kicker: "Salão de beleza" }
  };
  var pedido = null;
  var whatsappNegocio = "";

  function el(tag, classe, texto) {
    var n = document.createElement(tag);
    if (classe) n.className = classe;
    if (texto != null) n.textContent = texto;
    return n;
  }

  function mensagem(titulo, texto, link) {
    $("[data-msg]").hidden = false;
    $("[data-msg-titulo]").textContent = titulo;
    $("[data-msg-texto]").textContent = texto || "";
    var a = $("[data-msg-link]");
    if (link) a.href = link; else a.hidden = true;
  }

  function linkPedido() {
    return "/pedido/?id=" + encodeURIComponent(id) + "&t=" + encodeURIComponent(token);
  }

  function telefone(d) {
    return d.length === 11 ? "(" + d.slice(0, 2) + ") " + d.slice(2, 7) + "-" + d.slice(7)
      : "(" + d.slice(0, 2) + ") " + d.slice(2, 6) + "-" + d.slice(6);
  }

  function montar(dados) {
    pedido = dados.pedido;
    var m = dados.material;
    var modelo = MODELOS[pedido.modelo] || MODELOS.manicure;
    document.body.classList.remove("demo--manicure");
    document.body.classList.add(modelo.classe);
    document.title = m.negocio + " — prévia | BelezaPronta";
    whatsappNegocio = m.whatsapp || "";

    $("[data-negocio-logo]").textContent = m.negocio;
    $("[data-negocio]").textContent = m.negocio;
    $("[data-kicker]").textContent = modelo.kicker;
    $("[data-apresentacao]").textContent = m.apresentacao || "Atendimento com hora marcada. Agende pelo WhatsApp.";

    var fotos = dados.fotos || [];
    if (fotos[0]) {
      $("[data-hero-img]").src = fotos[0];
      $("[data-hero-foto]").hidden = false;
    }
    var galeria = $("[data-galeria]");
    fotos.slice(1).forEach(function (src, i) {
      var img = el("img");
      img.src = src;
      img.width = 800; img.height = 800;
      img.loading = "lazy";
      img.alt = "Trabalho " + (i + 2) + " de " + m.negocio;
      galeria.appendChild(img);
    });
    $("[data-galeria-secao]").hidden = fotos.length < 2;

    var lista = $("[data-servicos]");
    (m.servicos || []).forEach(function (s) {
      var art = el("article", "d-service");
      art.appendChild(el("h3", null, s.nome));
      var partes = String(s.detalhe || "").split(" · ");
      var preco = partes.filter(function (p) { return /R\$|\d/.test(p) && /R\$/.test(p); })[0] || "";
      var resto = partes.filter(function (p) { return p && p !== preco; }).join(" · ");
      art.appendChild(el("span", "d-service__price", preco));
      if (resto) {
        var pe = el("div", "d-service__foot");
        pe.appendChild(el("span", "d-service__time", resto));
        art.appendChild(pe);
      }
      lista.appendChild(art);
    });

    var info = $("[data-info]");
    function item(titulo, valor) {
      if (!valor) return;
      var li = el("li");
      var d = el("div");
      d.appendChild(el("strong", null, titulo));
      d.appendChild(el("span", null, valor));
      li.appendChild(d);
      info.appendChild(li);
    }
    item("Endereço", m.endereco);
    item("WhatsApp", whatsappNegocio ? telefone(whatsappNegocio) : "");
    item("Horário de atendimento", m.horarios);
    item("Instagram", m.instagram ? "@" + m.instagram : "");

    $("[data-pagina]").hidden = false;
    barra();
  }

  function barra() {
    var b = $("[data-barra]");
    if (admin) {
      b.hidden = false;
      $("[data-barra-texto]").textContent = "Modo painel: " + pedido.id + " — etapa " + pedido.etapa + ".";
      $("[data-aprovar]").hidden = true;
      $("[data-ajustes]").hidden = true;
      $("[data-pedido-link]").href = "/admin/";
      $("[data-pedido-link]").textContent = "Voltar ao painel";
      return;
    }
    b.hidden = false;
    $("[data-pedido-link]").href = linkPedido();
    var trocar = $("[data-trocar]");
    trocar.href = "/enviar-material/?pedido=" + encodeURIComponent(id) + "&t=" + encodeURIComponent(token);
    trocar.hidden = pedido.etapa === "aprovado" || pedido.etapa === "publicado";
    var aprovar = $("[data-aprovar]");
    if (pedido.etapa === "aprovado") {
      $("[data-barra-texto]").textContent = "Você aprovou esta prévia. Aguardando publicação.";
      aprovar.hidden = true;
    } else if (pedido.etapa === "publicado") {
      $("[data-barra-texto]").textContent = "Sua página já foi publicada.";
      aprovar.hidden = true;
    } else if (pedido.tipo !== "cortesia" && pedido.status !== "pago") {
      $("[data-barra-texto]").textContent = "A aprovação fica disponível depois da confirmação do pagamento.";
      aprovar.disabled = true;
    }
  }

  // Botões de agendamento: na prévia não abrem o WhatsApp da cliente.
  document.addEventListener("click", function (ev) {
    var a = ev.target.closest ? ev.target.closest("[data-agendar]") : null;
    if (!a) return;
    ev.preventDefault();
    $("[data-aviso-agendar]").textContent = whatsappNegocio
      ? "Na página publicada, este botão abre o WhatsApp " + telefone(whatsappNegocio) + " com a mensagem de agendamento."
      : "Na página publicada, este botão abre o seu WhatsApp. Informe o número no envio de material.";
    var contato = document.getElementById("contato");
    if (contato) contato.scrollIntoView({ block: "start" });
  });

  $("[data-ajustes]").addEventListener("click", function (ev) {
    ev.preventDefault();
    var msg = "Olá! Vi a prévia da minha página (pedido " + id + ") e quero pedir estes ajustes: ";
    if (window.BelezaWhatsApp) window.BelezaWhatsApp.open(msg, ev.currentTarget);
  });

  $("[data-aprovar]").addEventListener("click", function () {
    var botao = $("[data-aprovar]");
    botao.disabled = true;
    $("[data-barra-texto]").textContent = "Enviando aprovação…";
    fetch("/api/pedidos/" + encodeURIComponent(id) + "/aprovar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ t: token })
    }).then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (r) {
        if (!r.ok) throw new Error(r.d.error || "");
        pedido = r.d.pedido;
        $("[data-barra-texto]").textContent = "Prévia aprovada! Agora sua página está aguardando publicação.";
        botao.hidden = true;
        $("[data-trocar]").hidden = true;
      })
      .catch(function (e) {
        $("[data-barra-texto]").textContent = e.message || "Não foi possível aprovar agora. Tente de novo.";
        botao.disabled = false;
      });
  });

  // ---------- Início ----------

  if (!/^BP-[A-Z0-9]{8}$/.test(id) || (!admin && !/^[a-f0-9]{48}$/.test(token))) {
    mensagem("Link incompleto", "Abra a prévia pelo botão da página do seu pedido.", null);
    return;
  }
  var url = admin ? "/api/admin/pedidos/" + encodeURIComponent(id) + "/previa"
    : "/api/pedidos/" + encodeURIComponent(id) + "/previa?t=" + encodeURIComponent(token);
  var headers = admin ? { Authorization: "Bearer " + senha } : {};
  fetch(url, { cache: "no-store", headers: headers })
    .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, status: r.status, d: d }; }); })
    .then(function (r) {
      if (r.ok && r.d.semMaterial) {
        mensagem("A prévia aparece depois do envio", "Envie as fotos e informações da sua página para ver a prévia.",
          admin ? "/admin/" : "/enviar-material/?pedido=" + encodeURIComponent(id) + "&t=" + encodeURIComponent(token));
        return;
      }
      if (!r.ok) {
        mensagem("Não foi possível abrir a prévia", r.d.error || "Confira o link.", admin ? "/admin/" : linkPedido());
        return;
      }
      montar(r.d);
    })
    .catch(function () { mensagem("Sem conexão", "Verifique a internet e recarregue a página.", null); });
})();
