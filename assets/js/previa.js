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
  // Modo site publicado: /s/<endereço> (mesma montagem, sem barra de aprovação)
  var modoSite = document.body.hasAttribute("data-site");
  var slug = modoSite ? (location.pathname.split("/")[2] || "").toLowerCase() : "";
  var senha = "";
  try { senha = window.sessionStorage.getItem("bp:admin") || ""; } catch (e) { /* sem armazenamento */ }

  var MODELOS = {
    manicure: { classe: "demo--manicure", kicker: "Manicure & Nail Designer" },
    lash: { classe: "demo--lash", kicker: "Lash Designer" },
    salao: { classe: "demo--salao", kicker: "Salão de beleza" }
  };
  var pedido = null;
  var ultimoProtocolo = "";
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
      if (fotos.length > 1) carrossel(fotos, m.negocio);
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
    if (modoSite) { ligarAgendamento(m.negocio); return; }
    ultimoProtocolo = m.protocolo || "";
    barra();
  }

  // No site publicado, os botões abrem o WhatsApp da profissional de verdade.
  function ligarAgendamento(negocio) {
    document.querySelectorAll("[data-agendar]").forEach(function (a) {
      if (!whatsappNegocio) { a.hidden = true; return; }
      a.href = "https://wa.me/55" + whatsappNegocio + "?text=" +
        encodeURIComponent("Olá! Vi o site " + negocio + " e quero agendar um horário.");
      a.target = "_blank"; a.rel = "noopener noreferrer";
    });
  }

  // Topo com as fotos se alternando (troca suave + leve zoom).
  function carrossel(fotos, negocio) {
    var fig = $("[data-hero-foto]");
    var primeira = $("[data-hero-img]");
    fig.classList.add("hero-carrossel");
    var imgs = [primeira];
    fotos.slice(1).forEach(function (src, i) {
      var img = el("img");
      img.src = src; img.width = 960; img.height = 600; img.loading = "lazy";
      img.alt = "Trabalho " + (i + 2) + " de " + negocio;
      fig.appendChild(img);
      imgs.push(img);
    });
    var pontos = el("div", "hero-carrossel__pontos");
    var botoes = imgs.map(function (_, i) {
      var b = el("button", "hero-carrossel__ponto");
      b.type = "button";
      b.setAttribute("aria-label", "Ver foto " + (i + 1));
      b.addEventListener("click", function () { mostrarFoto(i); reiniciar(); });
      pontos.appendChild(b);
      return b;
    });
    fig.appendChild(pontos);
    var atual = 0, timer = null;
    function mostrarFoto(i) {
      atual = (i + imgs.length) % imgs.length;
      imgs.forEach(function (img, j) { img.classList.toggle("is-ativa", j === atual); });
      botoes.forEach(function (b, j) { b.setAttribute("aria-current", j === atual ? "true" : "false"); });
    }
    var calmo = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    function reiniciar() {
      if (calmo) return;
      clearInterval(timer);
      timer = setInterval(function () { mostrarFoto(atual + 1); }, 4500);
    }
    // Arrastar para o lado troca a foto
    var x0 = null;
    fig.addEventListener("touchstart", function (e) { x0 = e.touches[0].clientX; }, { passive: true });
    fig.addEventListener("touchend", function (e) {
      if (x0 === null) return;
      var dx = e.changedTouches[0].clientX - x0; x0 = null;
      if (Math.abs(dx) > 40) { mostrarFoto(atual + (dx < 0 ? 1 : -1)); reiniciar(); }
    });
    mostrarFoto(0);
    reiniciar();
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
    trocar.hidden = !pedido.podeEditar;
    trocar.textContent = pedido.etapa === "publicado" ? "Editar meu site" : "Trocar fotos ou textos";
    var aprovar = $("[data-aprovar]");
    var publicarAlt = $("[data-publicar-alteracoes]");
    var pendentes = Boolean(ultimoProtocolo && pedido.materialPublicado && ultimoProtocolo !== pedido.materialPublicado);
    publicarAlt.hidden = true;
    $("[data-ajustes]").hidden = pedido.etapa === "publicado" && pedido.podeEditar;
    if (pedido.etapa === "aprovado" || pedido.etapa === "publicado") {
      aprovar.hidden = true;
      var noAr = pedido.etapa === "publicado";
      if (pendentes && pedido.podeEditar) {
        $("[data-barra-texto]").textContent = noAr
          ? "Esta versão tem alterações que ainda não estão no ar."
          : "Esta versão tem alterações. Publique para valer no seu site.";
        publicarAlt.hidden = false;
      } else if (noAr) {
        $("[data-barra-texto]").textContent = pedido.podeEditar
          ? "Esta é a versão que está no ar."
          : "Esta é a versão que está no ar. A edição faz parte da manutenção mensal.";
      } else {
        $("[data-barra-texto]").textContent = "Você aprovou esta prévia. Aguardando publicação.";
      }
    } else if (pedido.tipo !== "cortesia" && pedido.status !== "pago") {
      $("[data-barra-texto]").textContent = "A aprovação fica disponível depois da confirmação do pagamento.";
      aprovar.disabled = true;
    }
  }

  // Botões de agendamento: na prévia não abrem o WhatsApp da cliente.
  document.addEventListener("click", function (ev) {
    var a = ev.target.closest ? ev.target.closest("[data-agendar]") : null;
    if (!a || modoSite) return;
    ev.preventDefault();
    $("[data-aviso-agendar]").textContent = whatsappNegocio
      ? "Na página publicada, este botão abre o WhatsApp " + telefone(whatsappNegocio) + " com a mensagem de agendamento."
      : "Na página publicada, este botão abre o seu WhatsApp. Informe o número no envio de material.";
    var contato = document.getElementById("contato");
    if (contato) contato.scrollIntoView({ block: "start" });
  });

  function ao(sel, fn) { var n = $(sel); if (n) n.addEventListener("click", fn); }

  ao("[data-publicar-alteracoes]", function () {
    var botao = $("[data-publicar-alteracoes]");
    botao.disabled = true;
    $("[data-barra-texto]").textContent = "Publicando…";
    fetch("/api/pedidos/" + encodeURIComponent(id) + "/publicar-alteracoes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ t: token })
    }).then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (r) {
        botao.disabled = false;
        if (!r.ok) throw new Error(r.d.error || "");
        pedido = r.d.pedido;
        barra();
        $("[data-barra-texto]").textContent = pedido.etapa === "publicado"
          ? "Pronto! Seu site já está com as alterações." : "Alterações salvas. Elas entram no ar na publicação.";
      })
      .catch(function (e) {
        $("[data-barra-texto]").textContent = e.message || "Não foi possível publicar agora. Tente de novo.";
        botao.disabled = false;
      });
  });

  ao("[data-ajustes]", function (ev) {
    ev.preventDefault();
    var msg = "Olá! Vi a prévia da minha página (pedido " + id + ") e quero pedir estes ajustes: ";
    if (window.BelezaWhatsApp) window.BelezaWhatsApp.open(msg, ev.currentTarget);
  });

  ao("[data-aprovar]", function () {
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
        barra();
        $("[data-barra-texto]").textContent = "Prévia aprovada! Agora sua página está aguardando publicação.";
      })
      .catch(function (e) {
        $("[data-barra-texto]").textContent = e.message || "Não foi possível aprovar agora. Tente de novo.";
        botao.disabled = false;
      });
  });

  // ---------- Início ----------

  if (modoSite) {
    fetch("/api/sites/" + encodeURIComponent(slug), { cache: "no-cache" })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (r) {
        if (!r.ok) { mensagem("Página não encontrada", "Confira o endereço.", null); return; }
        montar(r.d);
      })
      .catch(function () { mensagem("Sem conexão", "Verifique a internet e recarregue a página.", null); });
    return;
  }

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
