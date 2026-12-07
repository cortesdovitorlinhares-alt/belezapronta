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
  var MAX_FOTOS = 12;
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

  // ---------- Serviços: lista com Adicionar/Remover ----------
  // Grava no campo de texto "servicos" (nome | preço | duração), que é o que vai ao servidor.
  var editor = document.querySelector("[data-servicos-editor]");
  var listaServ = document.querySelector("[data-servicos-lista]");
  var MAX_SERV = 30;

  function campo(rotulo, nome, valor, extra) {
    var lab = document.createElement("label");
    if (nome === "nome") lab.className = "servico-linha__nome";
    lab.appendChild(document.createTextNode(rotulo));
    var inp = document.createElement("input");
    inp.type = "text"; inp.value = valor || ""; inp.setAttribute("data-campo", nome);
    Object.keys(extra || {}).forEach(function (k) { inp.setAttribute(k, extra[k]); });
    inp.addEventListener("input", gravarServicos);
    lab.appendChild(inp);
    return lab;
  }

  function linhaServico(s) {
    var li = document.createElement("li");
    li.className = "servico-linha";
    li.appendChild(campo("Serviço", "nome", s.nome, { maxlength: "80", placeholder: "Ex.: Volume brasileiro" }));
    li.appendChild(campo("Preço", "preco", s.preco, { maxlength: "20", inputmode: "decimal", placeholder: "Ex.: 130,00" }));
    li.appendChild(campo("Duração (opcional)", "duracao", s.duracao, { maxlength: "30", placeholder: "Ex.: 2h" }));
    var labF = document.createElement("label");
    labF.appendChild(document.createTextNode("Foto (opcional)"));
    var selF = document.createElement("select");
    selF.setAttribute("data-campo", "foto");
    selF.setAttribute("data-valor", s.foto || "");
    labF.appendChild(selF);
    li.appendChild(labF);
    preencherOpcoesFoto(selF);
    var rm = document.createElement("button");
    rm.type = "button"; rm.className = "btn btn-outline servico-linha__remover"; rm.textContent = "Remover";
    rm.addEventListener("click", function () {
      li.remove();
      if (!listaServ.children.length) listaServ.appendChild(linhaServico({}));
      gravarServicos();
      var prox = listaServ.querySelector("input"); if (prox) prox.focus();
    });
    li.appendChild(rm);
    return li;
  }

  // Fotos disponíveis para os serviços: as já enviadas que ficaram + as novas escolhidas agora
  var fotosAtuais = []; // [{ chave, rotulo }]
  function opcoesFoto() {
    var ops = [];
    fotosAtuais.forEach(function (f, i) {
      var cb = form.querySelector('input[name=manter][value="' + f.chave + '"]');
      if (!cb || cb.checked) ops.push({ valor: f.chave, rotulo: "Foto " + (i + 1) + " (já enviada)" });
    });
    fotosProntas.forEach(function (_, i) { ops.push({ valor: "nova:" + i, rotulo: "Foto nova " + (i + 1) }); });
    return ops;
  }
  function preencherOpcoesFoto(sel) {
    var atual = sel.value || sel.getAttribute("data-valor") || "";
    sel.textContent = "";
    var nenhuma = document.createElement("option"); nenhuma.value = ""; nenhuma.textContent = "Sem foto";
    sel.appendChild(nenhuma);
    opcoesFoto().forEach(function (o) {
      var op = document.createElement("option"); op.value = o.valor; op.textContent = o.rotulo; sel.appendChild(op);
    });
    sel.value = Array.prototype.some.call(sel.options, function (o) { return o.value === atual; }) ? atual : "";
    sel.setAttribute("data-valor", sel.value);
  }
  function atualizarOpcoesFoto() {
    if (listaServ) listaServ.querySelectorAll("[data-campo=foto]").forEach(preencherOpcoesFoto);
  }

  function lerTexto(texto) {
    return String(texto || "").split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean).map(function (l) {
      var p = l.split(/\s*\|\s*|\s*·\s*|\s*\/\s*(?=(?:R\$\s*)?\d)/);
      return { nome: p[0] || "", preco: (p[1] || "").replace(/^R\$\s*/i, ""), duracao: p.slice(2).join(" ") };
    });
  }

  function gravarServicos() {
    if (!editor || editor.hidden) return;
    form.elements.servicos.value = Array.prototype.map.call(listaServ.children, function (li) {
      var v = function (n) { return li.querySelector("[data-campo=" + n + "]").value.trim().replace(/\|/g, "/"); };
      if (!v("nome")) return "";
      var preco = v("preco");
      if (preco && /^\d/.test(preco)) preco = "R$ " + preco;
      return [v("nome"), preco, v("duracao")].filter(Boolean).join(" | ");
    }).filter(Boolean).join("\n");
  }

  function montarServicos(fotosDosServicos) {
    if (!editor) return;
    listaServ.textContent = "";
    var itens = lerTexto(form.elements.servicos.value);
    (fotosDosServicos || []).forEach(function (f, i) { if (itens[i] && f) itens[i].foto = f; });
    (itens.length ? itens : [{}]).forEach(function (s) { listaServ.appendChild(linhaServico(s)); });
    editor.hidden = false;
    document.querySelector("[data-servicos-texto]").hidden = true;
    gravarServicos();
  }

  if (editor) {
    document.querySelector("[data-servico-adicionar]").addEventListener("click", function () {
      if (listaServ.children.length >= MAX_SERV) return;
      var li = linhaServico({});
      listaServ.appendChild(li);
      li.querySelector("input").focus();
    });
    montarServicos();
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

  function fotosMantidas() {
    return form.querySelectorAll("input[name=manter]:checked").length;
  }

  function vagas() { return MAX_FOTOS - fotosMantidas(); }

  form.elements.fotos.addEventListener("change", function () {
    var lista = Array.prototype.slice.call(form.elements.fotos.files || []);
    if (lista.length > vagas()) {
      fotosInfo.textContent = vagas() > 0
        ? "Cabem mais " + vagas() + " foto(s). Vamos usar só as " + vagas() + " primeiras."
        : "Sua página já tem " + MAX_FOTOS + " fotos. Remova uma antes de adicionar outra.";
      lista = lista.slice(0, Math.max(0, vagas()));
    } else {
      fotosInfo.textContent = lista.length ? "Preparando " + lista.length + " foto(s)…" : "";
    }
    preparando = Promise.all(lista.map(reduzir)).then(function (blobs) {
      fotosProntas = blobs;
      atualizarOpcoesFoto();
      var kb = Math.round(blobs.reduce(function (t, b) { return t + b.size; }, 0) / 1024);
      if (blobs.length) fotosInfo.textContent = blobs.length + " foto(s) pronta(s) para enviar (" + kb + " KB).";
      return blobs;
    });
  });

  // ---------- Disponibilidade e pedido ----------

  function checarDisponivel() {
    var url = form.action + (pedido ? "?pedido=" + encodeURIComponent(pedido) + "&t=" + encodeURIComponent(token) : "");
    fetch(url, { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : { ready: false }; })
      .then(function (d) {
        if (!d.ready) throw new Error();
        form.hidden = false;
        status.textContent = "";
        if (d.anterior) preencherAnterior(d.anterior);
        else if (pedido) preencherDoPedido();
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

  // Reenvio: tudo já vem preenchido; a cliente só ajusta o que quiser.
  function preencherAnterior(a) {
    fotosAtuais = (a.fotos || []).map(function (f) { return { chave: f.chave }; });
    ["negocio", "apresentacao", "servicos", "whatsapp_negocio", "endereco", "horarios", "instagram", "contato", "detalhes"]
      .forEach(function (k) { if (form.elements[k] && a[k]) form.elements[k].value = a[k]; });
    montarServicos(a.servicosFotos || []);
    if (a.agenda) {
      form.querySelectorAll("input[name=agenda_dias]").forEach(function (cb) { cb.checked = a.agenda.dias.indexOf(Number(cb.value)) !== -1; });
      form.elements.agenda_abre.value = a.agenda.abre;
      form.elements.agenda_fecha.value = a.agenda.fecha;
    }
    var lista = document.querySelector("[data-fotos-atuais]");
    (a.fotos || []).forEach(function (f, i) {
      var li = document.createElement("li");
      li.className = "fotos-atuais__item";
      var img = document.createElement("img");
      img.src = f.url; img.alt = "Foto " + (i + 1) + " enviada"; img.width = 160; img.height = 160; img.loading = "lazy";
      var cb = document.createElement("input");
      cb.type = "checkbox"; cb.name = "manter"; cb.value = f.chave; cb.checked = true; cb.hidden = true;
      var btn = document.createElement("button");
      btn.type = "button"; btn.className = "btn btn-outline fotos-atuais__btn"; btn.textContent = "Remover";
      btn.setAttribute("aria-label", "Remover a foto " + (i + 1));
      btn.addEventListener("click", function () {
        cb.checked = !cb.checked;
        setTimeout(atualizarOpcoesFoto, 0);
        li.classList.toggle("is-removida", !cb.checked);
        btn.textContent = cb.checked ? "Remover" : "Desfazer";
        btn.setAttribute("aria-label", (cb.checked ? "Remover" : "Manter") + " a foto " + (i + 1));
        atualizarRotulo();
      });
      li.appendChild(img); li.appendChild(cb); li.appendChild(btn);
      lista.appendChild(li);
    });
    if (a.fotos && a.fotos.length) {
      document.querySelector("[data-fotos-atuais-bloco]").hidden = false;
      atualizarRotulo();
    }
    status.textContent = "Seus dados já estão preenchidos. Mude só o que quiser e toque em Enviar.";
  }

  function atualizarRotulo() {
    document.querySelector("[data-fotos-label]").textContent =
      vagas() > 0 ? "Adicionar fotos novas (cabem mais " + vagas() + ")" : "Fotos novas (remova uma acima para adicionar)";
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
    gravarServicos();
    var semServico = form.elements.servicos.value.trim() ? "" : "Informe pelo menos um serviço.";
    check("servicos", semServico);
    var errEditor = document.getElementById("servicos-editor-erro");
    if (errEditor) errEditor.textContent = semServico;
    if (semServico && editor && !editor.hidden) { primeiro = null; var i1 = listaServ.querySelector("input"); if (i1) { i1.focus(); return "__editor"; } }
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
    if (primeiro) { if (primeiro !== "__editor") document.getElementById(primeiro).focus(); return; }
    if (fotosProntas.length > vagas()) {
      fotosInfo.textContent = "São " + (fotosMantidas() + fotosProntas.length) + " fotos. O máximo é " + MAX_FOTOS + ": remova alguma.";
      return;
    }
    submit.disabled = true;
    status.textContent = "Enviando… (pode levar um minuto com fotos)";
    Promise.resolve(preparando).then(function () {
      var dados = new FormData(form);
      dados.delete("fotos");
      fotosProntas.forEach(function (b, i) { dados.append("fotos", b, "foto-" + (i + 1) + ".jpg"); });
      if (listaServ && !editor.hidden) {
        var fotosServ = Array.prototype.filter.call(listaServ.children, function (li) {
          return li.querySelector("[data-campo=nome]").value.trim();
        }).map(function (li) { return li.querySelector("[data-campo=foto]").value || ""; });
        dados.set("servicos_fotos", JSON.stringify(fotosServ));
      }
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
        // Com pedido: vai direto para a prévia, já atualizada.
        if (r.d.pedido) { location.assign(verPrevia.href); return; }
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
