/*
 * BelezaPronta — convite de cortesia (/convite/?c=<código>).
 * O servidor confere o convite e o usa UMA vez para criar o pedido. Este
 * aparelho guarda o link do pedido para a cliente voltar depois.
 */
(function () {
  "use strict";
  var $ = function (s) { return document.querySelector(s); };
  var codigo = (new URLSearchParams(location.search).get("c") || "").toLowerCase();
  var titulo = $("[data-titulo]");
  var intro = $("[data-intro]");
  var erro = $("[data-erro]");
  var meu = $("[data-meu-pedido]");
  var form = $("form[data-convite]");
  var enviar = $("[data-enviar]");
  var formErro = $("[data-form-error]");
  var CHAVE = "bp:convite:" + codigo.slice(0, 12);

  function novoToken() {
    var b = new Uint8Array(24);
    window.crypto.getRandomValues(b);
    return Array.prototype.map.call(b, function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
  }
  function ler(chave) { try { return JSON.parse(window.localStorage.getItem(chave) || "null"); } catch (e) { return null; } }
  function gravar(chave, v) { try { window.localStorage.setItem(chave, JSON.stringify(v)); } catch (e) { /* sem armazenamento */ } }

  // Um token por convite neste aparelho: repetir o envio devolve o mesmo pedido
  var salvo = ler(CHAVE) || {};
  var token = salvo.token || novoToken();
  gravar(CHAVE, { token: token, id: salvo.id || null });

  function mostrarMeuPedido() {
    var s = ler(CHAVE);
    if (s && s.id) {
      meu.href = "/pedido/?id=" + encodeURIComponent(s.id) + "&t=" + encodeURIComponent(s.token);
      meu.hidden = false;
      return true;
    }
    return false;
  }

  function falha(t, msg) {
    titulo.textContent = t;
    erro.textContent = msg;
    erro.hidden = false;
    form.hidden = true;
    intro.hidden = true;
  }

  function setError(campo, msg) {
    var el = document.getElementById(campo + "-erro");
    var input = document.getElementById(campo);
    if (el) el.textContent = msg || "";
    if (input) input.setAttribute("aria-invalid", msg ? "true" : "false");
  }

  function validar() {
    var primeiro = null;
    function check(campo, msg) { setError(campo, msg); if (msg && !primeiro) primeiro = campo; }
    var modelo = form.querySelector("[name=modelo]:checked");
    setError("modelo", modelo ? "" : "Escolha um modelo.");
    if (!modelo) primeiro = "modelo-manicure";
    check("nome", form.nome.value.trim().length < 2 ? "Informe seu nome." : "");
    check("negocio", form.negocio.value.trim().length < 2 ? "Informe o nome do negócio." : "");
    var w = form.whatsapp.value.replace(/\D/g, "");
    if (w.length >= 12 && w.indexOf("55") === 0) w = w.slice(2);
    check("whatsapp", /^[1-9]{2}9?\d{8}$/.test(w) ? "" : "Informe um WhatsApp com DDD, por exemplo (85) 99999-9999.");
    var mail = form.email.value.trim();
    check("email", mail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(mail) ? "Confira o e-mail." : "");
    return primeiro;
  }

  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    formErro.textContent = "";
    var primeiro = validar();
    if (primeiro) { document.getElementById(primeiro).focus(); return; }
    enviar.disabled = true;
    enviar.textContent = "Criando seu pedido…";
    fetch("/api/convites/" + encodeURIComponent(codigo) + "/resgatar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token: token,
        modelo: form.querySelector("[name=modelo]:checked").value,
        nome: form.nome.value.trim(),
        negocio: form.negocio.value.trim(),
        whatsapp: form.whatsapp.value,
        email: form.email.value.trim()
      })
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; });
    }).then(function (r) {
      if (r.ok && r.d.pedido) {
        gravar(CHAVE, { token: token, id: r.d.pedido.id });
        gravar("bp:ultimo-pedido", { id: r.d.pedido.id, t: token });
        location.assign(r.d.materialUrl);
        return;
      }
      if (r.d.campos) Object.keys(r.d.campos).forEach(function (k) { setError(k, r.d.campos[k]); });
      formErro.textContent = r.d.error || "Não foi possível continuar. Verifique a internet e tente de novo.";
      enviar.disabled = false;
      enviar.textContent = "Continuar para fotos e informações";
    }).catch(function () {
      formErro.textContent = "Sem conexão. Verifique a internet e tente de novo.";
      enviar.disabled = false;
      enviar.textContent = "Continuar para fotos e informações";
    });
  });

  if (!/^[a-f0-9]{32}$/.test(codigo)) {
    falha("Convite inválido", "Abra o link exatamente como você recebeu.");
    return;
  }
  fetch("/api/convites/" + encodeURIComponent(codigo), { cache: "no-store" })
    .then(function (r) { return r.json(); })
    .then(function (d) {
      if (d.valido) {
        titulo.textContent = "Você ganhou uma página profissional";
        intro.hidden = false;
        form.hidden = false;
        return;
      }
      if (d.motivo === "usado") {
        falha("Este convite já foi usado", mostrarMeuPedido()
          ? "Continue de onde parou pelo botão abaixo."
          : "Se foi você, abra o link do pedido que ficou salvo no seu aparelho, ou fale com quem enviou o convite.");
      } else if (d.motivo === "expirado") {
        falha("Este convite expirou", "Peça um novo convite para quem enviou.");
      } else if (d.motivo === "inativo") {
        falha("Convites ainda não estão ativos", "Tente de novo mais tarde.");
      } else {
        falha("Convite não encontrado", "Abra o link exatamente como você recebeu.");
      }
    })
    .catch(function () { falha("Sem conexão", "Verifique a internet e recarregue a página."); });
})();
