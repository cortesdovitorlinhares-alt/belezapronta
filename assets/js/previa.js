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

  function ehGrupo(lista, i) {
    var s = lista[i], prox = lista[i + 1];
    return Boolean(s && !s.detalhe && prox && prox.detalhe);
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
    $("[data-kicker]").hidden = true; // o nome do modelo não aparece no site da cliente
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
    var todos = m.servicos || [];
    todos.forEach(function (s, i) {
      // Item sem preço seguido de serviço com preço = título de grupo (ex.: "Cílios")
      if (ehGrupo(todos, i)) { lista.appendChild(el("h3", "d-services__grupo", s.nome)); return; }
      var art = el("article", "d-service");
      var fotoServ = s.foto && (dados.fotos || [])[s.foto - 1];
      if (fotoServ) {
        art.classList.add("d-service--foto");
        var im = el("img", "d-service__foto");
        im.src = fotoServ; im.alt = s.nome; im.width = 640; im.height = 480; im.loading = "lazy";
        art.appendChild(im);
      }
      art.appendChild(el("h3", null, s.nome));
      var partes = String(s.detalhe || "").split(" · ");
      var preco = partes.filter(function (p) { return /R\$|\d/.test(p) && /R\$/.test(p); })[0] || "";
      var resto = partes.filter(function (p) { return p && p !== preco; }).join(" · ");
      art.appendChild(el("span", "d-service__price", preco));
      // Rodapé do cartão: duração + "Agendar" (já escolhe o serviço no formulário)
      var pe = el("div", "d-service__foot");
      pe.appendChild(el("span", "d-service__time", resto));
      var bt = el("button", "btn d-btn d-btn--sm", "Agendar");
      bt.type = "button";
      bt.setAttribute("data-book", s.nome);
      pe.appendChild(bt);
      art.appendChild(pe);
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
    montarAgenda(m);
    ligarDireto(m.negocio);
    if (modoSite) { ligarAgendamento(m.negocio); return; }
    ultimoProtocolo = m.protocolo || "";
    barra();
  }

  // Link direto (sem formulário): botão flutuante e "Prefere falar direto?"
  function ligarDireto(negocio) {
    var link = whatsappNegocio ? "https://wa.me/55" + whatsappNegocio + "?text=" +
      encodeURIComponent("Olá, " + negocio + "! Vi seu site e quero agendar um horário.") : "";
    var fab = $("[data-fab-whatsapp]");
    if (fab && link && modoSite) { fab.href = link; fab.hidden = false; }
    var direto = $("[data-falar-direto]");
    if (!direto) return;
    if (!link && modoSite) { direto.parentNode.hidden = true; return; }
    if (modoSite) { direto.href = link; direto.target = "_blank"; direto.rel = "noopener noreferrer"; return; }
    direto.addEventListener("click", function (ev) {
      ev.preventDefault();
      var aviso = $("[data-agenda-aviso]");
      if (aviso) aviso.textContent = whatsappNegocio
        ? "Na página publicada, este link abre direto o WhatsApp " + telefone(whatsappNegocio) + ", sem preencher nada."
        : "Informe o WhatsApp de atendimento no envio de material para este link funcionar.";
    });
  }

  // No site publicado, os botões abrem o WhatsApp da profissional de verdade.
  function ligarAgendamento(negocio) {
    document.querySelectorAll("[data-agendar]").forEach(function (a) {
      if (!whatsappNegocio) { a.hidden = true; return; }
      if (!$("form[data-booking]").hidden) return; // há formulário: o botão leva até ele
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

  // Botões "Agendar": levam ao formulário de agendamento.
  document.addEventListener("click", function (ev) {
    var a = ev.target.closest ? ev.target.closest("[data-agendar]") : null;
    if (!a || a.target === "_blank") return;
    ev.preventDefault();
    var alvo = document.getElementById("agendar");
    if (!alvo || alvo.hidden) alvo = document.getElementById("contato");
    if (alvo) alvo.scrollIntoView({ block: "start", behavior: "smooth" });
  });

  // ---------- Formulário de agendamento (mesmo das demonstrações) ----------
  var DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

  function horarios(abre, fecha) {
    var a = /^(\d{2}):(\d{2})$/.exec(abre || ""), f = /^(\d{2}):(\d{2})$/.exec(fecha || "");
    if (!a || !f) return [];
    var ini = +a[1] * 60 + +a[2], fim = +f[1] * 60 + +f[2], lista = [];
    for (var m = ini; m + 60 <= fim; m += 60) lista.push((m / 60 < 10 ? "0" : "") + Math.floor(m / 60) + ":" + (m % 60 < 10 ? "0" : "") + (m % 60));
    return lista;
  }

  function resumoDias(dias) {
    if (dias.length === 7) return "Todos os dias";
    var seq = dias.every(function (d, i) { return i === 0 || d === dias[i - 1] + 1; });
    if (seq && dias.length > 2) return DIAS[dias[0]].replace(/^./, function (c) { return c.toUpperCase(); }) + " a " + DIAS[dias[dias.length - 1]];
    return dias.map(function (d) { return DIAS[d]; }).join(", ").replace(/^./, function (c) { return c.toUpperCase(); });
  }

  // Um intervalo simples no texto pode virar dois períodos de preferência.
  // Não inferimos dias nem disponibilidade real a partir do texto.
  function periodosDoHorario(texto) {
    var p = /^\s*(\d{1,2})(?:[hH]([0-5]\d)?|:([0-5]\d))\s*(?:às|as|até|[-–])\s*(\d{1,2})(?:[hH]([0-5]\d)?|:([0-5]\d))\s*$/i.exec(texto || "");
    if (!p || +p[1] >= 24 || +p[4] >= 24) return null;
    var ai = p[2] || p[3] || "00", fi = p[5] || p[6] || "00";
    var ini = +p[1] * 60 + +ai, fim = +p[4] * 60 + +fi;
    if (ini >= 720 || fim <= 720) return null;
    var abre = String(+p[1]).padStart(2, "0") + ":" + ai;
    var fecha = String(+p[4]).padStart(2, "0") + ":" + fi;
    return { abre: abre, fecha: fecha, lista: [abre + "–12:00", "12:00–" + fecha] };
  }

  function montarAgenda(m) {
    var form = $("form[data-booking]");
    if (!form || !window.BelezaAgenda) return;
    var servicos = (m.servicos || []).filter(function (s, i, todos) { return !ehGrupo(todos, i); }).map(function (s) { return s.nome; });
    if (!servicos.length || (modoSite && !whatsappNegocio)) {
      document.querySelectorAll("[data-book]").forEach(function (b) { b.hidden = true; });
      return;
    }
    var sel = form.querySelector("[name=servico]");
    servicos.forEach(function (n) { var o = el("option", null, n); o.value = n; sel.appendChild(o); });
    var ag = m.agenda || null;
    var lista = ag ? horarios(ag.abre, ag.fecha) : [];
    var periodos = periodosDoHorario(m.horarios);
    if (ag && ag.dias && ag.dias.length && lista.length) {
      if (periodos && periodos.abre === ag.abre && periodos.fecha === ag.fecha) {
        lista = periodos.lista;
        $("[data-agenda-rotulo]").textContent = "Período";
      }
      var fechados = [0, 1, 2, 3, 4, 5, 6].filter(function (d) { return ag.dias.indexOf(d) === -1; });
      form.setAttribute("data-closed", fechados.join(","));
      form.setAttribute("data-hours", lista.join(","));
      form.setAttribute("data-hours-sat", ag.dias.indexOf(6) === -1 ? "" : lista.join(","));
      $("[data-agenda-dica]").textContent = resumoDias(ag.dias.slice().sort());
    } else {
      // Não há dias estruturados: o dia e o período são só preferências.
      var opcoes = periodos ? periodos.lista.join(",") : "Manhã,Tarde,Noite";
      form.setAttribute("data-hours", opcoes);
      form.setAttribute("data-hours-sat", opcoes);
      $("[data-agenda-rotulo]").textContent = "Período";
      $("[data-agenda-dica]").textContent = "A profissional confirma o dia e o horário";
    }
    form.setAttribute("data-business", m.negocio || "");
    form.setAttribute("data-agenda-whatsapp", whatsappNegocio || "00000000000");
    if (!modoSite) form.setAttribute("data-modo", "previa");
    form.hidden = false;
    window.BelezaAgenda.iniciar(form);
  }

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
