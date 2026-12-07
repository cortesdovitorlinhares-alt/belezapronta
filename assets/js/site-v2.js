/*
 * BelezaPronta — proposta de novo visual (/s2/<endereço>).
 * O previa.js monta o conteúdo (mesmos dados do site publicado);
 * este arquivo só acrescenta os efeitos do visual novo.
 */
(function () {
  "use strict";
  var $ = function (s) { return document.querySelector(s); };
  var calmo = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function el(tag, classe, texto) {
    var n = document.createElement(tag);
    if (classe) n.className = classe;
    if (texto != null) n.textContent = texto;
    return n;
  }

  function quandoPronto(fn) {
    var pagina = $("[data-pagina]");
    if (!pagina) return;
    if (!pagina.hidden) { fn(); return; }
    var obs = new MutationObserver(function () {
      if (!pagina.hidden) { obs.disconnect(); fn(); }
    });
    obs.observe(pagina, { attributes: true, attributeFilter: ["hidden"] });
  }

  function textoInfo(titulo) {
    var achado = "";
    document.querySelectorAll("[data-info] li").forEach(function (li) {
      var t = li.querySelector("strong"), v = li.querySelector("span");
      if (t && v && t.textContent === titulo) achado = v.textContent;
    });
    return achado;
  }

  function destaques() {
    var ul = $("[data-v2-destaques]");
    var servicos = document.querySelectorAll("[data-servicos] .d-service").length;
    var horario = textoInfo("Horário de atendimento");
    var itens = [
      [servicos ? String(servicos) : "", "serviços disponíveis"],
      ["WhatsApp", "agendamento rápido"],
      [horario, "horário de atendimento"]
    ];
    itens.forEach(function (it) {
      if (!it[0]) return;
      var li = el("li");
      li.appendChild(el("strong", null, it[0]));
      li.appendChild(el("span", null, it[1]));
      ul.appendChild(li);
    });
  }

  // Pares reais de antes e depois enviados para a proposta (arquivos em
  // /assets/img/proposta/). Sem par, o comparador vira demonstração: o
  // "antes" é a mesma foto do portfólio em tons de cinza.
  var PARES = {
    // "estudio-nay-linhares": { antes: "/assets/img/proposta/nay-antes.jpg", depois: "/assets/img/proposta/nay-depois.jpg" }
  };

  function comparador() {
    var slug = (location.pathname.split("/")[2] || "").toLowerCase();
    var par = PARES[slug];
    var fotos = Array.prototype.map.call(document.querySelectorAll("[data-hero-foto] img"), function (i) { return i.src; })
      .filter(function (s) { return s && s.indexOf("/api/sites/") !== -1; });
    if (!par && !fotos.length) return;
    var src = par ? par.depois : (fotos[1] || fotos[0]);
    var box = $("[data-v2-comparador]");
    var depois = el("img"); depois.src = src; depois.alt = par ? "Depois do procedimento" : "Depois do procedimento (exemplo)"; depois.width = 800; depois.height = 1000;
    var antes = el("img", "v2-comparador__antes" + (par ? " is-real" : "")); antes.src = par ? par.antes : src; antes.alt = par ? "Antes do procedimento" : ""; antes.width = 800; antes.height = 1000;
    if (par) { var aviso = $(".v2-aviso"); if (aviso) aviso.hidden = true; }
    var range = el("input");
    range.type = "range"; range.min = "0"; range.max = "100"; range.value = "50";
    range.setAttribute("aria-label", "Mover a divisão entre antes e depois");
    var linha = el("span", "v2-comparador__linha");
    box.appendChild(depois);
    box.appendChild(antes);
    box.appendChild(el("span", "v2-comparador__rotulo v2-comparador__rotulo--antes", "Antes"));
    box.appendChild(el("span", "v2-comparador__rotulo v2-comparador__rotulo--depois", "Depois"));
    box.appendChild(range);
    box.appendChild(linha);
    function mover() { box.style.setProperty("--v2-pos", range.value + "%"); }
    range.addEventListener("input", mover);
    mover();
    $("[data-v2-ad]").hidden = false;
  }

  function mapa() {
    var endereco = textoInfo("Endereço");
    if (!endereco) return;
    var p = $("[data-v2-mapa]");
    var a = el("a", "btn d-btn d-btn--sm d-btn--ghost", "Ver no mapa");
    a.href = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(endereco + ", Fortaleza - CE");
    a.target = "_blank"; a.rel = "noopener noreferrer";
    p.appendChild(a);
    p.hidden = false;
  }

  function rolagem() {
    var header = $("[data-v2-header]");
    var barra = $("[data-v2-barra]");
    var contato = $("#contato");
    function aoRolar() {
      var y = window.scrollY;
      header.classList.toggle("is-solido", y > 40);
      if (barra) {
        var noContato = contato && contato.getBoundingClientRect().top < window.innerHeight * .8;
        barra.hidden = false;
        barra.classList.toggle("is-visivel", y > window.innerHeight * .6 && !noContato);
      }
    }
    window.addEventListener("scroll", aoRolar, { passive: true });
    aoRolar();
  }

  function revelar() {
    var alvos = document.querySelectorAll(".v2-head, .v2-servicos .d-service, .v2-galeria img, .v2-passos__lista li, .v2-comparador");
    if (calmo || !("IntersectionObserver" in window)) return;
    var io = new IntersectionObserver(function (entradas) {
      entradas.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add("is-visivel"); io.unobserve(e.target); }
      });
    }, { rootMargin: "0px 0px -8% 0px" });
    alvos.forEach(function (n) { n.classList.add("v2-revelar"); io.observe(n); });
  }

  quandoPronto(function () {
    var titulo = $("[data-negocio]");
    if (titulo) document.title = titulo.textContent + " — novo visual (proposta)";
    destaques();
    comparador();
    mapa();
    rolagem();
    revelar();
  });
})();
